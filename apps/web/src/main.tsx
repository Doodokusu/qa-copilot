import { StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '@qa-copilot/ui';
import '@qa-copilot/ui/styles';
import { createWebHostBridge } from './web-bridge.js';
import './network-inspector.css';

const bridge = createWebHostBridge();
const wideViewport = window.matchMedia('(min-width: 1100px)');

function subscribeToWidth(onChange: () => void) {
  wideViewport.addEventListener('change', onChange);
  return () => wideViewport.removeEventListener('change', onChange);
}

function WebApp() {
  const splitNetworkDetails = useSyncExternalStore(subscribeToWidth, () => wideViewport.matches);
  return <AppShell bridge={bridge} splitNetworkDetails={splitNetworkDetails} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WebApp />
  </StrictMode>,
);
