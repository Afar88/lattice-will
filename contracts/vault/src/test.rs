extern crate std;

use super::*;
use ml_dsa::{MlDsa65, SigningKey};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Bytes, Env,
};

/// Deterministic TEST key (never use these seeds for real funds).
pub struct TestKey(SigningKey<MlDsa65>);

impl TestKey {
    pub fn new(seed: u8) -> Self {
        TestKey(SigningKey::<MlDsa65>::from_seed(&[seed; 32].into()))
    }
    pub fn pk(&self, env: &Env) -> PublicKey {
        let enc = self.0.expanded_key().verifying_key().encode();
        Bytes::from_slice(env, enc.as_slice()).try_into().unwrap()
    }
    pub fn sign(&self, env: &Env, digest: &BytesN<32>) -> Signature {
        self.sign_ctx(env, digest, CONTEXT)
    }
    pub fn sign_ctx(&self, env: &Env, digest: &BytesN<32>, ctx: &[u8]) -> Signature {
        let sig = self
            .0
            .expanded_key()
            .sign_deterministic(&digest.to_array(), ctx)
            .unwrap();
        Bytes::from_slice(env, sig.encode().as_slice())
            .try_into()
            .unwrap()
    }
}

fn ce(e: Error) -> soroban_sdk::Error {
    soroban_sdk::Error::from_contract_error(e as u32)
}

fn kem(env: &Env, seed: u8) -> KemPublicKey {
    BytesN::from_array(env, &[seed; 1184])
}

fn heir(
    env: &Env,
    key: &TestKey,
    payout: &Address,
    bps: u32,
    kem_pk: Option<KemPublicKey>,
) -> Heir {
    Heir {
        pk: key.pk(env),
        payout: payout.clone(),
        bps,
        kem_pk,
    }
}

const DEMO: u64 = 120;

fn init_args(env: &Env, owner: &PublicKey, heirs: &Vec<Heir>, period: u64, demo: bool) -> Vec<Val> {
    vec![
        env,
        hash_key(env, owner).into_val(env),
        heirs_commitment(env, heirs).into_val(env),
        period.into_val(env),
        demo.into_val(env),
    ]
}

fn deploy<'a>(
    env: &Env,
    owner: &TestKey,
    heirs: Vec<Heir>,
    period: u64,
    demo: bool,
) -> VaultClient<'a> {
    let addr = Address::generate(env);
    let owner_pk = owner.pk(env);
    let args = init_args(env, &owner_pk, &heirs, period, demo);
    let sig = owner.sign(
        env,
        &signing_digest(env, &addr, 0, &symbol_short!("init"), &args),
    );
    env.register_at(&addr, Vault, (owner_pk, heirs, period, demo, sig));
    VaultClient::new(env, &addr)
}

fn new_env() -> Env {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().set_timestamp(1_000_000);
    env
}

struct Setup<'a> {
    env: Env,
    owner: TestKey,
    heirs: std::vec::Vec<TestKey>,
    payouts: std::vec::Vec<Address>,
    vault: VaultClient<'a>,
    xlm: Address,
    usdc: Address,
}

/// A demo vault with one heir per entry of `shares` (heir seeds 2, 3, ...).
fn setup_with<'a>(shares: &[u32]) -> Setup<'a> {
    let env = new_env();
    let owner = TestKey::new(1);
    let keys: std::vec::Vec<TestKey> = (0..shares.len())
        .map(|i| TestKey::new(2 + i as u8))
        .collect();
    let payouts: std::vec::Vec<Address> = shares.iter().map(|_| Address::generate(&env)).collect();
    let mut list = Vec::new(&env);
    for (i, bps) in shares.iter().enumerate() {
        list.push_back(heir(
            &env,
            &keys[i],
            &payouts[i],
            *bps,
            Some(kem(&env, 40 + i as u8)),
        ));
    }
    let vault = deploy(&env, &owner, list, DEMO, true);
    let admin = Address::generate(&env);
    let xlm = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let usdc = env.register_stellar_asset_contract_v2(admin).address();
    Setup {
        env,
        owner,
        heirs: keys,
        payouts,
        vault,
        xlm,
        usdc,
    }
}

fn setup<'a>() -> Setup<'a> {
    setup_with(&[BPS_TOTAL])
}

