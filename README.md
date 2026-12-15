# Lattice Will

A quantum-safe vault with a will built in, on Stellar Soroban (testnet).

- Owner and heir keys are ML-DSA-65 (post-quantum), verified inside the contract (Protocol 30 / CAP-87).
- A silence timer: the owner checks in to reset it. If it runs out, the heir can claim. The owner can cancel a claim any time before then.
- One-tap move: shift XLM and USDC from a classic Ed25519 account into your own vault.

Built for Stellar Hacks: Full Orbit (DoraHacks). Work in progress.

- `/contracts`: factory and vault contracts
- `/web`: web app
