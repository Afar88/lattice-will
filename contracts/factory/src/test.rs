extern crate std;

use super::*;
use lattice_vault::{heirs_commitment, signing_digest, VaultClient, DEFAULT_PERIOD};
use ml_dsa::{MlDsa65, SigningKey};
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    vec, Bytes, IntoVal, TryIntoVal, Val,
};

const VAULT_WASM: &[u8] =
    include_bytes!("../../../target/wasm32v1-none/release/lattice_vault.wasm");

/// Deterministic TEST key (never use these seeds for real funds).
struct TestKey(SigningKey<MlDsa65>);

impl TestKey {
    fn new(seed: u8) -> Self {
        TestKey(SigningKey::<MlDsa65>::from_seed(&[seed; 32].into()))
    }
    fn pk(&self, env: &Env) -> PublicKey {
        let enc = self.0.expanded_key().verifying_key().encode();
        Bytes::from_slice(env, enc.as_slice()).try_into().unwrap()
    }
    fn sign(&self, env: &Env, digest: &BytesN<32>) -> Signature {
        let sig = self
            .0
            .expanded_key()
            .sign_deterministic(&digest.to_array(), b"lattice-will/v1")
            .unwrap();
        Bytes::from_slice(env, sig.encode().as_slice())
            .try_into()
            .unwrap()
    }
}

fn kh(env: &Env, pk: &PublicKey) -> BytesN<32> {
    env.crypto().sha256(&Bytes::from(pk.clone())).to_bytes()
}

/// What the owner signs over for `heirs` (computed by the vault crate).
fn commitment(env: &Env, heirs: &Vec<Heir>) -> Val {
    let as_vault: Vec<lattice_vault::Heir> = heirs.to_val().try_into_val(env).unwrap();
    heirs_commitment(env, &as_vault).into_val(env)
}

fn init_sig_for(
    env: &Env,
    owner: &TestKey,
    vault: &Address,
    heirs: &Vec<Heir>,
    period: u64,
    demo: bool,
) -> Signature {
    let args: soroban_sdk::Vec<Val> = vec![
        env,
        kh(env, &owner.pk(env)).into_val(env),
        commitment(env, heirs),
        period.into_val(env),
        demo.into_val(env),
    ];
    owner.sign(
        env,
        &signing_digest(env, vault, 0, &symbol_short!("init"), &args),
    )
}

struct Setup<'a> {
    env: Env,
    factory: FactoryClient<'a>,
    user: Address,
    owner: TestKey,
    heir: TestKey,
    payout: Address,
    xlm: Address,
    usdc: Address,
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let wasm = env.deployer().upload_contract_wasm(VAULT_WASM);
    let factory = FactoryClient::new(&env, &env.register(Factory, (wasm,)));
    let admin = Address::generate(&env);
    let xlm = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let usdc = env.register_stellar_asset_contract_v2(admin).address();
    let user = Address::generate(&env);
    StellarAssetClient::new(&env, &xlm)
        .mock_all_auths()
        .mint(&user, &1_000);
    StellarAssetClient::new(&env, &usdc)
        .mock_all_auths()
        .mint(&user, &300);
    env.set_auths(&[]);
    let payout = Address::generate(&env);
    Setup {
        env,
        factory,
        user,
        owner: TestKey::new(1),
        heir: TestKey::new(2),
        payout,
        xlm,
        usdc,
    }
}

impl<'a> Setup<'a> {
    fn heirs(&self) -> Vec<Heir> {
        let e = &self.env;
        vec![
            e,
            Heir {
                pk: self.heir.pk(e),
                payout: self.payout.clone(),
                bps: 10_000,
                kem_pk: Some(BytesN::from_array(e, &[5u8; 1184])),
            },
        ]
    }
    fn init_sig(&self, vault: &Address, period: u64, demo: bool) -> Signature {
        init_sig_for(&self.env, &self.owner, vault, &self.heirs(), period, demo)
    }
    fn create(&self, assets: Vec<(Address, i128)>) -> Address {
        self.env.mock_all_auths();
        let predicted = self.factory.vault_address(&self.user);
        let sig = self.init_sig(&predicted, 120, true);
        self.factory.create(
            &self.user,
            &self.owner.pk(&self.env),
            &self.heirs(),
            &120,
            &true,
            &sig,
            &assets,
        )
    }
}

