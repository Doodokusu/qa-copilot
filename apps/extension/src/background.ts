import { isNoisyNetworkRequest, type EvidenceBundle } from '@qa-copilot/core';
import type { LiveSessionSnapshot } from '@qa-copilot/ui';
import {
  DEFAULT_SESSION_DATA,
  MAX_RING_ERRORS,
  MAX_RING_STEPS,
  pushRingItem,
  type ExtensionSessionData,
} from './capture-guard.js';
import type { ExtensionBroadcastMessage, ExtensionRequestMessage } from './messages.js';

const SESSION_KEY = 'qa_copilot_live_session_v1';

// Eklenti ikonuna tıklanınca doğrudan Side Panel açılır (Popup kaybolma sorunu sıfır)
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});
});

async function loadSession(): Promise<ExtensionSessionData> {
  const res = await chrome.storage.session.get(SESSION_KEY);
  const stored = res[SESSION_KEY] as ExtensionSessionData | undefined;
  return stored ? { ...DEFAULT_SESSION_DATA, ...stored } : { ...DEFAULT_SESSION_DATA };
}

async function saveSession(data: ExtensionSessionData): Promise<LiveSessionSnapshot> {
  await chrome.storage.session.set({ [SESSION_KEY]: data });
  const snap = toSnapshot(data);
  broadcast({ type: 'SESSION_UPDATED', payload: snap });
  return snap;
}

function toSnapshot(data: ExtensionSessionData): LiveSessionSnapshot {
  const snap: LiveSessionSnapshot = {
    recording: data.recording,
    stepsCount: data.steps.length,
    errorsCount: data.networkErrors.length + data.consoleErrors.length,
    noiseFilteredCount: data.noiseFilteredCount,
  };
  if (data.tabTitle) snap.tabTitle = data.tabTitle;
  if (data.tabUrl) snap.tabUrl = data.tabUrl;
  if (data.startedAt) snap.startedAt = data.startedAt;
  return snap;
}

function broadcast(msg: ExtensionBroadcastMessage) {
  chrome.runtime.sendMessage(msg).catch(() => {
    // Side Panel henüz açık değilse sessizce yoksay
  });
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

async function injectCaptureScripts(tabId: number): Promise<void> {
  // 1. MAIN world: console.error & başarısız fetch/XHR yakalayıcı (debugger bandı çıkarmaz)
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['page-interceptor.js'],
    world: 'MAIN',
  });
  // 2. ISOLATED world: DOM tıklama & şifre-blokajlı adım yakalayıcı
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
    world: 'ISOLATED',
  });
}

async function startSession(): Promise<LiveSessionSnapshot> {
  const tab = await getActiveTab();
  const next: ExtensionSessionData = {
    ...DEFAULT_SESSION_DATA,
    recording: true,
    startedAt: new Date().toISOString(),
  };

  if (tab?.id !== undefined) {
    next.tabId = tab.id;
    if (tab.title) next.tabTitle = tab.title;
    if (tab.url) next.tabUrl = tab.url;

    const url = tab.url ?? '';
    if (/^https?:\/\//i.test(url)) {
      try {
        await injectCaptureScripts(tab.id);
      } catch {
        // Kısıtlı sayfalarda (chrome:// vb.) yalnızca ekran görüntüsü ile devam edilir
      }
    }
  }

  return saveSession(next);
}

async function stopSession(): Promise<LiveSessionSnapshot> {
  const current = await loadSession();
  return saveSession({ ...current, recording: false });
}

async function captureBugNow(): Promise<EvidenceBundle | null> {
  const session = await loadSession();
  const tab = await getActiveTab();
  let screenshotDataUrl: string | undefined;

  if (tab?.windowId !== undefined) {
    try {
      screenshotDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    } catch {
      // Kısıtlı sekme veya izin yoksa ekran görüntüsüz devam eder
    }
  }

  const files: EvidenceBundle['files'] = [];
  if (screenshotDataUrl) {
    files.push({
      id: `shot-${Date.now()}`,
      name: `tab-capture-${new Date().toTimeString().slice(0, 8).replace(/:/g, '-')}.png`,
      mimeType: 'image/png',
      sizeBytes: Math.round((screenshotDataUrl.length * 3) / 4),
      kind: 'screenshot',
      dataUrl: screenshotDataUrl,
      blurredAreasCount: 0,
    });
  }

  const bundle: EvidenceBundle = {
    id: `ext-${Date.now()}`,
    createdAt: new Date().toISOString(),
    channel: 'web',
    environment: {
      platform: 'web',
      browser: navigator.userAgent.includes('Edg/') ? 'Edge' : 'Chrome',
      ...(tab?.url ? { url: tab.url } : session.tabUrl ? { url: session.tabUrl } : {}),
      ...(tab?.width && tab?.height ? { viewport: `${tab.width}×${tab.height}` } : {}),
    },
    steps: session.steps,
    networkErrors: session.networkErrors,
    consoleErrors: session.consoleErrors,
    files,
    noiseFilteredCount: session.noiseFilteredCount,
  };

  broadcast({ type: 'BUG_CAPTURED', payload: bundle });
  return bundle;
}

// Kısayol desteği: Alt+Shift+B -> Anlık Bug Yakala
chrome.commands?.onCommand?.addListener((command) => {
  if (command === 'capture-bug') {
    void captureBugNow();
  }
});

// Sayfa yeniden yüklendiğinde kayıt hâlâ aktifse script'leri tekrar bağla
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== 'complete') return;
  void (async () => {
    const session = await loadSession();
    if (!session.recording || session.tabId !== tabId) return;
    try {
      await injectCaptureScripts(tabId);
    } catch {
      // Yoksay
    }
  })();
});

// Mesaj yönlendirici (Side Panel & Content Script)
chrome.runtime.onMessage.addListener((msg: ExtensionRequestMessage, _sender, sendResponse) => {
  void (async () => {
    switch (msg.type) {
      case 'GET_SESSION_STATE': {
        const s = await loadSession();
        sendResponse(toSnapshot(s));
        return;
      }
      case 'START_SESSION': {
        sendResponse(await startSession());
        return;
      }
      case 'STOP_SESSION': {
        sendResponse(await stopSession());
        return;
      }
      case 'CAPTURE_BUG_NOW': {
        sendResponse(await captureBugNow());
        return;
      }
      case 'PUSH_USER_STEP': {
        const s = await loadSession();
        if (!s.recording) return;
        await saveSession({
          ...s,
          steps: pushRingItem(s.steps, msg.payload, MAX_RING_STEPS),
        });
        return;
      }
      case 'PUSH_CONSOLE_ERROR': {
        const s = await loadSession();
        if (!s.recording) return;
        await saveSession({
          ...s,
          consoleErrors: pushRingItem(s.consoleErrors, msg.payload, MAX_RING_ERRORS),
        });
        return;
      }
      case 'PUSH_NETWORK_ERROR': {
        const s = await loadSession();
        if (!s.recording) return;
        if (isNoisyNetworkRequest(msg.payload)) {
          await saveSession({ ...s, noiseFilteredCount: s.noiseFilteredCount + 1 });
          return;
        }
        await saveSession({
          ...s,
          networkErrors: pushRingItem(s.networkErrors, msg.payload, MAX_RING_ERRORS),
        });
        return;
      }
      case 'INCREMENT_NOISE': {
        const s = await loadSession();
        if (!s.recording) return;
        await saveSession({ ...s, noiseFilteredCount: s.noiseFilteredCount + msg.count });
        return;
      }
    }
  })();
  return true;
});
