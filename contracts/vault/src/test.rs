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

struct Setup<'a> {
    env: Env,
    owner: TestKey,
    heir: TestKey,
    vault: VaultClient<'a>,
    xlm: Address,
    usdc: Address,
}

const DEMO: u64 = 120;

fn init_args(
    env: &Env,
    owner: &PublicKey,
    heir: &Option<PublicKey>,
    period: u64,
    demo: bool,
) -> Vec<Val> {
    vec![
        env,
        hash_key(env, owner).into_val(env),
        opt_hash(env, heir).into_val(env),
        period.into_val(env),
        demo.into_val(env),
    ]
}

fn deploy<'a>(
    env: &Env,
    owner: &TestKey,
    heir: Option<&TestKey>,
    period: u64,
    demo: bool,
) -> VaultClient<'a> {
    let addr = Address::generate(env);
    let owner_pk = owner.pk(env);
    let heir_pk = heir.map(|h| h.pk(env));
    let digest = signing_digest(
        env,
        &addr,
        0,
        &symbol_short!("init"),
        &init_args(env, &owner_pk, &heir_pk, period, demo),
    );
    let sig = owner.sign(env, &digest);
    env.register_at(&addr, Vault, (owner_pk, heir_pk, period, demo, sig));
    VaultClient::new(env, &addr)
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().set_timestamp(1_000_000);
    let owner = TestKey::new(1);
    let heir = TestKey::new(2);
    let vault = deploy(&env, &owner, Some(&heir), DEMO, true);
    let admin = Address::generate(&env);
    let xlm = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let usdc = env.register_stellar_asset_contract_v2(admin).address();
    Setup {
        env,
        owner,
        heir,
        vault,
        xlm,
        usdc,
    }
}

impl<'a> Setup<'a> {
    fn sign(&self, key: &TestKey, action: Symbol, args: Vec<Val>) -> Signature {
        key.sign(&self.env, &self.vault.digest(&action, &args))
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
    fn spend_sig(&self, key: &TestKey, token: &Address, to: &Address, amount: i128) -> Signature {
        let e = &self.env;
        self.sign(
            key,
            symbol_short!("spend"),
            vec![e, token.into_val(e), to.into_val(e), amount.into_val(e)],
        )
    }
    fn open_claim(&self) {
        let sig = self.sign(&self.heir, symbol_short!("claim"), vec![&self.env]);
        self.vault.open_claim(&sig);
    }
    fn finish_sig(&self) -> Signature {
        self.sign(&self.heir, symbol_short!("finish"), vec![&self.env])
    }
    fn advance(&self, secs: u64) {
        let t = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(t + secs);
    }
}

#[test]
fn constructor_stores_state() {
    let s = setup();
    let st = s.vault.state();
    assert_eq!(st.owner_key_hash, hash_key(&s.env, &s.owner.pk(&s.env)));
    assert_eq!(st.heir_key_hash, Some(hash_key(&s.env, &s.heir.pk(&s.env))));
    assert_eq!(st.period, DEMO);
    assert_eq!(st.last_check_in, 1_000_000);
    assert_eq!(st.deadline, 1_000_000 + DEMO);
    assert_eq!(st.nonce, 1);
    assert!(st.demo);
    assert!(!st.claimable);
    assert_eq!(st.claim_opened_at, None);
    assert_eq!(s.vault.owner_pk(), s.owner.pk(&s.env));
    assert_eq!(s.vault.heir_pk(), Some(s.heir.pk(&s.env)));
}

#[test]
fn constructor_without_heir_and_default_period() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let v = deploy(&env, &TestKey::new(9), None, DEFAULT_PERIOD, false);
    assert_eq!(v.heir_pk(), None);
    assert_eq!(v.state().period, DEFAULT_PERIOD);
    assert!(!v.state().demo);
}

#[test]
fn constructor_period_bounds() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let k = TestKey::new(3);
    deploy(&env, &k, None, MIN_PERIOD, false);
    deploy(&env, &k, None, MAX_PERIOD, false);
    deploy(&env, &k, None, DEMO_MIN_PERIOD, true);
    deploy(&env, &k, None, MAX_PERIOD, true);
    for (period, demo) in [
        (MIN_PERIOD - 1, false),
        (DEMO_MIN_PERIOD, false),
        (MAX_PERIOD + 1, false),
        (DEMO_MIN_PERIOD - 1, true),
        (MAX_PERIOD + 1, true),
    ] {
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            deploy(&env, &k, None, period, demo)
        }));
        assert!(r.is_err(), "period {period} demo {demo} should be rejected");
    }
}

