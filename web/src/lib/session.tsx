// App-wide state: the Ed25519 fee payer, the wallet's vault, and unlocked ML-DSA keys (in memory only).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Keypair } from '@stellar/stellar-sdk';
import { freighterPayer, friendbot, testPayer, vaultOf, type Payer } from './vault';
import { decryptKey, loadKeys, type PqKeypair } from './pq';
import { SessionCtx, type Session } from './useSession';

const TEST_WALLET = 'lattice-will.test-wallet';
const TEST_ACTIVE = 'lattice-will.test-wallet-active';

// Unlocked keys are relocked after this long without a tap or keypress.
const RELOCK_MS = 8 * 60 * 1000;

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

  // Idle relock: unlocked ML-DSA keys stay in memory only while this session is being used.
  const lastActive = useRef(0);
  useEffect(() => {
    lastActive.current = Date.now();
    const mark = () => { lastActive.current = Date.now(); };
    addEventListener('pointerdown', mark);
    addEventListener('keydown', mark);
    const t = setInterval(() => {
      if (Date.now() - lastActive.current < RELOCK_MS) return;
      lastActive.current = Date.now();
      setUnlocked((u) => (Object.keys(u).length ? {} : u));
    }, 15_000);
    return () => { removeEventListener('pointerdown', mark); removeEventListener('keydown', mark); clearInterval(t); };
  }, []);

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
      try { kp = await decryptKey(stored, passphrase); } catch (e) { throw e instanceof Error && e.message ? e : new Error('Wrong passphrase.'); }
      setUnlocked((u) => ({ ...u, [label]: kp }));
      return kp;
    },
  };
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}
