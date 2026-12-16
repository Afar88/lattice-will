#![no_std]
//! Lattice Will factory: deploys one vault contract per user (each with its
//! own C address) and moves the user's funds straight into it. The factory
//! never holds funds itself.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    xdr::ToXdr, Address, BytesN, ContractExecutable, Env, Vec,
};

/// ML-DSA-65 public key (1,952 bytes).
pub type PublicKey = BytesN<1952>;
/// ML-DSA-65 signature (3,309 bytes).
pub type Signature = BytesN<3309>;
/// ML-KEM-768 public key (1,184 bytes).
pub type KemPublicKey = BytesN<1184>;

/// One beneficiary, passed through unchanged to the vault constructor.
/// Same field names and types as `lattice_vault::Heir`, so it encodes to the
/// same `ScVal`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Heir {
    pub pk: PublicKey,
    pub payout: Address,
    pub bps: u32,
    pub kem_pk: Option<KemPublicKey>,
}

const TTL_THRESHOLD: u32 = 120_960;
const TTL_EXTEND_TO: u32 = 3_110_400;

/// Factory errors. Vault constructor errors surface as the vault's own codes.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    VaultExists = 1,
    NoVault = 2,
    BadAmount = 3,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    VaultWasm,
    Vault(Address),
}

/// Published when a user's vault is deployed.
#[contractevent]
pub struct VaultCreated {
    #[topic]
    pub user: Address,
    pub vault: Address,
}

/// Published for every asset moved from a user into their vault.
#[contractevent]
pub struct Moved {
    #[topic]
    pub user: Address,
    #[topic]
    pub token: Address,
    pub vault: Address,
    pub amount: i128,
}

/// The factory contract.
#[contract]
pub struct Factory;

fn salt(env: &Env, user: &Address) -> BytesN<32> {
    env.crypto().sha256(&user.clone().to_xdr(env)).to_bytes()
}

fn move_assets(env: &Env, user: &Address, vault: &Address, assets: &Vec<(Address, i128)>) {
    for (tok, amount) in assets.iter() {
        if amount <= 0 {
            panic_with_error!(env, Error::BadAmount);
        }
        token::TokenClient::new(env, &tok).transfer(user, vault, &amount);
        Moved {
            user: user.clone(),
            token: tok,
            vault: vault.clone(),
            amount,
        }
        .publish(env);
    }
}

#[contractimpl]
impl Factory {
    /// Stores the hash of the uploaded vault Wasm every new vault runs.
    pub fn __constructor(env: Env, vault_wasm: BytesN<32>) {
        env.storage().instance().set(&Key::VaultWasm, &vault_wasm);
    }

    /// Deploys `user`'s vault, then moves `assets` from `user` into it, all in
    /// one transaction signed once by `user`. See the vault constructor for
    /// the `owner_sig` proof of possession.
    #[allow(clippy::too_many_arguments)]
    pub fn create(
        env: Env,
        user: Address,
        owner_pk: PublicKey,
        heirs: Vec<Heir>,
        period: u64,
        demo: bool,
        owner_sig: Signature,
        assets: Vec<(Address, i128)>,
    ) -> Address {
        user.require_auth();
        let key = Key::Vault(user.clone());
        if env.storage().persistent().has(&key) {
            panic_with_error!(&env, Error::VaultExists);
        }
        let wasm: BytesN<32> = env.storage().instance().get(&Key::VaultWasm).unwrap();
        let vault = env
            .deployer()
            .with_current_contract(salt(&env, &user))
            .deploy_contract(
                ContractExecutable::Wasm(wasm),
                (owner_pk, heirs, period, demo, owner_sig),
            );
        env.storage().persistent().set(&key, &vault);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        VaultCreated {
            user: user.clone(),
            vault: vault.clone(),
        }
        .publish(&env);
        move_assets(&env, &user, &vault, &assets);
        vault
    }

    /// One tap: moves `assets` from `user` straight into their existing vault.
    pub fn move_funds(env: Env, user: Address, assets: Vec<(Address, i128)>) -> Address {
        user.require_auth();
        let vault = Self::vault_of(env.clone(), user.clone())
            .unwrap_or_else(|| panic_with_error!(&env, Error::NoVault));
        move_assets(&env, &user, &vault, &assets);
        vault
    }

    /// The vault created for `user`, if any.
    pub fn vault_of(env: Env, user: Address) -> Option<Address> {
        let key = Key::Vault(user);
        let v: Option<Address> = env.storage().persistent().get(&key);
        if v.is_some() {
            env.storage()
                .persistent()
                .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        }
        v
    }

    /// The C address `user`'s vault has (or will have once created).
    pub fn vault_address(env: Env, user: Address) -> Address {
        env.deployer()
            .with_current_contract(salt(&env, &user))
            .deployed_address()
    }

    /// Hash of the vault Wasm new vaults are deployed from.
    pub fn vault_wasm(env: Env) -> BytesN<32> {
        env.storage().instance().get(&Key::VaultWasm).unwrap()
    }
}

#[cfg(test)]
mod test;
