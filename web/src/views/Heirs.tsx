import { useEffect, useState } from 'react';
import { even, rebalance, useAction } from '../lib/hooks';
import { Keypair, StrKey } from '@stellar/stellar-sdk';
import { useSession } from '../lib/useSession';
import { MAX_HEIRS } from '../lib/config';
import { checkHeirs, friendbot, setHeirs, vaultHeirs, vaultState, type Heir, type HeirIn } from '../lib/vault';
import { downloadJson, fromHex, lockKit, newHeirKit, parseKit, toHex, type HeirKit } from '../lib/pq';
import { Addr, Btn, Card, ConnectCard, Empty, Field, KeyUnlock, Note, Spinner, TxList } from '../components/ui';

type Draft = { id: string; name: string; payout: string; bps: number; pk: string; kemPk: string; kit?: HeirKit; kitPass?: string; saved: boolean; downloaded: boolean };

const NAMES = 'lattice-will.heir-names';
const names = (): Record<string, string> => JSON.parse(localStorage.getItem(NAMES) ?? '{}');
const saveName = (pk: string, name: string) => localStorage.setItem(NAMES, JSON.stringify({ ...names(), [pk.slice(0, 32)]: name }));

export default function Heirs() {
  const { payer, vault, vaultChecked, unlocked } = useSession();
  const owner = unlocked.owner;
  const [list, setList] = useState<Draft[] | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [closed, setClosed] = useState(false);
  const [mkBusy, setMkBusy] = useState('');
  const { busy, err, done, act, setErr } = useAction();

  type Data = { heirs: Heir[]; closed: boolean } | { err: string };
  async function fetchData(v: string): Promise<Data> {
    try {
      const [hs, st] = await Promise.all([vaultHeirs(v), vaultState(v)]);
      return { heirs: hs, closed: st.closed };
    } catch (e) { return { err: (e as Error).message }; }
  }
  function apply(d: Data) {
    if ('err' in d) { setLoadErr(d.err); return; }
    const nm = names();
    setLoadErr(''); setClosed(d.closed);
    setList(d.heirs.map((h, i) => {
      const pk = toHex(h.pk);
      return { id: pk.slice(0, 16), name: nm[pk.slice(0, 32)] ?? `Heir ${i + 1}`, payout: h.payout, bps: h.bps, pk, kemPk: h.kem_pk ? toHex(h.kem_pk) : '', saved: true, downloaded: true };
    }));
  }
  const load = async () => { if (vault) apply(await fetchData(vault)); };
  useEffect(() => {
    if (!vault) return;
    let live = true;
    fetchData(vault).then((d) => { if (live) apply(d); });
    return () => { live = false; };
  }, [vault]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!payer) return <ConnectCard why="Connect the wallet that owns your vault to name heirs." />;
  if (!vaultChecked) return <Card><div className="row"><Spinner dark /> Looking for your vault…</div></Card>;
  if (!vault) return <Empty title="No vault yet"><p className="muted">Make your vault on the Vault tab first, then come back to name heirs.</p></Empty>;
  if (loadErr) return <Note kind="err">{loadErr}</Note>;
  if (!list) return <Card><div className="row"><Spinner dark /> Loading heirs…</div></Card>;
  if (closed) return <Note kind="info">This vault is closed. Its funds were already shared out.</Note>;

  const total = list.reduce((a, h) => a + h.bps, 0);
  const update = (i: number, p: Partial<Draft>) => setList((l) => l && l.map((h, j) => (j === i ? { ...h, ...p } : h)));
  const setShare = (i: number, pct: number) => {
    const s = rebalance(list.map((h) => h.bps), i, pct * 100);
    setList(list.map((h, j) => ({ ...h, bps: s[j] })));
  };
  const add = (kit: HeirKit, imported = false) => {
    const n = list.length + 1;
    const s = even(n);
    setList([...list.map((h, j) => ({ ...h, bps: s[j] })), { id: kit.publicKey.slice(0, 16), name: kit.name, payout: kit.payout ?? '', bps: s[n - 1], pk: kit.publicKey, kemPk: kit.kemPublicKey, kit: imported ? undefined : kit, saved: false, downloaded: imported }]);
  };
  const remove = (i: number) => {
    const rest = list.filter((_, j) => j !== i);
    const s = even(rest.length);
    setList(rest.map((h, j) => ({ ...h, bps: s[j] })));
  };
  const kitFor = (h: Draft, i: number): HeirKit => ({ ...h.kit!, name: h.name, vault, index: i, payout: h.payout || undefined });

  const badPayout = list.some((h) => !StrKey.isValidEd25519PublicKey(h.payout) && !StrKey.isValidContract(h.payout));

  return (
    <>
      {!owner && <KeyUnlock label="owner" what="Your quantum-safe key signs your heir list. Unlock it to make changes." />}
      {list.length === 0 && <Empty title="No heirs yet"><p className="muted">Name up to {MAX_HEIRS} people. Each gets their own quantum-safe key kit and a share of the vault.</p></Empty>}

      {list.map((h, i) => (
        <div className="heir glass" key={h.id}>
          <div className="spread">
            <input className="input" style={{ flex: 1, marginTop: 0, fontWeight: 700 }} value={h.name} aria-label="Heir name (only on this device)" onChange={(e) => update(i, { name: e.target.value })} />
            <span className="share">{(h.bps / 100).toFixed(h.bps % 100 ? 2 : 0)}%</span>
          </div>
          {list.length > 1 && <input type="range" min={1} max={100 - (list.length - 1)} step={1} value={Math.round(h.bps / 100)} aria-label={`Share for ${h.name}`} onChange={(e) => setShare(i, Number(e.target.value))} />}
          <Field label="Pays out to" hint={h.payout && StrKey.isValidEd25519PublicKey(h.payout) ? <>Account <Addr value={h.payout} kind="account" />. For USDC it needs a USDC trustline.</> : 'Their Stellar address (G…).'}>
            <div className="row">
              <input className="input mono grow" placeholder="G…" value={h.payout} onChange={(e) => update(i, { payout: e.target.value.trim() })} />
              {!h.saved && h.kit && <Btn kind="ghost" className="btn-sm" busy={mkBusy === h.id} onClick={async () => {
                setMkBusy(h.id);
                try { const kp = Keypair.random(); await friendbot(kp.publicKey()); const pub = kp.publicKey(), sec = kp.secret(); setList((l) => l && l.map((x, j) => (j === i ? { ...x, payout: pub, kit: { ...x.kit!, payout: pub, testPayoutSecret: sec }, downloaded: false } : x))); }
                catch (e) { setErr((e as Error).message); } finally { setMkBusy(''); }
              }}>Make test wallet</Btn>}
            </div>
          </Field>
          <div className="spread">
            <span className="muted" style={{ fontSize: '0.85rem' }}>
              {h.kemPk ? '🔐 Keys: ML-DSA-65 + ML-KEM-768' : '🔑 Key: ML-DSA-65 (no letter key)'} {h.saved ? '· saved on chain' : '· not saved yet'}
            </span>
            <span className="row" style={{ gap: 6 }}>
              {h.kit && <Btn kind={h.downloaded ? 'ghost' : 'primary'} className="btn-sm" onClick={async () => {
                const kit = kitFor(h, i);
                downloadJson(`lattice-will-heir-kit-${h.name.replace(/\W+/g, '-').toLowerCase() || i + 1}.json`, h.kitPass ? await lockKit(kit, h.kitPass) : kit);
                update(i, { downloaded: true });
              }}>{h.downloaded ? 'Kit downloaded ✓' : 'Download heir kit'}</Btn>}
              <Btn kind="quiet" className="btn-sm" onClick={() => remove(i)}>Remove</Btn>
            </span>
          </div>
          {h.kit && (
            <Field label="Kit passphrase (optional)" hint="Tell your heir this separately. Leave blank for an unlocked kit.">
              <input className="input" type="password" autoComplete="new-password" value={h.kitPass ?? ''} onChange={(e) => update(i, { kitPass: e.target.value, downloaded: false })} />
            </Field>
          )}
          {h.kit && !h.downloaded && <Note kind="warn">Download this kit and give it to {h.name || 'your heir'} privately. It holds their secret keys; it's the only copy.</Note>}
        </div>
      ))}

      <div className="stack">
        {list.length < MAX_HEIRS && <Btn kind="ghost" className="btn-block" onClick={() => add(newHeirKit(`Heir ${list.length + 1}`))}>+ Add an heir (makes their keys)</Btn>}
        {list.length < MAX_HEIRS && (
          <label className="btn btn-quiet btn-block" style={{ cursor: 'pointer' }}>
            Or add an heir from their own kit file
            <input type="file" accept="application/json,.json" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              try { const k = parseKit(await f.text()); add(k, true); } catch (er) { setErr((er as Error).message); }
              e.target.value = '';
            }} />
          </label>
        )}
        {list.length > 1 && total !== 10_000 && <Note kind="warn">Shares add up to {(total / 100).toFixed(2)}%. They must make 100%.</Note>}
        {list.length > 0 && badPayout && <Note kind="info">Each heir needs a payout address before you save.</Note>}
        {(
          <Btn className="btn-block" busy={busy === 'Heirs saved'} disabled={!owner || !!busy || (list.length > 0 && (total !== 10_000 || badPayout))} onClick={() => {
            if (list.length === 0 && !confirm('Remove all heirs from this vault? This cannot be undone.')) return;
            act('Heirs saved', async () => {
              if (list.some((h) => h.kit && !h.downloaded) && !confirm('Some heir kits are not downloaded yet. Without the kit an heir cannot claim. Save anyway?')) throw new Error('Saving cancelled. Download the heir kits first.');
              const heirs: HeirIn[] = list.map((h) => ({ pk: fromHex(h.pk), payout: h.payout, bps: list.length === 1 ? 10_000 : h.bps, kemPk: h.kemPk ? fromHex(h.kemPk) : null }));
              checkHeirs(heirs);
              const r = await setHeirs(payer, vault, owner!, heirs);
              list.forEach((h) => saveName(h.pk, h.name));
              await load();
              return r;
            });
          }}>{list.length ? `Save ${list.length} heir${list.length > 1 ? 's' : ''} to my vault` : 'Remove all heirs'}</Btn>
        )}
        <p className="muted" style={{ fontSize: '0.85rem' }}>
          One heir takes over the whole vault with their own key. Two or more get their shares paid out and the vault closes.
          Saving writes the heirs' public keys on chain (a few test XLM in storage) and counts as a check-in. Changing an heir's keys deletes their letter.
        </p>
        {err && <Note kind="err">{err}</Note>}
        <TxList done={done} />
      </div>
    </>
  );
}
