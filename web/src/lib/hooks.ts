// Non-component helpers shared by the views (kept out of .tsx files for fast refresh).
import { useEffect, useRef, useState } from 'react';
import { CONTRACTS, TIMER } from './config';
import { fmtDuration, secondsLeft, tokenBalance, vaultState, type TxResult, type VaultState } from './vault';

export const short = (a: string, n = 5) => (a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a);

/** Runs one transaction at a time and keeps its result for the success list. */
export function useAction() {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ r: TxResult; what: string }[]>([]);
  async function act(what: string, f: () => Promise<TxResult>) {
    setBusy(what); setErr('');
    try { const r = await f(); setDone((d) => [{ r, what }, ...d].slice(0, 6)); return r; }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(''); }
  }
  return { busy, err, done, act, setErr };
}

const DAY = 86400;
export const PERIODS: [string, number][] = [
  ['30 days', 30 * DAY],
  ['90 days', 90 * DAY],
  ['6 months', TIMER.def],
  ['1 year', 365 * DAY],
  ['2 years', TIMER.max],
  ['2 minutes (demo)', TIMER.demo],
];
export const periodLabel = (p: number) => PERIODS.find(([, v]) => v === p)?.[0] ?? fmtDuration(p);

type View = { vault: string; st: VaultState | null; bal: { xlm: bigint; usdc: bigint } | null; err: string };
async function fetchView(vault: string): Promise<View> {
  try {
    const [s, x, u] = await Promise.all([vaultState(vault), tokenBalance(CONTRACTS.xlm, vault), tokenBalance(CONTRACTS.usdc, vault)]);
    return { vault, st: s, bal: { xlm: x, usdc: u }, err: '' };
  } catch (e) {
    return { vault, st: null, bal: null, err: /not found|MissingValue|non-existent|missing/i.test(String(e)) ? 'No vault at that address on testnet.' : (e as Error).message };
  }
}

/** Live vault state + balances, re-rendering every second for countdowns. */
export function useVaultView(vault: string) {
  const [view, setView] = useState<View | null>(null);
  const [, tick] = useState(0);
  const zeroFetched = useRef<bigint | null>(null); // the deadline we already refetched at
  useEffect(() => {
    if (!vault) return;
    zeroFetched.current = null;
    let live = true;
    fetchView(vault).then((v) => { if (live) setView(v); });
    return () => { live = false; };
  }, [vault]);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const cur = view && view.vault === vault ? view : null;
  // When the countdown reaches zero, fetch once more so "claimable" flips without a manual reload.
  const atZero = vault && cur?.st && !cur.err && secondsLeft(cur.st) === 0 ? cur.st.deadline : null;
  useEffect(() => {
    if (atZero == null || zeroFetched.current === atZero) return;
    zeroFetched.current = atZero;
    let live = true;
    fetchView(vault).then((v) => { if (live) setView(v); });
    return () => { live = false; };
  }, [vault, atZero]);
  const load = async () => { if (vault) setView(await fetchView(vault)); };
  return { st: cur?.st ?? null, bal: cur?.bal ?? null, err: cur?.err ?? '', loading: !!vault && !cur, load };
}

export function vaultStatus(st: VaultState): { label: string; tone: 'ok' | 'warn' | 'err' | 'soft' } {
  if (st.closed) return { label: 'Closed · shared out', tone: 'soft' };
  if (st.claim_opened_at != null) return secondsLeft(st) === 0 ? { label: 'Claimable by heirs', tone: 'err' } : { label: 'Heir claim pending', tone: 'warn' };
  return secondsLeft(st) === 0 ? { label: 'Timer ran out', tone: 'warn' } : { label: 'Protected', tone: 'ok' };
}

/** Move one share to `v` (bps) and scale the others so the total stays 10,000. Every heir keeps at least 1%. */
export function rebalance(shares: number[], i: number, v: number): number[] {
  const n = shares.length;
  if (n === 1) return [10_000];
  v = Math.max(100, Math.min(10_000 - 100 * (n - 1), Math.round(v)));
  const rest = 10_000 - v;
  const others = shares.map((s, j) => (j === i ? 0 : Math.max(s, 1)));
  const sum = others.reduce((a, b) => a + b, 0);
  const out = shares.map((_, j) => (j === i ? v : Math.max(100, Math.floor((others[j] * rest) / sum))));
  let diff = 10_000 - out.reduce((a, b) => a + b, 0);
  for (let j = n - 1; diff !== 0 && j >= 0; j--) {
    if (j === i) continue;
    const next = Math.max(100, out[j] + diff);
    diff -= next - out[j]; out[j] = next;
  }
  return out;
}
export const even = (n: number) => Array.from({ length: n }, (_, j) => Math.floor(10_000 / n) + (j === n - 1 ? 10_000 % n : 0));
