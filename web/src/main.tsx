import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import Landing from './Landing';
import AppEntry from './AppEntry';

// Two pages, no router: "/" is the landing page, "/app" (and anything under it) is the app.
const isApp = /^\/app(\/|$)/.test(location.pathname);
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isApp ? <AppEntry /> : <Landing />}
  </StrictMode>,
);
