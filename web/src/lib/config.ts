// Testnet only. Contract IDs are filled in from Devin's docs/INTERFACE.md once deployed.
export const NETWORK = {
  name: 'testnet',
  passphrase: 'Test SDF Network ; September 2015',
  rpcUrl: 'https://soroban-testnet.stellar.org',
  horizonUrl: 'https://horizon-testnet.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
};
export const CONTRACTS = {
  factory: import.meta.env.VITE_FACTORY_ID ?? '',
  usdc: import.meta.env.VITE_USDC_SAC_ID ?? '',
};