#[test]
fn create_deploys_vault_at_predicted_address() {
    let s = setup();
    let predicted = s.factory.vault_address(&s.user);
    let vault = s.create(vec![&s.env]);
    assert_eq!(vault, predicted);
    assert_eq!(s.factory.vault_of(&s.user), Some(vault.clone()));
    let v = VaultClient::new(&s.env, &vault);
    assert_eq!(v.owner_pk(), s.owner.pk(&s.env));
    let heirs = v.heirs();
    assert_eq!(heirs.len(), 1);
    assert_eq!(heirs.get(0).unwrap().pk, s.heir.pk(&s.env));
    assert_eq!(heirs.get(0).unwrap().payout, s.payout);
    assert_eq!(heirs.get(0).unwrap().bps, 10_000);
    assert_eq!(v.state().period, 120);
}

#[test]
fn create_and_move_in_one_call() {
    let s = setup();
    let vault = s.create(vec![
        &s.env,
        (s.xlm.clone(), 900i128),
        (s.usdc.clone(), 300i128),
    ]);
    assert_eq!(TokenClient::new(&s.env, &s.xlm).balance(&vault), 900);
    assert_eq!(TokenClient::new(&s.env, &s.usdc).balance(&vault), 300);
    assert_eq!(TokenClient::new(&s.env, &s.xlm).balance(&s.user), 100);
    assert_eq!(
        TokenClient::new(&s.env, &s.xlm).balance(&s.factory.address),
        0
    );
}

#[test]
fn create_requires_user_auth() {
    let s = setup();
    let predicted = s.factory.vault_address(&s.user);
    let sig = s.init_sig(&predicted, 120, true);
    let r = s.factory.try_create(
        &s.user,
        &s.owner.pk(&s.env),
        &s.heirs(),
        &120,
        &true,
        &sig,
        &vec![&s.env],
    );
    assert!(r.is_err());
}

#[test]
fn create_with_exact_user_auth() {
    let s = setup();
    let e = &s.env;
    let predicted = s.factory.vault_address(&s.user);
    let sig = s.init_sig(&predicted, 120, true);
    let owner_pk = s.owner.pk(e);
    let heir_pk = s.heirs();
    let assets: Vec<(Address, i128)> = vec![e];
    s.factory
        .mock_auths(&[MockAuth {
            address: &s.user,
            invoke: &MockAuthInvoke {
                contract: &s.factory.address,
                fn_name: "create",
                args: (
                    s.user.clone(),
                    owner_pk.clone(),
                    heir_pk.clone(),
                    120u64,
                    true,
                    sig.clone(),
                    assets.clone(),
                )
                    .into_val(e),
                sub_invokes: &[],
            },
        }])
        .create(&s.user, &owner_pk, &heir_pk, &120, &true, &sig, &assets);
    assert_eq!(s.factory.vault_of(&s.user), Some(predicted));
}

#[test]
fn create_rejects_second_vault_for_same_user() {
    let s = setup();
    s.create(vec![&s.env]);
    let predicted = s.factory.vault_address(&s.user);
    let sig = s.init_sig(&predicted, 120, true);
    let r = s.factory.try_create(
        &s.user,
        &s.owner.pk(&s.env),
        &s.heirs(),
        &120,
        &true,
        &sig,
        &vec![&s.env],
    );
    assert_eq!(
        r,
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::VaultExists as u32
        )))
    );
}

#[test]
fn create_rejects_bad_owner_proof() {
    let s = setup();
    s.env.mock_all_auths();
    let wrong_addr = Address::generate(&s.env);
    let sig = s.init_sig(&wrong_addr, 120, true);
    let r = s.factory.try_create(
        &s.user,
        &s.owner.pk(&s.env),
        &s.heirs(),
        &120,
        &true,
        &sig,
        &vec![&s.env],
    );
    assert!(r.is_err());
    assert_eq!(s.factory.vault_of(&s.user), None);
}

#[test]
fn create_rejects_non_positive_amount() {
    let s = setup();
    s.env.mock_all_auths();
    let predicted = s.factory.vault_address(&s.user);
    let sig = s.init_sig(&predicted, 120, true);
    let r = s.factory.try_create(
        &s.user,
        &s.owner.pk(&s.env),
        &s.heirs(),
        &120,
        &true,
        &sig,
        &vec![&s.env, (s.xlm.clone(), -1i128)],
    );
    assert_eq!(
        r,
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::BadAmount as u32
        )))
    );
}

