# Lattice Will

**A quantum-safe vault with a will built in, on Stellar (Soroban, testnet).**

Live app: **https://lattice-will.vercel.app/** (landing) · **https://lattice-will.vercel.app/app** (the app)

> Stellar **testnet only**. Not audited. Never use real funds. Built for Stellar Hacks: Full Orbit (DoraHacks).

<<<<<<< HEAD
Your XLM and USDC move into your own vault contract. From then on only your **ML-DSA-65** key
(NIST FIPS 204, post-quantum) can spend them, and the contract checks that signature itself.
You name up to **5 heirs**, each with a share and an optional **sealed letter** (ML-KEM-768).
If you stop checking in for longer than your timer, your heirs can claim. Your key can be
restored from **24 recovery words**.

## Why now: protection now + the will

Stellar's own plan ([SDF, 4 Dec 2026](https://stellar.org/blog/foundation-news/stellars-quantum-preparedness-update)):

- **Stage 1 (live on mainnet since Protocol 30):** contracts can verify ML-DSA signatures (CAP-87).
- **Stage 2 (SDF target: Q1 2027):** classic `G…` accounts will be able to add a post-quantum
  signer without changing address or moving funds. These are forward-looking plans and may change.
- **Stage 3:** retiring Ed25519, with a community discussion about recovering dormant accounts
  whose holders are unreachable.

Lattice Will is built on Stage 1 and does two things:

1. **Protection now.** Until Stage 2 ships, a contract vault is the way to put funds behind an
   ML-DSA key on Stellar. The one-tap move is a bridge for that window, not a replacement for Stage 2.
2. **The will.** Stage 2 gives an account a quantum-safe key; it does not say who gets the
   funds if the owner goes silent. The vault adds heirs, shares, a silence timer and sealed
   letters, all enforced by the contract and signed with post-quantum keys. That part stays
   useful after Stage 2.

## What it does

