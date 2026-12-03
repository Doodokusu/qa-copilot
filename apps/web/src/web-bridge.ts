import { DEFAULT_UI_PREFERENCES, type HostBridge, type UiPreferences } from '@qa-copilot/ui';

const PREFS_STORAGE_KEY = 'qa-copilot:ui-prefs:v1';

/**
 * Standalone Web Paneli için HostBridge implementasyonu.
 * Tarayıcı Clipboard, Blob download ve localStorage kullanır; sıfır chrome.* bağımlılığı.
 */
export function createWebHostBridge(): HostBridge {
  return {
    mode: 'web',

    async copyText(text: string): Promise<boolean> {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch {
        // Fallback aşağıda
      }
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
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
        const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
        if (!raw) return DEFAULT_UI_PREFERENCES;
        return { ...DEFAULT_UI_PREFERENCES, ...(JSON.parse(raw) as Partial<UiPreferences>) };
      } catch {
        return DEFAULT_UI_PREFERENCES;
      }
    },

    savePreferences(prefs: UiPreferences): void {
      try {
        window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
      } catch {
        // Private browsing storage kısıtı sessizce yoksayılır
      }
    },
  };
}
