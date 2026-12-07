import type { JiraAttachmentInput, JiraIssueLinkInput, JiraSubmissionResult } from '@qa-copilot/jira-kit';

export interface JiraTransfer {
  projectKey: string;
  issueType: string;
  submitting: boolean;
  result: JiraSubmissionResult | null;
  attachments: JiraAttachmentInput[];
  links: JiraIssueLinkInput[];
}

/** Aktarım kaydı, form Ayarlar veya Bulgu ekranına geçerken de geçerli kalır. */
export function createJiraTransferStore() {
  const transfers = new Map<string, JiraTransfer>();
  const listeners = new Set<() => void>();
  return {
    get: (key: string) => transfers.get(key),
    set(key: string, transfer: JiraTransfer | null) {
      if (transfer) transfers.set(key, transfer);
      else transfers.delete(key);
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type JiraTransferStore = ReturnType<typeof createJiraTransferStore>;
