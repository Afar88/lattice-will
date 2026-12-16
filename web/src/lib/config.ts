// Testnet only. IDs come from docs/INTERFACE.md v2 (contracts branch, tag demo-freeze-2026-12-16).
export const NETWORK = {
  name: 'testnet',
  passphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  friendbot: 'https://friendbot.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
};

// FROZEN FOR DEMO (2026-12-16, git tag demo-freeze-2026-12-16). No new contract deploys.
// This is the one place the app takes its factory and vault Wasm from; there is no env override,
// so every build talks to the same contracts as the README and docs/TESTNET_RUN.md.
export const FROZEN = {
  tag: 'demo-freeze-2026-12-16',
  factory: 'CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3',
  factoryDeployTx: '52e3a76f4953d8c37ad0d5528a673de2a02db709b5dc7cde4004f5f5ca8f19fd',
  // sha256 of the vault Wasm the factory deploys per user
  vaultWasm: 'f2837e6a4ea2dd448954b9fbe6fd78f704b1b17bd4afb2bac31d6d9e7654e06b',
  vaultWasmUploadTx: '29ea99e9e5bc92e87fd780a9017f49f3c5a4b349d40910dd229c89daae1bd0f5',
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
