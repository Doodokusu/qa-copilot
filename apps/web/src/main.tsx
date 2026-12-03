import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '@qa-copilot/ui';
import '@qa-copilot/ui/styles';
import { createWebHostBridge } from './web-bridge.js';

const bridge = createWebHostBridge();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppShell bridge={bridge} />
  </StrictMode>,
);
