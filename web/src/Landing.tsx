import { useEffect } from 'react';
import { Gem } from './components/ui';
import { txLink } from './lib/config';

// Real Stellar testnet measurements. Sources: web/scripts/WEB_TESTNET_RUN.md (web client run, v1 contracts)
// and docs/TESTNET_RUN.md on the contracts branch (ML-DSA-65 vs Ed25519 verify probe).
const NUMBERS = [
  { what: 'One tap: make your vault and move funds in', fee: '≈ 3.79', note: 'one time, mostly storage rent', tx: 'fe709021ae9a34d3607a45f56eb3433ba22e706243bf10bbdbd13021417b3182' },
  { what: "Check in (\u201cI'm still here\u201d)", fee: '≈ 0.0013', note: 'signed with your quantum-safe key', tx: '2a4389fdf88121e6251a3906aa36444214b9644655c8196134c39314fd15b3e6' },
  { what: 'Spend from your vault', fee: '≈ 0.0018', note: 'signed with your quantum-safe key', tx: 'fb04767adb8664a90637e6c295675655004273586fa0baddc8ead2798ccb2365' },
];
const VERIFY = {
  ml: { fee: '0.0014316', tx: 'e4a3e16c810ea64ac1d67d28ac5dd19bb5421f695801f0e74b78dafccc55fa8d' },
  ed: { fee: '0.0002406', tx: '35b3168fa3e4e721b1cdae50bdda36222d65db79f4f9dd10bc692b176ca67e60' },
};

function Crystal() {
  return (
    <svg className="crystal" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id="c1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#9fe3ef" /></linearGradient>
        <linearGradient id="c2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3edff" /><stop offset="1" stopColor="#a48cf2" /></linearGradient>
        <linearGradient id="c3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d4fe0" /><stop offset="1" stopColor="#1f8fa6" /></linearGradient>
        <linearGradient id="c4" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffd6f2" stopOpacity=".7" /><stop offset=".5" stopColor="#c9f3ff" stopOpacity=".7" /><stop offset="1" stopColor="#e2d7ff" stopOpacity=".7" /></linearGradient>
      </defs>
      <path d="M60 6 L104 40 L60 114 L16 40 Z" fill="url(#c3)" />
      <path d="M60 6 L82 40 L60 114 Z" fill="url(#c2)" />
      <path d="M60 6 L38 40 L60 114 Z" fill="url(#c1)" />
      <path d="M16 40 L38 40 L60 6 Z" fill="#fff" opacity=".7" />
      <path d="M104 40 L82 40 L60 6 Z" fill="#e9e2ff" opacity=".8" />
      <path d="M16 40 L104 40" stroke="url(#c4)" strokeWidth="3" />
      <path d="M38 40 L60 114 L82 40" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.2" />
    </svg>
  );
}

