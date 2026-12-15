// App-wide state: the Ed25519 fee payer, the wallet's vault, and unlocked ML-DSA keys (in memory only).
import { useEffect, useState, type ReactNode } from 'react';
import { Keypair } from '@stellar/stellar-sdk';
import { freighterPayer, friendbot, testPayer, vaultOf, type Payer } from './vault';
import { decryptKey, loadKeys, type PqKeypair } from './pq';
import { SessionCtx, type Session } from './useSession';

const TEST_WALLET = 'lattice-will.test-wallet';
const TEST_ACTIVE = 'lattice-will.test-wallet-active';

function restoredPayer(): Payer | null {
  const s = localStorage.getItem(TEST_WALLET);
  if (!s || localStorage.getItem(TEST_ACTIVE) !== '1') return null;
  try { return testPayer(s); } catch { localStorage.removeItem(TEST_WALLET); localStorage.removeItem(TEST_ACTIVE); return null; }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [payer, setPayerRaw] = useState<Payer | null>(restoredPayer);
  const [unlocked, setUnlocked] = useState<Record<string, PqKeypair>>({});
  const [found, setFound] = useState<{ addr: string; vault: string } | null>(null);
  const setPayer = (p: Payer | null) => { setFound(null); setPayerRaw(p); };

  async function refreshVault() {
    if (!payer) return '';
    const v = (await vaultOf(payer.address).catch(() => null)) ?? '';
    setFound({ addr: payer.address, vault: v });
    return v;
  }
  useEffect(() => {
    if (!payer) return;
    let live = true;
    vaultOf(payer.address).catch(() => null).then((v) => { if (live) setFound({ addr: payer.address, vault: v ?? '' }); });
    return () => { live = false; };
  }, [payer]);
  const mine = found && payer && found.addr === payer.address ? found : null;

  const value: Session = {
    payer,
    async connectFreighter() { localStorage.removeItem(TEST_ACTIVE); setPayer(await freighterPayer()); },
    async useTestWallet() {
      // A throwaway testnet account, clearly labelled, for trying the app without Freighter.
      let secret = localStorage.getItem(TEST_WALLET);
      if (!secret) {
        secret = Keypair.random().secret();
        localStorage.setItem(TEST_WALLET, secret);
      }
      const p = testPayer(secret);
      await friendbot(p.address);
      localStorage.setItem(TEST_ACTIVE, '1');
      setPayer(p);
    },
    disconnect() { localStorage.removeItem(TEST_ACTIVE); setPayer(null); },
    vault: mine?.vault ?? '',
    vaultChecked: !!mine,
    refreshVault,
    unlocked,
    async unlock(label, passphrase) {
      const stored = loadKeys().find((k) => k.label === label);
      if (!stored) throw new Error(`No "${label}" key on this device. Make one in the Keys tab.`);
      let kp: PqKeypair;
      try { kp = await decryptKey(stored, passphrase); } catch { throw new Error('Wrong passphrase.'); }
      setUnlocked((u) => ({ ...u, [label]: kp }));
      return kp;
    },
  };
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}
