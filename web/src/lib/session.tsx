// App-wide state: the Ed25519 fee payer and unlocked ML-DSA keys (in memory only).
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Keypair } from '@stellar/stellar-sdk';
import { freighterPayer, friendbot, testPayer, type Payer } from './vault';
import { decryptKey, loadKeys, type PqKeypair } from './pq';

const TEST_WALLET = 'lattice-will.test-wallet';

type Session = {
  payer: Payer | null;
  connectFreighter: () => Promise<void>;
  useTestWallet: () => Promise<void>;
  disconnect: () => void;
  unlocked: Record<string, PqKeypair>;
  unlock: (label: string, passphrase: string) => Promise<PqKeypair>;
};

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [payer, setPayer] = useState<Payer | null>(null);
  const [unlocked, setUnlocked] = useState<Record<string, PqKeypair>>({});

  const value: Session = {
    payer,
    async connectFreighter() { setPayer(await freighterPayer()); },
    async useTestWallet() {
      // A throwaway testnet account, clearly labelled, for trying the app without Freighter.
      let secret = localStorage.getItem(TEST_WALLET);
      if (!secret) {
        secret = Keypair.random().secret();
        localStorage.setItem(TEST_WALLET, secret);
      }
      const p = testPayer(secret);
      await friendbot(p.address);
      setPayer(p);
    },
    disconnect() { setPayer(null); },
    unlocked,
    async unlock(label, passphrase) {
      const stored = loadKeys().find((k) => k.label === label);
      if (!stored) throw new Error(`No "${label}" key on this device. Make one in Keys.`);
      let kp: PqKeypair;
      try { kp = await decryptKey(stored, passphrase); } catch { throw new Error('Wrong passphrase.'); }
      setUnlocked((u) => ({ ...u, [label]: kp }));
      return kp;
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('SessionProvider missing');
  return s;
}
