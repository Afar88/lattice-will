import { useEffect, useState } from 'react';
import { useAction } from '../lib/hooks';
import { useSession } from '../lib/useSession';
import { LETTER_MAX } from '../lib/config';
import { clearLetter, readLetter, setLetter, vaultHeirs, vaultState, type Heir } from '../lib/vault';
import { sealLetter, sealedSize, toHex } from '../lib/pq';
import { Btn, Card, ConnectCard, Empty, KeyUnlock, Note, Spinner, TxList } from '../components/ui';

const NAMES = 'lattice-will.heir-names';
const nameOf = (h: Heir, i: number) => (JSON.parse(localStorage.getItem(NAMES) ?? '{}') as Record<string, string>)[toHex(h.pk).slice(0, 32)] ?? `Heir ${i + 1}`;

export default function Letters() {
  const { payer, vault, vaultChecked, unlocked } = useSession();
  const owner = unlocked.owner;
  const [heirs, setHeirs] = useState<Heir[] | null>(null);
  const [stored, setStored] = useState<(number | null)[]>([]);
  const [closed, setClosed] = useState(false);
  const [pick, setPick] = useState(0);
  const [text, setText] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const { busy, err, done, act } = useAction();

  type Data = { heirs: Heir[]; stored: (number | null)[]; closed: boolean } | { err: string };
  async function fetchData(v: string): Promise<Data> {
    try {
      const [hs, st] = await Promise.all([vaultHeirs(v), vaultState(v)]);
      const stored = await Promise.all(hs.map((_, i) => readLetter(v, i).then((b) => (b ? b.length : null)).catch(() => null)));
      return { heirs: hs, stored, closed: st.closed };
    } catch (e) { return { err: (e as Error).message }; }
  }
  function apply(d: Data) {
    if ('err' in d) { setLoadErr(d.err); return; }
    setLoadErr(''); setClosed(d.closed); setHeirs(d.heirs); setStored(d.stored);
  }
  const load = async () => { if (vault) apply(await fetchData(vault)); };
  useEffect(() => {
    if (!vault) return;
    let live = true;
    fetchData(vault).then((d) => { if (live) apply(d); });
    return () => { live = false; };
  }, [vault]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!payer) return <ConnectCard why="Connect the wallet that owns your vault to write letters." />;
  if (!vaultChecked) return <Card><div className="row"><Spinner dark /> Looking for your vault…</div></Card>;
  if (!vault) return <Empty title="No vault yet"><p className="muted">Make your vault and name heirs first.</p></Empty>;
  if (loadErr) return <Note kind="err">{loadErr}</Note>;
  if (!heirs) return <Card><div className="row"><Spinner dark /> Loading…</div></Card>;
  if (closed) return <Note kind="info">This vault is closed. Heirs can still read the letters left for them.</Note>;
  if (!heirs.length) return <Empty title="Name an heir first"><p className="muted">A sealed letter is written to one heir. Add heirs on the Heirs tab.</p></Empty>;

  const h = heirs[pick];
  const size = sealedSize(text);
  return (
    <>
      <Card>
        <h2>Sealed letters</h2>
        <p className="muted">Leave each heir a private note: where things are, what you want them to know. It's locked in your browser to that heir's ML-KEM-768 key (NIST FIPS 203) with AES-256-GCM, then stored in your vault. Only their kit can open it. Not even you can read it back.</p>
        <div className="row" role="tablist">
          {heirs.map((x, i) => (
            <button key={i} type="button" role="tab" aria-selected={pick === i} className={`btn btn-sm ${pick === i ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setPick(i); setText(''); }}>
              {nameOf(x, i)}{stored[i] ? ' ✉️' : ''}
            </button>
          ))}
        </div>
      </Card>
      {!owner && <KeyUnlock label="owner" what="Your quantum-safe key signs each letter you store. Unlock it to continue." />}
      <Card>
        {stored[pick] ? <Note kind="ok">A sealed letter for {nameOf(h, pick)} is stored ({stored[pick]!.toLocaleString()} bytes). Writing a new one replaces it.</Note> : null}
        {!h.kem_pk ? (
          <Note kind="warn">{nameOf(h, pick)} has no letter key. Re-add them on the Heirs tab with a new kit to write them a letter.</Note>
        ) : (
          <>
            <label className="field">Letter to {nameOf(h, pick)}
              <textarea className="input" rows={8} value={text} placeholder="Dear …" onChange={(e) => setText(e.target.value)} />
              <span className="hint">{size.toLocaleString()} / {LETTER_MAX.toLocaleString()} bytes once sealed. Storing costs some test XLM in rent (about 1 XLM per KB).</span>
            </label>
            {size > LETTER_MAX && <Note kind="warn">That's a bit long. Trim it to fit.</Note>}
            <Btn className="btn-block" busy={busy === 'Letter sealed and stored'} disabled={!owner || !!busy || !text.trim() || size > LETTER_MAX} onClick={() => act('Letter sealed and stored', async () => {
              const blob = await sealLetter(new Uint8Array(h.kem_pk!), text);
              const r = await setLetter(payer, vault, owner!, pick, blob);
              setText(''); await load(); return r;
            })}>Seal and store letter</Btn>
          </>
        )}
        {stored[pick] ? <div style={{ marginTop: 10 }}><Btn kind="danger" className="btn-block" busy={busy === 'Letter removed'} disabled={!owner || !!busy} onClick={() => act('Letter removed', async () => { const r = await clearLetter(payer, vault, owner!, pick); await load(); return r; })}>Remove this letter</Btn></div> : null}
        {err && <Note kind="err">{err}</Note>}
        <TxList done={done} />
      </Card>
    </>
  );
}
