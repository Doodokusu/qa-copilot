import type { EvidenceBundle } from '@qa-copilot/core';
import {
  DEFAULT_UI_PREFERENCES,
  type HostBridge,
  type LiveSessionSnapshot,
  type UiPreferences,
} from '@qa-copilot/ui';
import type { ExtensionBroadcastMessage, ExtensionRequestMessage } from './messages.js';

const PREFS_KEY = 'qa-copilot:ext-prefs:v1';

const EMPTY_SNAPSHOT: LiveSessionSnapshot = {
  recording: false,
  stepsCount: 0,
  errorsCount: 0,
  noiseFilteredCount: 0,
};

function sendRuntimeMessage<T>(msg: ExtensionRequestMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      reject(new Error('Chrome extension runtime kullanılamıyor'));
      return;
    }
    chrome.runtime.sendMessage(msg, (response: T) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}

/**
 * Chrome / Edge Manifest V3 Side Panel için HostBridge implementasyonu.
 * packages/ui içindeki ortak bileşenler bu köprü üzerinden canlı kayıt ve ekran görüntüsü alır.
 */
export function createExtensionHostBridge(): HostBridge {
  return {
    mode: 'extension',

    async copyText(text: string): Promise<boolean> {
      try {
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch {
        // Fallback aşağıda
      }
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    },

    downloadBinary(filename: string, bytes: Uint8Array, mimeType: string): void {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },

    loadPreferences(): UiPreferences {
      try {
        const raw = window.localStorage.getItem(PREFS_KEY);
        if (!raw) return DEFAULT_UI_PREFERENCES;
        return { ...DEFAULT_UI_PREFERENCES, ...(JSON.parse(raw) as Partial<UiPreferences>) };
      } catch {
        return DEFAULT_UI_PREFERENCES;
      }
    },

    savePreferences(prefs: UiPreferences): void {
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      } catch {
        // Yoksay
      }
    },

    async getSessionState(): Promise<LiveSessionSnapshot> {
      try {
        const res = await sendRuntimeMessage<LiveSessionSnapshot>({ type: 'GET_SESSION_STATE' });
        return res ?? EMPTY_SNAPSHOT;
      } catch {
        return EMPTY_SNAPSHOT;
      }
    },

    async startSession(): Promise<LiveSessionSnapshot> {
      try {
        const res = await sendRuntimeMessage<LiveSessionSnapshot>({ type: 'START_SESSION' });
        return res ?? { ...EMPTY_SNAPSHOT, recording: true };
      } catch {
        return EMPTY_SNAPSHOT;
      }
    },

    async stopSession(): Promise<LiveSessionSnapshot> {
      try {
        const res = await sendRuntimeMessage<LiveSessionSnapshot>({ type: 'STOP_SESSION' });
        return res ?? EMPTY_SNAPSHOT;
      } catch {
        return EMPTY_SNAPSHOT;
      }
    },

    async captureBugNow(): Promise<EvidenceBundle | null> {
      try {
        return await sendRuntimeMessage<EvidenceBundle | null>({ type: 'CAPTURE_BUG_NOW' });
      } catch {
        return null;
      }
    },

    subscribeSessionUpdates(listener: (snapshot: LiveSessionSnapshot) => void): () => void {
      if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return () => {};
      const handler = (msg: ExtensionBroadcastMessage) => {
        if (msg?.type === 'SESSION_UPDATED') listener(msg.payload);
      };
      chrome.runtime.onMessage.addListener(handler);
      return () => chrome.runtime.onMessage.removeListener(handler);
    },

    subscribeBugCaptured(listener: (bundle: EvidenceBundle) => void): () => void {
      if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return () => {};
      const handler = (msg: ExtensionBroadcastMessage) => {
        if (msg?.type === 'BUG_CAPTURED') listener(msg.payload);
      };
      chrome.runtime.onMessage.addListener(handler);
      return () => chrome.runtime.onMessage.removeListener(handler);
    },
  };
}
