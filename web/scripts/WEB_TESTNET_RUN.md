# Web client testnet run

Real Stellar **testnet** run of `web/scripts/web-e2e.ts`, which drives the web app's own client (`src/lib/vault.ts`) against Devin's factory `CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN`. Fresh **TEST WALLETS**, testnet only.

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
