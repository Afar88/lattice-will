# Lattice Will · web

A quantum-safe vault and will for your Stellar funds. Vite + React 19 + TypeScript. **Stellar testnet only. Not audited.**

- `/` landing page, `/app` the app (tabs: Vault, Heirs, Letters, Claim, Keys via `#hash`). `vercel.json` rewrites every path to `index.html`.
- `src/lib/vault.ts` client for the v2 factory/vault (`docs/INTERFACE.md` on the contracts branch): digests, ML-DSA-65 signing, heirs, letters, claims, friendly errors.
- `src/lib/pq.ts` ML-DSA-65 keys (encrypted on device), ML-KEM-768 + AES-256-GCM sealed letters, heir kits.

```sh
npm ci
npm run dev            # local app
npm run build && npm run lint
npm run check:digests  # pinned digest vectors from docs/INTERFACE.md
npm run e2e            # full testnet run with fresh TEST WALLETS (~4 min), see scripts/WEB_TESTNET_RUN.md
```
