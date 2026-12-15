// Testnet only. IDs come from docs/INTERFACE.md v2 (contracts branch).
export const NETWORK = {
  name: 'testnet',
  passphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  friendbot: 'https://friendbot.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
};

export const CONTRACTS = {
  factory: import.meta.env?.VITE_FACTORY_ID ?? 'CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3',
  xlm: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
  usdc: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
};
// Vault Wasm the v2 factory deploys (sha256).
export const VAULT_WASM = 'f2837e6a4ea2dd448954b9fbe6fd78f704b1b17bd4afb2bac31d6d9e7654e06b';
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