impl<'a> Setup<'a> {
    fn heir(&self) -> &TestKey {
        &self.heirs[0]
    }
    fn sign(&self, key: &TestKey, action: Symbol, args: Vec<Val>) -> Signature {
        key.sign(&self.env, &self.vault.digest(&action, &args))
    }
    fn idx(&self, i: u32) -> Vec<Val> {
        vec![&self.env, i.into_val(&self.env)]
    }
    fn check_in(&self) {
        let sig = self.sign(&self.owner, symbol_short!("check_in"), vec![&self.env]);
        self.vault.check_in(&sig);
    }
    fn fund(&self, token: &Address, amount: i128) {
        StellarAssetClient::new(&self.env, token)
            .mock_all_auths()
            .mint(&self.vault.address, &amount);
    }
    fn balance(&self, token: &Address, who: &Address) -> i128 {
        TokenClient::new(&self.env, token).balance(who)
    }
    fn spend_sig(&self, key: &TestKey, token: &Address, to: &Address, amount: i128) -> Signature {
        let e = &self.env;
        self.sign(
            key,
            symbol_short!("spend"),
            vec![e, token.into_val(e), to.into_val(e), amount.into_val(e)],
        )
    }
    fn set_heirs_sig(&self, key: &TestKey, heirs: &Vec<Heir>) -> Signature {
        let e = &self.env;
        self.sign(
            key,
            symbol_short!("set_heirs"),
            vec![e, heirs_commitment(e, heirs).into_val(e)],
        )
    }
    fn letter_sig(&self, i: u32, blob: &Bytes) -> Signature {
        let e = &self.env;
        let hash = e.crypto().sha256(blob).to_bytes();
        self.sign(
            &self.owner,
            Symbol::new(e, "set_letter"),
            vec![e, i.into_val(e), hash.into_val(e)],
        )
    }
    fn set_letter(&self, i: u32, blob: &Bytes) {
        self.vault.set_letter(&i, blob, &self.letter_sig(i, blob));
    }
    fn open_claim(&self, i: u32) {
        let sig = self.sign(&self.heirs[i as usize], symbol_short!("claim"), self.idx(i));
        self.vault.open_claim(&i, &sig);
    }
    fn finish_sig(&self, i: u32) -> Signature {
        self.sign(
            &self.heirs[i as usize],
            symbol_short!("finish"),
            self.idx(i),
        )
    }
    fn tokens(&self) -> Vec<Address> {
        vec![&self.env, self.xlm.clone(), self.usdc.clone()]
    }
    fn finish(&self, i: u32) {
        self.vault
            .finish_claim(&i, &self.tokens(), &self.finish_sig(i));
    }
    fn try_finish(&self, i: u32) -> Result<(), soroban_sdk::Error> {
        match self
            .vault
            .try_finish_claim(&i, &self.tokens(), &self.finish_sig(i))
        {
            Ok(_) => Ok(()),
            Err(Ok(e)) => Err(e),
            Err(Err(_)) => panic!("invoke error"),
        }
    }
    fn advance(&self, secs: u64) {
        let t = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(t + secs);
    }
    /// Opens a claim with heir 0, runs out the timer and finishes it.
    fn inherit(&self) {
        self.open_claim(0);
        self.advance(DEMO);
        self.finish(0);
    }
}

// ---- constructor -------------------------------------------------------------

#[test]
fn constructor_stores_state() {
    let s = setup();
    let st = s.vault.state();
    assert_eq!(st.owner_key_hash, hash_key(&s.env, &s.owner.pk(&s.env)));
    assert_eq!(st.heir_count, 1);
    assert_eq!(st.period, DEMO);
    assert_eq!(st.last_check_in, 1_000_000);
    assert_eq!(st.deadline, 1_000_000 + DEMO);
    assert_eq!(st.nonce, 1);
    assert!(st.demo);
    assert!(!st.claimable);
    assert!(!st.closed);
    assert_eq!(st.claim_opened_at, None);
    assert_eq!(st.claim_opened_by, None);
    assert_eq!(s.vault.owner_pk(), s.owner.pk(&s.env));
    let heirs = s.vault.heirs();
    assert_eq!(heirs.len(), 1);
    let h = heirs.get(0).unwrap();
    assert_eq!(h.pk, s.heir().pk(&s.env));
    assert_eq!(h.payout, s.payouts[0]);
    assert_eq!(h.bps, BPS_TOTAL);
    assert_eq!(h.kem_pk, Some(kem(&s.env, 40)));
}

#[test]
fn constructor_without_heir_and_default_period() {
    let env = new_env();
    let v = deploy(
        &env,
        &TestKey::new(9),
        Vec::new(&env),
        DEFAULT_PERIOD,
        false,
    );
    assert_eq!(v.heirs().len(), 0);
    assert_eq!(v.state().heir_count, 0);
    assert_eq!(v.state().period, DEFAULT_PERIOD);
    assert!(!v.state().demo);
}

#[test]
fn constructor_period_bounds() {
    let env = new_env();
    let k = TestKey::new(3);
    let none = || Vec::new(&env);
    deploy(&env, &k, none(), MIN_PERIOD, false);
    deploy(&env, &k, none(), MAX_PERIOD, false);
    deploy(&env, &k, none(), DEMO_MIN_PERIOD, true);
    deploy(&env, &k, none(), MAX_PERIOD, true);
    for (period, demo) in [
        (MIN_PERIOD - 1, false),
        (DEMO_MIN_PERIOD, false),
        (MAX_PERIOD + 1, false),
        (DEMO_MIN_PERIOD - 1, true),
        (MAX_PERIOD + 1, true),
    ] {
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            deploy(&env, &k, none(), period, demo)
        }));
        assert!(r.is_err(), "period {period} demo {demo} should be rejected");
    }
}

#[test]
fn constructor_rejects_signature_from_other_key() {
    let env = new_env();
    let addr = Address::generate(&env);
    let owner_pk = TestKey::new(1).pk(&env);
    let heirs: Vec<Heir> = Vec::new(&env);
    let args = init_args(&env, &owner_pk, &heirs, DEMO, true);
    let sig = TestKey::new(7).sign(
        &env,
        &signing_digest(&env, &addr, 0, &symbol_short!("init"), &args),
    );
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register_at(
            &addr,
            Vault,
            (owner_pk.clone(), heirs.clone(), DEMO, true, sig.clone()),
        );
    }));
    assert!(r.is_err());
}

#[test]
fn constructor_rejects_bad_heir_list() {
    let env = new_env();
    let p = Address::generate(&env);
    let bad = [
        vec![&env, heir(&env, &TestKey::new(2), &p, 9_999, None)],
        vec![
            &env,
            heir(&env, &TestKey::new(2), &p, 5_000, None),
            heir(&env, &TestKey::new(2), &p, 5_000, None),
        ],
    ];
    for heirs in bad {
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            deploy(&env, &TestKey::new(1), heirs.clone(), DEMO, true)
        }));
        assert!(r.is_err());
    }
}

// ---- owner actions -----------------------------------------------------------

#[test]
fn check_in_resets_timer_and_nonce() {
    let s = setup();
    s.advance(100);
    s.check_in();
    let st = s.vault.state();
    assert_eq!(st.last_check_in, 1_000_100);
    assert_eq!(st.deadline, 1_000_100 + DEMO);
    assert_eq!(st.nonce, 2);
}

