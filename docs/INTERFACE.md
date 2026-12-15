# Lattice Will — contract interface

Contract-side source of truth for clients (web app, scripts). Contracts live in
`/contracts`; a reference JS client lives in `scripts/lib/lattice.mjs`.

Network: **Stellar testnet** (Protocol 30), passphrase `Test SDF Network ; September 2015`,
RPC `https://soroban-testnet.stellar.org`.

## Testnet contract IDs

| What | ID | Deploy tx |
|---|---|---|
| Factory | [`CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN`](https://stellar.expert/explorer/testnet/contract/CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN) | [`50e1e199…`](https://stellar.expert/explorer/testnet/tx/50e1e1999609899fa10af83851037a5249440b40ed345d720dc0f61efc30507d) |
| Vault Wasm hash (deployed per user by the factory) | `4a210cb6f013c4ad3e2ea9fd8ae26460a134f372d412bec702db09743657e94f` | [`d88f45ae…`](https://stellar.expert/explorer/testnet/tx/d88f45ae725aea1ea3071db2783dcbd5f1eee12636fe91ce40a78fd381b0aa83) |
| Step 0 ML-DSA probe | [`CC5DNDJTU5PBSGJID2B2Z2OYYQZGA6LUM6Q62RSTRIS4VAMAHOHA6JX6`](https://stellar.expert/explorer/testnet/contract/CC5DNDJTU5PBSGJID2B2Z2OYYQZGA6LUM6Q62RSTRIS4VAMAHOHA6JX6) | [`5c83d993…`](https://stellar.expert/explorer/testnet/tx/5c83d9930fca1a728128408ea1621132c92536a4e1f61233113965de2bc3db9b) |
| Bench probe (ML-DSA-65 vs Ed25519 verify, fee comparison) | [`CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC`](https://stellar.expert/explorer/testnet/contract/CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC) | [`d799a23c…`](https://stellar.expert/explorer/testnet/tx/d799a23cc761d69f9635a16f7416334e0dc626e323a3929225d8014c87532a8a) |
| Example demo vault (created by the factory in the e2e run) | [`CBTWSPVYP5NWSKNEJESPRSXBKPPI2SRGLKLHH5LHOV3736RP53T7RNW6`](https://stellar.expert/explorer/testnet/contract/CBTWSPVYP5NWSKNEJESPRSXBKPPI2SRGLKLHH5LHOV3736RP53T7RNW6) | [`37c6ff6a…`](https://stellar.expert/explorer/testnet/tx/37c6ff6a0b952db85bedc93675fd038face34c90884aa10210ad9b0162831188) |
| XLM (native SAC) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | — |
| USDC (Circle testnet SAC, issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`) | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` | — |

If a contract is redeployed, this table is updated in the same commit. Every function has a real testnet tx with its measured fee and size in [`TESTNET_RUN.md`](TESTNET_RUN.md).

## Who signs what

Three kinds of signer:

- **Fee payer** — any ordinary Ed25519 `G…` account. Builds, pays for and signs the
  Stellar transaction (normal tx signature). Never controls vault funds.
- **Owner** — ML-DSA-65 key (1952-byte public key, 3309-byte signature). Its signature is
  passed as a contract **argument** and verified on-chain with CAP-87 `verify_sig_ml_dsa_65`.
- **Heir** — a second ML-DSA-65 key, same format, also passed as an argument.

Because ML-DSA signatures are arguments, any fee payer can submit an owner/heir action;
the owner's G account does not need to be the one paying.

The **user** `G…` address in the factory is the classic account the funds come from. It
must authorize `create` / `move_funds` with normal Soroban auth (simplest: make the user
the transaction source, so source-account auth covers the token transfers too — one tap,
one Ed25519 signature).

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

- `nonce` starts at 0 for the `init` signature; the constructor consumes it, so a fresh
  vault has `nonce = 1`. Every successful owner/heir action increments it by 1, so each
  signature is single-use (replay fails verification).
- `key_hash(pk) = SHA-256(pk bytes)` — 32 bytes, encoded as `ScVal::Bytes`.
- `Option<x>` = `ScVal::Void` for `None`, else the value itself.
- `u64` = `ScVal::U64`, `i128` = `ScVal::I128`, `bool` = `ScVal::Bool`, addresses = `ScVal::Address`.
- Clients can call the read-only `digest(action, args)` on a vault to double-check their
  own encoding (it uses the current nonce). A test pins a JS-produced vector
  (`digest_matches_js_client_vector`).

| Function | `action` | `args` (in order) | Signed by |
|---|---|---|---|
| vault constructor (via `factory.create`) | `init` | `[key_hash(owner_pk), Option<key_hash(heir_pk)>, period: u64, demo: bool]`, nonce 0, vault = `factory.vault_address(user)` | owner |
| `check_in` | `check_in` | `[]` | owner |
| `spend` | `spend` | `[token: Address, to: Address, amount: i128]` | owner |
| `set_heir` | `set_heir` | `[Option<key_hash(heir_pk)>]` | owner |
| `set_period` | `set_per` | `[period: u64]` | owner |
| `rotate_owner` | `rotate` | `[key_hash(new_pk)]` | owner **and** new key (same digest) |
| `cancel_claim` | `cancel` | `[]` | owner |
| `open_claim` | `claim` | `[]` | heir |
| `finish_claim` | `finish` | `[]` | heir |

## Factory

Holds no funds: transfers go straight from the user to the vault.

| Function | Args | Returns | Auth |
|---|---|---|---|
| `__constructor` | `vault_wasm: BytesN<32>` | — | deployer |
| `create` | `user: Address, owner_pk: BytesN<1952>, heir_pk: Option<BytesN<1952>>, period: u64, demo: bool, owner_sig: BytesN<3309>, assets: Vec<(Address, i128)>` | `Address` (vault) | `user` (Soroban auth); `owner_sig` = owner ML-DSA over `init` |
| `move_funds` | `user: Address, assets: Vec<(Address, i128)>` | `Address` (vault) | `user` |
| `vault_of` | `user: Address` | `Option<Address>` | none (read) |
| `vault_address` | `user: Address` | `Address` — deterministic C address the user's vault has / will have | none (read) |
| `vault_wasm` | — | `BytesN<32>` | none (read) |

- **One tap** = `create(..., assets=[(XLM_SAC, x), (USDC_SAC, y)])`: deploys the vault and moves
  both assets in one transaction. Later top-ups use `move_funds`.
- One vault per user: the vault address is derived from `sha256(xdr(user))` as salt.
- `assets` may be empty. Amounts are in stroops (7 decimals for both XLM and USDC).
  Leave the account's XLM reserve + fee buffer when moving XLM.

## Vault

| Function | Args | Returns | Auth |
|---|---|---|---|
| `__constructor` | `owner_pk: BytesN<1952>, heir_pk: Option<BytesN<1952>>, period: u64, demo: bool, owner_sig: BytesN<3309>` | — | owner (`init`) |
| `check_in` | `sig: BytesN<3309>` | — | owner |
| `spend` | `token: Address, to: Address, amount: i128, sig: BytesN<3309>` | — | owner |
| `deposit` | `from: Address, assets: Vec<(Address, i128)>` | — | `from` (Soroban auth) |
| `set_heir` | `heir_pk: Option<BytesN<1952>>, sig: BytesN<3309>` | — | owner (`None` removes the heir) |
| `set_period` | `period: u64, sig: BytesN<3309>` | — | owner |
| `rotate_owner` | `new_pk: BytesN<1952>, sig: BytesN<3309>, new_sig: BytesN<3309>` | — | owner + new key |
| `cancel_claim` | `sig: BytesN<3309>` | — | owner |
| `open_claim` | `heir_sig: BytesN<3309>` | — | heir |
| `finish_claim` | `heir_sig: BytesN<3309>` | — | heir |
| `state` | — | `VaultState` | none (read) |
| `owner_pk` | — | `BytesN<1952>` | none (read) |
| `heir_pk` | — | `Option<BytesN<1952>>` | none (read) |
| `digest` | `action: Symbol, args: Vec<Val>` | `BytesN<32>` | none (read) |

Vault balances: read them from the token contracts (`balance(vault)` on the XLM / USDC SAC).

### Timer and claim rules

- `period` (seconds): 30 days (2,592,000) to 2 years (730 days, 63,072,000). Default 180 days
  (15,552,000). **Demo vaults** (`demo = true`, fixed at creation) also allow down to 120 s.
- `deadline = last_check_in + period`.
- **Every owner-signed action counts as a check-in**: `check_in`, `spend`, `set_heir`,
  `set_period`, `rotate_owner`, `cancel_claim` all set `last_check_in = now` and cancel any
  open claim.
- Heir flow: `open_claim` (any time, heir signature; alerts the owner) → `finish_claim`
  (only when a claim is open **and** `now >= deadline`). On finish the heir key becomes the
  owner key, the heir slot is cleared, and the timer restarts. The new owner then uses
  `spend` with their key.
- Owner can cancel (`cancel_claim` or any owner action) any time until the heir finishes.

### `VaultState` (from `state()`)

| Field | Type | Meaning |
|---|---|---|
| `owner_key_hash` | `BytesN<32>` | SHA-256 of owner pk |
| `heir_key_hash` | `Option<BytesN<32>>` | SHA-256 of heir pk, or none |
| `period` | `u64` | silence period, seconds |
| `last_check_in` | `u64` | ledger timestamp of last owner action |
| `deadline` | `u64` | `last_check_in + period` |
| `claim_opened_at` | `Option<u64>` | when the heir opened a claim, if open |
| `claimable` | `bool` | claim open **and** `now >= deadline` (heir can `finish_claim`) |
| `nonce` | `u64` | next nonce to sign with |
| `demo` | `bool` | demo vault (2-minute timer allowed) |

UI states: *active* (no claim) → *claim pending* (`claim_opened_at` set, `!claimable`) →
*claimable* (`claimable`) → after `finish_claim`, *active* again under the heir's key.
`state()` reads the timestamp of the simulation ledger, so `claimable` is accurate as of
the latest ledger.

## Errors

Contract errors surface as `Error(Contract, #code)`. A bad or replayed ML-DSA signature
traps with `Error(Crypto, InvalidInput)`; missing Soroban auth with `Error(Auth, …)`.

Vault:

| Code | Name | When |
|---|---|---|
| 1 | `BadPeriod` | period outside the allowed range |
| 2 | `NoHeir` | `open_claim` / `finish_claim` with no heir set |
| 3 | `ClaimAlreadyOpen` | `open_claim` while a claim is open |
| 4 | `NoClaim` | `finish_claim` / `cancel_claim` with no open claim |
| 5 | `TimerRunning` | `finish_claim` before `deadline` |
| 6 | `BadAmount` | amount ≤ 0 in `spend` / `deposit` |
| 7 | `SameKey` | `rotate_owner` to the current key |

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
| `heir_set` | — | `Option<BytesN<32>>` heir key hash |
| `period_set` | — | `period: u64` |
| `owner_rotated` | — | new owner key hash |
| `claim_opened` | — | `claimable_at: u64` |
| `claim_cancelled` | — | `at: u64` |
| `claim_finished` | — | new owner key hash |

Factory:

| Event | Extra topics | Data |
|---|---|---|
| `vault_created` | `user` | `{ vault }` |
| `moved` | `user`, `token` | `{ vault, amount }` |
