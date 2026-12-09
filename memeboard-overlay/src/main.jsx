import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const isOverlay = window.location.pathname.startsWith('/overlay');
document.body.className = isOverlay ? 'overlay-mode' : 'remote-mode';

const Page = lazy(() => (isOverlay ? import('./Overlay.jsx') : import('./Remote.jsx')));

createRoot(document.getElementById('root')).render(
  <Suspense fallback={null}>
    <Page />
  </Suspense>
);