#[test]
fn check_in_signature_cannot_be_replayed() {
    let s = setup();
    let sig = s.sign(&s.owner, symbol_short!("check_in"), vec![&s.env]);
    s.vault.check_in(&sig);
    assert!(s.vault.try_check_in(&sig).is_err());
}

#[test]
fn check_in_rejects_heir_key() {
    let s = setup();
    let sig = s.sign(s.heir(), symbol_short!("check_in"), vec![&s.env]);
    assert!(s.vault.try_check_in(&sig).is_err());
}

#[test]
fn check_in_rejects_wrong_context() {
    let s = setup();
    let digest = s.vault.digest(&symbol_short!("check_in"), &vec![&s.env]);
    let sig = s.owner.sign_ctx(&s.env, &digest, b"other-app");
    assert!(s.vault.try_check_in(&sig).is_err());
}

#[test]
fn signature_is_bound_to_one_vault() {
    let s = setup();
    let other = deploy(&s.env, &s.owner, Vec::new(&s.env), DEMO, true);
    let sig = s.sign(&s.owner, symbol_short!("check_in"), vec![&s.env]);
    assert!(other.try_check_in(&sig).is_err());
    s.vault.check_in(&sig);
}

#[test]
fn spend_moves_tokens_and_checks_in() {
    let s = setup();
    s.fund(&s.xlm, 1_000);
    let to = Address::generate(&s.env);
    s.advance(60);
    let sig = s.spend_sig(&s.owner, &s.xlm, &to, 400);
    s.vault.spend(&s.xlm, &to, &400, &sig);
    assert_eq!(s.balance(&s.xlm, &to), 400);
    assert_eq!(s.balance(&s.xlm, &s.vault.address), 600);
    assert_eq!(s.vault.state().last_check_in, 1_000_060);
}

#[test]
fn spend_signature_binds_amount_and_recipient() {
    let s = setup();
    s.fund(&s.xlm, 1_000);
    let to = Address::generate(&s.env);
    let thief = Address::generate(&s.env);
    let sig = s.spend_sig(&s.owner, &s.xlm, &to, 100);
    assert!(s.vault.try_spend(&s.xlm, &to, &999, &sig).is_err());
    assert!(s.vault.try_spend(&s.xlm, &thief, &100, &sig).is_err());
    assert!(s.vault.try_spend(&s.usdc, &to, &100, &sig).is_err());
    s.vault.spend(&s.xlm, &to, &100, &sig);
}

#[test]
fn spend_rejects_non_positive_amount() {
    let s = setup();
    let to = Address::generate(&s.env);
    let sig = s.spend_sig(&s.owner, &s.xlm, &to, 0);
    assert_eq!(
        s.vault.try_spend(&s.xlm, &to, &0, &sig),
        Err(Ok(ce(Error::BadAmount)))
    );
}

#[test]
fn spend_rejects_heir_key() {
    let s = setup();
    s.fund(&s.xlm, 1_000);
    let to = Address::generate(&s.env);
    let sig = s.spend_sig(s.heir(), &s.xlm, &to, 10);
    assert!(s.vault.try_spend(&s.xlm, &to, &10, &sig).is_err());
}

#[test]
fn deposit_moves_several_assets_in_one_call() {
    let s = setup();
    s.env.mock_all_auths();
    let user = Address::generate(&s.env);
    StellarAssetClient::new(&s.env, &s.xlm).mint(&user, &500);
    StellarAssetClient::new(&s.env, &s.usdc).mint(&user, &70);
    s.vault.deposit(
        &user,
        &vec![&s.env, (s.xlm.clone(), 500i128), (s.usdc.clone(), 70i128)],
    );
    assert_eq!(s.env.auths()[0].0, user);
    assert_eq!(s.balance(&s.xlm, &s.vault.address), 500);
    assert_eq!(s.balance(&s.usdc, &s.vault.address), 70);
    assert_eq!(s.balance(&s.xlm, &user), 0);
}

#[test]
fn deposit_requires_depositor_auth() {
    let s = setup();
    let user = Address::generate(&s.env);
    StellarAssetClient::new(&s.env, &s.xlm)
        .mock_all_auths()
        .mint(&user, &500);
    s.env.set_auths(&[]);
    assert!(s
        .vault
        .try_deposit(&user, &vec![&s.env, (s.xlm.clone(), 500i128)])
        .is_err());
}

#[test]
fn deposit_rejects_non_positive_amount() {
    let s = setup();
    s.env.mock_all_auths();
    let user = Address::generate(&s.env);
    assert_eq!(
        s.vault
            .try_deposit(&user, &vec![&s.env, (s.xlm.clone(), 0i128)]),
        Err(Ok(ce(Error::BadAmount)))
    );
}

#[test]
fn set_period_updates_deadline() {
    let s = setup();
    let e = &s.env;
    let sig = s.sign(
        &s.owner,
        symbol_short!("set_per"),
        vec![e, 600u64.into_val(e)],
    );
    s.vault.set_period(&600, &sig);
    let st = s.vault.state();
    assert_eq!(st.period, 600);
    assert_eq!(st.deadline, 1_000_000 + 600);
}

#[test]
fn set_period_rejects_out_of_range() {
    let s = setup();
    let e = &s.env;
    for p in [DEMO_MIN_PERIOD - 1, MAX_PERIOD + 1] {
        let sig = s.sign(&s.owner, symbol_short!("set_per"), vec![e, p.into_val(e)]);
        assert_eq!(
            s.vault.try_set_period(&p, &sig),
            Err(Ok(ce(Error::BadPeriod)))
        );
    }
    let env = new_env();
    let owner = TestKey::new(4);
    let v = deploy(&env, &owner, Vec::new(&env), MIN_PERIOD, false);
    let p = 120u64;
    let sig = owner.sign(
        &env,
        &v.digest(&symbol_short!("set_per"), &vec![&env, p.into_val(&env)]),
    );
    assert_eq!(v.try_set_period(&p, &sig), Err(Ok(ce(Error::BadPeriod))));
}

