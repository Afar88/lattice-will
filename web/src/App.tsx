import { useState } from 'react';
import Keys from './views/Keys';
import Move from './views/Move';
import Vault from './views/Vault';
import Heir from './views/Heir';

const TABS = { move: 'Move funds', vault: 'My vault', heir: 'Heir claim', keys: 'Keys' } as const;
type Tab = keyof typeof TABS;

export default function App() {
  const [tab, setTab] = useState<Tab>('move');
  return (
    <main>
      <header>
        <h1>Lattice Will</h1>
        <p className="tag">Move your Stellar funds off old keys into a quantum-safe vault, with a will built in.</p>
        <p className="net">Testnet only</p>
      </header>
      <nav>{(Object.keys(TABS) as Tab[]).map((t) => (
        <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{TABS[t]}</button>
      ))}</nav>
      <section>
        {tab === 'move' && <Move />}
        {tab === 'vault' && <Vault />}
        {tab === 'heir' && <Heir />}
        {tab === 'keys' && <Keys />}
      </section>
    </main>
  );
}
