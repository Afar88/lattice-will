<p align="center">
  <img src="web/public/logo-256.png" width="128" height="128" alt="Lattice Will" />
</p>

<h1 align="center">Lattice Will</h1>

<p align="center"><strong>A quantum-safe vault with a will built in, on Stellar (Soroban) — deployed on mainnet, where a full inheritance was executed in real money, with the live demo app on testnet.</strong></p>

Live app: **https://lattice-will.vercel.app/** (landing) · **https://lattice-will.vercel.app/app** (the app)
Demo video: **https://youtu.be/cPcJXEfe32o** (~3.5 min — mainnet inheritance proof + full walkthrough)

> The contracts are deployed on **mainnet**, where a complete inheritance cycle was executed in real money as proof (see below). The web app demo runs on **testnet** so anyone can click through the full lifecycle in minutes without touching real funds. Not audited. Built for Stellar Hacks: Full Orbit (DoraHacks).

## 90-second judge tour

1. **The proof (30 s):** open the mainnet [`finish_claim` tx](https://stellar.expert/explorer/public/tx/877aedb2bc8761cec5d6af24fa59a2e730ad430bf5527b53442900f8ad5ff635), where the heir's ML-DSA-65 key becomes the owner key. Then open the [heir's first spend](https://stellar.expert/explorer/public/tx/4af631e409ba1f7221b7918ffbf11592d1e5b70a9a27e1de2e75e6a2a0c1f581) of the inherited XLM. Every step is in [Mainnet proof](#mainnet-proof-one-full-inheritance-in-real-money).
2. **The vault (15 s):** the [demo vault on mainnet](https://stellar.expert/explorer/public/contract/CCPIKTQQRD25VMHH22ID4Z62436UPHGTHVWYOAI2ANDL3BHAH4PPT4HU), created by the [factory](https://stellar.expert/explorer/public/contract/CDHBJWNWL3TWRMJQVKXOYHOSYCD5GKTZRHN5LOUG7YPZL52N4LXPNMBU).
3. **The product (30 s):** open [the app](https://lattice-will.vercel.app/app), tap **Use a test wallet**, and look at the vault, heirs and sealed-letter screens. The full run with the 2-minute timer takes about five minutes.
4. **The honesty check (15 s):** read [Known limitations](#known-limitations): what is not audited and which paths we did not test.

Your XLM and USDC move into your own vault contract. From then on only your **ML-DSA-65** key
(NIST FIPS 204, post-quantum) can spend them, and the contract checks that signature itself.
You name up to **5 heirs**, each with a share and an optional **sealed letter** (ML-KEM-768).
If you stop checking in for longer than your timer, your heirs can claim. Your key can be
restored from **24 recovery words**.

| | |
|---|---|
| ![Vault dashboard: 200 XLM protected, silence timer counting down](docs/images/vault-dashboard.png) | ![Two heirs with quantum-safe key kits, saved on chain](docs/images/heirs.png) |
| ![A sealed letter being written to an heir](docs/images/letter-write.png) | ![After the claim: the vault is shared out and only the heir's key opens the letter](docs/images/letter-opened.png) |


## For judges: the four criteria, mapped to evidence

| Criterion | Where the evidence is |
|---|---|
| **Working product (30)** | A complete inheritance executed on **mainnet** in real money — 8 transactions, each linked in the table below. Live testnet app at [lattice-will.vercel.app/app](https://lattice-will.vercel.app/app) — the fastest check: open it, tap **Use a test wallet**, pick the 2-minute demo timer, and run the whole lifecycle in about five minutes. Clone-and-run commands in "How to run". |
| **Innovation (25)** | Inheritance enforced end-to-end by post-quantum keys: ML-DSA-65 verified in-contract for every owner/heir action, ML-KEM-768 sealed letters, and an optional close-the-old-account step that leaves nothing harvestable behind. Will contracts already exist on Stellar (for example SoroWill, InheritVault, Failsafe); they use Ed25519 keys, and we found none using ML-DSA (web search). MoneyGram and Utila demoed PQ *signatures* this month; this is what the primitive is *for*. |
| **Market fit (25)** | Stellar's tokenized RWAs went $1B → $5B+ in 2026 and its 2027 goal is putting assets to work — but every asset outlives its owner, and existing on-chain wills still rely on the same Ed25519 keys that a quantum computer could forge. Users: long-term holders, treasuries, and families whose savings sit in the exact long-horizon balances most exposed to harvest-now-steal-later. |
| **Code quality (20)** | Rust/Soroban contract tests + pinned digest vectors reproduced by the JS client (`npm run check:digests`); honest limitations section below — including the paths we did *not* test. Same v3 contract code on testnet and mainnet. |

## The problem

Every Stellar account today is guarded by one thing: an Ed25519 signature. A large enough quantum
computer could forge those signatures — and attackers can already copy public keys and transaction
data today and simply wait for that day ("harvest now, steal later"). Funds that are meant to sit
for years — savings, inheritance, treasury — are exactly the ones exposed longest.

And the pile keeps growing: tokenized real-world assets on Stellar went from under $1B to more
than $5B in 2026, and monthly payment volume reached $18.5B. Stellar's stated goal for 2027 is
putting those assets to work. But every one of those assets outlives its owner — and today there
is no on-chain answer for what happens to them when the holder goes silent. Inheritance is the
missing piece of putting assets to work.

That is why we built Lattice Will: put the funds behind a post-quantum key **now**, in a way that
also answers the harder question — who gets them if you go silent.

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

This month MoneyGram + Crossmint (Dec 17) and Utila (Dec 24) demonstrated post-quantum
signatures on Stellar mainnet — the primitive is proven, and the institutions are coming.
Lattice Will is what the primitive is *for*: not another signature demo, but an
application where post-quantum keys enforce something real — a complete inheritance,
executed end-to-end in real money (proof below).

## What it does

| Feature | How |
|---|---|
| Quantum-safe spending | Every owner action carries an ML-DSA-65 signature (1,952 B key, 3,309 B signature) verified on chain with `verify_sig_ml_dsa_65`. |
| One-tap move | `factory.create` deploys your vault and moves XLM + USDC from your classic account in one transaction. |
| Close the old account | Optional final step: everything left in the old account — including the network reserve — merges wherever you choose and the account stops existing. Nothing left behind for an attacker to harvest. |
| Silence timer | 30 days to 2 years (default 180 days; demo vaults allow 2 minutes). Any owner action resets it. |
| Several heirs | Up to 5, shares in basis points summing to 100%. 1 heir = takeover (heir's key becomes the owner key). 2+ heirs = the vault splits every listed token and closes. |
| Sealed letters | One per heir, up to 6,144 bytes, encrypted in the browser to the heir's ML-KEM-768 key (ML-KEM-768 + AES-256-GCM). The chain stores only ciphertext. |
| Any Stellar asset | Vaults hold any token, not just XLM — including yield-bearing stablecoins like YLDS, so an inheritance can keep earning while it waits. Verified with a freshly issued testnet asset: a vault holding XLM + USDC + a custom token [split all three exactly across two heirs in one claim](https://stellar.expert/explorer/testnet/tx/f508fb53a84da7c7130d543d46d4c1c2efdcab882279432953bb7211323e6652). |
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
  [`docs/INTERFACE.md`](https://github.com/Afar88/lattice-will/blob/main/docs/INTERFACE.md).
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

## Deployed contracts (mainnet)

Deployed 2026-12-23 — the same v3 vault/factory code as testnet. One codebase, both networks.

| What | ID | Tx |
|---|---|---|
| Vault wasm upload | `b50f1c5184add78c534904d7aea7bc8bc161e3d159af8fa79e92be70c0df6f0e` | [`087ec3ff…`](https://stellar.expert/explorer/public/tx/087ec3ffc15341511b01d1283f7a9eafb7f9578ce9fe11041da37321d7a5eb14) |
| Factory | [`CDHBJWNW…PNMBU`](https://stellar.expert/explorer/public/contract/CDHBJWNWL3TWRMJQVKXOYHOSYCD5GKTZRHN5LOUG7YPZL52N4LXPNMBU) | install [`15b239fd…`](https://stellar.expert/explorer/public/tx/15b239fd56f22cc5ba37b8be7428f97b1c3651e69c8e4a4507505e297adf5beb) · deploy [`f1fbc258…`](https://stellar.expert/explorer/public/tx/f1fbc2580cba46f24dd656fc1aaa7ebcccec56a1ca2746664d0b5226baa03f77) |
| Demo vault (live, holds real XLM) | [`CCPIKTQQ…PPT4HU`](https://stellar.expert/explorer/public/contract/CCPIKTQQRD25VMHH22ID4Z62436UPHGTHVWYOAI2ANDL3BHAH4PPT4HU) | created in the run below |

## Mainnet proof: one full inheritance in real money

Executed on mainnet on 2026-12-23, start to finish: a vault is created and funded, the owner
spends with a post-quantum key, the owner goes silent, the heir claims, and the heir's key
becomes the owner key. Every step is a real mainnet transaction that anyone can open and verify.

| Step | Fee (stroops) | Tx |
|---|---:|---|
| `factory.create` — vault deployed + 1 heir named + 1 XLM moved in | 8,160,238 | [`91229001…`](https://stellar.expert/explorer/public/tx/9122900166e402fc098c07a71e109433a57142696da61337ff1792ae99536fe3) |
| `check_in` — first ML-DSA-65 owner action, verified on chain | 12,566 | [`f810ebbf…`](https://stellar.expert/explorer/public/tx/f810ebbf784b1c1e98f7f94d9fdb713687944e2eb348f9c48cfcaefdca4a7a52) |
| `spend` 0.5 XLM — ML-DSA-65 verified | 17,748 | [`3e06836f…`](https://stellar.expert/explorer/public/tx/3e06836f1508910c4b1f0ac58d98259fa8ddead22cee85eef01d22eef15f6ed4) |
| owner goes silent for the 2-minute demo timer | — | (silence is the input — no tx) |
| `open_claim` — filed with the heir's ML-DSA-65 key | 166,098 | [`3523dbb0…`](https://stellar.expert/explorer/public/tx/3523dbb0a276e8f73dd353c1bb1411817d94586c531c620b7356cb250a2c75db) |
| `finish_claim` — takeover: the heir's key becomes the owner key | 14,134 | [`877aedb2…`](https://stellar.expert/explorer/public/tx/877aedb2bc8761cec5d6af24fa59a2e730ad430bf5527b53442900f8ad5ff635) |
| `check_in` — signed by the heir **as the new owner** | 12,213 | [`081f58eb…`](https://stellar.expert/explorer/public/tx/081f58eb93f132ad9f00f664b2e5b3c1ef018208c5c2b34e87461f324aa77c41) |
| `spend` 0.3 XLM — the heir spends the inherited funds | 17,393 | [`4af631e4…`](https://stellar.expert/explorer/public/tx/4af631e409ba1f7221b7918ffbf11592d1e5b70a9a27e1de2e75e6a2a0c1f581) |

What this cost in real money: the whole lifecycle above — every ML-DSA verification included —
cost **about 1 XLM of fees in total (~$0.11)**. The expensive lines are storage rent for writing
post-quantum keys (the create step), not cryptography: an owner `check_in` is 12,566 stroops,
about a tenth of a cent. Quantum-safe control of funds on Stellar is not a future premium feature;
it is already cheaper than a bank wire by four orders of magnitude.

## Deployed contracts (testnet, v3)

v3 deployed 2026-12-16 (vault wasm `a18fd249…` with the public `refresh()`, new factory).
The app reads these from one place: [`web/src/lib/config.ts`](web/src/lib/config.ts) (`FROZEN`).
The factory's on-chain `vault_wasm()` returned the hash below when checked on 2026-12-16.

| What | ID | Deploy tx |
|---|---|---|
| Factory (v3) | [`CCIIRDLZB…NEQCK`](https://stellar.expert/explorer/testnet/contract/CCIIRDLZBPU37XQWRHJZ4CLK24AJMXHSXK54FUUAIY6UEMQWPFZNEQCK) | [`c5409629…`](https://stellar.expert/explorer/testnet/tx/c5409629e113b9c12bdb327e8ece9dc6e1dee34799219b842ba6a3de52d985cd) |
| Vault Wasm hash (v3, deployed per user by the factory) | `a18fd249d84af9867ac19a0966a46c33f40f00451bff21d0997c1c163b5fcc36` | [`9dab9f1d…`](https://stellar.expert/explorer/testnet/tx/9dab9f1ddb8a6509641b945f13a4674eb2d45e207d8ae469f277425afaecc974) (install) |
| Example vault A (1 heir: takeover, then rotation) | [`CBDX5UA7…L2CJZC7PYXW`](https://stellar.expert/explorer/testnet/contract/CBDX5UA7VVXTQYMM26G3FQ4W4HGVGB6XGQAYOL62PQSKVL2CJZC7PYXW) | e2e 2026-12-16 |
| Example vault B (3 heirs, letter, split, closed) | [`CDTO7LQU…XUJYYXA`](https://stellar.expert/explorer/testnet/contract/CDTO7LQUWWJO2IEIDJTCBOSDHXUWA7QKMW3OEHWR6HFZZHZVKXUJYYXA) | e2e 2026-12-16 |
| Step 0 ML-DSA-65 probe | [`CCZAXYMB…7V`](https://stellar.expert/explorer/testnet/contract/CCZAXYMKBMBCHCOHE7UZHYDHEMS7NYPFN4UCZIGI27RKIFLWANPTUH7V) | 2026-12-16 |

Full e2e on v3 (all steps pass; the run creates fresh vaults per step): [`docs/e2e-v3-run.json`](docs/e2e-v3-run.json).

Superseded v2 (still serves any vaults already created on it): factory
`CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3`, vault Wasm
`f2837e6a4ea2dd448954b9fbe6fd78f704b1b17bd4afb2bac31d6d9e7654e06b`. The v2 factory
deploy tx was [`52e3a76f…`](https://stellar.expert/explorer/testnet/tx/52e3a76f4953d8c37ad0d5528a673de2a02db709b5dc7cde4004f5f5ca8f19fd).
All accounts in these runs are freshly generated **TEST WALLETS**.

## Testnet proof (measured fees)

Fees are `feeCharged` from each transaction, in **test XLM**. Mainnet fees may differ.
Full tables with envelope sizes:
[`docs/TESTNET_RUN.md`](https://github.com/Afar88/lattice-will/blob/main/docs/TESTNET_RUN.md) (contract run, every function) and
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

## How to run

### Fastest path — the hosted demo (no install, ~5 minutes)

Open **[lattice-will.vercel.app/app](https://lattice-will.vercel.app/app)**, tap **Use a test
wallet** (Friendbot-funded, saved only in your browser), make a key and write down the 24 words,
choose the **2-minute demo timer**, one-tap move, add heirs, seal a letter — then open the
**Claim** tab with an heir kit and watch the inheritance execute. Alternatively install
[Freighter](https://www.freighter.app/) set to **Testnet**.

### Clone and run — web app (`/web`)

```sh
cd web
npm ci
npm run dev             # http://localhost:5173 ; / landing, /app the app
npm run build && npm run lint
npm run check:digests   # pinned digest vectors from docs/INTERFACE.md
npm run e2e             # full testnet run with fresh TEST WALLETS (~4 min, waits out a 2-min demo timer)
```

### Contracts

Rust / Soroban SDK, in `/contracts` on `main`: `contracts/factory`, `contracts/vault`,
`contracts/mldsa-probe`. The deployed testnet contracts are **v3** — factory
`CCIIRDLZBPU37XQWRHJZ4CLK24AJMXHSXK54FUUAIY6UEMQWPFZNEQCK`, vault wasm
`a18fd249d84af9867ac19a0966a46c33f40f00451bff21d0997c1c163b5fcc36`, probe
`CCZAXYMKBMBCHCOHE7UZHYDHEMS7NYPFN4UCZIGI27RKIFLWANPTUH7V` — listed with deployment
tx hashes in "Deployed contracts (testnet, v3)" above. v3 adds a public `refresh()`
entry point so abandoned vaults stay readable past Soroban's ~180-day entry TTL.

```sh
cargo install --locked stellar-cli         # skip if you already have the stellar CLI
rustup target add wasm32v1-none
stellar contract build                     # Wasm into target/wasm32v1-none/release — REQUIRED FIRST:
                                           # the factory tests embed the compiled vault wasm
cargo test                                 # contract tests (fails before the build step above)
cd scripts && npm ci && node vectors.mjs   # JS client digest vectors pinned by the tests
node e2e.mjs CCIIRDLZBPU37XQWRHJZ4CLK24AJMXHSXK54FUUAIY6UEMQWPFZNEQCK CCZAXYMKBMBCHCOHE7UZHYDHEMS7NYPFN4UCZIGI27RKIFLWANPTUH7V   # full testnet run with fresh TEST WALLETS
```

## Known limitations

- **Not audited.** Contracts, client crypto glue and key handling have had no third-party review.
  The web app is configured for testnet; the mainnet deployment is script-driven proof of the
  same contract code, not a production release.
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
- `/contracts`, `/docs`, `/scripts`: contracts, interface and testnet runs.

## Contract crates

Rust / Soroban SDK 30, in `/contracts`. Full interface: [`docs/INTERFACE.md`](docs/INTERFACE.md).
Measured testnet fees and sizes: [`docs/TESTNET_RUN.md`](docs/TESTNET_RUN.md).

| Crate | What it does |
|---|---|
| `contracts/factory` | Deploys one vault per user at a deterministic C address and moves the user's XLM / USDC into it in the same tx. Holds no funds. |
| `contracts/vault` | Holds the funds. ML-DSA-65 owner key signs every action. Up to 5 heirs with shares in basis points and optional ML-KEM-768 keys, a sealed letter per heir, a silence timer, heir claims, split payout or takeover. |
| `contracts/mldsa-probe` | Tiny contract used to confirm CAP-87 ML-DSA-65 verification on testnet and to benchmark it against Ed25519. |
