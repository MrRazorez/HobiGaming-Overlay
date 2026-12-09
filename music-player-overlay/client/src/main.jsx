import { createRoot } from 'react-dom/client';
import './index.css';

const isOverlay = window.location.pathname.startsWith('/overlay');
const load = isOverlay
    ? () => import("./Overlay.jsx")
    : () => import("./Remote.jsx");

load().then(( { default: Page } ) => {
    createRoot(document.getElementById('root')).render(<Page />);
});