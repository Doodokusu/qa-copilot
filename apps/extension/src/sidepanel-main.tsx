import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '@qa-copilot/ui';
import '@qa-copilot/ui/styles';
import { createExtensionHostBridge } from './extension-bridge.js';

const bridge = createExtensionHostBridge();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppShell bridge={bridge} />
  </StrictMode>,
);
