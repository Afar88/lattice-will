import { useEffect, useState } from 'react';
import { useSession } from '../lib/session';
import { CONTRACTS, TIMER, XLM_KEEP, contractLink } from '../lib/config';
import { classicBalances, createVault, moveFunds, toStroops, vaultOf } from '../lib/vault';
import { fromHex, loadKeys, PK_BYTES } from '../lib/pq';
import { KeyUnlock, TxLine, useAction } from '../components/ui';

const PERIODS: [string, number][] = [
  ['2 minutes (demo vault)', TIMER.demo],
  ['30 days', 30 * 86400],
  ['180 days (default)', TIMER.def],
  ['1 year', 365 * 86400],
  ['2 years', TIMER.max],
];

export default function Move({ onVault }: { onVault: (v: string) => void }) {
  const { payer, unlocked } = useSession();
  const [bal, setBal] = useState<{ xlm: string; usdc: string; hasUsdcLine: boolean } | null>(null);
  const [vault, setVault] = useState<string | null>(null);
  const [xlm, setXlm] = useState('');
  const [usdc, setUsdc] = useState('');
  const [period, setPeriod] = useState(TIMER.def);
  const [heirSrc, setHeirSrc] = useState<'local' | 'paste' | 'none'>(loadKeys().some((k) => k.label === 'heir') ? 'local' : 'paste');
  const [heirHex, setHeirHex] = useState('');
  const { busy, err, done, act } = useAction();

  async function refresh() {
    if (!payer) return;
    const [b, v] = await Promise.all([classicBalances(payer.address).catch(() => null), vaultOf(payer.address).catch(() => null)]);
    setBal(b); setVault(v ?? null);
    if (b) {
      setXlm(Math.max(0, Number(b.xlm) - XLM_KEEP).toFixed(2));
      setUsdc(b.usdc === '0' || Number(b.usdc) === 0 ? '0' : b.usdc);
    }
  }
  useEffect(() => { refresh(); }, [payer?.address]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!payer) return <div><h2>One-tap move</h2><p>Connect a wallet first. Your funds move from that account.</p></div>;
  const owner = unlocked.owner;

  function heirPk(): Uint8Array | null {
    if (heirSrc === 'none') return null;
    const hex = heirSrc === 'local' ? loadKeys().find((k) => k.label === 'heir')?.publicKey ?? '' : heirHex.trim();
    const pk = fromHex(hex);
    if (pk.length !== PK_BYTES) throw new Error(`Heir public key must be ${PK_BYTES} bytes.`);
    return pk;
  }
  function assets(): [string, bigint][] {
    const out: [string, bigint][] = [];
    const x = toStroops(xlm || '0'), u = toStroops(usdc || '0');
    if (x > 0n) out.push([CONTRACTS.xlm, x]);
    if (u > 0n) out.push([CONTRACTS.usdc, u]);
    return out;
  }

  return (
    <div>
      <h2>One-tap move</h2>
      <p>Move XLM and USDC off this account's old Ed25519 key into your own vault, guarded by a quantum-safe ML-DSA-65 key.</p>
      {bal && <p>On this account: <b>{bal.xlm}</b> XLM · <b>{bal.usdc}</b> USDC{!bal.hasUsdcLine && ' (no USDC trustline)'}</p>}
      {vault && <p className="ok">Your vault: <a href={contractLink(vault)} target="_blank" rel="noreferrer"><code>{vault.slice(0, 8)}…</code></a></p>}

      <label>XLM to move <input inputMode="decimal" value={xlm} onChange={(e) => setXlm(e.target.value)} /></label>
      <small>Keeps {XLM_KEEP} XLM behind for reserves and fees.</small>
      <label>USDC to move <input inputMode="decimal" value={usdc} onChange={(e) => setUsdc(e.target.value)} /></label>

      {!vault && <>
        <h3>Your will</h3>
        <label>Silence timer
          <select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
            {PERIODS.map(([l, v]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <small>If you don't check in for this long, your heir can claim the vault.</small>
        <label>Heir
          <select value={heirSrc} onChange={(e) => setHeirSrc(e.target.value as typeof heirSrc)}>
            <option value="local">Heir key on this device</option>
            <option value="paste">Paste heir's public key</option>
            <option value="none">No heir yet</option>
          </select>
        </label>
        {heirSrc === 'paste' && <textarea rows={3} placeholder="Heir ML-DSA-65 public key (hex)" value={heirHex} onChange={(e) => setHeirHex(e.target.value)} />}
        <KeyUnlock label="owner" />
      </>}

      <button className="big" disabled={busy || (!vault && !owner)} onClick={() => act(vault ? 'Moved' : 'Vault created and funds moved', async () => {
        if (vault) return moveFunds(payer, assets());
        const r = await createVault(payer, owner!, heirPk(), period, period < TIMER.min, assets());
        onVault(r.vault);
        return r;
      }).then(refresh)}>
        {busy ? 'Moving…' : vault ? 'Top up vault' : 'Move to quantum-safe vault'}
      </button>
      {err && <p className="err">{err}</p>}
      {done.map((d) => <TxLine key={d.r.hash} {...d} />)}
    </div>
  );
}
