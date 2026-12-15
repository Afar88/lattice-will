#![no_std]
//! Lattice Will vault: funds controlled by an ML-DSA-65 (post-quantum) owner
//! key, with an heir who can take over after a silence timer runs out.
//!
//! Every owner or heir action carries an ML-DSA-65 signature over
//! `sha256(xdr(("lw_v1", vault, nonce, action, args)))` with context
//! `lattice-will/v1`, verified on-chain via the CAP-87 host function. The
//! transaction itself is still paid for by any ordinary Ed25519 account.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    symbol_short, token, vec, xdr::ToXdr, Address, Bytes, BytesN, Env, IntoVal, Symbol, Val, Vec,
};

pub const PK_LEN: u32 = 1952;
pub const SIG_LEN: u32 = 3309;
pub type PublicKey = BytesN<1952>;
pub type Signature = BytesN<3309>;

pub const DAY: u64 = 86_400;
pub const MIN_PERIOD: u64 = 30 * DAY;
pub const MAX_PERIOD: u64 = 730 * DAY;
pub const DEFAULT_PERIOD: u64 = 180 * DAY;
pub const DEMO_MIN_PERIOD: u64 = 120;
pub const DOMAIN: Symbol = symbol_short!("lw_v1");
pub const CONTEXT: &[u8] = b"lattice-will/v1";

const TTL_THRESHOLD: u32 = 120_960; // ~7 days of ledgers
const TTL_EXTEND_TO: u32 = 3_110_400; // ~180 days of ledgers

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    BadPeriod = 1,
    NoHeir = 2,
    ClaimAlreadyOpen = 3,
    NoClaim = 4,
    TimerRunning = 5,
    BadAmount = 6,
    SameKey = 7,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Owner,
    Heir,
    Period,
    LastCheckIn,
    Nonce,
    ClaimOpenedAt,
    Demo,
}

/// Snapshot of the vault for UIs. Keys are reported as sha256 hashes.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultState {
    pub owner_key_hash: BytesN<32>,
    pub heir_key_hash: Option<BytesN<32>>,
    pub period: u64,
    pub last_check_in: u64,
    pub deadline: u64,
    pub claim_opened_at: Option<u64>,
    pub claimable: bool,
    pub nonce: u64,
    pub demo: bool,
}

#[contractevent(data_format = "single-value")]
pub struct CheckedIn {
    pub deadline: u64,
}

