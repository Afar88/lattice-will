# Lattice Will — contract interface (v3: several heirs + sealed letters + public `refresh()`)

Contract-side source of truth for clients (web app, scripts). Contracts live in
`/contracts`; a reference JS client lives in `scripts/lib/lattice.mjs`.

Network: **Stellar testnet** (Protocol 30), passphrase `Test SDF Network ; September 2015`,
RPC `https://soroban-testnet.stellar.org`.

## Testnet contract IDs

| What | ID | Deploy tx |
|---|---|---|
| Factory (v3) | [`CCIIRDLZBPU37XQWRHJZ4CLK24AJMXHSXK54FUUAIY6UEMQWPFZNEQCK`](https://stellar.expert/explorer/testnet/contract/CCIIRDLZBPU37XQWRHJZ4CLK24AJMXHSXK54FUUAIY6UEMQWPFZNEQCK) | [`c5409629…`](https://stellar.expert/explorer/testnet/tx/c5409629e113b9c12bdb327e8ece9dc6e1dee34799219b842ba6a3de52d985cd) |
| Vault Wasm hash (v3, deployed per user by the factory) | `a18fd249d84af9867ac19a0966a46c33f40f00451bff21d0997c1c163b5fcc36` | [`9dab9f1d…`](https://stellar.expert/explorer/testnet/tx/9dab9f1ddb8a6509641b945f13a4674eb2d45e207d8ae469f277425afaecc974) (install) |
| Example vault A (1 heir, takeover + rotation) | [`CBDX5UA7VVXTQYMM26G3FQ4W4HGVGB6XGQAYOL62PQSKVL2CJZC7PYXW`](https://stellar.expert/explorer/testnet/contract/CBDX5UA7VVXTQYMM26G3FQ4W4HGVGB6XGQAYOL62PQSKVL2CJZC7PYXW) | e2e 2026-12-16 |
| Example vault B (3 heirs, letter, split, closed) | [`CDTO7LQUWWJO2IEIDJTCBOSDHXUWA7QKMW3OEHWR6HFZZHZVKXUJYYXA`](https://stellar.expert/explorer/testnet/contract/CDTO7LQUWWJO2IEIDJTCBOSDHXUWA7QKMW3OEHWR6HFZZHZVKXUJYYXA) | e2e 2026-12-16 |
| Step 0 ML-DSA probe | [`CCZAXYMKBMBCHCOHE7UZHYDHEMS7NYPFN4UCZIGI27RKIFLWANPTUH7V`](https://stellar.expert/explorer/testnet/contract/CCZAXYMKBMBCHCOHE7UZHYDHEMS7NYPFN4UCZIGI27RKIFLWANPTUH7V) | 2026-12-16 |
| Bench probe (ML-DSA-65 vs Ed25519 verify, fee comparison) | [`CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC`](https://stellar.expert/explorer/testnet/contract/CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC) | [`d799a23c…`](https://stellar.expert/explorer/testnet/tx/d799a23cc761d69f9635a16f7416334e0dc626e323a3929225d8014c87532a8a) |
| XLM (native SAC) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | — |
| USDC (Circle testnet SAC, issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`) | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` | — |

Superseded (do not use for new vaults): **v2** (no public `refresh()`) factory
`CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3`, vault Wasm
`f2837e6a4ea2dd448954b9fbe6fd78f704b1b17bd4afb2bac31d6d9e7654e06b`; **v1** (single heir) factory
`CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN`, vault Wasm
`4a210cb6f013c4ad3e2ea9fd8ae26460a134f372d412bec702db09743657e94f`.
The v2 measured run is preserved in [`TESTNET_RUN.md`](TESTNET_RUN.md); the v3 run is
[`e2e-verify-2026-12-19.log`](e2e-verify-2026-12-19.log).

If a contract is redeployed, this table is updated in the same commit. Every function has a
real testnet tx with its measured fee and size in [`TESTNET_RUN.md`](TESTNET_RUN.md).

## Who signs what

- **Fee payer** — any ordinary Ed25519 `G…` account. Builds, pays for and signs the
  Stellar transaction. Never controls vault funds.
- **Owner** — ML-DSA-65 key (1,952-byte public key, 3,309-byte signature). Its signature is
  a contract **argument**, verified on-chain with CAP-87 `verify_sig_ml_dsa_65`.
- **Heir `i`** — each heir has their own ML-DSA-65 key, same format, also an argument.

Because ML-DSA signatures are arguments, any fee payer can submit an owner/heir action.

The **user** `G…` address in the factory is the classic account the funds come from. It
must authorize `create` / `move_funds` with normal Soroban auth (simplest: make the user
the transaction source — one tap, one Ed25519 signature).

## Heirs

```rust
struct Heir {
    pk: BytesN<1952>,               // heir's ML-DSA-65 key (signs open_claim / finish_claim)
    payout: Address,                // where this heir's share goes in a 2+ heir split
    bps: u32,                       // share in basis points
    kem_pk: Option<BytesN<1184>>,   // ML-KEM-768 key the owner's app encrypts the letter to
}
```

As an argument (`Vec<Heir>`) each heir is an `ScVal::Map` with symbol keys in this order:
`bps` (U32), `kem_pk` (Bytes or Void), `payout` (Address), `pk` (Bytes). See `sv.heirs` in
the JS client.

Rules (checked by the constructor and `set_heirs`):
- 0 to 5 heirs (`TooManyHeirs`). An empty list means no will.
- If any heirs: every `bps` ≥ 1 and the sum is exactly 10,000 (`BadShareSum`).
- No two heirs with the same ML-DSA key (`DuplicateHeir`).
- **One heir** must therefore have 10,000 bps. That is the old single-heir mode: on finish the
  heir's key becomes the owner key (`set_heirs([heir])` replaces the v1 `set_heir`).
- The contract never uses `kem_pk`; it only stores it for the owner's app.

## ML-DSA signed payload (exact format)

Every owner/heir action signs a 32-byte digest:

```
digest = SHA-256( XDR( ScVal::Vec([
    Symbol("lw_v1"),          // domain separator
    Address(vault),           // the vault's C address (binds network + vault)
    U64(nonce),               // vault's current nonce (state().nonce)
    Symbol(action),           // see table below
    Vec(args),                // action args, ScVal list, see table below
]) ) )
```

The ML-DSA-65 signature is made over those 32 bytes with FIPS 204 **pure** `ML-DSA.Sign`
and context string `lattice-will/v1` (15 ASCII bytes). In `@noble/post-quantum`:
`ml_dsa65.sign(digest, secretKey, { context: utf8("lattice-will/v1") })`.

- `nonce` starts at 0 for `init`; the constructor consumes it, so a fresh vault has
  `nonce = 1`. Every successful owner/heir action increments it, so signatures are single-use.
- `key_hash(pk) = SHA-256(pk bytes)` — 32 bytes, `ScVal::Bytes`.
- `heirs_commitment(heirs)` = `Vec` of one `Vec([key_hash(pk), payout, U32(bps), sha256(kem_pk) or Void])`
  per heir, in list order. Changing any field of any heir changes the digest.
- `Option<x>` = `ScVal::Void` for `None`, else the value itself. `u32` = `U32`, `u64` = `U64`,
  `i128` = `I128`, `bool` = `Bool`, addresses = `Address`.
- Letters are signed by hash: `sha256(blob)`, so the signed payload stays small.
- Clients can call the read-only `digest(action, args)` on a vault to check their encoding.

| Function | `action` | `args` (in order) | Signed by |
|---|---|---|---|
| vault constructor (via `factory.create`) | `init` | `[key_hash(owner_pk), heirs_commitment(heirs), period: u64, demo: bool]`, nonce 0, vault = `factory.vault_address(user)` | owner |
| `check_in` | `check_in` | `[]` | owner |
| `spend` | `spend` | `[token: Address, to: Address, amount: i128]` | owner |
| `set_heirs` | `set_heirs` | `[heirs_commitment(heirs)]` | owner |
| `set_letter` | `set_letter` | `[heir_index: u32, sha256(blob): Bytes]` | owner |
| `clear_letter` | `clear_letter` | `[heir_index: u32]` | owner |
| `set_period` | `set_per` | `[period: u64]` | owner |
| `rotate_owner` | `rotate` | `[key_hash(new_pk)]` | owner **and** new key (same digest) |
| `cancel_claim` | `cancel` | `[]` | owner |
| `open_claim` | `claim` | `[heir_index: u32]` | heir `heir_index` |
| `finish_claim` | `finish` | `[heir_index: u32]` | heir `heir_index` |

### Pinned digest vectors

Checked by Rust tests and printed by `node scripts/vectors.mjs` (JS client), so the two
cannot drift. All use vault `CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN`.

| Test | Inputs | Digest |
|---|---|---|
| `digest_matches_js_client_vector` | nonce 5, `set_per`, `[600]` | `86f59da0339a9825c868e1d3a161e13c4ec0a58b0ccff665373309883503a0dd` |
| `set_heirs_digest_matches_js_client_vector` | nonce 7, `set_heirs`, heirs = `[{pk: 1952×0x01, payout: GAQPWZJ7LRCLDGEWRKXFOFPPDT3G3QN2O2RE76C4BMD2KVV3HKGBACUN, bps: 6000, kem_pk: 1184×0x02}, {pk: 1952×0x03, payout: GBQBCJLFXTGAFJD5HK7F2J43NCKM6FSZGLVPVQB6UGJH3ERASUUIZW7R, bps: 4000, kem_pk: None}]` | `ff4bce82cdf8c9a1a68c9f13f0166563e7bd3b2a20e3ad38f23247b9bebb81ce` |
| `set_letter_digest_matches_js_client_vector` | nonce 8, `set_letter`, heir_index 1, blob = 2048×0x2a | `b5cc6f2f5ab80f5f7a5b4ba2db77aed7b010d26d658bc4ffdd6461b7fb9a6c85` |

## Factory

Holds no funds: transfers go straight from the user to the vault.

| Function | Args | Returns | Auth |
|---|---|---|---|
| `__constructor` | `vault_wasm: BytesN<32>` | — | deployer |
| `create` | `user: Address, owner_pk: BytesN<1952>, heirs: Vec<Heir>, period: u64, demo: bool, owner_sig: BytesN<3309>, assets: Vec<(Address, i128)>` | `Address` (vault) | `user` (Soroban auth); `owner_sig` = owner ML-DSA over `init` |
| `move_funds` | `user: Address, assets: Vec<(Address, i128)>` | `Address` (vault) | `user` |
| `vault_of` | `user: Address` | `Option<Address>` | none (read) |
| `vault_address` | `user: Address` | `Address` — deterministic C address the user's vault has / will have | none (read) |
| `vault_wasm` | — | `BytesN<32>` | none (read) |

- **One tap** = `create(..., assets=[(XLM_SAC, x), (USDC_SAC, y)])`: deploys the vault and moves
  both assets in one transaction. Later top-ups use `move_funds`.
- One vault per user: the vault address is derived from `sha256(xdr(user))` as salt.
- `assets` may be empty. Amounts are in stroops (7 decimals for XLM and USDC).
- Bad heir lists fail inside the vault constructor with the vault's error code.

## Vault

| Function | Args | Returns | Auth |
|---|---|---|---|
| `__constructor` | `owner_pk: BytesN<1952>, heirs: Vec<Heir>, period: u64, demo: bool, owner_sig: BytesN<3309>` | — | owner (`init`) |
| `check_in` | `sig` | — | owner |
| `spend` | `token: Address, to: Address, amount: i128, sig` | — | owner |
| `deposit` | `from: Address, assets: Vec<(Address, i128)>` | — | `from` (Soroban auth) |
| `set_heirs` | `heirs: Vec<Heir>, sig` | — | owner. Replaces the whole list; `[]` removes all heirs |
| `set_letter` | `heir_index: u32, blob: Bytes, sig` | — | owner. `blob` ≤ 6,144 bytes |
| `clear_letter` | `heir_index: u32, sig` | — | owner |
| `set_period` | `period: u64, sig` | — | owner |
| `rotate_owner` | `new_pk: BytesN<1952>, sig, new_sig` | — | owner + new key |
| `cancel_claim` | `sig` | — | owner |
| `open_claim` | `heir_index: u32, heir_sig` | — | heir `heir_index` |
| `finish_claim` | `heir_index: u32, tokens: Vec<Address>, heir_sig` | — | heir `heir_index` (any listed heir, not only the opener) |
| `distribute` | `token: Address` | — | none (anyone; only after the vault closed) |
| `refresh` | — | — | none (anyone; public maintenance, see below) |
| `state` | — | `VaultState` | none (read) |
| `owner_pk` | — | `BytesN<1952>` | none (read) |
| `heirs` | — | `Vec<Heir>` | none (read) |
| `letter` | `heir_index: u32` | `Option<Bytes>` | none (read) |
| `digest` | `action: Symbol, args: Vec<Val>` | `BytesN<32>` | none (read) |

All `sig` / `heir_sig` / `new_sig` are `BytesN<3309>`. Vault balances: read `balance(vault)`
on the XLM / USDC SAC.

### Timer and claim rules

- `period` (seconds): 30 days (2,592,000) to 2 years (63,072,000). Default 180 days
  (15,552,000). **Demo vaults** (`demo = true`, fixed at creation) also allow down to 120 s.
- `deadline = last_check_in + period`.
- **Every owner-signed action counts as a check-in**: `check_in`, `spend`, `set_heirs`,
  `set_letter`, `clear_letter`, `set_period`, `rotate_owner`, `cancel_claim` all set
  `last_check_in = now` and cancel any open claim.
- Any listed heir can `open_claim(heir_index)`. One claim at a time. Then any listed heir
  can `finish_claim` once `now >= deadline`.
- **One heir (10,000 bps):** takeover. The heir's key becomes the owner key, the heir list and
  that heir's letter are cleared, the timer restarts. `tokens` is ignored.
- **Two or more heirs:** the vault splits the full balance of each token in `tokens` and then
  **closes**. Heir `i` gets `floor(balance × bps_i / 10000)`; the last heir in the list gets
  `balance − (sum paid to the others)`, so rounding dust goes to the last heir and nothing is
  left behind. Pass every asset the vault holds, e.g. `[XLM_SAC, USDC_SAC]` (the contract
  cannot list token balances by itself).
- **Closed vault:** every owner/heir action, `deposit` and `finish_claim` fail with
  `VaultClosed`. Reads still work. If tokens arrive later (a plain SAC transfer cannot be
  blocked) or a token was left out of `tokens`, anyone can call `distribute(token)` to split
  it by the same shares.
- Each SAC payout to a classic `G…` payout address needs that account to exist and, for
  USDC, to have a USDC trustline. Otherwise the whole `finish_claim` fails and can be
  retried once fixed (the claim stays open).
- **Storage lifetime vs. long silence timers.** Soroban caps storage entries at ~180 days of
  ledgers (`TTL_EXTEND_TO = 3,110,400`); timers can run to 2 years. An unauthenticated
  `refresh()` lets anyone (e.g. a watcher, or the heir) re-`bump()` the vault, heir list
  and letters before archiving. Without it, a vault can be lost to archiving during a
  silence; with it, one cheap tx by anyone keeps it alive. `refresh` is safe: it spends only
  the caller's fee and changes no state.

### Sealed letters

- One letter per heir index, opaque bytes, at most **6,144 bytes** (`LetterTooLarge`).
  `heir_index` must exist (`NotAnHeir`).
- Chain storage is public. The app encrypts in the browser to the heir's `kem_pk`
  (ML-KEM-768 + AES-256-GCM); the contract never reads the content. Example layout used by
  `scripts/e2e.mjs`: `kem_ciphertext (1088) ‖ iv (12) ‖ AES-GCM ciphertext+tag`.
- `set_heirs` keeps a letter only if the heir at that index keeps the same `pk` **and**
  `kem_pk`; otherwise the letter is deleted (it was encrypted to a key that is gone).

### `VaultState` (from `state()`)

| Field | Type | Meaning |
|---|---|---|
| `owner_key_hash` | `BytesN<32>` | SHA-256 of owner pk |
| `heir_count` | `u32` | number of heirs (0–5) |
| `period` | `u64` | silence period, seconds |
| `last_check_in` | `u64` | ledger timestamp of last owner action |
| `deadline` | `u64` | `last_check_in + period` |
| `claim_opened_at` | `Option<u64>` | when a claim was opened, if open |
| `claim_opened_by` | `Option<u32>` | heir index that opened it |
| `claimable` | `bool` | claim open **and** `now >= deadline` |
| `nonce` | `u64` | next nonce to sign with |
| `demo` | `bool` | demo vault (2-minute timer allowed) |
| `closed` | `bool` | split done; vault no longer accepts actions |

UI states: *active* → *claim pending* (`claim_opened_at` set, `!claimable`) → *claimable* →
after `finish_claim`: *active under the heir's key* (1 heir) or *closed* (2+ heirs).

## Errors

Contract errors surface as `Error(Contract, #code)`. A bad or replayed ML-DSA signature
traps with `Error(Crypto, InvalidInput)`; missing Soroban auth with `Error(Auth, …)`.
Codes 1–7 are unchanged from v1.

Vault:

| Code | Name | When |
|---|---|---|
| 1 | `BadPeriod` | period outside the allowed range |
| 2 | `NoHeir` | `open_claim` / `finish_claim` with no heirs set |
| 3 | `ClaimAlreadyOpen` | `open_claim` while a claim is open |
| 4 | `NoClaim` | `finish_claim` / `cancel_claim` with no open claim |
| 5 | `TimerRunning` | `finish_claim` before `deadline` |
| 6 | `BadAmount` | amount ≤ 0 in `spend` / `deposit` |
| 7 | `SameKey` | `rotate_owner` to the current key |
| 8 | `BadShareSum` | heir shares don't sum to 10,000 or a share is 0 |
| 9 | `TooManyHeirs` | more than 5 heirs |
| 10 | `VaultClosed` | any action on a closed vault |
| 11 | `NotAnHeir` | `heir_index` out of range (claims, letters) |
| 12 | `LetterTooLarge` | letter over 6,144 bytes |
| 13 | `DuplicateHeir` | two heirs with the same ML-DSA key |
| 14 | `VaultOpen` | `distribute` before the vault closed |

A claim signed by a key that is not the heir at `heir_index` fails signature verification
(`Error(Crypto, InvalidInput)`).

Factory:

| Code | Name | When |
|---|---|---|
| 1 | `VaultExists` | user already has a vault |
| 2 | `NoVault` | `move_funds` before `create` |
| 3 | `BadAmount` | amount ≤ 0 |

## Events

Topics start with the event name in snake_case (Soroban `#[contractevent]` default).

Vault:

| Event | Extra topics | Data |
|---|---|---|
| `checked_in` | — | `deadline: u64` (emitted by every owner action) |
| `deposited` | `token` | `{ from, amount }` |
| `spent` | `token` | `{ to, amount }` |
| `heirs_set` | — | `heir_count: u32` |
| `letter_set` | `heir_index` | `{ len: u32, hash: BytesN<32> }` (sha256 of the blob) |
| `letter_cleared` | — | `heir_index: u32` |
| `period_set` | — | `period: u64` |
| `owner_rotated` | — | new owner key hash |
| `claim_opened` | `heir_index` | `{ claimable_at: u64 }` |
| `claim_cancelled` | — | `at: u64` |
| `claim_finished` | — | new owner key hash (1-heir takeover) |
| `closed` | — | `at: u64` (2+ heir split) |
| `paid` | `token`, `heir_index` | `{ to, amount }` (one per heir per token) |

Factory:

| Event | Extra topics | Data |
|---|---|---|
| `vault_created` | `user` | `{ vault }` |
| `moved` | `user`, `token` | `{ vault, amount }` |