#[test]
fn create_with_default_period_and_no_heir() {
    let s = setup();
    s.env.mock_all_auths();
    let e = &s.env;
    let predicted = s.factory.vault_address(&s.user);
    let none: Vec<Heir> = vec![e];
    let sig = init_sig_for(e, &s.owner, &predicted, &none, DEFAULT_PERIOD, false);
    let vault = s.factory.create(
        &s.user,
        &s.owner.pk(e),
        &none,
        &DEFAULT_PERIOD,
        &false,
        &sig,
        &vec![e],
    );
    let st = VaultClient::new(e, &vault).state();
    assert_eq!(st.period, DEFAULT_PERIOD);
    assert_eq!(st.heir_count, 0);
}

#[test]
fn create_with_three_heirs() {
    let s = setup();
    s.env.mock_all_auths();
    let e = &s.env;
    let predicted = s.factory.vault_address(&s.user);
    let mut heirs = vec![e];
    for (i, bps) in [3_000u32, 3_000, 4_000].into_iter().enumerate() {
        heirs.push_back(Heir {
            pk: TestKey::new(10 + i as u8).pk(e),
            payout: Address::generate(e),
            bps,
            kem_pk: None,
        });
    }
    let sig = init_sig_for(e, &s.owner, &predicted, &heirs, 120, true);
    let vault = s
        .factory
        .create(&s.user, &s.owner.pk(e), &heirs, &120, &true, &sig, &vec![e]);
    assert_eq!(VaultClient::new(e, &vault).state().heir_count, 3);
}

#[test]
fn create_rejects_bad_share_sum() {
    let s = setup();
    s.env.mock_all_auths();
    let e = &s.env;
    let predicted = s.factory.vault_address(&s.user);
    let mut heirs = s.heirs();
    let mut h = heirs.get(0).unwrap();
    h.bps = 9_000;
    heirs.set(0, h);
    let sig = init_sig_for(e, &s.owner, &predicted, &heirs, 120, true);
    assert!(s
        .factory
        .try_create(&s.user, &s.owner.pk(e), &heirs, &120, &true, &sig, &vec![e])
        .is_err());
    assert_eq!(s.factory.vault_of(&s.user), None);
}

#[test]
fn move_funds_into_existing_vault() {
    let s = setup();
    let vault = s.create(vec![&s.env]);
    let got = s.factory.move_funds(
        &s.user,
        &vec![&s.env, (s.xlm.clone(), 250i128), (s.usdc.clone(), 10i128)],
    );
    assert_eq!(got, vault);
    assert_eq!(TokenClient::new(&s.env, &s.xlm).balance(&vault), 250);
    assert_eq!(TokenClient::new(&s.env, &s.usdc).balance(&vault), 10);
    assert_eq!(
        TokenClient::new(&s.env, &s.xlm).balance(&s.factory.address),
        0
    );
}

#[test]
fn move_funds_requires_user_auth() {
    let s = setup();
    s.create(vec![&s.env]);
    s.env.set_auths(&[]);
    assert!(s
        .factory
        .try_move_funds(&s.user, &vec![&s.env, (s.xlm.clone(), 1i128)])
        .is_err());
}

#[test]
fn move_funds_without_vault_fails() {
    let s = setup();
    s.env.mock_all_auths();
    assert_eq!(
        s.factory
            .try_move_funds(&s.user, &vec![&s.env, (s.xlm.clone(), 1i128)]),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::NoVault as u32
        )))
    );
}

#[test]
fn move_funds_rejects_non_positive_amount() {
    let s = setup();
    s.create(vec![&s.env]);
    assert_eq!(
        s.factory
            .try_move_funds(&s.user, &vec![&s.env, (s.xlm.clone(), 0i128)]),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            Error::BadAmount as u32
        )))
    );
}

#[test]
fn views_report_wasm_and_unknown_user() {
    let s = setup();
    assert_eq!(
        s.factory.vault_wasm(),
        s.env.deployer().upload_contract_wasm(VAULT_WASM)
    );
    assert_eq!(s.factory.vault_of(&Address::generate(&s.env)), None);
    let other = Address::generate(&s.env);
    assert_ne!(
        s.factory.vault_address(&other),
        s.factory.vault_address(&s.user)
    );
}
