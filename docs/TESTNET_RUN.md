# Testnet end-to-end run

Real Stellar **testnet** run of `scripts/e2e.mjs` against the **v2** contracts (several
heirs + sealed letters). It calls every factory and vault function with freshly generated
**TEST WALLETS** (testnet only, never for real funds). Reproduce with
`cd scripts && npm ci && node e2e.mjs <factoryId> <probeId>`. Each run makes new wallets,
writes their secrets to the gitignored `scripts/out/`, and writes all results to
`scripts/out/e2e-run.json`.

| | |
|---|---|
| Factory (v2) | [`CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3`](https://stellar.expert/explorer/testnet/contract/CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3) |
| Vault Wasm hash (v2) | `f2837e6a4ea2dd448954b9fbe6fd78f704b1b17bd4afb2bac31d6d9e7654e06b` |
| Vault A (demo, 1 heir: takeover then key rotation) | [`CB3O53J6BUJOTC5MR5EQMXZWPKH7NDKPOI7W5CIUNXSD6KDCIKCJVSL5`](https://stellar.expert/explorer/testnet/contract/CB3O53J6BUJOTC5MR5EQMXZWPKH7NDKPOI7W5CIUNXSD6KDCIKCJVSL5) |
| Vault B (demo, 3 heirs with ML-KEM keys, ~2 KB letter, split, closed) | [`CC7RH4Q5CLFJ6POYEGMVQEQMSKZAZ35Z4UJPSHTDBA4CQVQJO45EMUBG`](https://stellar.expert/explorer/testnet/contract/CC7RH4Q5CLFJ6POYEGMVQEQMSKZAZ35Z4UJPSHTDBA4CQVQJO45EMUBG) |
| Bench probe (ML-DSA-65 vs Ed25519 verify) | [`CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC`](https://stellar.expert/explorer/testnet/contract/CBZYPPH6NM6HMQUGZ23E64G332O76HLKCYYA6QE5KVPHTOM3Y4AN6ASC) |
| TEST WALLET: user A / fee payer | [`GB4F5KQLFROL3QMS4MMMYINJSC64W3XALKMLGM6YVACJID4XYR6NUXTZ`](https://stellar.expert/explorer/testnet/account/GB4F5KQLFROL3QMS4MMMYINJSC64W3XALKMLGM6YVACJID4XYR6NUXTZ) |
| TEST WALLET: user B / fee payer | [`GDTH7MXFEX5NPK3L2TJ7HBS5N4CZE4QVLZ2RKZJARCNDQDNJE54RZY4Q`](https://stellar.expert/explorer/testnet/account/GDTH7MXFEX5NPK3L2TJ7HBS5N4CZE4QVLZ2RKZJARCNDQDNJE54RZY4Q) |
| TEST WALLET: heir fee payer | [`GAMB5S2MISTZK5OMTBF7VCL2N7REIJQZKHQ7K3ND5LPEW63QFV34GDML`](https://stellar.expert/explorer/testnet/account/GAMB5S2MISTZK5OMTBF7VCL2N7REIJQZKHQ7K3ND5LPEW63QFV34GDML) |

Fees are `feeCharged` from each tx result, in stroops (1 XLM = 10,000,000 stroops).
Envelope is the signed tx XDR size, which includes ML-DSA keys and signatures passed as
contract args. Inclusion fee was 100 stroops per op; the rest is Soroban resource and rent fees.

## New in v2: several heirs, sealed letter, split payout

| Step | Tx | Fee (stroops) | Fee (XLM) | Envelope (bytes) |
|---|---|---:|---:|---:|
| `set_heirs`: 3 heirs, each with ML-DSA-65 key + ML-KEM-768 key | [`29e7de3b…`](https://stellar.expert/explorer/testnet/tx/29e7de3b14ad8b7a7798b5f0269459d7b11c57fd0fbc72ee4ab9f012667ed381) | 66,921,859 | 6.6921859 | 13,648 |
| `set_letter`: 2,048-byte sealed letter (ML-KEM-768 + AES-256-GCM) | [`7933073a…`](https://stellar.expert/explorer/testnet/tx/7933073ae5e2b624475db980f0d6bbe262bd288e8a2e0578a4ea8b3fdfbaa3b8) | 18,601,688 | 1.8601688 | 6,044 |
| `clear_letter` | [`b97059c9…`](https://stellar.expert/explorer/testnet/tx/b97059c9a53f66dfdb1b0f2daafe0042ad397cce9c222d735d9599f49f93fd70) | 14,563 | 0.0014563 | 3,988 |
| `open_claim` by heir 1 of 3 | [`91caec8f…`](https://stellar.expert/explorer/testnet/tx/91caec8f9cce27d203f68a465f360a82b6375dda7877c29e0be03b04b8d1b61c) | 810,180 | 0.0810180 | 3,988 |
| `finish_claim`: 3-heir split of XLM + USDC, vault closes | [`ff7234d9…`](https://stellar.expert/explorer/testnet/tx/ff7234d9ac2802267978a8a72563ab65de255d84a8c5e62e6926891585364d67) | 36,929 | 0.0036929 | 4,772 |
| `distribute`: split 3 XLM sent after closing | [`2ffeb815…`](https://stellar.expert/explorer/testnet/tx/2ffeb815993d563c0169e7cbd801507bf519ffd18c1613bfe6e687967adf3009) | 13,495 | 0.0013495 | 740 |

The letter was read back with `letter(1)` and decrypted with heir 1's ML-KEM secret key.
After the split, an owner `check_in` on vault B was rejected (`VaultClosed`).

3-heir split of vault B (1,000 XLM and 234.6828120 USDC; shares 3,333 / 3,333 / 3,334 bps):

| Heir | TEST WALLET payout | bps | XLM received | USDC received |
|---|---|---:|---:|---:|
| 0 | [`GDXH5FADOKTSNFOZKBFTYDL2WNDJSOJRSNLL47MUQKO6BSVI53BAY44J`](https://stellar.expert/explorer/testnet/account/GDXH5FADOKTSNFOZKBFTYDL2WNDJSOJRSNLL47MUQKO6BSVI53BAY44J) | 3,333 | 333.3000000 | 78.2197812 |
| 1 | [`GAHQ3QIR2JWMFQC2C2DFXYQGJFYR7QE6RZF47TY6RPETOQGFEVBRHCWN`](https://stellar.expert/explorer/testnet/account/GAHQ3QIR2JWMFQC2C2DFXYQGJFYR7QE6RZF47TY6RPETOQGFEVBRHCWN) | 3,333 | 333.3000000 | 78.2197812 |
| 2 | [`GB6HSLHGFBUEKCIEUDER43WHOMDSHNA3LCCSD6ZCCNXDIXTY7SNY76LT`](https://stellar.expert/explorer/testnet/account/GB6HSLHGFBUEKCIEUDER43WHOMDSHNA3LCCSD6ZCCNXDIXTY7SNY76LT) | 3,334 | 333.4000000 | 78.2432496 |

The last heir gets the rounding dust (here 0.0234684 USDC more than the others).

## Full run (v2)

| Step | Tx | Fee (stroops) | Fee (XLM) | Envelope (bytes) | ML-DSA sigs in tx |
|---|---|---:|---:|---:|---:|
| classic: trustline+buy USDC | [`a3c5d3d4…`](https://stellar.expert/explorer/testnet/tx/a3c5d3d4788dd86a81fdf4861c3e763631c7d21145a41af64c6ec807cf735685) | 200 | 0.0000200 | 332 | 0 |
| factory.create (one tap, 1 heir) | [`5973acf0…`](https://stellar.expert/explorer/testnet/tx/5973acf0a8b00ed8b09734b83b1a371c94efad31652bc8183090693acb7fd193) | 1,436,072,723 | 143.6072723 | 16,764 | 1 |
| factory.move_funds | [`9dd782ae…`](https://stellar.expert/explorer/testnet/tx/9dd782aeb2d0daeca61cabf5b3e22bf8c2d98d8422aae756c6d220972de5cb15) | 14,051 | 0.0014051 | 1,704 | 0 |
| vault.deposit | [`6d52958b…`](https://stellar.expert/explorer/testnet/tx/6d52958bb19a941e2ce55d7ab693063cce8e71cf578486c4050935e4b1c6ed17) | 8,040 | 0.0008040 | 1,180 | 0 |
| vault.check_in | [`73d8dbcd…`](https://stellar.expert/explorer/testnet/tx/73d8dbcd16837a40f75f98ad95a16ca660db8b5fff49f85046904d385088990e) | 12,565 | 0.0012565 | 3,816 | 1 |
| vault.spend (XLM) | [`c9ddd20f…`](https://stellar.expert/explorer/testnet/tx/c9ddd20f05b1a2db5d62580b7809bf280cce05cb07d9d778d909ab0bcca190f7) | 17,745 | 0.0017745 | 4,120 | 1 |
| vault.spend (USDC) | [`c1944bf8…`](https://stellar.expert/explorer/testnet/tx/c1944bf842aafab5ccedbec0ac99054cb444812562ed701b53ccf311f2704483) | 17,971 | 0.0017971 | 4,164 | 1 |
| vault.set_period | [`a055811f…`](https://stellar.expert/explorer/testnet/tx/a055811f40ad647a245ab8233158dac462776587d6f3030ac206a4c1b0673dd1) | 13,029 | 0.0013029 | 3,832 | 1 |
| vault.set_period | [`7e9fba96…`](https://stellar.expert/explorer/testnet/tx/7e9fba96bd83fa471e2991ad65583799d66eb5389695135c73993a3d9f760256) | 13,029 | 0.0013029 | 3,832 | 1 |
| vault.set_heirs (remove all) | [`7b57e5d6…`](https://stellar.expert/explorer/testnet/tx/7b57e5d6f090f912ac7dce40ac445bae1b077d1baaac0a5abfc3ad1d069627ac) | 14,103 | 0.0014103 | 3,832 | 1 |
| vault.set_heirs (1 heir, 100%) | [`003664a0…`](https://stellar.expert/explorer/testnet/tx/003664a0528656501a07c0e56cddfd19c9f14ab0d4dc548edf1bf47675025299) | 18,877,701 | 1.8877701 | 5,836 | 1 |
| vault.open_claim (heir 0) | [`3384658c…`](https://stellar.expert/explorer/testnet/tx/3384658ce27803e323f260ede696d8656355813f04d7909cd33816c74ac07b2c) | 808,565 | 0.0808565 | 3,828 | 1 |
| vault.cancel_claim | [`5e960c0b…`](https://stellar.expert/explorer/testnet/tx/5e960c0be1968a298a62236a27c50c7e233ce36d66645147cef8e37d6f09626d) | 12,817 | 0.0012817 | 3,820 | 1 |
| vault.open_claim (heir 0) | [`5da4ccde…`](https://stellar.expert/explorer/testnet/tx/5da4ccde072c0514865868e995103ae80afa50c8ae3b0eed92e68d65a7436183) | 808,564 | 0.0808564 | 3,828 | 1 |
| factory.create (B, 1 heir) | [`cd0b26fe…`](https://stellar.expert/explorer/testnet/tx/cd0b26fee8d7210baa3519e3dc230753b8fdc26c891b5dabd65aef4d549a2a0c) | 40,843,571 | 4.0843571 | 16,764 | 1 |
| vault.set_heirs (3 heirs + KEM keys) | [`29e7de3b…`](https://stellar.expert/explorer/testnet/tx/29e7de3b14ad8b7a7798b5f0269459d7b11c57fd0fbc72ee4ab9f012667ed381) | 66,921,859 | 6.6921859 | 13,648 | 1 |
| vault.set_letter (2048 B) | [`7933073a…`](https://stellar.expert/explorer/testnet/tx/7933073ae5e2b624475db980f0d6bbe262bd288e8a2e0578a4ea8b3fdfbaa3b8) | 18,601,688 | 1.8601688 | 6,044 | 1 |
| vault.set_letter (heir 2, small) | [`69fca3ea…`](https://stellar.expert/explorer/testnet/tx/69fca3ea6529bd1ea8f82d9ab473f0e824b9740581a72a6a88357c0a2201dbd2) | 10,710,488 | 1.0710488 | 5,132 | 1 |
| vault.clear_letter (heir 2) | [`b97059c9…`](https://stellar.expert/explorer/testnet/tx/b97059c9a53f66dfdb1b0f2daafe0042ad397cce9c222d735d9599f49f93fd70) | 14,563 | 0.0014563 | 3,988 | 1 |
| vault.open_claim (heir 1 of 3) | [`91caec8f…`](https://stellar.expert/explorer/testnet/tx/91caec8f9cce27d203f68a465f360a82b6375dda7877c29e0be03b04b8d1b61c) | 810,180 | 0.0810180 | 3,988 | 1 |
| vault.finish_claim (1 heir takeover) | [`3a06d488…`](https://stellar.expert/explorer/testnet/tx/3a06d488b1e43a391d106048fdd3be112bd7dc4d3612ee113a1fd6d3056ec48d) | 14,221 | 0.0014221 | 3,920 | 1 |
| vault.spend (heir as owner) | [`4d6734f2…`](https://stellar.expert/explorer/testnet/tx/4d6734f24c4aaed586ce90b14836af4ea4e7eba77f66b75b3ffefd5e01ff5f20) | 17,391 | 0.0017391 | 3,968 | 1 |
| vault.rotate_owner | [`0871a003…`](https://stellar.expert/explorer/testnet/tx/0871a0034ed2059d2a062c08a9817346d7a2dec4fd962e1e9d5d7ff242f71b16) | 24,950 | 0.0024950 | 8,948 | 2 |
| vault.check_in (rotated key) | [`ae359963…`](https://stellar.expert/explorer/testnet/tx/ae359963dfc57a50265b2dfb70d9cf9e3bc5c3182b19ba01adc84885df0397f8) | 12,212 | 0.0012212 | 3,664 | 1 |
| vault.finish_claim (3-heir split) | [`ff7234d9…`](https://stellar.expert/explorer/testnet/tx/ff7234d9ac2802267978a8a72563ab65de255d84a8c5e62e6926891585364d67) | 36,929 | 0.0036929 | 4,772 | 1 |
| SAC transfer into closed vault | [`93c7d230…`](https://stellar.expert/explorer/testnet/tx/93c7d2304bf3de7f6d7eb88b53a0c576ec51cd9ad65daca442d9aabffdbc2ee4) | 6,311 | 0.0006311 | 732 | 0 |
| vault.distribute (late XLM) | [`2ffeb815…`](https://stellar.expert/explorer/testnet/tx/2ffeb815993d563c0169e7cbd801507bf519ffd18c1613bfe6e687967adf3009) | 13,495 | 0.0013495 | 740 | 0 |
| classic payment (Ed25519) | [`82c3167d…`](https://stellar.expert/explorer/testnet/tx/82c3167db940d3b0776bf0fcfd67778b485950308220c8012809e000c497d9ab) | 100 | 0.0000100 | 216 | 0 |
| SAC transfer (Ed25519 auth) | [`5331b32b…`](https://stellar.expert/explorer/testnet/tx/5331b32ba810625d4acbf200cbf614480bc66e790cf205e5f14ae0e85d5eb57d) | 6,942 | 0.0006942 | 668 | 0 |
| probe ML-DSA-65 verify | [`e4a3e16c…`](https://stellar.expert/explorer/testnet/tx/e4a3e16c810ea64ac1d67d28ac5dd19bb5421f695801f0e74b78dafccc55fa8d) | 14,316 | 0.0014316 | 5,688 | 0 |
| probe Ed25519 verify | [`35b3168f…`](https://stellar.expert/explorer/testnet/tx/35b3168fa3e4e721b1cdae50bdda36222d65db79f4f9dd10bc692b176ca67e60) | 2,406 | 0.0002406 | 504 | 0 |

## Notes on the larger fees
- The **first** `factory.create` after a new vault Wasm upload cost 143.6 XLM; the second
  (vault B) cost 4.08 XLM. The difference is one-time rent: the first vault's instance TTL
  extension also extends the shared 17.9 KB vault Wasm code entry to ~180 days. Later vaults
  only pay for their own instance and keys. Before the demo, create one throwaway vault
  (or run `stellar contract extend` on the Wasm) so a demo user never pays it.
- `set_heirs` with 3 heirs + KEM keys (6.69 XLM) writes about 9.4 KB of keys
  (3 × 1,952 ML-DSA + 3 × 1,184 ML-KEM) into persistent storage; 1 heir without a KEM key
  costs 1.89 XLM. Removing heirs is cheap.
- `set_letter` of 2 KB costs 1.86 XLM in rent for the new entry; `clear_letter` is cheap.
- `open_claim` costs about 0.081 XLM because it reads the heir list and extends its TTL.
- Routine owner actions (check-in, spend, timer) stay at 0.0012–0.0018 XLM.

## Previous run (v1 contracts, single heir)
Factory `CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN` (superseded), vault [`CBTWSPVYP5NWSKNEJESPRSXBKPPI2SRGLKLHH5LHOV3736RP53T7RNW6`](https://stellar.expert/explorer/testnet/contract/CBTWSPVYP5NWSKNEJESPRSXBKPPI2SRGLKLHH5LHOV3736RP53T7RNW6).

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

### Signature and key sizes (v1 run)

| Scheme | Public key | Signature | Probe verify tx fee |
|---|---:|---:|---:|
| ML-DSA-65 (FIPS 204, CAP-87 host fn) | 1,952 B | 3,309 B | 14,316 ([`4dfdb922…`](https://stellar.expert/explorer/testnet/tx/4dfdb92230c3fecd675ba3b8e14f376f962c5b8ed7fcebf3dec74c9130a88f90)) |
| Ed25519 | 32 B | 64 B | 2,406 ([`84fd3798…`](https://stellar.expert/explorer/testnet/tx/84fd3798e4b48807dbd6fa338230573c26f95b21a83cb7bde8c6c41ffdfa7315)) |

### Notes (v1 run)
- `factory.create` costs about 3.8 XLM. Most of that is one-time rent: it deploys the vault instance and stores the 1,952-byte owner and heir public keys.
- `set_heir` costs about 1.67 XLM when it adds a heir key, because it writes a new 1,952-byte persistent entry. Removing the heir is cheap.
- `open_claim` costs about 0.042 XLM because it reads the heir key and extends its storage TTL.
- Routine owner actions (check-in, spend, set_period, cancel_claim) cost 0.0012 to 0.0018 XLM.
