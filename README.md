# Lattice Will

A quantum-safe vault with a will built in, on Stellar Soroban (testnet).

- Owner and heir keys are ML-DSA-65 (post-quantum), verified inside the contract (Protocol 30 / CAP-87).
- A silence timer: the owner checks in to reset it. If it runs out, the heir can claim. The owner can cancel a claim any time before then.
- One-tap move: shift XLM and USDC from a classic Ed25519 account into your own vault.

Built for Stellar Hacks: Full Orbit (DoraHacks). Work in progress.

- `/contracts`: factory and vault contracts
- `/web`: web app

## Contracts

Rust / Soroban SDK 30, in `/contracts`. Full interface: [`docs/INTERFACE.md`](docs/INTERFACE.md).
Measured testnet fees and sizes: [`docs/TESTNET_RUN.md`](docs/TESTNET_RUN.md).

| Crate | What it does |
|---|---|
| `contracts/factory` | Deploys one vault per user at a deterministic C address and moves the user's XLM / USDC into it in the same tx. Holds no funds. |
| `contracts/vault` | Holds the funds. ML-DSA-65 owner key signs every action. Up to 5 heirs with shares in basis points and optional ML-KEM-768 keys, a sealed letter per heir, a silence timer, heir claims, split payout or takeover. |
| `contracts/mldsa-probe` | Tiny contract used to confirm CAP-87 ML-DSA-65 verification on testnet and to benchmark it against Ed25519. |

Testnet (v2): factory `CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3`, vault Wasm `f2837e6a4ea2dd448954b9fbe6fd78f704b1b17bd4afb2bac31d6d9e7654e06b`.

```sh
rustup target add wasm32v1-none
stellar contract build              # Wasm into target/wasm32v1-none/release
cargo test                          # contract tests (factory tests use the built vault Wasm)
cargo clippy --all-targets -- -D warnings
cd scripts && npm ci && node vectors.mjs   # JS client digest vectors pinned by the tests
node e2e.mjs                        # full testnet run with fresh TEST WALLETS
```