#[test]
fn rotate_owner_switches_keys() {
    let s = setup();
    let e = &s.env;
    let new_key = TestKey::new(8);
    let new_pk = new_key.pk(e);
    let digest = s.vault.digest(
        &symbol_short!("rotate"),
        &vec![e, hash_key(e, &new_pk).into_val(e)],
    );
    s.vault.rotate_owner(
        &new_pk,
        &s.owner.sign(e, &digest),
        &new_key.sign(e, &digest),
    );
    assert_eq!(s.vault.owner_pk(), new_pk);
    let old_sig = s.sign(&s.owner, symbol_short!("check_in"), vec![e]);
    assert!(s.vault.try_check_in(&old_sig).is_err());
    let new_sig = s.sign(&new_key, symbol_short!("check_in"), vec![e]);
    s.vault.check_in(&new_sig);
}

#[test]
fn rotate_owner_requires_new_key_proof() {
    let s = setup();
    let e = &s.env;
    let new_pk = TestKey::new(8).pk(e);
    let digest = s.vault.digest(
        &symbol_short!("rotate"),
        &vec![e, hash_key(e, &new_pk).into_val(e)],
    );
    let wrong = TestKey::new(10).sign(e, &digest);
    assert!(s
        .vault
        .try_rotate_owner(&new_pk, &s.owner.sign(e, &digest), &wrong)
        .is_err());
    assert_eq!(s.vault.owner_pk(), s.owner.pk(e));
}

#[test]
fn rotate_owner_rejects_same_key() {
    let s = setup();
    let e = &s.env;
    let pk = s.owner.pk(e);
    let digest = s.vault.digest(
        &symbol_short!("rotate"),
        &vec![e, hash_key(e, &pk).into_val(e)],
    );
    let sig = s.owner.sign(e, &digest);
    assert_eq!(
        s.vault.try_rotate_owner(&pk, &sig, &sig),
        Err(Ok(ce(Error::SameKey)))
    );
}

// ---- set_heirs ---------------------------------------------------------------

#[test]
fn set_heirs_replaces_and_removes() {
    let s = setup();
    let e = &s.env;
    let a = TestKey::new(20);
    let b = TestKey::new(21);
    let c = TestKey::new(22);
    let pa = Address::generate(e);
    let list = vec![
        e,
        heir(e, &a, &pa, 2_500, Some(kem(e, 1))),
        heir(e, &b, &pa, 2_500, None),
        heir(e, &c, &pa, 5_000, Some(kem(e, 3))),
    ];
    s.vault.set_heirs(&list, &s.set_heirs_sig(&s.owner, &list));
    assert_eq!(s.vault.heirs(), list);
    assert_eq!(s.vault.state().heir_count, 3);
    let empty: Vec<Heir> = Vec::new(e);
    s.vault
        .set_heirs(&empty, &s.set_heirs_sig(&s.owner, &empty));
    assert_eq!(s.vault.heirs().len(), 0);
    assert_eq!(s.vault.state().heir_count, 0);
}

#[test]
fn set_heirs_accepts_five_rejects_six() {
    let s = setup();
    let e = &s.env;
    let p = Address::generate(e);
    let mut list = Vec::new(e);
    for i in 0..5u8 {
        list.push_back(heir(e, &TestKey::new(30 + i), &p, 2_000, None));
    }
    s.vault.set_heirs(&list, &s.set_heirs_sig(&s.owner, &list));
    assert_eq!(s.vault.heirs().len(), 5);
    let mut six = Vec::new(e);
    for i in 0..6u8 {
        let bps = if i == 0 { 5_000 } else { 1_000 };
        six.push_back(heir(e, &TestKey::new(30 + i), &p, bps, None));
    }
    let sig = s.set_heirs_sig(&s.owner, &six);
    assert_eq!(
        s.vault.try_set_heirs(&six, &sig),
        Err(Ok(ce(Error::TooManyHeirs)))
    );
}

#[test]
fn set_heirs_rejects_bad_share_sum() {
    let s = setup();
    let e = &s.env;
    let p = Address::generate(e);
    for shares in [[5_000, 4_999], [5_000, 5_001], [0, 10_000], [10_001, 0]] {
        let list = vec![
            e,
            heir(e, &TestKey::new(20), &p, shares[0], None),
            heir(e, &TestKey::new(21), &p, shares[1], None),
        ];
        let sig = s.set_heirs_sig(&s.owner, &list);
        assert_eq!(
            s.vault.try_set_heirs(&list, &sig),
            Err(Ok(ce(Error::BadShareSum)))
        );
    }
}

#[test]
fn set_heirs_rejects_duplicate_key() {
    let s = setup();
    let e = &s.env;
    let p = Address::generate(e);
    let k = TestKey::new(20);
    let list = vec![
        e,
        heir(e, &k, &p, 5_000, None),
        heir(e, &k, &p, 5_000, None),
    ];
    let sig = s.set_heirs_sig(&s.owner, &list);
    assert_eq!(
        s.vault.try_set_heirs(&list, &sig),
        Err(Ok(ce(Error::DuplicateHeir)))
    );
}

#[test]
fn set_heirs_needs_owner_and_binds_the_list() {
    let s = setup();
    let e = &s.env;
    let p = Address::generate(e);
    let evil = Address::generate(e);
    let list = vec![e, heir(e, &TestKey::new(20), &p, 10_000, None)];
    assert!(s
        .vault
        .try_set_heirs(&list, &s.set_heirs_sig(s.heir(), &list))
        .is_err());
    let sig = s.set_heirs_sig(&s.owner, &list);
    let swapped = vec![e, heir(e, &TestKey::new(20), &evil, 10_000, None)];
    assert!(s.vault.try_set_heirs(&swapped, &sig).is_err());
    let kem_swapped = vec![e, heir(e, &TestKey::new(20), &p, 10_000, Some(kem(e, 9)))];
    assert!(s.vault.try_set_heirs(&kem_swapped, &sig).is_err());
    s.vault.set_heirs(&list, &sig);
}