#[test]
fn constructor_rejects_signature_from_other_key() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let addr = Address::generate(&env);
    let owner_pk = TestKey::new(1).pk(&env);
    let digest = signing_digest(
        &env,
        &addr,
        0,
        &symbol_short!("init"),
        &init_args(&env, &owner_pk, &None, DEMO, true),
    );
    let sig = TestKey::new(7).sign(&env, &digest);
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register_at(
            &addr,
            Vault,
            (owner_pk.clone(), None::<PublicKey>, DEMO, true, sig.clone()),
        );
    }));
    assert!(r.is_err());
}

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
    let sig = s.sign(&s.heir, symbol_short!("check_in"), vec![&s.env]);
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
    let other = deploy(&s.env, &s.owner, None, DEMO, true);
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
    let t = TokenClient::new(&s.env, &s.xlm);
    assert_eq!(t.balance(&to), 400);
    assert_eq!(t.balance(&s.vault.address), 600);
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
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::BadAmount as u32
        )))
    );
}

#[test]
fn spend_rejects_heir_key() {
    let s = setup();
    s.fund(&s.xlm, 1_000);
    let to = Address::generate(&s.env);
    let sig = s.spend_sig(&s.heir, &s.xlm, &to, 10);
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
    assert_eq!(
        TokenClient::new(&s.env, &s.xlm).balance(&s.vault.address),
        500
    );
    assert_eq!(
        TokenClient::new(&s.env, &s.usdc).balance(&s.vault.address),
        70
    );
    assert_eq!(TokenClient::new(&s.env, &s.xlm).balance(&user), 0);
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
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::BadAmount as u32
        )))
    );
}

#[test]
fn set_heir_replaces_and_removes() {
    let s = setup();
    let e = &s.env;
    let new_heir = TestKey::new(5).pk(e);
    let sig = s.sign(
        &s.owner,
        symbol_short!("set_heir"),
        vec![e, Some(hash_key(e, &new_heir)).into_val(e)],
    );
    s.vault.set_heir(&Some(new_heir.clone()), &sig);
    assert_eq!(s.vault.heir_pk(), Some(new_heir));
    let sig = s.sign(
        &s.owner,
        symbol_short!("set_heir"),
        vec![e, None::<BytesN<32>>.into_val(e)],
    );
    s.vault.set_heir(&None, &sig);
    assert_eq!(s.vault.heir_pk(), None);
    assert_eq!(s.vault.state().heir_key_hash, None);
}

#[test]
fn set_heir_rejects_heir_signing_for_itself() {
    let s = setup();
    let e = &s.env;
    let evil = TestKey::new(6).pk(e);
    let sig = s.sign(
        &s.heir,
        symbol_short!("set_heir"),
        vec![e, Some(hash_key(e, &evil)).into_val(e)],
    );
    assert!(s.vault.try_set_heir(&Some(evil), &sig).is_err());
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
            Err(Ok(soroban_sdk::Error::from_contract_error(
                Error::BadPeriod as u32
            )))
        );
    }
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let owner = TestKey::new(4);
    let v = deploy(&env, &owner, None, MIN_PERIOD, false);
    let p = 120u64;
    let sig = owner.sign(
        &env,
        &v.digest(&symbol_short!("set_per"), &vec![&env, p.into_val(&env)]),
    );
    assert_eq!(
        v.try_set_period(&p, &sig),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::BadPeriod as u32
        )))
    );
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
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::SameKey as u32
        )))
    );
}

#[test]
fn open_claim_records_claim() {
    let s = setup();
    s.advance(10);
    s.open_claim();
    let st = s.vault.state();
    assert_eq!(st.claim_opened_at, Some(1_000_010));
    assert!(!st.claimable);
    s.advance(DEMO);
    assert!(s.vault.state().claimable);
}

#[test]
fn open_claim_requires_heir_signature() {
    let s = setup();
    let sig = s.sign(&s.owner, symbol_short!("claim"), vec![&s.env]);
    assert!(s.vault.try_open_claim(&sig).is_err());
}

#[test]
fn open_claim_rejects_second_claim() {
    let s = setup();
    s.open_claim();
    let sig = s.sign(&s.heir, symbol_short!("claim"), vec![&s.env]);
    assert_eq!(
        s.vault.try_open_claim(&sig),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::ClaimAlreadyOpen as u32
        )))
    );
}

#[test]
fn open_claim_without_heir_fails() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let v = deploy(&env, &TestKey::new(1), None, DEMO, true);
    let sig = TestKey::new(2).sign(&env, &v.digest(&symbol_short!("claim"), &vec![&env]));
    assert_eq!(
        v.try_open_claim(&sig),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NoHeir as u32
        )))
    );
}

#[test]
fn finish_claim_blocked_while_timer_runs() {
    let s = setup();
    s.open_claim();
    s.advance(DEMO - 1);
    assert_eq!(
        s.vault.try_finish_claim(&s.finish_sig()),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::TimerRunning as u32
        )))
    );
}

