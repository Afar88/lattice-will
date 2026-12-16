#![no_std]
//! Step 0 probe: proves ML-DSA-65 (FIPS 204) verification runs inside a
//! Soroban contract via the Protocol 30 / CAP-87 host function. Also has an
//! Ed25519 twin so fees can be compared on the same contract.
use soroban_sdk::{contract, contractevent, contractimpl, Bytes, BytesN, Env};

#[contractevent]
pub struct Verified {
    pub msg_len: u32,
}

#[contract]
pub struct MlDsaProbe;

#[contractimpl]
impl MlDsaProbe {
    /// Traps unless `sig` is a valid ML-DSA-65 signature of `msg` by `pk`
    /// under `ctx`.
    pub fn verify(env: Env, pk: BytesN<1952>, msg: Bytes, sig: BytesN<3309>, ctx: Bytes) -> bool {
        env.crypto().ml_dsa_65_verify(&pk, &msg, &sig, &ctx);
        Verified { msg_len: msg.len() }.publish(&env);
        true
    }

    /// Traps unless `sig` is a valid Ed25519 signature of `msg` by `pk`.
    pub fn verify_ed25519(env: Env, pk: BytesN<32>, msg: Bytes, sig: BytesN<64>) -> bool {
        env.crypto().ed25519_verify(&pk, &msg, &sig);
        Verified { msg_len: msg.len() }.publish(&env);
        true
    }
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use ml_dsa::{MlDsa65, SigningKey};

    fn ml(env: &Env, msg: &[u8], ctx: &[u8]) -> (BytesN<1952>, BytesN<3309>) {
        let sk = SigningKey::<MlDsa65>::from_seed(&[7u8; 32].into());
        let pk = sk.expanded_key().verifying_key().encode();
        let sig = sk
            .expanded_key()
            .sign_deterministic(msg, ctx)
            .unwrap()
            .encode();
        (
            Bytes::from_slice(env, pk.as_slice()).try_into().unwrap(),
            Bytes::from_slice(env, sig.as_slice()).try_into().unwrap(),
        )
    }

    fn setup() -> (Env, MlDsaProbeClient<'static>) {
        let env = Env::default();
        env.cost_estimate().budget().reset_unlimited();
        let id = env.register(MlDsaProbe, ());
        let c = MlDsaProbeClient::new(&env, &id);
        (env, c)
    }

    #[test]
    fn verify_accepts_valid_and_rejects_tampered() {
        let (env, c) = setup();
        let (pk, sig) = ml(&env, b"hello", b"ctx");
        let b = |s: &[u8]| Bytes::from_slice(&env, s);
        assert!(c.verify(&pk, &b(b"hello"), &sig, &b(b"ctx")));
        assert!(c.try_verify(&pk, &b(b"hellp"), &sig, &b(b"ctx")).is_err());
        assert!(c.try_verify(&pk, &b(b"hello"), &sig, &b(b"xyz")).is_err());
    }

    #[test]
    fn verify_ed25519_accepts_valid_and_rejects_tampered() {
        use ed25519_dalek::{Signer, SigningKey as EdKey};
        let (env, c) = setup();
        let k = EdKey::from_bytes(&[9u8; 32]);
        let sig = BytesN::from_array(&env, &k.sign(b"hello").to_bytes());
        let pk = BytesN::from_array(&env, &k.verifying_key().to_bytes());
        assert!(c.verify_ed25519(&pk, &Bytes::from_slice(&env, b"hello"), &sig));
        assert!(c
            .try_verify_ed25519(&pk, &Bytes::from_slice(&env, b"hellp"), &sig)
            .is_err());
    }
}
