# Web client testnet run (v2 contracts)

Real Stellar **testnet** run of `web/scripts/web-e2e.ts`, which drives the web app's own client code (`src/lib/vault.ts`, `src/lib/pq.ts`) against the **v2** factory (up to 5 heirs, shares, sealed letters). Fresh **TEST WALLETS**, testnet only, never real funds.

Run on 2026-12-15, about 14:15–14:20 WAT. Reproduce: `cd web && npm ci && npm run e2e` (about 4 minutes; it waits out the 2-minute demo timer).

| | |
|---|---|
| Factory (v2) | [`CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3`](https://stellar.expert/explorer/testnet/contract/CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3) |
| Vault (demo, 120 s timer) | [`CBDLWAVMZYQQAKAZI6OC53E2X2P7UOSXGV5ECVSZTWDSECFZJPZRAU6P`](https://stellar.expert/explorer/testnet/contract/CBDLWAVMZYQQAKAZI6OC53E2X2P7UOSXGV5ECVSZTWDSECFZJPZRAU6P) |
| TEST WALLET: user / owner fee payer | [`GB5HQBVESKUIGGW5ZWWPCLQMXA4AGBAD5GCTGWKOD6RIRXMIYHWMXJCH`](https://stellar.expert/explorer/testnet/account/GB5HQBVESKUIGGW5ZWWPCLQMXA4AGBAD5GCTGWKOD6RIRXMIYHWMXJCH) |
| TEST WALLET: heir fee payer | [`GDENRGKA7HOSQQVSALGYWT6GULJFCMYEUJRXOBAPWYCI6KDBUWORRGL7`](https://stellar.expert/explorer/testnet/account/GDENRGKA7HOSQQVSALGYWT6GULJFCMYEUJRXOBAPWYCI6KDBUWORRGL7) |
| TEST WALLET: heir 0 payout (60%) | [`GA7MAYX5SAOLMKBZXMTILEICSGLOMWNS7XXYIYO5VPMKYBJBQZH6FHNU`](https://stellar.expert/explorer/testnet/account/GA7MAYX5SAOLMKBZXMTILEICSGLOMWNS7XXYIYO5VPMKYBJBQZH6FHNU) |
| TEST WALLET: heir 1 payout (40%) | [`GDQFZE2DU53JUEULSW3NROG4RWK33WFZD3X4JNF7XDDSG6U4ANM3O5ML`](https://stellar.expert/explorer/testnet/account/GDQFZE2DU53JUEULSW3NROG4RWK33WFZD3X4JNF7XDDSG6U4ANM3O5ML) |

| Step | Tx | Fee (XLM) | Envelope (bytes) |
|---|---|---:|---:|
| create + one-tap move (100 XLM) | [`2b63f264…`](https://stellar.expert/explorer/testnet/tx/2b63f26423f7361d59772d9d6e83ae4b6487ae99abe3b624832d1010ccbd3a64) | 2.2049735 | 11,924 |
| set_heirs (2 heirs 60/40 + KEM keys) | [`79130d94…`](https://stellar.expert/explorer/testnet/tx/79130d941d003972ff4d4cf4493e8b0d1e2e03d825e44fcbeb57665352a2b653) | 5.8547476 | 10,296 |
| set_letter heir 1 (1204 B sealed) | [`c2995083…`](https://stellar.expert/explorer/testnet/tx/c2995083d661ae6f9d9e014c6b0703bddb4a5ec5a5218bda59357a21cdfca8d7) | 1.1510539 | 5,120 |
| check_in | [`0b07fb26…`](https://stellar.expert/explorer/testnet/tx/0b07fb26d9e8ffdf164274da254b82daa1a90999927b33302ada110ff4d8cfe7) | 0.0012757 | 3,896 |
| open_claim (heir 1) | [`eb33e054…`](https://stellar.expert/explorer/testnet/tx/eb33e054a126a07266e19e133a971acf57dd47237d4d477e0c3469e892c3b2c1) | 0.0823756 | 3,908 |
| finish_claim (2-heir split, vault closes) | [`54b3c9ed…`](https://stellar.expert/explorer/testnet/tx/54b3c9ed7cfaa09a14f4b94d46961250b3baba9186fa5d9b12a06c4da845e6a0) | 0.0021223 | 4,200 |

Checks the run made (all passed; the script exits on any failure):

- set_heirs digest matches vault.digest() on chain (c8fe9dad9110f568…)
- heirs() reads back 2 heirs, bps 6000/4000, kem_pk 1184/1184 bytes
- early finish_claim rejected: "The owner's timer has not run out yet. Try again after it does."
- split of 100 XLM: heir 0 got 60 (60%), heir 1 got 40 (40%)
- vault closed = true, vault XLM left = 0
- letter(1) read from chain (1204 B) and decrypted with heir 1's ML-KEM-768 key
- heir 0 key cannot open heir 1 letter

Notes:
- `create + one-tap move` here has no heirs (they are added next with `set_heirs`), so it costs less than the v1 run's create (3.79 XLM, below), which stored a heir key.
- `set_heirs` with 2 heirs writes 2 × 1,952-byte ML-DSA keys and 2 × 1,184-byte ML-KEM keys to storage; that is most of its 5.85 XLM.
- `set_letter` stores the 1,204-byte sealed letter (1,088-byte ML-KEM ciphertext + 12-byte IV + AES-256-GCM text and tag).
- The digest check script `npm run check:digests` reproduces all three pinned vectors from `docs/INTERFACE.md` (`set_per`, `set_heirs`, `set_letter`): all OK.

## UI click-through on testnet (headless Chromium, 390 × 844 phone viewport)

The built app (`vite preview`) was driven through the real UI with a fresh test wallet: make key → one-tap move of 200 XLM with the 2-minute demo timer → add 2 heirs with “Make test wallet” payouts, slider to 60/40, download both heir kits → save heirs → seal a letter to heir 2 → “I'm still here” → open heir 2's kit on the Claim tab → open claim → open letter (decrypted correctly) → wait → finish claim (vault closed, 0 XLM left). No page errors.

- Vault: [`CCZ4ZZQZ…SINK3`](https://stellar.expert/explorer/testnet/contract/CCZ4ZZQZRH3VS5DY6VAMWQNC76K4C2DAP4DBG4D45H545MFMJCXSINK3)
- open_claim from the UI: [`9d9a67e9…`](https://stellar.expert/explorer/testnet/tx/9d9a67e904c5b27b81c58739fdf5e55e184cfbf8cac540eb4be52357ef070760) · finish_claim from the UI: [`e3278100…`](https://stellar.expert/explorer/testnet/tx/e3278100cb203addce99089767ca8b23120ad3a09da556b6c04b1e81204d8c23)
- UI fees shown: set_heirs 5.8697 XLM, open_claim 0.0826 XLM, finish_claim 0.0021 XLM. Payout balances were checked in the scripted run above, not in the UI run.

## Previous run (v1 contracts, single heir)

Superseded: the landing page now cites the v2 run above. Kept for the record.

Earlier real Stellar **testnet** run of `web/scripts/web-e2e.ts`, which drives the web app's own client (`src/lib/vault.ts`) against Devin's factory `CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN`. Fresh **TEST WALLETS**, testnet only.

- Vault (demo, 120 s timer): [`CBOGSVTSWVE2RTWPIUOTQFIQFNXSCO5PIUGXAESVUOUI3LJJSM67SFRT`](https://stellar.expert/explorer/testnet/contract/CBOGSVTSWVE2RTWPIUOTQFIQFNXSCO5PIUGXAESVUOUI3LJJSM67SFRT)
- TEST WALLET user: `GD7KQ67YN6FKC4XD7L4Z37SU6WANASCI25CYLE3WOGQUWM26ZJ6MVL5T`  ·  TEST WALLET heir payer: `GBERODFNJLLKIJVARZVNAL4JZ5HPRCETB6FAN2WLYWHKWBC4GBADTSOR`

| Step | Tx | Fee (XLM) | Envelope (bytes) |
|---|---|---:|---:|
| create + one-tap move (100 XLM) | [`fe709021…`](https://stellar.expert/explorer/testnet/tx/fe709021ae9a34d3607a45f56eb3433ba22e706243bf10bbdbd13021417b3182) | 3.7890094 | 15,748 |
| move_funds (top-up 10 XLM) | [`ce90340b…`](https://stellar.expert/explorer/testnet/tx/ce90340be7446f1d9b48a528fedd1914889cf00d535f71a8c2653a4e2dca75a4) | 0.0008100 | 1,152 |
| check_in | [`2a4389fd…`](https://stellar.expert/explorer/testnet/tx/2a4389fdf88121e6251a3906aa36444214b9644655c8196134c39314fd15b3e6) | 0.0013038 | 3,664 |
| spend 5 XLM | [`fb04767a…`](https://stellar.expert/explorer/testnet/tx/fb04767adb8664a90637e6c295675655004273586fa0baddc8ead2798ccb2365) | 0.0018218 | 3,968 |
| open_claim (heir) | [`43a1c710…`](https://stellar.expert/explorer/testnet/tx/43a1c7107141d7e4e99acbca0771822d610ca5ba3c7b1b60598a555a248db792) | 0.0422034 | 3,668 |
| finish_claim (heir) | [`fba44fd1…`](https://stellar.expert/explorer/testnet/tx/fba44fd1b3f1503209859232ea6f6e0a7da5dea9340255f0cf999e22dc876d05) | 0.0012346 | 3,668 |
| spend 1 XLM (heir now owner) | [`da134dfb…`](https://stellar.expert/explorer/testnet/tx/da134dfb72fe2af675ed4743d2a245f3b286f033b03d85f08e8d83a9c10e951a) | 0.0017361 | 3,968 |

Also checked: an owner action signed with the heir key was rejected (`Error(Crypto, InvalidInput)`), and `finish_claim` before the timer ran out was rejected (`TimerRunning`).
Final vault balance: 104 XLM; heir slot cleared after the claim.

Run it: `cd web && npm ci && npx tsx scripts/web-e2e.ts`.