// ---- letters -----------------------------------------------------------------

#[test]
fn set_letter_stores_and_reads() {
    let s = setup_with(&[5_000, 5_000]);
    let blob = Bytes::from_slice(&s.env, &[7u8; 2048]);
    s.advance(30);
    s.set_letter(1, &blob);
    assert_eq!(s.vault.letter(&1), Some(blob));
    assert_eq!(s.vault.letter(&0), None);
    assert_eq!(s.vault.state().last_check_in, 1_000_030);
}

#[test]
fn set_letter_size_cap() {
    let s = setup();
    let max = Bytes::from_slice(&s.env, &[1u8; MAX_LETTER_LEN as usize]);
    s.set_letter(0, &max);
    assert_eq!(s.vault.letter(&0).unwrap().len(), MAX_LETTER_LEN);
    let big = Bytes::from_slice(&s.env, &[1u8; MAX_LETTER_LEN as usize + 1]);
    let sig = s.letter_sig(0, &big);
    assert_eq!(
        s.vault.try_set_letter(&0, &big, &sig),
        Err(Ok(ce(Error::LetterTooLarge)))
    );
}

#[test]
fn set_letter_rejects_unknown_heir_index() {
    let s = setup();
    let blob = Bytes::from_slice(&s.env, b"x");
    let sig = s.letter_sig(1, &blob);
    assert_eq!(
        s.vault.try_set_letter(&1, &blob, &sig),
        Err(Ok(ce(Error::NotAnHeir)))
    );
}

#[test]
fn set_letter_signature_binds_blob_and_index() {
    let s = setup_with(&[5_000, 5_000]);
    let blob = Bytes::from_slice(&s.env, b"sealed");
    let other = Bytes::from_slice(&s.env, b"forged");
    let sig = s.letter_sig(0, &blob);
    assert!(s.vault.try_set_letter(&0, &other, &sig).is_err());
    assert!(s.vault.try_set_letter(&1, &blob, &sig).is_err());
    let heir_sig = s.sign(
        s.heir(),
        Symbol::new(&s.env, "set_letter"),
        vec![
            &s.env,
            0u32.into_val(&s.env),
            s.env.crypto().sha256(&blob).to_bytes().into_val(&s.env),
        ],
    );
    assert!(s.vault.try_set_letter(&0, &blob, &heir_sig).is_err());
    s.vault.set_letter(&0, &blob, &sig);
}

#[test]
fn clear_letter_removes() {
    let s = setup();
    s.set_letter(0, &Bytes::from_slice(&s.env, b"sealed"));
    let sig = s.sign(&s.owner, Symbol::new(&s.env, "clear_letter"), s.idx(0));
    s.vault.clear_letter(&0, &sig);
    assert_eq!(s.vault.letter(&0), None);
}

#[test]
fn set_heirs_keeps_letters_only_for_unchanged_keys() {
    let s = setup_with(&[3_000, 3_000, 4_000]);
    let e = &s.env;
    for i in 0..3 {
        s.set_letter(i, &Bytes::from_slice(e, &[i as u8; 16]));
    }
    let old = s.vault.heirs();
    let mut h0 = old.get(0).unwrap();
    h0.bps = 5_000;
    h0.payout = Address::generate(e);
    let mut h1 = old.get(1).unwrap();
    h1.kem_pk = Some(kem(e, 99));
    h1.bps = 5_000;
    let list = vec![e, h0, h1];
    s.vault.set_heirs(&list, &s.set_heirs_sig(&s.owner, &list));
    assert_eq!(s.vault.letter(&0), Some(Bytes::from_slice(e, &[0u8; 16])));
    assert_eq!(s.vault.letter(&1), None);
    assert_eq!(s.vault.letter(&2), None);
}

// ---- claims ------------------------------------------------------------------

#[test]
fn open_claim_records_claim() {
    let s = setup();
    s.advance(10);
    s.open_claim(0);
    let st = s.vault.state();
    assert_eq!(st.claim_opened_at, Some(1_000_010));
    assert_eq!(st.claim_opened_by, Some(0));
    assert!(!st.claimable);
    s.advance(DEMO);
    assert!(s.vault.state().claimable);
}

#[test]
fn any_listed_heir_can_open_a_claim() {
    let s = setup_with(&[3_333, 3_333, 3_334]);
    s.open_claim(2);
    assert_eq!(s.vault.state().claim_opened_by, Some(2));
}

#[test]
fn open_claim_requires_heir_signature() {
    let s = setup();
    let sig = s.sign(&s.owner, symbol_short!("claim"), s.idx(0));
    assert!(s.vault.try_open_claim(&0, &sig).is_err());
}

#[test]
fn open_claim_rejects_non_heir() {
    let s = setup_with(&[5_000, 5_000]);
    let outsider = TestKey::new(77);
    let sig = s.sign(&outsider, symbol_short!("claim"), s.idx(0));
    assert!(s.vault.try_open_claim(&0, &sig).is_err());
    let sig = s.sign(&outsider, symbol_short!("claim"), s.idx(2));
    assert_eq!(
        s.vault.try_open_claim(&2, &sig),
        Err(Ok(ce(Error::NotAnHeir)))
    );
    let sig = s.sign(&s.heirs[1], symbol_short!("claim"), s.idx(0));
    assert!(s.vault.try_open_claim(&0, &sig).is_err());
    assert_eq!(s.vault.state().claim_opened_at, None);
}

