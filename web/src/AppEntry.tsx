import { Suspense, lazy } from 'react';

// The app (and with it stellar-sdk and the post-quantum crypto) is its own lazy chunk,
// so the landing page loads without any of it.
const App = lazy(() => import('./App'));

/** Shows the app once its chunk has loaded. Only /app ever renders this. */
export default function AppEntry() {
  return <Suspense fallback={null}><App /></Suspense>;
}