export default function Landing() {
  useEffect(() => { document.title = 'Lattice Will · a quantum-safe vault and will for your Stellar funds'; }, []);
  return (
    <>
      <div className="prism" />
      <div className="land">
        <nav className="land-nav">
          <a className="brand" href="/"><Gem size={30} />Lattice Will</a>
          <a className="btn btn-ghost btn-sm" href="/app">Open the app</a>
        </nav>

        <header className="hero">
          <Crystal />
          <h1>Lattice Will</h1>
          <p className="tagline">A quantum-safe vault and will for your Stellar funds.</p>
          <div className="cta">
            <a className="btn btn-primary" href="/app">Open the app</a>
            <a className="btn btn-ghost" href="#how">How it works</a>
          </div>
          <p className="muted" style={{ marginTop: 18, fontSize: '0.9rem' }}><span className="pill net">Testnet</span> Try it with a free test wallet. No real money.</p>
        </header>

        <section className="section" id="threat">
          <h2>The threat, in plain words</h2>
          <p className="lead">Your coins are only as safe as the signature that moves them.</p>
          <div className="grid two threat-line">
            <div className="glass card">
              <h3>Today's keys</h3>
              <p>Ordinary Stellar accounts sign with Ed25519. A large enough quantum computer could forge those signatures. Anyone can copy public data now and wait for that day: <b>"harvest now, steal later."</b></p>
            </div>
            <div className="glass card">
              <h3>What Stellar has shipped</h3>
              <p>Protocol 30 (<a href="https://github.com/stellar/stellar-protocol/blob/master/core/cap-0087.md" target="_blank" rel="noreferrer">CAP-87</a>) lets smart contracts check ML-DSA signatures, the post-quantum standard NIST published as FIPS 204. Ordinary accounts get post-quantum signers later: SDF's <a href="https://stellar.org/quantum-readiness" target="_blank" rel="noreferrer">plan</a> targets Stage 2 for Q1 2027.</p>
            </div>
          </div>
          <div className="glass card" style={{ marginTop: 16 }}>
            <h3>Where Lattice Will fits</h3>
            <p style={{ margin: 0 }}>It uses what is live now. Your funds move into your own vault contract that only an ML-DSA key can spend from, and the same vault carries your will: who inherits if you go silent.</p>
          </div>
        </section>

        <section className="section" id="how">
          <h2>How it works</h2>
          <p className="lead">Three steps. A few minutes. Your keys never leave your device.</p>
          <div className="grid three">
            <div className="glass card">
              <div className="step-n">1</div>
              <h3>Make a quantum-safe key</h3>
              <p>Connect your wallet. Your browser makes an ML-DSA-65 key (NIST FIPS 204), locked with your passphrase, kept on your device.</p>
            </div>
            <div className="glass card">
              <div className="step-n">2</div>
              <h3>One tap into your vault</h3>
              <p>XLM and USDC move into your own vault contract. From then on, only your quantum-safe key can spend them.</p>
            </div>
            <div className="glass card">
              <div className="step-n">3</div>
              <h3>Name your heirs</h3>
              <p>Up to 5 heirs, each with a share, and a sealed letter for each (ML-KEM-768). Check in now and then. If you go silent past your timer (30 days to 2 years), your heirs can claim.</p>
            </div>
          </div>
        </section>

        <section className="section" id="numbers">
          <h2>Real numbers from testnet</h2>
          <p className="lead">Measured on Stellar testnet. Every figure links to its transaction.</p>
          <div className="grid three">
            {NUMBERS.map((n) => (
              <a key={n.tx} className="glass card" href={txLink(n.tx)} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="stat">{n.fee} <small>XLM</small></div>
                <p style={{ fontWeight: 650, margin: '6px 0 2px' }}>{n.what}</p>
                <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>{n.note} · view tx ↗</p>
              </a>
            ))}
          </div>
          <div className="glass card" style={{ marginTop: 16 }}>
            <h3>What post-quantum costs on chain</h3>
            <p>One ML-DSA-65 signature check costs <a href={txLink(VERIFY.ml.tx)} target="_blank" rel="noreferrer">{VERIFY.ml.fee} XLM</a> in a test contract, against <a href={txLink(VERIFY.ed.tx)} target="_blank" rel="noreferrer">{VERIFY.ed.fee} XLM</a> for Ed25519: about 6× more, still a fraction of a cent. The signature is bigger too: 3,309 bytes against 64.</p>
            <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>Naming heirs and storing letters costs more (a few test XLM) because their keys and letters are stored on chain.</p>
          </div>
        </section>

        <section className="section" id="faq">
          <h2>Good to know</h2>
          <div className="glass card faq">
            <details className="more">
              <summary>What is Freighter?</summary>
              <div><p style={{ margin: 0 }}>The official Stellar wallet browser extension, made by the Stellar Development Foundation (like MetaMask, for Stellar). Get it at <a href="https://www.freighter.app/" target="_blank" rel="noreferrer">freighter.app</a>. Lattice Will uses it to pay network fees and to approve the one-tap move. Switch it to Testnet first.</p></div>
            </details>
            <details className="more">
              <summary>No Freighter?</summary>
              <div><p style={{ margin: 0 }}>Tap <b>Use a test wallet</b>. Your browser makes a fresh Stellar testnet wallet, and Stellar's testnet faucet (Friendbot) fills it with play XLM. It is saved only in this browser. Testnet only, never real money.</p></div>
            </details>
            <details className="more">
              <summary>Passphrase, 24 words, backup file</summary>
              <div><p style={{ margin: 0 }}>Your passphrase is like the password that unlocks a wallet app on your phone: it unlocks your quantum-safe key on this device. Your 24 recovery words, or the backup file from Keys, bring the key back on another device. Keep them somewhere private. Lose all of them and you can't spend, but your heirs can still claim after your timer runs out.</p></div>
            </details>
            <details className="more">
              <summary>Heir kits</summary>
              <div><p style={{ margin: 0 }}>Each heir gets a key file. Give it to them privately. You can lock it with a passphrase and tell them that passphrase separately.</p></div>
            </details>
            <details className="more">
              <summary>Is this real money?</summary>
              <div><p style={{ margin: 0 }}>No. It runs on Stellar testnet only and has not been audited.</p></div>
            </details>
          </div>
        </section>

        <footer className="land-foot">
          <a className="btn btn-primary" href="/app">Open the app</a>
          <p>Testnet only. Not audited. Built for Stellar Hacks: Full Orbit.</p>
        </footer>
      </div>
    </>
  );
}