#[test]
fn open_claim_rejects_second_claim() {
    let s = setup();
    s.open_claim(0);
    let sig = s.sign(s.heir(), symbol_short!("claim"), s.idx(0));
    assert_eq!(
        s.vault.try_open_claim(&0, &sig),
        Err(Ok(ce(Error::ClaimAlreadyOpen)))
    );
}

#[test]
fn open_claim_without_heir_fails() {
    let env = new_env();
    let v = deploy(&env, &TestKey::new(1), Vec::new(&env), DEMO, true);
    let args = vec![&env, 0u32.into_val(&env)];
    let sig = TestKey::new(2).sign(&env, &v.digest(&symbol_short!("claim"), &args));
    assert_eq!(v.try_open_claim(&0, &sig), Err(Ok(ce(Error::NoHeir))));
}

#[test]
fn finish_claim_blocked_while_timer_runs() {
    let s = setup();
    s.open_claim(0);
    s.advance(DEMO - 1);
    assert_eq!(s.try_finish(0), Err(ce(Error::TimerRunning)));
}

#[test]
fn finish_claim_needs_open_claim() {
    let s = setup();
    s.advance(DEMO * 10);
    assert_eq!(s.try_finish(0), Err(ce(Error::NoClaim)));
}

#[test]
fn finish_claim_without_heir_fails() {
    let env = new_env();
    let v = deploy(&env, &TestKey::new(1), Vec::new(&env), DEMO, true);
    let args = vec![&env, 0u32.into_val(&env)];
    let sig = TestKey::new(2).sign(&env, &v.digest(&symbol_short!("finish"), &args));
    assert_eq!(
        v.try_finish_claim(&0, &Vec::new(&env), &sig),
        Err(Ok(ce(Error::NoHeir)))
    );
}

#[test]
fn finish_claim_rejects_owner_signature() {
    let s = setup();
    s.open_claim(0);
    s.advance(DEMO);
    let sig = s.sign(&s.owner, symbol_short!("finish"), s.idx(0));
    assert!(s.vault.try_finish_claim(&0, &s.tokens(), &sig).is_err());
}

#[test]
fn single_heir_takes_over_the_vault() {
    let s = setup();
    s.fund(&s.usdc, 50);
    s.set_letter(0, &Bytes::from_slice(&s.env, b"sealed"));
    s.inherit();
    let e = &s.env;
    assert_eq!(s.vault.owner_pk(), s.heir().pk(e));
    assert_eq!(s.vault.heirs().len(), 0);
    assert_eq!(s.vault.letter(&0), None);
    let st = s.vault.state();
    assert!(!st.closed);
    assert_eq!(st.heir_count, 0);
    assert_eq!(st.claim_opened_at, None);
    assert_eq!(st.last_check_in, e.ledger().timestamp());
    assert_eq!(s.balance(&s.usdc, &s.vault.address), 50);
    let to = Address::generate(e);
    let sig = s.spend_sig(s.heir(), &s.usdc, &to, 50);
    s.vault.spend(&s.usdc, &to, &50, &sig);
    assert_eq!(s.balance(&s.usdc, &to), 50);
    let old = s.spend_sig(&s.owner, &s.usdc, &to, 1);
    assert!(s.vault.try_spend(&s.usdc, &to, &1, &old).is_err());
}

#[test]
fn two_heirs_split_every_asset_with_dust_to_last() {
    let s = setup_with(&[2_500, 7_500]);
    s.fund(&s.xlm, 7);
    s.fund(&s.usdc, 1_001);
    s.inherit();
    assert_eq!(s.balance(&s.xlm, &s.payouts[0]), 1);
    assert_eq!(s.balance(&s.xlm, &s.payouts[1]), 6);
    assert_eq!(s.balance(&s.usdc, &s.payouts[0]), 250);
    assert_eq!(s.balance(&s.usdc, &s.payouts[1]), 751);
    assert_eq!(s.balance(&s.xlm, &s.vault.address), 0);
    assert_eq!(s.balance(&s.usdc, &s.vault.address), 0);
    let st = s.vault.state();
    assert!(st.closed);
    assert!(!st.claimable);
    assert_eq!(s.vault.owner_pk(), s.owner.pk(&s.env));
}

#[test]
fn three_heirs_split_every_asset_with_dust_to_last() {
    let s = setup_with(&[3_333, 3_333, 3_334]);
    s.fund(&s.xlm, 100);
    s.fund(&s.usdc, 10);
    s.inherit();
    let xlm: std::vec::Vec<i128> = s.payouts.iter().map(|p| s.balance(&s.xlm, p)).collect();
    let usdc: std::vec::Vec<i128> = s.payouts.iter().map(|p| s.balance(&s.usdc, p)).collect();
    assert_eq!(xlm, [33, 33, 34]);
    assert_eq!(usdc, [3, 3, 4]);
    assert_eq!(s.balance(&s.xlm, &s.vault.address), 0);
    assert_eq!(s.balance(&s.usdc, &s.vault.address), 0);
}

#[test]
fn split_shares_large_balance_exactly() {
    let s = setup_with(&[1_000, 2_000, 3_000, 4_000]);
    let total = 123_456_789_012i128;
    s.fund(&s.xlm, total);
    s.inherit();
    let got: std::vec::Vec<i128> = s.payouts.iter().map(|p| s.balance(&s.xlm, p)).collect();
    assert_eq!(
        got,
        [
            12_345_678_901,
            24_691_357_802,
            37_037_036_703,
            49_382_715_606
        ]
    );
    assert_eq!(got.iter().sum::<i128>(), total);
}

#[test]
fn a_different_heir_can_finish_the_claim() {
    let s = setup_with(&[5_000, 5_000]);
    s.fund(&s.xlm, 10);
    s.open_claim(0);
    s.advance(DEMO);
    s.finish(1);
    assert_eq!(s.balance(&s.xlm, &s.payouts[0]), 5);
    assert_eq!(s.balance(&s.xlm, &s.payouts[1]), 5);
}

