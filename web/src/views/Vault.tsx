import { useEffect, useState } from 'react';
import { PERIODS, periodLabel, useAction, useVaultView, vaultStatus } from '../lib/hooks';
import { useSession } from '../lib/useSession';
import { CONTRACTS, TIMER, XLM_KEEP } from '../lib/config';
import {
  cancelClaim, checkIn, classicBalances, closeAccount, createVault, fmtDuration, fromStroops, moveFunds, rotateOwner, secondsLeft,
  setPeriod, spend, toStroops, type VaultState,
} from '../lib/vault';
import { encryptKey, keypairFromWords, loadKeys, newRecoveryWords, saveKey } from '../lib/pq';
import { Addr, Btn, Card, ConnectCard, Field, KeyUnlock, Note, RecoveryWords, Spinner, TxList } from '../components/ui';

function Ring({ st }: { st: VaultState }) {
  const left = secondsLeft(st), total = Number(st.period) || 1;
  const pct = Math.max(0, Math.min(1, left / total));
  const r = 30, c = 2 * Math.PI * r;
  return (
    <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
      <defs><linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5b3fd0" /><stop offset="1" stopColor="#7fd8ea" /></linearGradient></defs>
      <circle cx="38" cy="38" r={r} fill="none" stroke="rgba(91,63,208,.12)" strokeWidth="8" />
      <circle cx="38" cy="38" r={r} fill="none" stroke="url(#ring)" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 38 38)" />
    </svg>
  );
}

