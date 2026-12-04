import type { ConsoleError, EvidenceBundle, NetworkError, UserStep } from '@qa-copilot/core';
import type {
  JiraAttachmentInput,
  JiraIssueLinkInput,
  JiraSubmissionPayload,
} from '@qa-copilot/jira-kit';
import type { JiraConnectionSettings, LiveSessionSnapshot } from '@qa-copilot/ui';

export type ExtensionRequestMessage =
  | { type: 'GET_SESSION_STATE' }
  | { type: 'START_SESSION' }
  | { type: 'STOP_SESSION' }
  | { type: 'CAPTURE_BUG_NOW' }
  | { type: 'GET_PENDING_BUNDLE' }
  | { type: 'CLEAR_PENDING_BUNDLE' }
  | { type: 'FOCUS_RECORDED_TAB' }
  | { type: 'PUSH_USER_STEP'; payload: UserStep }
  | { type: 'PUSH_CONSOLE_ERROR'; payload: ConsoleError }
  | { type: 'PUSH_NETWORK_ERROR'; payload: NetworkError }
  | { type: 'INCREMENT_NOISE'; count: number }
  | { type: 'JIRA_HAS_PAT' }
  | { type: 'JIRA_SET_PAT'; pat: string }
  | { type: 'JIRA_CLEAR_PAT' }
  | { type: 'JIRA_TEST_CONNECTION'; conn: JiraConnectionSettings }
  | {
      type: 'JIRA_FETCH_CREATEMETA';
      conn: JiraConnectionSettings;
      projectKey: string;
      issueTypeName: string;
    }
  | {
      type: 'JIRA_SUBMIT_ISSUE';
      conn: JiraConnectionSettings;
      payload: JiraSubmissionPayload;
    }
  | {
      type: 'JIRA_RETRY_ARTIFACTS';
      conn: JiraConnectionSettings;
      issueKey: string;
      attachments: JiraAttachmentInput[];
      issueLinks: JiraIssueLinkInput[];
    };

export type JiraRpcResponse<T> = { ok: true; data: T } | { ok: false; error: string };

export type ExtensionBroadcastMessage =
  | { type: 'SESSION_UPDATED'; payload: LiveSessionSnapshot }
  | { type: 'BUG_CAPTURED'; payload: EvidenceBundle };

export interface PageBridgeEvent {
  source: 'qa-copilot-page';
  kind: 'CONSOLE_ERROR' | 'NETWORK_ERROR' | 'NOISE_FILTERED' | 'NAVIGATE';
  payload: unknown;
}