| Feature | How |
|---|---|
| Quantum-safe spending | Every owner action carries an ML-DSA-65 signature (1,952 B key, 3,309 B signature) verified on chain with `verify_sig_ml_dsa_65`. |
| One-tap move | `factory.create` deploys your vault and moves XLM + USDC from your classic account in one transaction. |
| Silence timer | 30 days to 2 years (default 180 days; demo vaults allow 2 minutes). Any owner action resets it. |
| Several heirs | Up to 5, shares in basis points summing to 100%. 1 heir = takeover (heir's key becomes the owner key). 2+ heirs = the vault splits every listed token and closes. |
| Sealed letters | One per heir, up to 6,144 bytes, encrypted in the browser to the heir's ML-KEM-768 key (ML-KEM-768 + AES-256-GCM). The chain stores only ciphertext. |
| Owner can always stop a claim | Any owner action cancels an open claim. |
| Key rotation | `rotate_owner`, signed by the old **and** the new ML-DSA key. |
| 24-word recovery | The owner's ML-DSA-65 key is derived from 256 bits of BIP-39 entropy: `seed = SHA-256("lattice-will/v1/mldsa" ‖ entropy)`. (Not the BIP-39 PBKDF2 seed.) |
| Heir kits | Each heir's keys are made on the owner's device and exported as a file to hand over privately, optionally locked with a passphrase. |

## How it works

```
classic G… account ──one tap──▶ Factory (holds no funds) ──deploys──▶ your Vault (C… address)
   (Ed25519, pays fees)                                                 │ owner: ML-DSA-65 key
                                                                        │ heirs: ML-DSA-65 (+ ML-KEM-768) keys, shares
                                                                        │ timer, letters, nonce
owner ── check_in / spend / set_heirs / set_letter / rotate ──▶ ML-DSA signature verified in contract
heir  ── open_claim ──(timer runs out)── finish_claim ──▶ takeover (1 heir) or split + close (2+ heirs)
```

- **Fee payer vs. owner.** Stellar transactions are still signed by an ordinary Ed25519 account
  (Freighter, or a labelled browser test wallet), which only pays fees. It cannot move vault
  funds. Control of the vault is the ML-DSA key, passed as a contract argument.
- **Signed payload.** Each action signs `SHA-256(XDR([ "lw_v1", vault, nonce, action, args ]))`
  with FIPS 204 pure ML-DSA and context `lattice-will/v1`. The nonce makes each signature single-use;
  the vault address binds it to this vault and network. Details and pinned test vectors:
  [`docs/INTERFACE.md`](https://github.com/Afar88/lattice-will/blob/demo-freeze-2026-12-16/docs/INTERFACE.md).
- **One vault per user**, at a deterministic address derived from the user's `G…` address.

### On chain vs. in the browser

| On chain (Soroban contracts) | In the browser only |
|---|---|
| Vault funds (XLM, USDC SACs) | ML-DSA-65 and ML-KEM-768 **secret** keys (encrypted at rest with a passphrase: PBKDF2-SHA256 310,000 rounds + AES-256-GCM) |
| Owner public key hash and key, heir public keys, shares, payout addresses | 24 recovery words (shown when the key is made; the app keeps only the encrypted key) |
| Timer, deadline, open claim, nonce | Letter plaintext; ML-KEM encryption/decryption |
| ML-DSA-65 signature verification for every owner/heir action | Signing (via `@noble/post-quantum`) |
| Sealed letter **ciphertext** (public) | Heir kit files (handed over off chain) |
| Split payout and takeover logic | Test wallets (Friendbot-funded, testnet only) |

## Deployed contracts (testnet, frozen for demo)

Frozen on 2026-12-16 at git tag
[`demo-freeze-2026-12-16`](https://github.com/Afar88/lattice-will/tree/demo-freeze-2026-12-16)
(contracts commit `ae4f604`). No new contract deploys for the demo. The web app reads these from
one place: [`web/src/lib/config.ts`](web/src/lib/config.ts) (`FROZEN`). The factory's on-chain
`vault_wasm()` returned the hash below when checked on 2026-12-16.

| What | ID | Deploy tx |
|---|---|---|
| Factory (v2) | [`CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3`](https://stellar.expert/explorer/testnet/contract/CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3) | [`52e3a76f…`](https://stellar.expert/explorer/testnet/tx/52e3a76f4953d8c37ad0d5528a673de2a02db709b5dc7cde4004f5f5ca8f19fd) |
| Vault Wasm hash (v2, deployed per user by the factory) | `f2837e6a4ea2dd448954b9fbe6fd78f704b1b17bd4afb2bac31d6d9e7654e06b` | [`29ea99e9…`](https://stellar.expert/explorer/testnet/tx/29ea99e9e5bc92e87fd780a9017f49f3c5a4b349d40910dd229c89daae1bd0f5) (upload) |
| Example vault A (1 heir: takeover, then rotation) | [`CB3O53J6…VSL5`](https://stellar.expert/explorer/testnet/contract/CB3O53J6BUJOTC5MR5EQMXZWPKH7NDKPOI7W5CIUNXSD6KDCIKCJVSL5) | [`5973acf0…`](https://stellar.expert/explorer/testnet/tx/5973acf0a8b00ed8b09734b83b1a371c94efad31652bc8183090693acb7fd193) |
| Example vault B (3 heirs, letter, split, closed) | [`CC7RH4Q5…MUBG`](https://stellar.expert/explorer/testnet/contract/CC7RH4Q5CLFJ6POYEGMVQEQMSKZAZ35Z4UJPSHTDBA4CQVQJO45EMUBG) | [`cd0b26fe…`](https://stellar.expert/explorer/testnet/tx/cd0b26fee8d7210baa3519e3dc230753b8fdc26c891b5dabd65aef4d549a2a0c) |
| Web-client vault (2 heirs 60/40, letter, split) | [`CBDLWAVM…AU6P`](https://stellar.expert/explorer/testnet/contract/CBDLWAVMZYQQAKAZI6OC53E2X2P7UOSXGV5ECVSZTWDSECFZJPZRAU6P) | [`2b63f264…`](https://stellar.expert/explorer/testnet/tx/2b63f26423f7361d59772d9d6e83ae4b6487ae99abe3b624832d1010ccbd3a64) |
| Step 0 ML-DSA-65 probe | [`CC5DNDJT…6JX6`](https://stellar.expert/explorer/testnet/contract/CC5DNDJTU5PBSGJID2B2Z2OYYQZGA6LUM6Q62RSTRIS4VAMAHOHA6JX6) | [`5c83d993…`](https://stellar.expert/explorer/testnet/tx/5c83d9930fca1a728128408ea1621132c92536a4e1f61233113965de2bc3db9b) |
| Bench probe (ML-DSA-65 vs Ed25519 verify) | [`CBZYPPH6…6ASC`](https://stellar.expert/explorer/testnet/contract/CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC) | [`d799a23c…`](https://stellar.expert/explorer/testnet/tx/d799a23cc761d69f9635a16f7416334e0dc626e323a3929225d8014c87532a8a) |

Superseded v1 factory (single heir, not used by the app): `CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN`.
All accounts in these runs are freshly generated **TEST WALLETS**.

## Testnet proof (measured fees)

Fees are `feeCharged` from each transaction, in **test XLM**. Mainnet fees may differ.
Full tables with envelope sizes:
[`docs/TESTNET_RUN.md`](https://github.com/Afar88/lattice-will/blob/demo-freeze-2026-12-16/docs/TESTNET_RUN.md) (contract run, every function) and
[`web/scripts/WEB_TESTNET_RUN.md`](web/scripts/WEB_TESTNET_RUN.md) (the web app's own client code).

| Action | Fee (XLM) | Tx |
|---|---:|---|
| One tap: create vault + move 100 XLM (no heirs yet) | 2.2049735 | [`2b63f264…`](https://stellar.expert/explorer/testnet/tx/2b63f26423f7361d59772d9d6e83ae4b6487ae99abe3b624832d1010ccbd3a64) |
| `set_heirs`: 2 heirs (60/40) with ML-KEM keys | 5.8547476 | [`79130d94…`](https://stellar.expert/explorer/testnet/tx/79130d941d003972ff4d4cf4493e8b0d1e2e03d825e44fcbeb57665352a2b653) |
| `set_heirs`: 3 heirs with ML-KEM keys | 6.6921859 | [`29e7de3b…`](https://stellar.expert/explorer/testnet/tx/29e7de3b14ad8b7a7798b5f0269459d7b11c57fd0fbc72ee4ab9f012667ed381) |
| `set_letter`: 1,204-byte sealed letter | 1.1510539 | [`c2995083…`](https://stellar.expert/explorer/testnet/tx/c2995083d661ae6f9d9e014c6b0703bddb4a5ec5a5218bda59357a21cdfca8d7) |
| `check_in` | 0.0012757 | [`0b07fb26…`](https://stellar.expert/explorer/testnet/tx/0b07fb26d9e8ffdf164274da254b82daa1a90999927b33302ada110ff4d8cfe7) |
| `spend` (XLM) | 0.0017745 | [`c9ddd20f…`](https://stellar.expert/explorer/testnet/tx/c9ddd20f05b1a2db5d62580b7809bf280cce05cb07d9d778d909ab0bcca190f7) |
| `open_claim` (heir) | 0.0823756 | [`eb33e054…`](https://stellar.expert/explorer/testnet/tx/eb33e054a126a07266e19e133a971acf57dd47237d4d477e0c3469e892c3b2c1) |
| `finish_claim`: 2-heir split, vault closes | 0.0021223 | [`54b3c9ed…`](https://stellar.expert/explorer/testnet/tx/54b3c9ed7cfaa09a14f4b94d46961250b3baba9186fa5d9b12a06c4da845e6a0) |
| `finish_claim`: 3-heir split of XLM + USDC | 0.0036929 | [`ff7234d9…`](https://stellar.expert/explorer/testnet/tx/ff7234d9ac2802267978a8a72563ab65de255d84a8c5e62e6926891585364d67) |
| `finish_claim`: 1-heir takeover | 0.0014221 | [`3a06d488…`](https://stellar.expert/explorer/testnet/tx/3a06d488b1e43a391d106048fdd3be112bd7dc4d3612ee113a1fd6d3056ec48d) |
| `rotate_owner` (2 ML-DSA signatures) | 0.0024950 | [`0871a003…`](https://stellar.expert/explorer/testnet/tx/0871a0034ed2059d2a062c08a9817346d7a2dec4fd962e1e9d5d7ff242f71b16) |
| `distribute` (funds sent after closing) | 0.0013495 | [`2ffeb815…`](https://stellar.expert/explorer/testnet/tx/2ffeb815993d563c0169e7cbd801507bf519ffd18c1613bfe6e687967adf3009) |
| Probe: one ML-DSA-65 verify | 0.0014316 | [`e4a3e16c…`](https://stellar.expert/explorer/testnet/tx/e4a3e16c810ea64ac1d67d28ac5dd19bb5421f695801f0e74b78dafccc55fa8d) |
| Probe: one Ed25519 verify | 0.0002406 | [`35b3168f…`](https://stellar.expert/explorer/testnet/tx/35b3168fa3e4e721b1cdae50bdda36222d65db79f4f9dd10bc692b176ca67e60) |

What the runs also checked: owner actions signed with the wrong key rejected (`Error(Crypto, InvalidInput)`),
early `finish_claim` rejected (`TimerRunning`), 60/40 split paid exactly, closed vault rejects owner
actions (`VaultClosed`), letter read back from chain and decrypted only by the right heir's ML-KEM key,
and the web client reproduces all three pinned digest vectors from the contract tests.

## Run it

### Web app (`/web`)

```sh
cd web
npm ci
npm run dev             # http://localhost:5173 ; / landing, /app the app
npm run build && npm run lint
npm run check:digests   # pinned digest vectors from docs/INTERFACE.md
npm run e2e             # full testnet run with fresh TEST WALLETS (~4 min, waits out a 2-min demo timer)
```

In the app: install [Freighter](https://www.freighter.app/) set to **Testnet**, or tap
**Use a test wallet** (Friendbot-funded, saved only in this browser). Then make a key (write down
the 24 words), choose the 2-minute demo timer, one-tap move, add heirs, seal a letter, and use the
**Claim** tab with a heir kit.

### Contracts

Rust / Soroban SDK, in `/contracts` on the
[`demo-freeze-2026-12-16`](https://github.com/Afar88/lattice-will/tree/demo-freeze-2026-12-16) tag:
`contracts/factory`, `contracts/vault`, `contracts/mldsa-probe`.

```sh
rustup target add wasm32v1-none
stellar contract build                     # Wasm into target/wasm32v1-none/release
cargo test                                 # contract tests
cd scripts && npm ci && node vectors.mjs   # JS client digest vectors pinned by the tests
node e2e.mjs <factoryId> <probeId>         # full testnet run with fresh TEST WALLETS
```

## Known limitations

- **Testnet only, not audited.** Contracts, client crypto glue and key handling have had no
  third-party review.
- **Transactions are still Ed25519-signed.** The fee payer is a normal Stellar account; only vault
  control is post-quantum. Funds left in the classic account stay under Ed25519 until Stage 2.
- **Keys live in the browser.** Secret keys are passphrase-encrypted in local storage. Losing the
  device, passphrase, backup file **and** 24 words means the owner cannot spend (heirs can still
  claim after the timer).
- **Heir kits are files handed over off chain.** They are unencrypted unless the owner sets a kit
  passphrase.
- **Letters are public ciphertext.** Anyone can read the encrypted bytes; their secrecy rests on
  ML-KEM-768 + AES-256-GCM and on the heir keeping their kit private.
- **Storage costs.** Post-quantum keys are large, so naming heirs (~5.85 test XLM for 2 heirs) and
  letters (~1.15 test XLM for 1.2 KB) pay storage rent. The first vault after a new Wasm upload paid
  143.6 test XLM of one-time code rent ([`5973acf0…`](https://stellar.expert/explorer/testnet/tx/5973acf0a8b00ed8b09734b83b1a371c94efad31652bc8183090693acb7fd193));
  later vaults do not.
- **Storage TTL vs. long timers.** Each vault action extends its storage to ~180 days of ledgers.
  With a longer silence timer, entries may be archived before a claim and need restoring first.
  This path was not tested on testnet.
- **Tokens must be listed.** The contract cannot enumerate balances, so `finish_claim` splits only
  the tokens passed in (the app passes XLM and USDC). Anything else can be split later with `distribute`.
- **Payout accounts must exist** (and have a USDC trustline for USDC), or the split transaction fails
  until fixed.
- Limits: 5 heirs, 6,144-byte letters, timer 30 days to 2 years (2 minutes for demo vaults only).

## Prior work

Quantum-safe inheritance is not new. Projects in QoreChain's
[Build Before Q-Day](https://build.qorechain.io/projects) fest built ML-DSA-87 inheritance vaults and
wills on QoreChain, for example [Heirloom](https://build.qorechain.io/p/heirloom),
[QWill](https://build.qorechain.io/p/qwill), [Q-Will](https://build.qorechain.io/p/q-will-quantum-resistant-digital-will)
and [Codicil](https://build.qorechain.io/p/codicil). Dead-man's-switch wills also exist on Stellar
with classical keys. Lattice Will brings the idea to Stellar on top of CAP-87: ML-DSA-65 in a Soroban
vault, multi-heir shares, ML-KEM sealed letters, and a one-tap move from a classic account.

## Repo layout

- `/web`: the web app (Vite + React + TypeScript), deployed to Vercel from the `web-app` branch.
- `/contracts`, `/docs`, `/scripts`: contracts, interface and testnet runs (see the
  [`demo-freeze-2026-12-16`](https://github.com/Afar88/lattice-will/tree/demo-freeze-2026-12-16) tag).
=======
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
>>>>>>> origin/main
