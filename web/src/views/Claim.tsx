import { useEffect, useState } from 'react';
import { useAction, useVaultView } from '../lib/hooks';
import { StrKey } from '@stellar/stellar-sdk';
import { useSession } from '../lib/useSession';
import { finishClaim, fmtDuration, heldTokens, openClaim, readLetter, secondsLeft, vaultHeirs, type Heir } from '../lib/vault';
import { kitKeys, openLetter, parseKit, unlockKit, toHex, type HeirKit, type KemKeypair, type PqKeypair } from '../lib/pq';
import { Addr, Btn, Card, ConnectCard, Field, Note, Spinner, TxList } from '../components/ui';
import { VaultCard } from './Vault';

export default function Claim() {
  const { payer } = useSession();
  const [kit, setKit] = useState<HeirKit | null>(null);
  const [keys, setKeys] = useState<{ dsa: PqKeypair; kem: KemKeypair } | null>(null);
  const [vault, setVault] = useState('');
  const [pickIdx, setIdx] = useState(0);
  const [heirsOf, setHeirsOf] = useState<{ vault: string; heirs: Heir[] } | null>(null);
  const [paste, setPaste] = useState('');
  const [kitErr, setKitErr] = useState('');
  const [letter, setLetter] = useState<string | null>(null);
  const [letterErr, setLetterErr] = useState('');
  const [letterBusy, setLetterBusy] = useState(false);
  const { st, bal, err: loadErr, loading, load } = useVaultView(StrKey.isValidContract(vault) ? vault : '');
  const { busy, err, done, act } = useAction();

  const [lockedKit, setLockedKit] = useState<HeirKit | null>(null);
  const [kitPass, setKitPass] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  function applyKit(k: HeirKit) {
    setKeys(kitKeys(k)); setKit(k); setLockedKit(null); setKitPass('');
    if (k.vault) setVault(k.vault);
    if (k.index != null) setIdx(k.index);
  }
  function loadKit(text: string) {
    setKitErr('');
    try {
      const k = parseKit(text);
      if (k.locked) { setLockedKit(k); return; }
      if (!k.mlDsaSeed) throw new Error('This kit has no secret keys in it.');
      applyKit(k);
    } catch (e) { setKitErr((e as Error).message); }
  }
  async function unlockLocked() {
    if (!lockedKit) return;
    setKitErr(''); setUnlocking(true);
    try { applyKit(await unlockKit(lockedKit, kitPass)); } catch (e) { setKitErr((e as Error).message); } finally { setUnlocking(false); }
  }
  const nonce = st?.nonce;
  useEffect(() => {
    if (!StrKey.isValidContract(vault)) return;
    let live = true;
    vaultHeirs(vault).then((h) => { if (live) setHeirsOf({ vault, heirs: h }); }).catch(() => {});
    return () => { live = false; };
  }, [vault, nonce]);
  const heirs = heirsOf && heirsOf.vault === vault ? heirsOf.heirs : null;

  // Which heir slot this kit is in (the kit's own key decides; the picker is a fallback).
  const mine = heirs && keys ? heirs.findIndex((h) => toHex(h.pk) === toHex(keys.dsa.publicKey)) : -1;
  const idx = mine >= 0 ? mine : pickIdx;

  if (lockedKit && (!kit || !keys)) {
    return (
      <Card>
        <h2>🔒 This kit is locked</h2>
        <p className="muted">{lockedKit.name ? `Kit for ${lockedKit.name}. ` : ''}The person who named you locked it with a passphrase. They should have told you it separately.</p>
        <form onSubmit={(e) => { e.preventDefault(); unlockLocked(); }}>
          <Field label="Kit passphrase"><input className="input" type="password" autoComplete="off" value={kitPass} onChange={(e) => setKitPass(e.target.value)} /></Field>
          <Btn className="btn-block" type="submit" busy={unlocking} disabled={!kitPass || unlocking}>Unlock kit</Btn>
        </form>
        <div style={{ height: 8 }} />
        <Btn kind="quiet" className="btn-block" onClick={() => { setLockedKit(null); setKitPass(''); setKitErr(''); }}>Open a different kit</Btn>
        {kitErr && <Note kind="err">{kitErr}</Note>}
      </Card>
    );
  }

  if (!kit || !keys) {
    return (
      <Card>
        <h2>For heirs</h2>
        <p className="muted">If someone named you as their heir, they gave you a heir kit file. Open it here. It stays on this device.</p>
        <label className="btn btn-primary btn-block" style={{ cursor: 'pointer' }}>
          Open my heir kit
          <input type="file" accept="application/json,.json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) loadKit(await f.text()); e.target.value = ''; }} />
        </label>
        <details className="more"><summary>Paste the kit instead</summary><div>
          <textarea className="input mono" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{"kind":"lattice-will-heir-kit", …}' />
          <div style={{ height: 10 }} />
          <Btn kind="ghost" className="btn-block" disabled={!paste.trim()} onClick={() => loadKit(paste)}>Use this kit</Btn>
        </div></details>
        {kitErr && <Note kind="err">{kitErr}</Note>}
      </Card>
    );
  }

  const left = st ? secondsLeft(st) : 0;
  const myHeir = heirs?.[idx];
  const notListed = heirs && mine < 0;
  return (
    <>
      <Card>
        <div className="spread">
          <div><div style={{ fontWeight: 700 }}>👋 {kit.name}</div><div className="muted" style={{ fontSize: '0.88rem' }}>Heir kit loaded on this device</div></div>
          <Btn kind="quiet" className="btn-sm" onClick={() => { setKit(null); setKeys(null); setLetter(null); }}>Close kit</Btn>
        </div>
        <Field label="Vault"><input className="input mono" placeholder="C…" value={vault} onChange={(e) => setVault(e.target.value.trim())} /></Field>
        {vault && !StrKey.isValidContract(vault) && <Note kind="warn">That doesn't look like a vault address. It should be 56 characters and start with C.</Note>}
        {heirs && heirs.length > 1 && (
          <Field label="Your heir number">
            <select className="input" value={idx} onChange={(e) => setIdx(Number(e.target.value))}>
              {heirs.map((h, i) => <option key={i} value={i}>#{i + 1} · {(h.bps / 100).toFixed(2)}%{i === mine ? ' (you)' : ''}</option>)}
            </select>
          </Field>
        )}
        {myHeir && <p className="muted" style={{ margin: 0 }}>Your share: <b>{(myHeir.bps / 100).toFixed(2)}%</b> · pays to <Addr value={myHeir.payout} kind="account" /></p>}
      </Card>
      {loading && !st && <Card><div className="row"><Spinner dark /> Loading vault…</div></Card>}
      {loadErr && <Note kind="err">{loadErr}</Note>}
      {notListed && <Note kind="warn">This kit's key isn't one of this vault's heirs. Check the vault address, or ask the owner whether they changed their heirs.</Note>}
      {st && <VaultCard vault={vault} st={st} bal={bal} />}

      {st && !st.closed && !notListed && (
        <Card>
          {!payer ? <ConnectCard why="You need a wallet to pay the small network fee for a claim. Any wallet works; it doesn't receive the funds." /> : st.claim_opened_at == null ? (
            <>
              <h2>Open a claim</h2>
              <p className="muted">This tells the vault you think the owner is gone. If they're still around, any action from them cancels it. You can finish once their timer runs out{left > 0 ? ` (in ${fmtDuration(left)})` : ''}.</p>
              <Btn className="btn-block" busy={busy === 'Claim opened'} disabled={!!busy || !heirs?.length} onClick={() => act('Claim opened', () => openClaim(payer, vault, keys.dsa, idx)).then(load)}>Open claim</Btn>
            </>
          ) : left > 0 ? (
            <>
              <h2>Claim is open</h2>
              <p>You can finish in <b>{fmtDuration(left)}</b>. Keep this page open, or come back later.</p>
              <Btn className="btn-block" disabled>Finish claim in {fmtDuration(left)}</Btn>
            </>
          ) : (
            <>
              <h2>Ready to finish</h2>
              <p className="muted">{st.heir_count > 1 ? `The vault will pay each of the ${st.heir_count} heirs their share and then close.` : 'The vault becomes yours: your key takes over as owner.'}</p>
              <Btn className="btn-block" busy={busy === 'Claim finished'} disabled={!!busy} onClick={() => act('Claim finished', async () => finishClaim(payer, vault, keys.dsa, idx, await heldTokens(vault))).then(load)}>Finish claim</Btn>
            </>
          )}
          {err && <Note kind="err">{err}</Note>}
          <TxList done={done} />
        </Card>
      )}
      {st?.closed && <Note kind="ok">This vault has been shared out. Check your payout account for your share.</Note>}
      {st?.closed && <TxList done={done} />}

      {st && !notListed && (
        <Card>
          <h2>Your letter</h2>
          {letter != null ? <div className="letter-out">{letter}</div> : (
            <>
              <p className="muted">If the owner left you a sealed letter, only your kit can open it.</p>
              <Btn kind="ghost" className="btn-block" busy={letterBusy} onClick={async () => {
                setLetterErr(''); setLetterBusy(true);
                try {
                  const b = await readLetter(vault, idx);
                  if (!b) setLetterErr('No letter was left for you.');
                  else setLetter(await openLetter(keys.kem.secretKey, b));
                } catch { setLetterErr("This letter wasn't sealed to your kit's key, so it can't be opened here."); }
                finally { setLetterBusy(false); }
              }}>Open my letter</Btn>
            </>
          )}
          {letterErr && <Note kind="info">{letterErr}</Note>}
        </Card>
      )}
    </>
  );
}
