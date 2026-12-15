// Thin client for the factory and vault contracts.
// TODO(interface): function names, args and the signed-payload format must match docs/INTERFACE.md (Devin).
import { rpc } from '@stellar/stellar-sdk';
import { NETWORK } from './config';

export const server = new rpc.Server(NETWORK.rpcUrl);

export type VaultState = {
  vaultId: string;
  ownerPk: string;
  heirPk: string | null;
  timerSecs: number;
  lastCheckIn: number; // unix seconds
  claimStartedAt: number | null;
  xlm: string;
  usdc: string;
};

export function secondsLeft(s: VaultState, now = Math.floor(Date.now() / 1000)) {
  return Math.max(0, s.lastCheckIn + s.timerSecs - now);
}

export const TIMER = { min: 30 * 86400, max: 730 * 86400, def: 180 * 86400, demo: 120 };
