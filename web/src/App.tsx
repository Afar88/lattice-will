import { useEffect, useState, type ReactNode } from 'react';
import Vault from './views/Vault';
import Heirs from './views/Heirs';
import Letters from './views/Letters';
import Claim from './views/Claim';
import Keys from './views/Keys';
import { SessionProvider } from './lib/session';
import { WalletChip } from './components/ui';

const I = (d: ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
const TABS = {
  vault: { label: 'Vault', title: 'My vault', sub: 'Your coins, guarded by a quantum-safe key.', icon: I(<><path d="M12 2 21 8l-9 14L3 8z" /><path d="M3 8h18M12 2 8 8l4 14 4-14-4-6" /></>) },
  heirs: { label: 'Heirs', title: 'Heirs', sub: 'Who gets what if you go silent.', icon: I(<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.8-3.4 3.2-5 6-5s5.2 1.6 6 5" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.5c2.4.2 4.2 1.7 5 4.5" /></>) },
  letters: { label: 'Letters', title: 'Letters', sub: 'A sealed note for each heir.', icon: I(<><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m3.5 6.5 8.5 7 8.5-7" /></>) },
  claim: { label: 'Claim', title: 'Heir claim', sub: "For heirs: claim a vault you've been left.", icon: I(<><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 19h16" /></>) },
  keys: { label: 'Keys', title: 'Keys', sub: 'Back up and manage your keys.', icon: I(<><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3M15 8l2 2" /></>) },
} as const;
type Tab = keyof typeof TABS;
const fromHash = (): Tab => { const h = location.hash.slice(1) as Tab; return h in TABS ? h : 'vault'; };

export default function App() {
  const [tab, setTab] = useState<Tab>(fromHash);
  useEffect(() => { const f = () => setTab(fromHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { document.title = `${TABS[tab].title} · Lattice Will`; }, [tab]);
  const go = (t: string) => { location.hash = t; window.scrollTo({ top: 0 }); };
  const t = TABS[tab];
  return (
    <SessionProvider>
      <div className="prism" />
      <div className="app">
        <header className="topbar">
          <a className="brand" href="/"><img src="/logo.png" alt="Lattice Will logo" className="brand-logo" /><span className="brand-name">Lattice Will</span></a>
          <WalletChip />
        </header>
        <nav className="tabbar glass" aria-label="Sections">
          {(Object.keys(TABS) as Tab[]).map((k) => (
            <button key={k} className={k === tab ? 'on' : ''} aria-current={k === tab ? 'page' : undefined} onClick={() => go(k)}>{TABS[k].icon}<span>{TABS[k].label}</span></button>
          ))}
        </nav>
        <div className="screen-title"><h1>{t.title}</h1><p>{t.sub}</p></div>
        <main>
          {tab === 'vault' && <Vault go={go} />}
          {tab === 'heirs' && <Heirs />}
          {tab === 'letters' && <Letters />}
          {tab === 'claim' && <Claim />}
          {tab === 'keys' && <Keys />}
        </main>
        <p className="muted" style={{ textAlign: 'center', fontSize: '0.8rem', marginTop: 24 }}>Stellar testnet only · not audited · <a href="/">About Lattice Will</a></p>
      </div>
    </SessionProvider>
  );
}