#[test]
fn finish_claim_needs_open_claim() {
    let s = setup();
    s.advance(DEMO * 10);
    assert_eq!(
        s.vault.try_finish_claim(&s.finish_sig()),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NoClaim as u32
        )))
    );
}

#[test]
fn finish_claim_without_heir_fails() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let v = deploy(&env, &TestKey::new(1), None, DEMO, true);
    let sig = TestKey::new(2).sign(&env, &v.digest(&symbol_short!("finish"), &vec![&env]));
    assert_eq!(
        v.try_finish_claim(&sig),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NoHeir as u32
        )))
    );
}

#[test]
fn finish_claim_hands_vault_to_heir() {
    let s = setup();
    s.fund(&s.usdc, 50);
    s.open_claim();
    s.advance(DEMO);
    s.vault.finish_claim(&s.finish_sig());
    let e = &s.env;
    assert_eq!(s.vault.owner_pk(), s.heir.pk(e));
    assert_eq!(s.vault.heir_pk(), None);
    let st = s.vault.state();
    assert_eq!(st.claim_opened_at, None);
    assert_eq!(st.last_check_in, e.ledger().timestamp());
    let to = Address::generate(e);
    let sig = s.spend_sig(&s.heir, &s.usdc, &to, 50);
    s.vault.spend(&s.usdc, &to, &50, &sig);
    assert_eq!(TokenClient::new(e, &s.usdc).balance(&to), 50);
    let old = s.spend_sig(&s.owner, &s.usdc, &to, 1);
    assert!(s.vault.try_spend(&s.usdc, &to, &1, &old).is_err());
}

#[test]
fn finish_claim_rejects_owner_signature() {
    let s = setup();
    s.open_claim();
    s.advance(DEMO);
    let sig = s.sign(&s.owner, symbol_short!("finish"), vec![&s.env]);
    assert!(s.vault.try_finish_claim(&sig).is_err());
}

#[test]
fn cancel_claim_stops_the_heir() {
    let s = setup();
    s.open_claim();
    s.advance(DEMO - 5);
    let sig = s.sign(&s.owner, symbol_short!("cancel"), vec![&s.env]);
    s.vault.cancel_claim(&sig);
    assert_eq!(s.vault.state().claim_opened_at, None);
    s.advance(10);
    assert_eq!(
        s.vault.try_finish_claim(&s.finish_sig()),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NoClaim as u32
        )))
    );
}

#[test]
fn cancel_claim_without_claim_fails() {
    let s = setup();
    let sig = s.sign(&s.owner, symbol_short!("cancel"), vec![&s.env]);
    assert_eq!(
        s.vault.try_cancel_claim(&sig),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NoClaim as u32
        )))
    );
}

#[test]
fn cancel_claim_rejects_heir_signature() {
    let s = setup();
    s.open_claim();
    let sig = s.sign(&s.heir, symbol_short!("cancel"), vec![&s.env]);
    assert!(s.vault.try_cancel_claim(&sig).is_err());
}

#[test]
fn check_in_also_cancels_open_claim() {
    let s = setup();
    s.open_claim();
    s.advance(DEMO - 1);
    s.check_in();
    s.advance(DEMO - 1);
    assert_eq!(s.vault.state().claim_opened_at, None);
    assert_eq!(
        s.vault.try_finish_claim(&s.finish_sig()),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NoClaim as u32
        )))
    );
}

#[test]
fn owner_can_still_cancel_after_timer_until_heir_finishes() {
    let s = setup();
    s.open_claim();
    s.advance(DEMO + 30);
    assert!(s.vault.state().claimable);
    s.check_in();
    assert!(!s.vault.state().claimable);
}

#[test]
fn digest_view_matches_library_function() {
    let s = setup();
    let e = &s.env;
    let args = vec![e, 42u64.into_val(e)];
    let expected = signing_digest(e, &s.vault.address, 1, &symbol_short!("set_per"), &args);
    assert_eq!(s.vault.digest(&symbol_short!("set_per"), &args), expected);
}

/// Pins the payload format to a vector produced by `scripts/lib/lattice.mjs`
/// so clients and contract cannot drift apart.
#[test]
fn digest_matches_js_client_vector() {
    let e = Env::default();
    let vault = Address::from_str(&e, "CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN");
    let d = signing_digest(&e, &vault, 5, &symbol_short!("set_per"), &vec![&e, 600u64.into_val(&e)]);
    let mut expected = [0u8; 32];
    let hex = "86f59da0339a9825c868e1d3a161e13c4ec0a58b0ccff665373309883503a0dd";
    for (i, b) in expected.iter_mut().enumerate() {
        *b = u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).unwrap();
    }
    assert_eq!(d.to_array(), expected);
}
