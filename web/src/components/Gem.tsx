// The brand mark. Kept in its own file so the landing page can use it without
// pulling in the rest of the UI (and, through that, stellar-sdk and the crypto).
export function Gem({ size = 40 }: { size?: number }) {
  return (
    <svg className="gem" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e9fbff" /><stop offset="1" stopColor="#8fdcec" /></linearGradient>
        <linearGradient id="g2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#efe7ff" /><stop offset="1" stopColor="#9f86f0" /></linearGradient>
        <linearGradient id="g3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d4fe0" /><stop offset="1" stopColor="#2d6fbf" /></linearGradient>
      </defs>
      <path d="M32 3 L58 22 L32 61 L6 22 Z" fill="url(#g3)" />
      <path d="M32 3 L46 22 L32 61 Z" fill="url(#g2)" opacity=".9" />
      <path d="M32 3 L18 22 L32 61 Z" fill="url(#g1)" opacity=".95" />
      <path d="M6 22 L58 22 L46 22 L32 3 L18 22 Z" fill="#fff" opacity=".55" />
      <path d="M18 22 L32 61 L46 22 Z" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1" />
    </svg>
  );
}
