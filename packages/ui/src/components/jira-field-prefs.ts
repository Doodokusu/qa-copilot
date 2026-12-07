const FIELD_PREFS_STORAGE_KEY = 'qa_copilot_jira_field_prefs_v1';
const MAX_STORED_SCOPES = 50;

export interface ScopedJiraFieldPrefs {
  pinnedIds: string[];
  learnedRequiredIds: string[];
}

export function buildJiraFieldPrefScope(
  connection: string,
  projectKey: string,
  issueType: string,
): string {
  return JSON.stringify([connection, projectKey.trim().toUpperCase(), issueType.trim().toLowerCase()]);
}

function readAllScopes(): Record<string, ScopedJiraFieldPrefs> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(FIELD_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, ScopedJiraFieldPrefs> = {};
    for (const [scope, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Record<string, unknown>;
      const pinnedIds = Array.isArray(entry['pinnedIds'])
        ? entry['pinnedIds'].filter((id): id is string => typeof id === 'string' && id.length > 0)
        : [];
      const learnedRequiredIds = Array.isArray(entry['learnedRequiredIds'])
        ? entry['learnedRequiredIds'].filter((id): id is string => typeof id === 'string' && id.length > 0)
        : [];
      if (pinnedIds.length > 0 || learnedRequiredIds.length > 0) {
        clean[scope] = {
          pinnedIds: [...new Set(pinnedIds)],
          learnedRequiredIds: [...new Set(learnedRequiredIds)],
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function loadJiraFieldPrefs(scope: string): ScopedJiraFieldPrefs {
  if (!scope) return { pinnedIds: [], learnedRequiredIds: [] };
  const all = readAllScopes();
  return all[scope] ?? { pinnedIds: [], learnedRequiredIds: [] };
}

export function saveJiraFieldPrefs(scope: string, prefs: ScopedJiraFieldPrefs): void {
  if (!scope || typeof localStorage === 'undefined') return;
  try {
    const all = readAllScopes();
    const pinnedIds = [...new Set(prefs.pinnedIds.filter(Boolean))];
    const learnedRequiredIds = [...new Set(prefs.learnedRequiredIds.filter(Boolean))];
    if (pinnedIds.length === 0 && learnedRequiredIds.length === 0) {
      delete all[scope];
    } else {
      // LRU benzeri taşma sınırı
      delete all[scope];
      const entries = Object.entries(all);
      const trimmed =
        entries.length >= MAX_STORED_SCOPES
          ? Object.fromEntries(entries.slice(entries.length - (MAX_STORED_SCOPES - 1)))
          : all;
      trimmed[scope] = { pinnedIds, learnedRequiredIds };
      localStorage.setItem(FIELD_PREFS_STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(FIELD_PREFS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Depolama kotası veya kısıtlı ortamda sessizce geç
  }
}