#[contractevent]
pub struct Deposited {
    #[topic]
    pub token: Address,
    pub from: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Spent {
    #[topic]
    pub token: Address,
    pub to: Address,
    pub amount: i128,
}

#[contractevent(data_format = "single-value")]
pub struct HeirSet {
    pub heir_key_hash: Option<BytesN<32>>,
}

#[contractevent(data_format = "single-value")]
pub struct PeriodSet {
    pub period: u64,
}

#[contractevent(data_format = "single-value")]
pub struct OwnerRotated {
    pub owner_key_hash: BytesN<32>,
}

#[contractevent(data_format = "single-value")]
pub struct ClaimOpened {
    pub claimable_at: u64,
}

#[contractevent(data_format = "single-value")]
pub struct ClaimCancelled {
    pub at: u64,
}

#[contractevent(data_format = "single-value")]
pub struct ClaimFinished {
    pub new_owner_key_hash: BytesN<32>,
}

#[contract]
pub struct Vault;

fn hash_key(env: &Env, pk: &PublicKey) -> BytesN<32> {
    env.crypto().sha256(&Bytes::from(pk.clone())).to_bytes()
}

fn opt_hash(env: &Env, pk: &Option<PublicKey>) -> Option<BytesN<32>> {
    pk.as_ref().map(|k| hash_key(env, k))
}

fn check_period(env: &Env, period: u64, demo: bool) {
    let min = if demo { DEMO_MIN_PERIOD } else { MIN_PERIOD };
    if period < min || period > MAX_PERIOD {
        panic_with_error!(env, Error::BadPeriod);
    }
}

fn bump(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn get<V: soroban_sdk::TryFromVal<Env, Val>>(env: &Env, k: &Key) -> V {
    env.storage().instance().get(k).unwrap()
}

fn set<V: IntoVal<Env, Val>>(env: &Env, k: &Key, v: &V) {
    env.storage().instance().set(k, v);
}

/// The 32-byte digest an owner or heir signs for `action(args)` at `nonce`.
pub fn signing_digest(
    env: &Env,
    vault: &Address,
    nonce: u64,
    action: &Symbol,
    args: &Vec<Val>,
) -> BytesN<32> {
    let preimage = (DOMAIN, vault.clone(), nonce, action.clone(), args.clone()).to_xdr(env);
    env.crypto().sha256(&preimage).to_bytes()
}

fn verify(env: &Env, pk: &PublicKey, digest: &BytesN<32>, sig: &Signature) {
    env.crypto().ml_dsa_65_verify(
        pk,
        &Bytes::from(digest.clone()),
        sig,
        &Bytes::from_slice(env, CONTEXT),
    );
}

/// Verifies `sig` from `pk` over the next-nonce digest, then consumes the nonce.
fn authorize(
    env: &Env,
    pk: &PublicKey,
    action: Symbol,
    args: Vec<Val>,
    sig: &Signature,
) -> BytesN<32> {
    let nonce: u64 = get(env, &Key::Nonce);
    let digest = signing_digest(env, &env.current_contract_address(), nonce, &action, &args);
    verify(env, pk, &digest, sig);
    set(env, &Key::Nonce, &(nonce + 1));
    bump(env);
    digest
}

fn owner_pk(env: &Env) -> PublicKey {
    get(env, &Key::Owner)
}

fn heir_pk(env: &Env) -> Option<PublicKey> {
    get(env, &Key::Heir)
}

/// Any owner-signed action proves the owner is alive: reset the timer and
/// drop any open claim.
fn owner_alive(env: &Env) -> u64 {
    let now = env.ledger().timestamp();
    set(env, &Key::LastCheckIn, &now);
    if env.storage().instance().has(&Key::ClaimOpenedAt) {
        env.storage().instance().remove(&Key::ClaimOpenedAt);
        ClaimCancelled { at: now }.publish(env);
    }
    let period: u64 = get(env, &Key::Period);
    now + period
}

fn owner_action(env: &Env, action: Symbol, args: Vec<Val>, sig: &Signature) {
    authorize(env, &owner_pk(env), action, args, sig);
    let deadline = owner_alive(env);
    CheckedIn { deadline }.publish(env);
}

#[contractimpl]
impl Vault {
    /// Creates the vault. `owner_sig` proves possession of `owner_pk` by
    /// signing `init(owner_key_hash, heir_key_hash, period, demo)` at nonce 0.
    pub fn __constructor(
        env: Env,
        owner_pk: PublicKey,
        heir_pk: Option<PublicKey>,
        period: u64,
        demo: bool,
        owner_sig: Signature,
    ) {
        check_period(&env, period, demo);
        set(&env, &Key::Nonce, &0u64);
        let args = vec![
            &env,
            hash_key(&env, &owner_pk).into_val(&env),
            opt_hash(&env, &heir_pk).into_val(&env),
            period.into_val(&env),
            demo.into_val(&env),
        ];
        authorize(&env, &owner_pk, symbol_short!("init"), args, &owner_sig);
        set(&env, &Key::Owner, &owner_pk);
        set(&env, &Key::Heir, &heir_pk);
        set(&env, &Key::Period, &period);
        set(&env, &Key::Demo, &demo);
        set(&env, &Key::LastCheckIn, &env.ledger().timestamp());
    }

    /// Owner proves they are alive; resets the silence timer.
    pub fn check_in(env: Env, sig: Signature) {
        owner_action(&env, symbol_short!("check_in"), vec![&env], &sig);
    }

    /// Owner sends `amount` of `token` from the vault to `to`.
    pub fn spend(env: Env, token: Address, to: Address, amount: i128, sig: Signature) {
        if amount <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        let args = vec![
            &env,
            token.into_val(&env),
            to.into_val(&env),
            amount.into_val(&env),
        ];
        owner_action(&env, symbol_short!("spend"), args, &sig);
        token::TokenClient::new(&env, &token).transfer(
            &env.current_contract_address(),
            &to,
            &amount,
        );
        Spent { token, to, amount }.publish(&env);
    }

    /// Anyone moves their own funds into the vault in one call (needs `from`'s auth).
    pub fn deposit(env: Env, from: Address, assets: Vec<(Address, i128)>) {
        from.require_auth();
        let me = env.current_contract_address();
        for (token, amount) in assets.iter() {
            if amount <= 0 {
                panic_with_error!(&env, Error::BadAmount);
            }
            token::TokenClient::new(&env, &token).transfer(&from, &me, &amount);
            Deposited {
                token,
                from: from.clone(),
                amount,
            }
            .publish(&env);
        }
        bump(&env);
    }

    /// Owner sets or removes (`None`) the heir key.
    pub fn set_heir(env: Env, heir_pk: Option<PublicKey>, sig: Signature) {
        let heir_key_hash = opt_hash(&env, &heir_pk);
        let args = vec![&env, heir_key_hash.into_val(&env)];
        owner_action(&env, symbol_short!("set_heir"), args, &sig);
        set(&env, &Key::Heir, &heir_pk);
        HeirSet { heir_key_hash }.publish(&env);
    }

    /// Owner changes the silence period (30 days to 2 years; demo vaults from 2 minutes).
    pub fn set_period(env: Env, period: u64, sig: Signature) {
        check_period(&env, period, get(&env, &Key::Demo));
        owner_action(
            &env,
            symbol_short!("set_per"),
            vec![&env, period.into_val(&env)],
            &sig,
        );
        set(&env, &Key::Period, &period);
        let deadline = env.ledger().timestamp() + period;
        CheckedIn { deadline }.publish(&env);
        PeriodSet { period }.publish(&env);
    }

    /// Owner rotates to `new_pk`. Both the old and new key sign the same
    /// digest, so a typo in the new key cannot lock the vault.
    pub fn rotate_owner(env: Env, new_pk: PublicKey, sig: Signature, new_sig: Signature) {
        let owner_key_hash = hash_key(&env, &new_pk);
        if owner_key_hash == hash_key(&env, &owner_pk(&env)) {
            panic_with_error!(&env, Error::SameKey);
        }
        let args = vec![&env, owner_key_hash.clone().into_val(&env)];
        let digest = authorize(&env, &owner_pk(&env), symbol_short!("rotate"), args, &sig);
        verify(&env, &new_pk, &digest, &new_sig);
        let deadline = owner_alive(&env);
        CheckedIn { deadline }.publish(&env);
        set(&env, &Key::Owner, &new_pk);
        OwnerRotated { owner_key_hash }.publish(&env);
    }

    /// Owner cancels an open heir claim (and checks in).
    pub fn cancel_claim(env: Env, sig: Signature) {
        if !env.storage().instance().has(&Key::ClaimOpenedAt) {
            panic_with_error!(&env, Error::NoClaim);
        }
        owner_action(&env, symbol_short!("cancel"), vec![&env], &sig);
    }

    /// Heir opens a claim. It can be finished once the silence timer runs
    /// out; any owner action before then cancels it.
    pub fn open_claim(env: Env, heir_sig: Signature) {
        let heir = heir_pk(&env).unwrap_or_else(|| panic_with_error!(&env, Error::NoHeir));
        if env.storage().instance().has(&Key::ClaimOpenedAt) {
            panic_with_error!(&env, Error::ClaimAlreadyOpen);
        }
        authorize(&env, &heir, symbol_short!("claim"), vec![&env], &heir_sig);
        set(&env, &Key::ClaimOpenedAt, &env.ledger().timestamp());
        ClaimOpened {
            claimable_at: Self::deadline(&env),
        }
        .publish(&env);
    }

    /// Heir finishes an open claim after the timer has run out: the heir key
    /// becomes the owner key and the heir slot is cleared.
    pub fn finish_claim(env: Env, heir_sig: Signature) {
        let heir = heir_pk(&env).unwrap_or_else(|| panic_with_error!(&env, Error::NoHeir));
        if !env.storage().instance().has(&Key::ClaimOpenedAt) {
            panic_with_error!(&env, Error::NoClaim);
        }
        if env.ledger().timestamp() < Self::deadline(&env) {
            panic_with_error!(&env, Error::TimerRunning);
        }
        authorize(&env, &heir, symbol_short!("finish"), vec![&env], &heir_sig);
        let new_owner_key_hash = hash_key(&env, &heir);
        set(&env, &Key::Owner, &heir);
        set(&env, &Key::Heir, &None::<PublicKey>);
        env.storage().instance().remove(&Key::ClaimOpenedAt);
        set(&env, &Key::LastCheckIn, &env.ledger().timestamp());
        ClaimFinished { new_owner_key_hash }.publish(&env);
    }

    pub fn state(env: Env) -> VaultState {
        let claim_opened_at: Option<u64> = env.storage().instance().get(&Key::ClaimOpenedAt);
        let deadline = Self::deadline(&env);
        VaultState {
            owner_key_hash: hash_key(&env, &owner_pk(&env)),
            heir_key_hash: opt_hash(&env, &heir_pk(&env)),
            period: get(&env, &Key::Period),
            last_check_in: get(&env, &Key::LastCheckIn),
            deadline,
            claimable: claim_opened_at.is_some() && env.ledger().timestamp() >= deadline,
            claim_opened_at,
            nonce: get(&env, &Key::Nonce),
            demo: get(&env, &Key::Demo),
        }
    }

    pub fn owner_pk(env: Env) -> PublicKey {
        owner_pk(&env)
    }

    pub fn heir_pk(env: Env) -> Option<PublicKey> {
        heir_pk(&env)
    }

    /// The digest to sign for `action(args)` at the current nonce.
    pub fn digest(env: Env, action: Symbol, args: Vec<Val>) -> BytesN<32> {
        let nonce: u64 = get(&env, &Key::Nonce);
        signing_digest(&env, &env.current_contract_address(), nonce, &action, &args)
    }
}

impl Vault {
    fn deadline(env: &Env) -> u64 {
        let last: u64 = get(env, &Key::LastCheckIn);
        let period: u64 = get(env, &Key::Period);
        last + period
    }
}

#[cfg(test)]
mod test;
