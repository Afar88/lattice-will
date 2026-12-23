# Lattice Will — DoraHacks buidl writeup v2 (retrofit per winning playbook)

**Live app:** [https://lattice-will.vercel.app/app](https://lattice-will.vercel.app/app)
**Demo video:** [https://youtu.be/KfRjfs-jYv4](https://youtu.be/KfRjfs-jYv4)
**Repo:** [https://github.com/Afar88/lattice-will](https://github.com/Afar88/lattice-will)

## The one date that explains everything

**Q1 2027.**

That's when everyday Stellar accounts get post-quantum signers — Stage 2 of Stellar's own Quantum Preparedness Plan. Until then, for more than a year, **a contract vault is the only way to hold quantum-safe value on Stellar.**

Lattice Will is that vault — live today, verified on testnet — and it answers the question even Stage 2 leaves open: **who inherits your money if you go silent?**

## The problem in one sentence

Every Stellar balance is guarded by a single Ed25519 signature that a large enough quantum computer could forge — and attackers don't need to wait for that day, because they can copy your public key and transaction history **today** and simply harvest now, steal later.

This matters most for exactly the money Stellar is attracting: over **$5 billion in tokenized funds and treasuries** — assets explicitly meant to sit for years — with monthly payment volume up 10x in 2026 to $18.5 billion. Long-term balances are exposed longest.

## What you get as a user

- **Savings no quantum computer can crack.** One tap deploys your own vault contract and moves your XLM + USDC in. From then on, only your post-quantum key (ML-DSA-65, the NIST standard) can spend — verified on chain through Stellar's own CAP-87 precompile, live since Protocol 30.
- **A real will, enforced by code.** Up to 5 heirs with shares. If you go silent — 30 days to 2 years, your choice — your heirs open a claim, the vault pays out their shares, and closes. No lawyers, no court, no executor. And you always win: any action from you cancels a claim and restarts the timer.
- **Sealed letters to your heirs.** A private note per heir, encrypted in your browser to the heir's post-quantum key (ML-KEM-768). The chain stores only ciphertext. Even a total chain spectator — or a quantum attacker — reads nothing.
- **You can never lose the key.** The owner key is derived from a 24-word recovery phrase and restores on any device. Keys never leave your browser.

## Proof, not promises

Everything below is a real Stellar testnet transaction you can open on stellar.expert right now:

| Claim | Evidence |
|---|---|
| Vault factory deployed (v3, 2026-12-16) | `CCIIRDLZBPU37XQWRHJZ4CLK24AJMXHSXK54FUUAIY6UEMQWPFZNEQCK` |
| One-tap create + move (2.20 XLM) | tx linked in README proof table |
| Heirs configured (5.85 XLM vault) | tx linked in README |
| Owner check-in resets silence timer (0.0013 XLM) | tx linked in README |
| Heir claim after silence → vault splits and pays out (0.002 XLM) | tx linked in README |
| ML-DSA-65 signature (3,309 bytes) verified on chain | every owner action above carries one, verified by CAP-87 |
| Full machine-checkable run log | `docs/e2e-v3-run.json` in the repo |

Judges can also run the app's own end-to-end suite against testnet in about 4 minutes, or click through the live app: tap "Use a test wallet" (Friendbot-funded), pick the 2-minute demo timer, and walk the entire lifecycle — create, fund, go silent, heir claims, payout — before the kettle boils.

## Why this is native Stellar, not a port

The build only exists because of two things Stellar shipped and nobody else has: **CAP-87** (ML-DSA-65 verification inside Soroban, FIPS 204) and **smart-account programmability** — the two tracks of the 2026 mixtape this project connects directly. The quantum-preparedness gap is a Stellar-specific window, and Lattice Will is built precisely into it: when Stage 2 arrives, the will layer — heir claims, silence timers, sealed letters — remains the part Stellar's plan doesn't answer at all.


## Design choices, defended

Three deliberate decisions, because judges comparing PQ projects will ask:

**Why ML-DSA-65 and not 87?** ML-DSA-65 is NIST's primary recommended parameter set (security category 3) for general use — the same margin the ecosystem treats as the baseline for long-term protection. An ML-DSA-65 signature is already 3,309 bytes inside every owner transaction; moving to category 5 (87) inflates keys and signatures further and raises fees for every user action, for a threat-model gain that is marginal against the actual attack window. This is a cost-versus-margin engineering decision, documented — not a capability gap: CAP-87 supports all three parameter sets natively, and the vault's key type is a contract parameter, not a hardcoded constant of the design.

**Why doesn't funding the vault close your old Stellar account?** Because Lattice Will is not an account-migration tool, and closing accounts is the wrong primitive for living users. Migration tools answer "move my whole identity in one shot" — a one-time event with irreversible consequences (closing destroys the account's history, trustlines and any in-flight relationships). Lattice Will answers a different question: "keep my savings quantum-safe while I'm alive, and guarantee succession when I'm not." You fund the vault like you'd fund a savings account — the checking account stays open because you're still using it. The products look adjacent but solve different problems; only one of them has heirs.

**Why is inheritance the product and not a feature?** Because every other PQ project on Stellar — wallets, migration safes, escrow — answers "how do I control my money post-quantum." Control was never the hard human problem: keys get lost, owners die, families get locked out of six figures because a seed phrase died with its owner. The silence timer, multi-heir split claims, challenge window and sealed letters are the machinery no one else built — and they're the part that remains necessary even after Stellar's own Stage 2 upgrades arrive. When accounts go quantum-safe at the protocol level, migration tools become obsolete. Wills don't.

## Honest limitations

Testnet only, not audited. Transaction fee payment is still Ed25519 — only vault control is post-quantum, which is inherent until Stage 2, not a shortcut. Keys live in the browser. All documented in the README.

## How to run

`cd web && npm ci && npm run dev` for the app, `npm run e2e` for the full testnet run. Full details in the README.
