// Testnet only. IDs come from docs/INTERFACE.md v2 (contracts branch, tag demo-freeze-2026-12-16).
export const NETWORK = {
  name: 'testnet',
  passphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  friendbot: 'https://friendbot.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
};

// Deployed v3 on testnet (2026-12-16). This is the one place the app takes its
// factory and vault Wasm from; there is no env override, so every build talks
// to the same contracts as the README and docs/TESTNET_RUN.md.
export const FROZEN = {
  version: 'v3',
  factory: 'CCIIRDLZBPU37XQWRHJZ4CLK24AJMXHSXK54FUUAIY6UEMQWPFZNEQCK',
  factoryDeployTx: 'c5409629e113b9c12bdb327e8ece9dc6e1dee34799219b842ba6a3de52d985cd',
  // sha256 of the vault Wasm the factory deploys per user
  vaultWasm: 'a18fd249d84af9867ac19a0966a46c33f40f00451bff21d0997c1c163b5fcc36',
  vaultWasmUploadTx: 'c5409629e113b9c12bdb327e8ece9dc6e1dee34799219b842ba6a3de52d985cd',
} as const;

export const CONTRACTS = {
  factory: FROZEN.factory,
  xlm: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
  usdc: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
};
export const VAULT_WASM = FROZEN.vaultWasm;
export const MAX_HEIRS = 5;
export const LETTER_MAX = 6144;
export const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

const DAY = 86400;
export const TIMER = { min: 30 * DAY, max: 730 * DAY, def: 180 * DAY, demo: 120 };

// Keep this much XLM in the classic account for reserves and fees.
export const XLM_KEEP = 3;
export const STROOPS = 10_000_000n;

export const txLink = (hash: string) => `${NETWORK.explorer}/tx/${hash}`;
export const contractLink = (id: string) => `${NETWORK.explorer}/contract/${id}`;
export const accountLink = (id: string) => `${NETWORK.explorer}/account/${id}`;