export function VaultCard({ vault, st, bal }: { vault: string; st: VaultState; bal: { xlm: bigint; usdc: bigint } | null }) {
  const s = vaultStatus(st);
  const left = secondsLeft(st);
  return (
    <Card>
      <div className="spread" style={{ marginBottom: 10 }}>
        <span className={`pill ${s.tone}`}>{s.label}</span>
        <span className="addr-block">
          <span className="addr-label">Vault address</span>
          <Addr value={vault} kind="contract" />
        </span>
      </div>
      {bal && <div className="big-num">{fromStroops(bal.xlm)}<small>XLM</small></div>}
      {bal && bal.usdc > 0n && <div style={{ fontWeight: 650, fontSize: '1.15rem' }}>{fromStroops(bal.usdc)} <span className="muted">USDC</span></div>}
      {!st.closed && (
        <div className="timer-ring" style={{ marginTop: 14 }}>
          <Ring st={st} />
          <div>
            <div style={{ fontWeight: 700 }}>{left > 0 ? `${fmtDuration(left)} left` : 'Timer ran out'}</div>
            <div className="muted" style={{ fontSize: '0.9rem' }}>Check-in timer: {periodLabel(Number(st.period))}{st.demo ? ' · demo vault' : ''}</div>
            <div className="muted" style={{ fontSize: '0.9rem' }}>
              {left > 0
                ? (st.heir_count
                  ? `${st.heir_count} heir${st.heir_count > 1 ? 's' : ''} named · when this reaches zero, they can claim`
                  : 'No heirs yet — name them so they can claim after this')
                : (st.heir_count ? 'Timer ran out — your heirs can claim now' : 'Timer ran out — no heirs named')}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function MakeKey() {
  const [pass, setPass] = useState(''), [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState('');
  const [, bump] = useState(0);
  const { unlock } = useSession();
  // The key is saved only after the owner confirms the 24 words are written down.
  if (words) return <RecoveryWords words={words} busy={busy} onDone={async () => {
    setBusy(true);
    saveKey(await encryptKey('owner', keypairFromWords(words), pass));
    await unlock('owner', pass); setWords(''); setBusy(false); bump(1);
  }} />;
  return (
    <form onSubmit={(e) => { e.preventDefault(); setWords(newRecoveryWords()); }}>
      <p className="muted">It's an ML-DSA-65 key (NIST FIPS 204), made right here on your device. It never leaves it. Pick a passphrase to lock it.</p>
      <Field label="Passphrase" hint="At least 8 characters. It unlocks the key on this device. Next you get 24 recovery words to bring it back on another device.">
        <input className="input" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />
      </Field>
      <Field label="Repeat passphrase"><input className="input" type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></Field>
      {pass2 && pass !== pass2 && <Note kind="warn">The passphrases don't match yet.</Note>}
      <button className="btn btn-primary btn-block" type="submit" disabled={busy || pass.length < 8 || pass !== pass2}>{busy && <Spinner />}Make my quantum-safe key</button>
    </form>
  );
}

function Setup() {
  const { payer, unlocked, refreshVault } = useSession();
  const [bal, setBal] = useState<{ xlm: string; usdc: string; hasUsdcLine: boolean } | null>(null);
  const [xlm, setXlm] = useState(''), [usdc, setUsdc] = useState('');
  const [period, setPer] = useState(TIMER.def);
  const { busy, err, act } = useAction();
  const hasKey = loadKeys().some((k) => k.label === 'owner');
  const owner = unlocked.owner;
  useEffect(() => {
    if (!payer) return;
    classicBalances(payer.address).then((b) => {
      setBal(b);
      setXlm(Math.max(0, Math.floor(Number(b.xlm) - XLM_KEEP - 5)).toString());
      setUsdc(Number(b.usdc) > 0 ? b.usdc : '');
    }).catch(() => setBal(null));
  }, [payer?.address]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = !hasKey ? 1 : !owner ? 1 : 2;
  return (
    <>
      <div className="steps"><span className="on" /><span className={step >= 2 ? 'on' : ''} /><span /></div>
      {step === 1 && hasKey && <KeyUnlock label="owner" what="Step 1 · You already have a quantum-safe key on this device. Unlock it to continue." />}
      {step === 1 && !hasKey && <Card><h2>1 · Your quantum-safe key</h2><MakeKey /></Card>}
      {step === 2 && payer && (
        <Card>
          <h2>2 · Move funds into your vault</h2>
          <p className="muted">One tap creates your vault and moves your coins in. From then on, only your quantum-safe key can spend them.</p>
          {bal && <Note kind="info">In this wallet now: <b>{Number(bal.xlm).toLocaleString()} XLM</b>{bal.hasUsdcLine ? <> · <b>{bal.usdc} USDC</b></> : ''}</Note>}
          <Field label="XLM to move" hint={`We leave ${XLM_KEEP} XLM plus room for the one-time vault storage fee (a few XLM) in your wallet.`}>
            <input className="input" inputMode="decimal" value={xlm} onChange={(e) => setXlm(e.target.value)} />
          </Field>
          {bal?.hasUsdcLine && <Field label="USDC to move"><input className="input" inputMode="decimal" value={usdc} onChange={(e) => setUsdc(e.target.value)} /></Field>}
          <Field label="Check-in timer" hint="If you don't check in for this long, your heirs can claim. Any action you take counts as a check-in.">
            <select className="input" value={period} onChange={(e) => setPer(Number(e.target.value))}>
              {PERIODS.map(([l, v]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Btn className="btn-block" busy={!!busy} disabled={!owner} onClick={() => act('Vault created and funds moved', async () => {
            const assets: [string, bigint][] = [];
            const x = toStroops(xlm || '0'), u = toStroops(usdc || '0');
            if (x > 0n) assets.push([CONTRACTS.xlm, x]);
            if (u > 0n) assets.push([CONTRACTS.usdc, u]);
            const r = await createVault(payer, owner!, [], period, period < TIMER.min, assets);
            await refreshVault();
            return r;
          })}>{busy ? 'Moving… (about 10 seconds)' : 'Move to my quantum-safe vault'}</Btn>
          <p className="muted" style={{ fontSize: '0.85rem', marginTop: 10 }}>You'll name heirs next. Network fee: a few test XLM, once.</p>
          {err && <Note kind="err">{err}</Note>}
        </Card>
      )}
    </>
  );
}

export default function Vault({ go }: { go: (t: string) => void }) {
  const { payer, vault, vaultChecked, unlocked } = useSession();
  const { st, bal, err: loadErr, load } = useVaultView(vault);
  const { busy, err, done, act } = useAction();
  const [to, setTo] = useState(''), [amt, setAmt] = useState(''), [token, setToken] = useState(CONTRACTS.xlm);
  const [topX, setTopX] = useState('');
  const [closeTo, setCloseTo] = useState('');
  const [per, setPer] = useState(TIMER.def);
  const owner = unlocked.owner;
  const run = (what: string, f: () => Promise<import('../lib/vault').TxResult>) => act(what, f).then(load);

  if (!payer) return <ConnectCard why="Your wallet pays the small network fees and is where your coins move from." />;
  if (!vaultChecked) return <Card><div className="row"><Spinner dark /> Looking for your vault…</div></Card>;
  if (!vault) return <Setup />;
  if (loadErr) return <Note kind="err">{loadErr} <Btn kind="quiet" onClick={load}>Retry</Btn></Note>;
  if (!st) return <Card><div className="row"><Spinner dark /> Loading your vault…</div></Card>;

  return (
    <>
      <VaultCard vault={vault} st={st} bal={bal} />
      {st.closed ? (
        <Note kind="info">This vault was shared out to your heirs and is closed. Its history stays on chain.</Note>
      ) : !owner ? (
        <KeyUnlock label="owner" />
      ) : (
        <>
          {st.claim_opened_at != null && (
            <Card>
              <h2>⚠️ An heir opened a claim</h2>
              <p>Heir #{(st.claim_opened_by ?? 0) + 1} thinks you may be gone. If you're here, cancel it. That also checks you in.</p>
              <Btn className="btn-block" busy={busy === 'Claim cancelled'} disabled={!!busy} onClick={() => run('Claim cancelled', () => cancelClaim(payer, vault, owner))}>I'm here, cancel the claim</Btn>
            </Card>
          )}
          {st.claim_opened_at == null && (
            <Card>
              <h2>Still here?</h2>
              <p className="muted">Checking in restarts your timer. It costs about 0.0013 test XLM.</p>
              <Btn className="btn-block" busy={busy === "Checked in"} disabled={!!busy} onClick={() => run('Checked in', () => checkIn(payer, vault, owner))}>I'm still here</Btn>
              {st.heir_count === 0 && <Note kind="warn">You haven't named any heirs yet. <a href="#" onClick={(e) => { e.preventDefault(); go('heirs'); }}>Add heirs →</a></Note>}
            </Card>
          )}
          {err && <Note kind="err">{err}</Note>}
          <TxList done={done} />
          <Card>
            <details className="more">
              <summary>Add more funds</summary>
              <div>
                <Field label="XLM to add"><input className="input" inputMode="decimal" value={topX} onChange={(e) => setTopX(e.target.value)} placeholder="e.g. 50" /></Field>
                <Btn kind="ghost" className="btn-block" busy={busy === 'Funds added'} disabled={!!busy || !topX} onClick={() => run('Funds added', () => moveFunds(payer, [[CONTRACTS.xlm, toStroops(topX)]]))}>Add to vault</Btn>
              </div>
            </details>
            <details className="more">
              <summary>Send from vault</summary>
              <div>
                <div className="row">
                  <select className="input" style={{ flex: '0 0 110px' }} value={token} onChange={(e) => setToken(e.target.value)}><option value={CONTRACTS.xlm}>XLM</option><option value={CONTRACTS.usdc}>USDC</option></select>
                  <input className="input grow" inputMode="decimal" placeholder="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} />
                </div>
                <Field label="To"><input className="input mono" placeholder="G… or C… address" value={to} onChange={(e) => setTo(e.target.value.trim())} /></Field>
                <Btn kind="ghost" className="btn-block" busy={busy === 'Sent'} disabled={!!busy || !to || !amt} onClick={() => run('Sent', () => spend(payer, vault, owner, token, to, toStroops(amt)))}>Send with my quantum-safe key</Btn>
              </div>
            </details>
            <details className="more">
              <summary>Change check-in timer</summary>
              <div>
                <select className="input" value={per} onChange={(e) => setPer(Number(e.target.value))}>
                  {PERIODS.filter(([, v]) => st.demo || v >= TIMER.min).map(([l, v]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <div style={{ height: 10 }} />
                <Btn kind="ghost" className="btn-block" busy={busy === 'Timer updated'} disabled={!!busy} onClick={() => run('Timer updated', () => setPeriod(payer, vault, owner, per))}>Save timer</Btn>
              </div>
            </details>
            <details className="more">
              <summary>Close the old account</summary>
              <div>
                <p className="muted">Everything moved into your vault? Then the old Stellar account can be closed completely: every remaining XLM — including the network's minimum reserve — goes where you choose and the account stops existing. Nothing is left behind, so there is nothing a quantum attacker can ever touch.</p>
                <p className="muted"><strong>This cannot be undone.</strong> Only do it when you are done with the old account. Your vault does not depend on it — any wallet can pay the small fees afterwards; your quantum-safe key is what matters.</p>
                <Field label="Send the remaining XLM to"><input className="input mono" placeholder="G… — a new wallet, a friend, an exchange" value={closeTo} onChange={(e) => setCloseTo(e.target.value.trim())} /></Field>
                <Btn kind="ghost" className="btn-block" busy={busy === 'Account closed'} disabled={!!busy || !closeTo} onClick={() => { if (!confirm('Close this account forever? Every remaining XLM goes to the address you entered. There is no way back.')) return; run('Account closed', () => closeAccount(payer, closeTo)); }}>Close account forever</Btn>
              </div>
            </details>
            <details className="more">
              <summary>Replace my key</summary>
              <div>
                <p className="muted">Make a key called "new-owner" in the Keys tab, unlock it here, then switch. Both keys sign the change.</p>
                <KeyUnlock label="new-owner" what="Unlock the new key you made in Keys." />
                <Btn kind="ghost" className="btn-block" busy={busy === 'Key replaced'} disabled={!!busy || !unlocked['new-owner']} onClick={() => { if (!confirm('Replace your key now? The old key stops working immediately and the new key takes over.')) return; run('Key replaced', () => rotateOwner(payer, vault, owner, unlocked['new-owner'])); }}>Switch to new key</Btn>
              </div>
            </details>
          </Card>
        </>
      )}
    </>
  );
}
