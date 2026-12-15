# Testnet end-to-end run

Real Stellar **testnet** run of `scripts/e2e.mjs`. It calls every factory and vault function with freshly generated **TEST WALLETS** (testnet only, never for real funds). Reproduce it with `cd scripts && npm ci && node e2e.mjs <factoryId> <probeId>`. Each run makes new wallets, writes their secrets to the gitignored `scripts/out/`, and writes all results to `scripts/out/e2e-run.json`.

| | |
|---|---|
| Factory | [`CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN`](https://stellar.expert/explorer/testnet/contract/CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN) |
| Vault created by this run (demo, 120 s timer) | [`CBTWSPVYP5NWSKNEJESPRSXBKPPI2SRGLKLHH5LHOV3736RP53T7RNW6`](https://stellar.expert/explorer/testnet/contract/CBTWSPVYP5NWSKNEJESPRSXBKPPI2SRGLKLHH5LHOV3736RP53T7RNW6) |
| Bench probe (ML-DSA-65 vs Ed25519 verify) | [`CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC`](https://stellar.expert/explorer/testnet/contract/CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC) |
| TEST WALLET: user / owner fee payer (G, Ed25519) | [`GAQPWZJ7LRCLDGEWRKXFOFPPDT3G3QN2O2RE76C4BMD2KVV3HKGBACUN`](https://stellar.expert/explorer/testnet/account/GAQPWZJ7LRCLDGEWRKXFOFPPDT3G3QN2O2RE76C4BMD2KVV3HKGBACUN) |
| TEST WALLET: heir fee payer (G, Ed25519) | [`GBQBCJLFXTGAFJD5HK7F2J43NCKM6FSZGLVPVQB6UGJH3ERASUUIZW7R`](https://stellar.expert/explorer/testnet/account/GBQBCJLFXTGAFJD5HK7F2J43NCKM6FSZGLVPVQB6UGJH3ERASUUIZW7R) |

Fees are `feeCharged` from each tx result, in stroops (1 XLM = 10,000,000 stroops). Envelope is the signed tx XDR size, which includes the ML-DSA public key and signature when they are contract args. Inclusion fee was 100 stroops per op. Everything above that is Soroban resource and rent fees.

| Step | Tx | Fee (stroops) | Fee (XLM) | Envelope (bytes) | ML-DSA sigs in tx |
|---|---|---:|---:|---:|---:|
| classic: trustline+buy USDC | [`0d03e932…`](https://stellar.expert/explorer/testnet/tx/0d03e9325f8402ec965971679ea5aa78450e8ef74c9c6189edd33b75f69a77eb) | 200 | 0.0000200 | 332 | 0 |
| factory.create (one tap) | [`37c6ff6a…`](https://stellar.expert/explorer/testnet/tx/37c6ff6a0b952db85bedc93675fd038face34c90884aa10210ad9b0162831188) | 38,171,520 | 3.8171520 | 16,340 | 1 |
| factory.move_funds | [`cd1d5be4…`](https://stellar.expert/explorer/testnet/tx/cd1d5be435f4652180108e8aaae00b7a02fa65f46dfba3ba5b2edc65db8c334c) | 14,052 | 0.0014052 | 1,704 | 0 |
| vault.deposit | [`75148a64…`](https://stellar.expert/explorer/testnet/tx/75148a6451087aae4c9ba683d6cc099cd1dbb8deb0a37f8de0751fd7a260f652) | 7,688 | 0.0007688 | 1,028 | 0 |
| vault.check_in | [`df0710a0…`](https://stellar.expert/explorer/testnet/tx/df0710a03103a69fb585325f5f050baaac9646bafaab320a13d8c5bdf4b3ca5f) | 13,038 | 0.0013038 | 3,664 | 1 |
| vault.spend (XLM) | [`917484b3…`](https://stellar.expert/explorer/testnet/tx/917484b3e3aec98af36b76dea39f0f1a1c8c0e14a757948e027f052febdf017c) | 18,218 | 0.0018218 | 3,968 | 1 |
| vault.spend (USDC) | [`492054ba…`](https://stellar.expert/explorer/testnet/tx/492054ba3fdebcf7d23c6a3d5fa2df67aacd520efb77816e8934ffeb970c1a7b) | 18,442 | 0.0018442 | 4,012 | 1 |
| vault.set_period | [`793d8576…`](https://stellar.expert/explorer/testnet/tx/793d85768d1ffa76346ee3e3768d80df6b7802247b235f87cecb72cf08a10359) | 13,502 | 0.0013502 | 3,680 | 1 |
| vault.set_period | [`61b0ef3c…`](https://stellar.expert/explorer/testnet/tx/61b0ef3cf8e02fa8c79ac7c6f7d5fc30b700bd5ea173b9ba1c99a5a429abfc1e) | 13,502 | 0.0013502 | 3,680 | 1 |
| vault.set_heir (remove) | [`52136c3e…`](https://stellar.expert/explorer/testnet/tx/52136c3e4887ef070362d1159fa3ddac239189d336c306b788021ad2fa18b51f) | 12,396 | 0.0012396 | 3,668 | 1 |
| vault.set_heir | [`d6d302aa…`](https://stellar.expert/explorer/testnet/tx/d6d302aa45ad2a622f5b35f42ea571771ffe8034914b8961eaaea6d0d9a83be8) | 16,668,019 | 1.6668019 | 5,624 | 1 |
| vault.open_claim (heir) | [`7a0c10f8…`](https://stellar.expert/explorer/testnet/tx/7a0c10f88f00f7831e7d35c11ed8c94965a522c19ab6be5f66c73fe95a333a7f) | 421,673 | 0.0421673 | 3,668 | 1 |
| vault.cancel_claim | [`a0cfc2f3…`](https://stellar.expert/explorer/testnet/tx/a0cfc2f39065bd51cb0d3ce6a8ff593c69c94034c5555ea8947cd63237e4dfdf) | 13,277 | 0.0013277 | 3,668 | 1 |
| vault.open_claim (heir) | [`912af57f…`](https://stellar.expert/explorer/testnet/tx/912af57f8d19cad0b6e19e426b0551d7377f8b33ce03dc7c5184c33cd37ff7af) | 421,673 | 0.0421673 | 3,668 | 1 |
| vault.finish_claim (heir) | [`451c093d…`](https://stellar.expert/explorer/testnet/tx/451c093d7a38b5a3f8c186690574393fa31e8455e12e5b5deb9b16d1c96adf62) | 12,346 | 0.0012346 | 3,668 | 1 |
| vault.spend (heir as owner) | [`e377bf34…`](https://stellar.expert/explorer/testnet/tx/e377bf34eaa756eebf01b3e14ffe9914eb4c7247218bcbc84583487c714f6ab4) | 17,361 | 0.0017361 | 3,968 | 1 |
| vault.rotate_owner | [`e41505c7…`](https://stellar.expert/explorer/testnet/tx/e41505c7741a6a9f5da84f1bc477bd6ce9a794e319d53e4ed2fa264792cc51c6) | 24,919 | 0.0024919 | 8,948 | 2 |
| vault.check_in (rotated key) | [`ca5c6feb…`](https://stellar.expert/explorer/testnet/tx/ca5c6feb701e03a58273c11b2b06c3334bbf3511f9ea9eaf0241bb5a13689e52) | 12,181 | 0.0012181 | 3,664 | 1 |
| classic payment (Ed25519) | [`2cd36c98…`](https://stellar.expert/explorer/testnet/tx/2cd36c981da3ae3a32e1a8fa7bfe205629eb84db9a1b10b8665eb9a0b9a25c5f) | 100 | 0.0000100 | 216 | 0 |
| SAC transfer (Ed25519 auth) | [`5cba044e…`](https://stellar.expert/explorer/testnet/tx/5cba044e2fe570cff03487c2784f633f35aafdfd100f398fca0150c459f4c7d6) | 6,942 | 0.0006942 | 668 | 0 |
| probe ML-DSA-65 verify | [`4dfdb922…`](https://stellar.expert/explorer/testnet/tx/4dfdb92230c3fecd675ba3b8e14f376f962c5b8ed7fcebf3dec74c9130a88f90) | 14,316 | 0.0014316 | 5,688 | 0 |
| probe Ed25519 verify | [`84fd3798…`](https://stellar.expert/explorer/testnet/tx/84fd3798e4b48807dbd6fa338230573c26f95b21a83cb7bde8c6c41ffdfa7315) | 2,406 | 0.0002406 | 504 | 0 |

## Signature and key sizes

| Scheme | Public key | Signature | Probe verify tx fee |
|---|---:|---:|---:|
| ML-DSA-65 (FIPS 204, CAP-87 host fn) | 1,952 B | 3,309 B | 14,316 ([`4dfdb922…`](https://stellar.expert/explorer/testnet/tx/4dfdb92230c3fecd675ba3b8e14f376f962c5b8ed7fcebf3dec74c9130a88f90)) |
| Ed25519 | 32 B | 64 B | 2,406 ([`84fd3798…`](https://stellar.expert/explorer/testnet/tx/84fd3798e4b48807dbd6fa338230573c26f95b21a83cb7bde8c6c41ffdfa7315)) |

## Notes on the larger fees
- `factory.create` costs about 3.8 XLM. Most of that is one-time rent: it deploys the vault instance and stores the 1,952-byte owner and heir public keys.
- `set_heir` costs about 1.67 XLM when it adds a heir key, because it writes a new 1,952-byte persistent entry. Removing the heir is cheap.
- `open_claim` costs about 0.042 XLM because it reads the heir key and extends its storage TTL.
- Routine owner actions (check-in, spend, set_period, cancel_claim) cost 0.0012 to 0.0018 XLM.
