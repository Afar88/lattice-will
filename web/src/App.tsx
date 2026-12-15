import { useState } from 'react';
import Keys from './views/Keys';
import Move from './views/Move';
import Vault from './views/Vault';
import Heir from './views/Heir';
import { SessionProvider } from './lib/session';
import { WalletBar } from './components/ui';

const TABS = { move: 'Move funds', vault: 'My vault', heir: 'Heir claim', keys: 'Keys' } as const;
type Tab = keyof typeof TABS;

export default function App() {
  const [tab, setTab] = useState<Tab>('move');
  const [vault, setVault] = useState('');
  return (
    <SessionProvider>
      <main>
        <header>
          <h1>Lattice Will</h1>
          <p className="tag">One tap moves your Stellar funds off old Ed25519 keys into a quantum-safe vault, with a will built in.</p>
          <p className="net">Stellar testnet only · ML-DSA-65 checked on-chain in Soroban</p>
          <WalletBar />
        </header>
        <nav>{(Object.keys(TABS) as Tab[]).map((t) => (
          <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{TABS[t]}</button>
        ))}</nav>
        <section>
          {tab === 'move' && <Move onVault={(v) => { setVault(v); }} />}
          {tab === 'vault' && <Vault initial={vault} />}
          {tab === 'heir' && <Heir />}
          {tab === 'keys' && <Keys />}
        </section>
      </main>
    </SessionProvider>
  );
}
