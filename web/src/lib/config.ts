// Testnet only. IDs come from docs/INTERFACE.md (contracts branch).
export const NETWORK = {
  name: 'testnet',
  passphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  friendbot: 'https://friendbot.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
};

export const CONTRACTS = {
  factory: import.meta.env?.VITE_FACTORY_ID ?? 'CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN',
  xlm: 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC',
  usdc: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
};
export const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

const DAY = 86400;
export const TIMER = { min: 30 * DAY, max: 730 * DAY, def: 180 * DAY, demo: 120 };

// Keep this much XLM in the classic account for reserves and fees.
export const XLM_KEEP = 3;
export const STROOPS = 10_000_000n;

export const txLink = (hash: string) => `${NETWORK.explorer}/tx/${hash}`;
export const contractLink = (id: string) => `${NETWORK.explorer}/contract/${id}`;
