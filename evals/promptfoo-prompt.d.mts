export interface PromptfooChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface PromptfooContext {
  vars?: {
    evidence?: string | Record<string, unknown>;
    tone?: 'standard' | 'short' | 'technical';
    language?: 'tr' | 'en';
  };
}

export declare function buildPromptfooMessages(
  context?: PromptfooContext,
): Promise<PromptfooChatMessage[]>;

export default buildPromptfooMessages;
