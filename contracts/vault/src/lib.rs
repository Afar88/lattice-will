#![no_std]
//! Lattice Will vault: funds controlled by an ML-DSA-65 (post-quantum) owner
//! key, with up to five heirs who inherit after a silence timer runs out.
//!
//! Every owner or heir action carries an ML-DSA-65 signature over
//! `sha256(xdr(("lw_v1", vault, nonce, action, args)))` with context
//! `lattice-will/v1`, verified on-chain via the CAP-87 host function. The
//! transaction itself is still paid for by any ordinary Ed25519 account.
//!
//! Inheritance: one heir at 100% takes over the vault (their key becomes the
//! owner key). Two or more heirs split every listed asset by basis points and
//! the vault closes.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    symbol_short, token, vec, xdr::ToXdr, Address, Bytes, BytesN, Env, IntoVal, Symbol, Val, Vec,
};

/// ML-DSA-65 public key (FIPS 204).
pub type PublicKey = BytesN<1952>;
/// ML-DSA-65 signature (FIPS 204).
pub type Signature = BytesN<3309>;
/// ML-KEM-768 encapsulation key (FIPS 203). Stored only, never used on-chain.
pub type KemPublicKey = BytesN<1184>;

pub const DAY: u64 = 86_400;
pub const MIN_PERIOD: u64 = 30 * DAY;
pub const MAX_PERIOD: u64 = 730 * DAY;
pub const DEFAULT_PERIOD: u64 = 180 * DAY;
pub const DEMO_MIN_PERIOD: u64 = 120;
pub const MAX_HEIRS: u32 = 5;
pub const BPS_TOTAL: u32 = 10_000;
pub const MAX_LETTER_LEN: u32 = 6_144;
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
    BadShareSum = 8,
    TooManyHeirs = 9,
    VaultClosed = 10,
    NotAnHeir = 11,
    LetterTooLarge = 12,
    DuplicateHeir = 13,
    VaultOpen = 14,
}

/// One beneficiary of the will.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Heir {
    /// ML-DSA-65 key the heir signs `open_claim` / `finish_claim` with.
    pub pk: PublicKey,
    /// Where this heir's share is paid when 2+ heirs split the vault.
    pub payout: Address,
    /// Share in basis points; all heirs together must sum to 10000.
    pub bps: u32,
    /// Optional ML-KEM-768 key the owner's app encrypts the sealed letter to.
    pub kem_pk: Option<KemPublicKey>,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Owner,
    Period,
    LastCheckIn,
    Nonce,
    ClaimOpenedAt,
    ClaimOpenedBy,
    Demo,
    HeirCount,
    Closed,
    Heirs,
    Letter(u32),
}

/// Snapshot of the vault for UIs. The owner key is reported as its sha256.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultState {
    pub owner_key_hash: BytesN<32>,
    pub heir_count: u32,
    pub period: u64,
    pub last_check_in: u64,
    pub deadline: u64,
    pub claim_opened_at: Option<u64>,
    pub claim_opened_by: Option<u32>,
    pub claimable: bool,
    pub nonce: u64,
    pub demo: bool,
    pub closed: bool,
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
pub struct HeirsSet {
    pub heir_count: u32,
}

#[contractevent(data_format = "single-value")]
pub struct PeriodSet {
    pub period: u64,
}

#[contractevent(data_format = "single-value")]
pub struct OwnerRotated {
    pub owner_key_hash: BytesN<32>,
}