#[test]
fn closed_vault_rejects_actions() {
    let s = setup_with(&[5_000, 5_000]);
    s.fund(&s.xlm, 10);
    s.inherit();
    let e = &s.env;
    let closed = Err(Ok(ce(Error::VaultClosed)));
    let to = Address::generate(e);
    let sig = s.sign(&s.owner, symbol_short!("check_in"), vec![e]);
    assert_eq!(s.vault.try_check_in(&sig), closed);
    let sig = s.spend_sig(&s.owner, &s.xlm, &to, 1);
    assert_eq!(s.vault.try_spend(&s.xlm, &to, &1, &sig), closed);
    let sig = s.sign(
        &s.owner,
        symbol_short!("set_per"),
        vec![e, 600u64.into_val(e)],
    );
    assert_eq!(s.vault.try_set_period(&600, &sig), closed);
    let list = s.vault.heirs();
    assert_eq!(
        s.vault
            .try_set_heirs(&list, &s.set_heirs_sig(&s.owner, &list)),
        closed
    );
    let blob = Bytes::from_slice(e, b"late");
    assert_eq!(
        s.vault.try_set_letter(&0, &blob, &s.letter_sig(0, &blob)),
        closed
    );
    let sig = s.sign(&s.owner, Symbol::new(e, "clear_letter"), s.idx(0));
    assert_eq!(s.vault.try_clear_letter(&0, &sig), closed);
    let sig = s.sign(&s.owner, symbol_short!("cancel"), vec![e]);
    assert_eq!(s.vault.try_cancel_claim(&sig), closed);
    let new_key = TestKey::new(8);
    let d = s.vault.digest(
        &symbol_short!("rotate"),
        &vec![e, hash_key(e, &new_key.pk(e)).into_val(e)],
    );
    assert_eq!(
        s.vault
            .try_rotate_owner(&new_key.pk(e), &s.owner.sign(e, &d), &new_key.sign(e, &d)),
        closed
    );
    let sig = s.sign(&s.heirs[0], symbol_short!("claim"), s.idx(0));
    assert_eq!(s.vault.try_open_claim(&0, &sig), closed);
    assert_eq!(s.try_finish(0), Err(ce(Error::VaultClosed)));
    e.mock_all_auths();
    let user = Address::generate(e);
    StellarAssetClient::new(e, &s.xlm).mint(&user, &5);
    assert_eq!(
        s.vault.try_deposit(&user, &vec![e, (s.xlm.clone(), 5i128)]),
        closed
    );
}

#[test]
fn distribute_splits_funds_that_arrive_after_closing() {
    let s = setup_with(&[5_000, 5_000]);
    s.fund(&s.xlm, 10);
    s.open_claim(0);
    s.advance(DEMO);
    let only_xlm = vec![&s.env, s.xlm.clone()];
    s.vault.finish_claim(&0, &only_xlm, &s.finish_sig(0));
    s.fund(&s.usdc, 9);
    s.fund(&s.xlm, 4);
    s.vault.distribute(&s.usdc);
    s.vault.distribute(&s.xlm);
    assert_eq!(s.balance(&s.usdc, &s.payouts[0]), 4);
    assert_eq!(s.balance(&s.usdc, &s.payouts[1]), 5);
    assert_eq!(s.balance(&s.xlm, &s.payouts[0]), 7);
    assert_eq!(s.balance(&s.xlm, &s.payouts[1]), 7);
    s.vault.distribute(&s.xlm);
}

#[test]
fn distribute_requires_closed_vault() {
    let s = setup_with(&[5_000, 5_000]);
    s.fund(&s.xlm, 10);
    assert_eq!(
        s.vault.try_distribute(&s.xlm),
        Err(Ok(ce(Error::VaultOpen)))
    );
}

#[test]
fn cancel_claim_stops_the_heir() {
    let s = setup();
    s.open_claim(0);
    s.advance(DEMO - 5);
    let sig = s.sign(&s.owner, symbol_short!("cancel"), vec![&s.env]);
    s.vault.cancel_claim(&sig);
    assert_eq!(s.vault.state().claim_opened_at, None);
    assert_eq!(s.vault.state().claim_opened_by, None);
    s.advance(10);
    assert_eq!(s.try_finish(0), Err(ce(Error::NoClaim)));
}

#[test]
fn cancel_claim_without_claim_fails() {
    let s = setup();
    let sig = s.sign(&s.owner, symbol_short!("cancel"), vec![&s.env]);
    assert_eq!(s.vault.try_cancel_claim(&sig), Err(Ok(ce(Error::NoClaim))));
}

#[test]
fn cancel_claim_rejects_heir_signature() {
    let s = setup();
    s.open_claim(0);
    let sig = s.sign(s.heir(), symbol_short!("cancel"), vec![&s.env]);
    assert!(s.vault.try_cancel_claim(&sig).is_err());
}

#[test]
fn check_in_also_cancels_open_claim() {
    let s = setup();
    s.open_claim(0);
    s.advance(DEMO - 1);
    s.check_in();
    s.advance(DEMO - 1);
    assert_eq!(s.vault.state().claim_opened_at, None);
    assert_eq!(s.try_finish(0), Err(ce(Error::NoClaim)));
}

#[test]
fn owner_can_still_cancel_after_timer_until_heir_finishes() {
    let s = setup();
    s.open_claim(0);
    s.advance(DEMO + 30);
    assert!(s.vault.state().claimable);
    s.check_in();
    assert!(!s.vault.state().claimable);
}

// ---- payload format ----------------------------------------------------------

#[test]
fn digest_view_matches_library_function() {
    let s = setup();
    let e = &s.env;
    let args = vec![e, 42u64.into_val(e)];
    let expected = signing_digest(e, &s.vault.address, 1, &symbol_short!("set_per"), &args);
    assert_eq!(s.vault.digest(&symbol_short!("set_per"), &args), expected);
}

