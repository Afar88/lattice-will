# Lattice Will — DoraHacks buidl writeup v3 (live on dorahacks.io/buidl/55150)

**Live app:** [https://lattice-will.vercel.app/app](https://lattice-will.vercel.app/app)
**Demo video:** [https://youtu.be/cPcJXEfe32o](https://youtu.be/cPcJXEfe32o)
**Repo:** [https://github.com/Afar88/lattice-will](https://github.com/Afar88/lattice-will)

## The one date that explains everything

**Q1 2027.**

That's when everyday Stellar accounts get post-quantum signers — Stage 2 of Stellar's own Quantum Preparedness Plan. Until then, for more than a year, **a contract vault is the only way to hold quantum-safe value on Stellar.**

Lattice Will is that vault — live today, verified on testnet — and it answers the question even Stage 2 leaves open: **who inherits your money if you go silent?**

## The problem in one sentence

Every Stellar balance is guarded by a single Ed25519 signature that a large enough quantum computer could forge — and attackers don't need to wait for that day, because they can copy your public key and transaction history **today** and simply harvest now, steal later.

This matters most for exactly the money Stellar is attracting: over **$5 billion in tokenized funds and treasuries** — assets explicitly meant to sit for years — with monthly payment volume up 10x in 2026 to $18.5 billion. Long-term balances are exposed longest.

Stellar's stated goal for 2027 is putting those assets to work — but every one of those assets outlives its owner. **Inheritance is the missing piece of putting assets to work.**

This month MoneyGram + Crossmint (Dec 17) and Utila (Dec 24) demonstrated post-quantum signatures on Stellar mainnet — the primitive is proven, and the institutions are coming. Lattice Will is what the primitive is *for*: not another signature demo, but an application where post-quantum keys enforce something real — a complete inheritance, executed end-to-end in real money (proof below).

## What you get as a user

- **Savings no quantum computer can crack.** One tap deploys your own vault contract and moves your XLM + USDC in. From then on, only your post-quantum key (ML-DSA-65, the NIST standard) can spend — verified on chain through Stellar's own CAP-87 precompile, live since Protocol 30.
- **A real will, enforced by code.** Up to 5 heirs with shares. If you go silent — 30 days to 2 years, your choice — your heirs open a claim, the vault pays out their shares, and closes. No lawyers, no court, no executor. And you always win: any action from you cancels a claim and restarts the timer.
- **Sealed letters to your heirs.** A private note per heir, encrypted in your browser to the heir's post-quantum key (ML-KEM-768). The chain stores only ciphertext. Even a total chain spectator — or a quantum attacker — reads nothing.
- **You can never lose the key.** The owner key is derived from a 24-word recovery phrase and restores on any device. Keys never leave your browser.
- **Nothing left behind (optional).** If you want, once everything sits inside the vault, the old account itself can be closed from the app: every remaining XLM — including the network reserve — goes wherever you choose, and the account stops existing. Nothing for an attacker to harvest, ever.
- **Any asset you own, not just XLM.** Vaults are asset-agnostic — including yield-bearing stablecoins like YLDS, so an inheritance can keep earning while it waits. Not a claim: we issued a fresh token on testnet, locked it in a vault together with XLM and USDC, and [watched all three split exactly across two heirs in one claim](https://stellar.expert/explorer/testnet/tx/f508fb53a84da7c7130d543d46d4c1c2efdcab882279432953bb7211323e6652).

## Proof, not promises — mainnet first

**On December 23 we ran a complete inheritance on Stellar mainnet, in real money.** Not a testnet
rehearsal — a vault created and funded, a quantum-safe spend, silence, a heir claim, and a takeover
where the heir's post-quantum key literally became the owner key. Every step is a real mainnet
transaction anyone can open:

| Step | Tx (stellar.expert, public network) |
|---|---|
| `factory.create` — vault + heir + 1 XLM moved in | [`91229001…`](https://stellar.expert/explorer/public/tx/9122900166e402fc098c07a71e109433a57142696da61337ff1792ae99536fe3) |
| `check_in` — first ML-DSA-65 owner action | [`f810ebbf…`](https://stellar.expert/explorer/public/tx/f810ebbf784b1c1e98f7f94d9fdb713687944e2eb348f9c48cfcaefdca4a7a52) |
| `spend` 0.5 XLM — ML-DSA-65 verified on chain | [`3e06836f…`](https://stellar.expert/explorer/public/tx/3e06836f1508910c4b1f0ac58d98259fa8ddead22cee85eef01d22eef15f6ed4) |
| `open_claim` — the heir files with their own key | [`3523dbb0…`](https://stellar.expert/explorer/public/tx/3523dbb0a276e8f73dd353c1bb1411817d94586c531c620b7356cb250a2c75db) |
| `finish_claim` — takeover: heir key becomes owner | [`877aedb2…`](https://stellar.expert/explorer/public/tx/877aedb2bc8761cec5d6af24fa59a2e730ad430bf5527b53442900f8ad5ff635) |
| `check_in` + `spend` — heir operates as the new owner | [`081f58eb…`](https://stellar.expert/explorer/public/tx/081f58eb93f132ad9f00f664b2e5b3c1ef018208c5c2b34e87461f324aa77c41) · [`4af631e4…`](https://stellar.expert/explorer/public/tx/4af631e409ba1f7221b7918ffbf11592d1e5b70a9a27e1de2e75e6a2a0c1f581) |

Live objects: mainnet factory [`CDHBJWNW…PNMBU`](https://stellar.expert/explorer/public/contract/CDHBJWNWL3TWRMJQVKXOYHOSYCD5GKTZRHN5LOUG7YPZL52N4LXPNMBU) ·
demo vault [`CCPIKTQQ…PPT4HU`](https://stellar.expert/explorer/public/contract/CCPIKTQQRD25VMHH22ID4Z62436UPHGTHVWYOAI2ANDL3BHAH4PPT4HU)

**What quantum safety costs in real money:** the entire lifecycle above — every ML-DSA verification
included — cost about **1 XLM of fees in total (~$0.11)**. An owner check-in is 12,566 stroops,
about a tenth of a cent. The expensive line is storage rent for writing post-quantum keys, not
cryptography. Quantum-safe money on Stellar is not a future premium feature — it is already nearly free.

The same lifecycle also ran end-to-end on testnet, where the live app operates:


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

The build rests on two things Stellar ships natively: **CAP-87** (ML-DSA-65 verification inside Soroban, FIPS 204) and **smart-account programmability** — the two tracks of the 2026 mixtape this project connects directly. The quantum-preparedness gap is a Stellar-specific window, and Lattice Will is built precisely into it: when Stage 2 arrives, the will layer — heir claims, silence timers, sealed letters — remains the part Stellar's plan doesn't answer at all.


## Design choices, defended

Three deliberate decisions, because judges comparing PQ projects will ask:

**Why ML-DSA-65 and not 87?** ML-DSA-65 is NIST's primary recommended parameter set (security category 3) for general use — the same margin the ecosystem treats as the baseline for long-term protection. An ML-DSA-65 signature is already 3,309 bytes inside every owner transaction; moving to category 5 (87) inflates keys and signatures further and raises fees for every user action, for a threat-model gain that is marginal against the actual attack window. This is a cost-versus-margin engineering decision, documented — not a capability gap: CAP-87 supports all three parameter sets natively, and the vault's key type is a contract parameter, not a hardcoded constant of the design.

**Why doesn't funding the vault close your old Stellar account automatically?** Closing is optional: once everything is in the vault you can close the old account from the app, but it never happens by default. Lattice Will is not an account-migration tool, and forced closing is the wrong primitive for living users. Migration tools answer "move my whole identity in one shot" — a one-time event with irreversible consequences (closing destroys the account's history, trustlines and any in-flight relationships). Lattice Will answers a different question: "keep my savings quantum-safe while I'm alive, and guarantee succession when I'm not." You fund the vault like you'd fund a savings account — the checking account stays open while you still use it, and you close it only if you choose to. The products look adjacent but solve different problems; only one of them has heirs.

**Why is inheritance the product and not a feature?** Because the PQ projects we found on Stellar — wallets, migration safes, escrow — answer "how do I control my money post-quantum." Control was never the hard human problem: keys get lost, owners die, families get locked out of six figures because a seed phrase died with its owner. The silence timer, multi-heir split claims, challenge window and sealed letters are the machinery Stellar wills already use with Ed25519 keys; Lattice Will puts them behind post-quantum keys — and they're the part that remains necessary even after Stellar's own Stage 2 upgrades arrive. When accounts go quantum-safe at the protocol level, migration tools become obsolete. Wills don't.

## Honest limitations

The live app runs on testnet; one full inheritance ran on mainnet as proof (above). Not audited. Transaction fee payment is still Ed25519 — only vault control is post-quantum, which is inherent until Stage 2, not a shortcut. Keys live in the browser. All documented in the README.

## How to run

`cd web && npm ci && npm run dev` for the app, `npm run e2e` for the full testnet run. Full details in the README.