#[contractevent]
pub struct ClaimOpened {
    #[topic]
    pub heir_index: u32,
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

#[contractevent]
pub struct LetterSet {
    #[topic]
    pub heir_index: u32,
    pub len: u32,
    pub hash: BytesN<32>,
}

#[contractevent(data_format = "single-value")]
pub struct LetterCleared {
    pub heir_index: u32,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub token: Address,
    #[topic]
    pub heir_index: u32,
    pub to: Address,
    pub amount: i128,
}

#[contractevent(data_format = "single-value")]
pub struct Closed {
    pub at: u64,
}

#[contract]
pub struct Vault;

fn sha(env: &Env, b: Bytes) -> BytesN<32> {
    env.crypto().sha256(&b).to_bytes()
}

/// `sha256` of a raw ML-DSA public key, as used in signed payloads.
pub fn hash_key(env: &Env, pk: &PublicKey) -> BytesN<32> {
    sha(env, pk.clone().into())
}

/// What a signature commits to for a heir list: per heir
/// `(sha256(pk), payout, bps, sha256(kem_pk) or None)`.
pub fn heirs_commitment(
    env: &Env,
    heirs: &Vec<Heir>,
) -> Vec<(BytesN<32>, Address, u32, Option<BytesN<32>>)> {
    let mut out = Vec::new(env);
    for h in heirs.iter() {
        let kem = h.kem_pk.map(|k| sha(env, k.into()));
        out.push_back((hash_key(env, &h.pk), h.payout, h.bps, kem));
    }
    out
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
    sha(env, preimage)
}

fn check_period(env: &Env, period: u64, demo: bool) {
    let min = if demo { DEMO_MIN_PERIOD } else { MIN_PERIOD };
    if period < min || period > MAX_PERIOD {
        panic_with_error!(env, Error::BadPeriod);
    }
}

fn check_heirs(env: &Env, heirs: &Vec<Heir>) {
    if heirs.len() > MAX_HEIRS {
        panic_with_error!(env, Error::TooManyHeirs);
    }
    if heirs.is_empty() {
        return;
    }
    let mut sum: u32 = 0;
    for (i, h) in heirs.iter().enumerate() {
        if h.bps == 0 || h.bps > BPS_TOTAL {
            panic_with_error!(env, Error::BadShareSum);
        }
        sum += h.bps;
        for earlier in heirs.iter().take(i) {
            if earlier.pk == h.pk {
                panic_with_error!(env, Error::DuplicateHeir);
            }
        }
    }
    if sum != BPS_TOTAL {
        panic_with_error!(env, Error::BadShareSum);
    }
}

fn get<V: soroban_sdk::TryFromVal<Env, Val>>(env: &Env, k: &Key) -> V {
    env.storage().instance().get(k).unwrap()
}

fn set<V: IntoVal<Env, Val>>(env: &Env, k: &Key, v: &V) {
    env.storage().instance().set(k, v);
}

fn has(env: &Env, k: &Key) -> bool {
    env.storage().instance().has(k)
}

fn bump_entry(env: &Env, k: &Key) {
    env.storage()
        .persistent()
        .extend_ttl(k, TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// Keeps the vault, heir list and letters alive while the owner is active.
fn bump(env: &Env) {
    extend_storage(env, TTL_THRESHOLD);
}

fn extend_storage(env: &Env, threshold: u32) {
    env.storage()
        .instance()
        .extend_ttl(threshold, TTL_EXTEND_TO);
    let store = env.storage().persistent();
    let count: u32 = env.storage().instance().get(&Key::HeirCount).unwrap_or(0);
    if count > 0 {
        store.extend_ttl(&Key::Heirs, threshold, TTL_EXTEND_TO);
    }
    for i in 0..count {
        if store.has(&Key::Letter(i)) {
            store.extend_ttl(&Key::Letter(i), threshold, TTL_EXTEND_TO);
        }
    }
}

fn require_open(env: &Env) {
    if has(env, &Key::Closed) {
        panic_with_error!(env, Error::VaultClosed);
    }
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

fn heirs(env: &Env) -> Vec<Heir> {
    env.storage()
        .persistent()
        .get(&Key::Heirs)
        .unwrap_or_else(|| Vec::new(env))
}

fn store_heirs(env: &Env, heirs: &Vec<Heir>) {
    if heirs.is_empty() {
        env.storage().persistent().remove(&Key::Heirs);
    } else {
        env.storage().persistent().set(&Key::Heirs, heirs);
        bump_entry(env, &Key::Heirs);
    }
    set(env, &Key::HeirCount, &heirs.len());
}

fn heir_at(env: &Env, heirs: &Vec<Heir>, index: u32) -> Heir {
    if heirs.is_empty() {
        panic_with_error!(env, Error::NoHeir);
    }
    heirs
        .get(index)
        .unwrap_or_else(|| panic_with_error!(env, Error::NotAnHeir))
}

fn remove_letter(env: &Env, heir_index: u32) {
    let k = Key::Letter(heir_index);
    if env.storage().persistent().has(&k) {
        env.storage().persistent().remove(&k);
        LetterCleared { heir_index }.publish(env);
    }
}

fn close_claim(env: &Env) {
    env.storage().instance().remove(&Key::ClaimOpenedAt);
    env.storage().instance().remove(&Key::ClaimOpenedBy);
}

fn deadline(env: &Env) -> u64 {
    let last: u64 = get(env, &Key::LastCheckIn);
    let period: u64 = get(env, &Key::Period);
    last + period
}

/// Any owner-signed action proves the owner is alive: reset the timer and
/// drop any open claim.
fn owner_alive(env: &Env) -> u64 {
    let now = env.ledger().timestamp();
    set(env, &Key::LastCheckIn, &now);
    if has(env, &Key::ClaimOpenedAt) {
        close_claim(env);
        ClaimCancelled { at: now }.publish(env);
    }
    deadline(env)
}

fn owner_action(env: &Env, action: Symbol, args: Vec<Val>, sig: &Signature) {
    require_open(env);
    authorize(env, &owner_pk(env), action, args, sig);
    let deadline = owner_alive(env);
    CheckedIn { deadline }.publish(env);
}

/// Splits the vault's whole `token` balance by share; the last heir gets the
/// rounding dust.
fn pay_out(env: &Env, token: &Address, heirs: &Vec<Heir>) {
    let client = token::TokenClient::new(env, token);
    let me = env.current_contract_address();
    let balance = client.balance(&me);
    if balance <= 0 {
        return;
    }
    let last = heirs.len() - 1;
    let mut paid: i128 = 0;
    for (i, h) in heirs.iter().enumerate() {
        let heir_index = i as u32;
        let amount = if heir_index == last {
            balance - paid
        } else {
            balance * h.bps as i128 / BPS_TOTAL as i128
        };
        paid += amount;
        if amount > 0 {
            client.transfer(&me, &h.payout, &amount);
            Paid {
                token: token.clone(),
                heir_index,
                to: h.payout,
                amount,
            }
            .publish(env);
        }
    }
}

#[contractimpl]
impl Vault {
    /// Creates the vault. `owner_sig` proves possession of `owner_pk` by
    /// signing `init(sha256(owner_pk), heirs_commitment(heirs), period, demo)`
    /// at nonce 0. `heirs` may be empty.
    pub fn __constructor(
        env: Env,
        owner_pk: PublicKey,
        heirs: Vec<Heir>,
        period: u64,
        demo: bool,
        owner_sig: Signature,
    ) {
        check_period(&env, period, demo);
        check_heirs(&env, &heirs);
        set(&env, &Key::Nonce, &0u64);
        let args = vec![
            &env,
            hash_key(&env, &owner_pk).into_val(&env),
            heirs_commitment(&env, &heirs).into_val(&env),
            period.into_val(&env),
            demo.into_val(&env),
        ];
        authorize(&env, &owner_pk, symbol_short!("init"), args, &owner_sig);
        set(&env, &Key::Owner, &owner_pk);
        store_heirs(&env, &heirs);
        set(&env, &Key::Period, &period);
        set(&env, &Key::Demo, &demo);
        set(&env, &Key::LastCheckIn, &env.ledger().timestamp());
        bump(&env);
    }

    /// Owner proves they are alive; resets the silence timer and cancels any
    /// open claim. Signs `check_in()`.
    pub fn check_in(env: Env, sig: Signature) {
        owner_action(&env, symbol_short!("check_in"), vec![&env], &sig);
    }

    /// Owner sends `amount` of `token` from the vault to `to`.
    /// Signs `spend(token, to, amount)`.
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

    /// Moves `assets` from `from` into the vault in one call. Needs `from`'s
    /// Stellar auth, no ML-DSA signature.
    pub fn deposit(env: Env, from: Address, assets: Vec<(Address, i128)>) {
        require_open(&env);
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

    /// Owner replaces the whole heir list (0 to 5 heirs, shares summing to
    /// 10000 bps). A sealed letter is kept only if the heir at its index has
    /// the same ML-DSA and ML-KEM keys as before. Signs
    /// `set_heirs(heirs_commitment(heirs))`.
    pub fn set_heirs(env: Env, heirs: Vec<Heir>, sig: Signature) {
        check_heirs(&env, &heirs);
        let args = vec![&env, heirs_commitment(&env, &heirs).into_val(&env)];
        owner_action(&env, symbol_short!("set_heirs"), args, &sig);
        for (i, old) in self::heirs(&env).iter().enumerate() {
            let i = i as u32;
            let same = heirs
                .get(i)
                .is_some_and(|h| h.pk == old.pk && h.kem_pk == old.kem_pk);
            if !same {
                remove_letter(&env, i);
            }
        }
        store_heirs(&env, &heirs);
        HeirsSet {
            heir_count: heirs.len(),
        }
        .publish(&env);
    }

    /// Owner stores an encrypted letter (opaque, at most 6144 bytes) for heir
    /// `heir_index`. Signs `set_letter(heir_index, sha256(blob))`.
    pub fn set_letter(env: Env, heir_index: u32, blob: Bytes, sig: Signature) {
        heir_at(&env, &heirs(&env), heir_index);
        if blob.len() > MAX_LETTER_LEN {
            panic_with_error!(&env, Error::LetterTooLarge);
        }
        let hash = sha(&env, blob.clone());
        let args = vec![&env, heir_index.into_val(&env), hash.clone().into_val(&env)];
        owner_action(&env, Symbol::new(&env, "set_letter"), args, &sig);
        let k = Key::Letter(heir_index);
        env.storage().persistent().set(&k, &blob);
        bump_entry(&env, &k);
        LetterSet {
            heir_index,
            len: blob.len(),
            hash,
        }
        .publish(&env);
    }

    /// Owner deletes the letter for heir `heir_index`, if any.
    /// Signs `clear_letter(heir_index)`.
    pub fn clear_letter(env: Env, heir_index: u32, sig: Signature) {
        heir_at(&env, &heirs(&env), heir_index);
        let args = vec![&env, heir_index.into_val(&env)];
        owner_action(&env, Symbol::new(&env, "clear_letter"), args, &sig);
        remove_letter(&env, heir_index);
    }

    /// Owner changes the silence period (30 days to 2 years; demo vaults
    /// from 2 minutes). Signs `set_per(period)`.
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

    /// Owner rotates to `new_pk`. Old and new key both sign
    /// `rotate(sha256(new_pk))`, so a typo in the new key cannot lock the vault.
    pub fn rotate_owner(env: Env, new_pk: PublicKey, sig: Signature, new_sig: Signature) {
        require_open(&env);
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

    /// Owner cancels an open heir claim (and checks in). Signs `cancel()`.
    pub fn cancel_claim(env: Env, sig: Signature) {
        require_open(&env);
        if !has(&env, &Key::ClaimOpenedAt) {
            panic_with_error!(&env, Error::NoClaim);
        }
        owner_action(&env, symbol_short!("cancel"), vec![&env], &sig);
    }

    /// Heir `heir_index` opens a claim with their own key. It can be finished
    /// once the silence timer runs out; any owner action before then cancels
    /// it. Heir signs `claim(heir_index)`.
    pub fn open_claim(env: Env, heir_index: u32, heir_sig: Signature) {
        require_open(&env);
        let heir = heir_at(&env, &heirs(&env), heir_index);
        if has(&env, &Key::ClaimOpenedAt) {
            panic_with_error!(&env, Error::ClaimAlreadyOpen);
        }
        let args = vec![&env, heir_index.into_val(&env)];
        authorize(&env, &heir.pk, symbol_short!("claim"), args, &heir_sig);
        set(&env, &Key::ClaimOpenedAt, &env.ledger().timestamp());
        set(&env, &Key::ClaimOpenedBy, &heir_index);
        ClaimOpened {
            heir_index,
            claimable_at: deadline(&env),
        }
        .publish(&env);
    }

    /// Any heir finishes an open claim after the timer has run out. Heir signs
    /// `finish(heir_index)`.
    ///
    /// - One heir: their key becomes the owner key and the heir list is
    ///   cleared (`tokens` is ignored).
    /// - Two or more heirs: each `tokens` balance is split by share to the
    ///   payout addresses and the vault closes. Anything left later can be
    ///   paid out with `distribute`.
    pub fn finish_claim(env: Env, heir_index: u32, tokens: Vec<Address>, heir_sig: Signature) {
        require_open(&env);
        let heirs = heirs(&env);
        let heir = heir_at(&env, &heirs, heir_index);
        if !has(&env, &Key::ClaimOpenedAt) {
            panic_with_error!(&env, Error::NoClaim);
        }
        let now = env.ledger().timestamp();
        if now < deadline(&env) {
            panic_with_error!(&env, Error::TimerRunning);
        }
        let args = vec![&env, heir_index.into_val(&env)];
        authorize(&env, &heir.pk, symbol_short!("finish"), args, &heir_sig);
        close_claim(&env);
        if heirs.len() == 1 {
            set(&env, &Key::Owner, &heir.pk);
            remove_letter(&env, 0);
            store_heirs(&env, &Vec::new(&env));
            set(&env, &Key::LastCheckIn, &now);
            ClaimFinished {
                new_owner_key_hash: hash_key(&env, &heir.pk),
            }
            .publish(&env);
        } else {
            set(&env, &Key::Closed, &true);
            Closed { at: now }.publish(&env);
            for token in tokens.iter() {
                pay_out(&env, &token, &heirs);
            }
        }
    }

    /// After a multi-heir vault has closed, anyone can split whatever
    /// `token` balance is left (e.g. funds sent later) by the same shares.
    pub fn distribute(env: Env, token: Address) {
        if !has(&env, &Key::Closed) {
            panic_with_error!(&env, Error::VaultOpen);
        }
        pay_out(&env, &token, &heirs(&env));
    }

    /// Keeps the vault, heir list and letters alive. Public and unauthenticated:
    /// the fee payer does a service to the heirs, who may need the storage to
    /// survive a silence timer longer than Soroban's ~180-day entry TTL.
    pub fn refresh(env: Env) {
        // A scheduled renewal must work before the normal seven-day window.
        extend_storage(&env, TTL_EXTEND_TO);
    }

    /// Owner key hash, heirs count, timer, claim and nonce in one read.
    pub fn state(env: Env) -> VaultState {
        let claim_opened_at: Option<u64> = env.storage().instance().get(&Key::ClaimOpenedAt);
        let deadline = deadline(&env);
        let closed = has(&env, &Key::Closed);
        VaultState {
            owner_key_hash: hash_key(&env, &owner_pk(&env)),
            heir_count: get(&env, &Key::HeirCount),
            period: get(&env, &Key::Period),
            last_check_in: get(&env, &Key::LastCheckIn),
            deadline,
            claimable: !closed && claim_opened_at.is_some() && env.ledger().timestamp() >= deadline,
            claim_opened_at,
            claim_opened_by: env.storage().instance().get(&Key::ClaimOpenedBy),
            nonce: get(&env, &Key::Nonce),
            demo: get(&env, &Key::Demo),
            closed,
        }
    }

    /// The current owner's full ML-DSA-65 public key.
    pub fn owner_pk(env: Env) -> PublicKey {
        owner_pk(&env)
    }

    /// The full heir list, in index order.
    pub fn heirs(env: Env) -> Vec<Heir> {
        heirs(&env)
    }

    /// The sealed letter stored for heir `heir_index`, if any.
    pub fn letter(env: Env, heir_index: u32) -> Option<Bytes> {
        env.storage().persistent().get(&Key::Letter(heir_index))
    }

    /// The digest to sign for `action(args)` at the current nonce.
    pub fn digest(env: Env, action: Symbol, args: Vec<Val>) -> BytesN<32> {
        let nonce: u64 = get(&env, &Key::Nonce);
        signing_digest(&env, &env.current_contract_address(), nonce, &action, &args)
    }
}

#[cfg(test)]
mod test;