fn from_hex(hex: &str) -> [u8; 32] {
    let mut out = [0u8; 32];
    for (i, b) in out.iter_mut().enumerate() {
        *b = u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).unwrap();
    }
    out
}

const VECTOR_VAULT: &str = "CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN";

// The vectors below are produced by `scripts/vectors.mjs` (the JS client) so
// clients and contract cannot drift apart.

#[test]
fn digest_matches_js_client_vector() {
    let e = Env::default();
    let vault = Address::from_str(&e, VECTOR_VAULT);
    let d = signing_digest(
        &e,
        &vault,
        5,
        &symbol_short!("set_per"),
        &vec![&e, 600u64.into_val(&e)],
    );
    assert_eq!(
        d.to_array(),
        from_hex("86f59da0339a9825c868e1d3a161e13c4ec0a58b0ccff665373309883503a0dd")
    );
}

fn vector_heirs(e: &Env) -> Vec<Heir> {
    vec![
        e,
        Heir {
            pk: BytesN::from_array(e, &[1u8; 1952]),
            payout: Address::from_str(
                e,
                "GAQPWZJ7LRCLDGEWRKXFOFPPDT3G3QN2O2RE76C4BMD2KVV3HKGBACUN",
            ),
            bps: 6_000,
            kem_pk: Some(BytesN::from_array(e, &[2u8; 1184])),
        },
        Heir {
            pk: BytesN::from_array(e, &[3u8; 1952]),
            payout: Address::from_str(
                e,
                "GBQBCJLFXTGAFJD5HK7F2J43NCKM6FSZGLVPVQB6UGJH3ERASUUIZW7R",
            ),
            bps: 4_000,
            kem_pk: None,
        },
    ]
}

#[test]
fn set_heirs_digest_matches_js_client_vector() {
    let e = Env::default();
    let vault = Address::from_str(&e, VECTOR_VAULT);
    let args = vec![&e, heirs_commitment(&e, &vector_heirs(&e)).into_val(&e)];
    let d = signing_digest(&e, &vault, 7, &symbol_short!("set_heirs"), &args);
    assert_eq!(d.to_array(), from_hex(SET_HEIRS_VECTOR));
}

#[test]
fn set_letter_digest_matches_js_client_vector() {
    let e = Env::default();
    let vault = Address::from_str(&e, VECTOR_VAULT);
    let blob = Bytes::from_slice(&e, &[0x2a; 2048]);
    let hash = e.crypto().sha256(&blob).to_bytes();
    let args = vec![&e, 1u32.into_val(&e), hash.into_val(&e)];
    let d = signing_digest(&e, &vault, 8, &Symbol::new(&e, "set_letter"), &args);
    assert_eq!(d.to_array(), from_hex(SET_LETTER_VECTOR));
}

const SET_HEIRS_VECTOR: &str = "ff4bce82cdf8c9a1a68c9f13f0166563e7bd3b2a20e3ad38f23247b9bebb81ce";
const SET_LETTER_VECTOR: &str = "b5cc6f2f5ab80f5f7a5b4ba2db77aed7b010d26d658bc4ffdd6461b7fb9a6c85";

// ---- refresh: anyone can keep an abandoned vault's storage alive -----------

fn instance_ttl(env: &Env, vault: &Address) -> u32 {
    use soroban_sdk::testutils::storage::Instance as _;
    env.as_contract(vault, || env.storage().instance().get_ttl())
}

#[test]
fn refresh_extends_ttl_without_owner_or_heir_key() {
    let s = setup();
    let vault = s.vault.address.clone();
    use soroban_sdk::testutils::storage::Persistent as _;
    let blob = Bytes::from_slice(&s.env, &[42; 64]);
    s.set_letter(0, &blob);
    s.open_claim(0);
    let before = s.vault.state();
    let full = instance_ttl(&s.env, &vault);
    s.env.ledger().with_mut(|l| l.sequence_number += full - 100);
    assert_eq!(instance_ttl(&s.env, &vault), 100);
    s.vault.refresh();
    assert_eq!(instance_ttl(&s.env, &vault), full);
    s.env.as_contract(&vault, || {
        let store = s.env.storage().persistent();
        assert_eq!(store.get_ttl(&Key::Heirs), full);
        assert_eq!(store.get_ttl(&Key::Letter(0)), full);
    });
    assert_eq!(s.vault.state(), before);
    assert_eq!(s.vault.letter(&0), Some(blob));
}

#[test]
fn refresh_keeps_ttl_fed_over_a_long_silence() {
    let s = setup();
    let vault = s.vault.address.clone();
    s.check_in();
    let full = instance_ttl(&s.env, &vault);
    // Simulate years of silence: refresh every ~5 months (150 days of ledgers).
    for _ in 0..10 {
        s.env.ledger().with_mut(|l| {
            l.sequence_number += 2_592_000;
            l.timestamp += 150 * 86_400;
        });
        s.vault.refresh();
        assert!(instance_ttl(&s.env, &vault) > full - 120_960);
    }
    // The heir can still open a claim after years of owner silence.
    s.open_claim(0);
}

#[test]
fn refresh_works_on_a_closed_vault() {
    let s = setup_with(&[5_000, 5_000]);
    s.fund(&s.xlm, 1_000);
    s.inherit();
    let closed = s.vault.state();
    assert!(closed.closed);
    let full = instance_ttl(&s.env, &s.vault.address);
    s.env.ledger().with_mut(|l| l.sequence_number += 1_000);
    s.vault.refresh();
    assert_eq!(instance_ttl(&s.env, &s.vault.address), full);
    assert_eq!(s.vault.state(), closed);
    s.vault.distribute(&s.xlm);
}
