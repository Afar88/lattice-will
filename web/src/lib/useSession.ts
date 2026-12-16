import { createContext, useContext } from 'react';
import type { Payer } from './vault';
import type { PqKeypair } from './pq';

export type Session = {
  payer: Payer | null;
  connectFreighter: () => Promise<void>;
  useTestWallet: () => Promise<void>;
  disconnect: () => void;
  unlocked: Record<string, PqKeypair>;
  unlock: (label: string, passphrase: string) => Promise<PqKeypair>;
  /** The connected wallet's vault, if it has one ('' when none). */
  vault: string;
  /** false until we have looked the vault up for the current wallet. */
  vaultChecked: boolean;
  refreshVault: () => Promise<string>;
};

export const SessionCtx = createContext<Session | null>(null);

export function useSession() {
  const s = useContext(SessionCtx);
  if (!s) throw new Error('SessionProvider missing');
  return s;
}
