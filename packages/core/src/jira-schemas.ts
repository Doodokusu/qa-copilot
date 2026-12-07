import { z } from 'zod';

/** Araç-agnostik QA bulgu kategorisi (Adım 3 ve kurumsal Jira kuralları için ortak dil) */
export const FindingCategorySchema = z.enum([
  'functional',
  'regression',
  'ui-ux',
  'api-integration',
  'performance',
  'security',
  'data',
  'other',
]);
export type FindingCategory = z.infer<typeof FindingCategorySchema>;

export const FINDING_CATEGORY_LABELS: Record<FindingCategory, string> = {
  functional: 'Fonksiyonel Bulgu',
  regression: 'Regresyon Bulgusu',
  'ui-ux': 'UI / UX Görsel',
  'api-integration': 'API / Entegrasyon',
  performance: 'Performans',
  security: 'Güvenlik',
  data: 'Veri Hatası',
  other: 'Diğer',
};

export const JiraTargetSchema = z.enum(['data-center', 'cloud']);
export type JiraTarget = z.infer<typeof JiraTargetSchema>;

export const JiraFieldTypeSchema = z.enum([
  'text',
  'textarea',
  'number',
  'date',
  'datetime',
  'select',
  'multi-select',
  'checkbox',
  'cascading-select',
  'version',
  'multi-version',
  'component',
  'multi-component',
  'labels',
  'user',
  'multi-user',
  'sprint',
  'epic-link',
  'issue-picker',
  'multi-issue-picker',
  'team',
  'unsupported',
]);
export type JiraFieldType = z.infer<typeof JiraFieldTypeSchema>;

export const JiraFieldOptionSchema = z.object({
  id: z.string().min(1).optional(),
  value: z.string().min(1),
  label: z.string().min(1).optional(),
  children: z
    .array(
      z.object({
        id: z.string().min(1).optional(),
        value: z.string().min(1),
        label: z.string().min(1).optional(),
      }),
    )
    .optional(),
});
export type JiraFieldOption = z.infer<typeof JiraFieldOptionSchema>;

export const JiraAutoFillSourceSchema = z.enum([
  'draft.severity',
  'draft.suspectedLayer',
  'draft.findingCategory',
  'draft.environmentSummary',
  'bundle.channel',
  'bundle.environment.appVersion',
  'bundle.environment.url',
  'bundle.environment.browser',
  'bundle.environment.os',
  'bundle.environment.device',
  'static',
]);
export type JiraAutoFillSource = z.infer<typeof JiraAutoFillSourceSchema>;

export const JiraFieldValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.object({
    parent: z.string().min(1),
    child: z.string().min(1).optional(),
  }),
]);
export type JiraFieldValue = z.infer<typeof JiraFieldValueSchema>;

export const JiraFieldDefinitionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  type: JiraFieldTypeSchema,
  /**
   * Canlı Jira şemasında (createmeta): Jira'nın zorunluluğu, gönderimi durdurur.
   * Ekip profilinde (team-config): yalnızca alanı formda öne çıkarır; gönderimi ENGELLEMEZ (zorunluluğu Jira belirler).
   */
  required: z.boolean().default(false),
  hasDefaultValue: z.boolean().optional(),
  visibility: z.enum(['always', 'optional', 'hidden']).default('optional'),
  helpText: z.string().max(140).optional(),
  placeholder: z.string().max(80).optional(),
  options: z.array(JiraFieldOptionSchema).optional(),
  defaultValue: JiraFieldValueSchema.optional(),
  autoFillSource: JiraAutoFillSourceSchema.optional(),
  valueMap: z.record(z.string(), z.string()).optional(),
  jiraSchema: z
    .object({
      type: z.string().min(1),
      items: z.string().optional(),
      system: z.string().optional(),
      custom: z.string().optional(),
      customId: z.number().int().optional(),
    })
    .optional(),
  autoCompleteUrl: z.string().max(2048).optional(),
  operations: z.array(z.string()).optional(),
  order: z.number().int().default(100),
});
export type JiraFieldDefinition = z.infer<typeof JiraFieldDefinitionSchema>;

export const JiraConditionalRuleSchema = z.object({
  id: z.string().min(1),
  when: z.object({
    fieldId: z.string().min(1),
    operator: z.enum(['equals', 'notEquals', 'in', 'contains', 'notEmpty']),
    value: z.union([z.string(), z.array(z.string())]).optional(),
  }),
  then: z.object({
    /** Koşul sağlanınca bu alanlar formda öne çıkar (gönderimi engellemez). */
    requireFields: z.array(z.string().min(1)).optional(),
    optionalFields: z.array(z.string().min(1)).optional(),
    hideFields: z.array(z.string().min(1)).optional(),
    setValues: z.record(z.string(), JiraFieldValueSchema).optional(),
    restrictOptions: z.record(z.string(), z.array(z.string().min(1))).optional(),
  }),
});
export type JiraConditionalRule = z.infer<typeof JiraConditionalRuleSchema>;

export const JiraFieldOverrideSchema = z.object({
  label: z.string().min(1).optional(),
  helpText: z.string().max(140).optional(),
  defaultValue: JiraFieldValueSchema.optional(),
  allowedOptionValues: z.array(z.string().min(1)).optional(),
  extraOptions: z.array(JiraFieldOptionSchema).optional(),
  order: z.number().int().optional(),
});
export type JiraFieldOverride = z.infer<typeof JiraFieldOverrideSchema>;

export const JiraLinkSuggestionSchema = z.object({
  linkTypeName: z.string().min(1),
  direction: z.enum(['inward', 'outward']).default('outward'),
  label: z.string().min(1),
  placeholder: z.string().optional(),
  /** Geriye dönük uyumluluk için kabul edilir; ilişkili kayıt her zaman isteğe bağlıdır (yalnızca biçim denetlenir). */
  required: z.boolean().default(false),
});
export type JiraLinkSuggestion = z.infer<typeof JiraLinkSuggestionSchema>;

export const JiraFindingTypeRuleSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  findingCategory: FindingCategorySchema,
  issueTypeOverride: z.string().min(1).optional(),
  /** Bu bulgu türünde formda öne çıkan alanlar (gönderimi engellemez; zorunluluğu Jira belirler). */
  requiredFields: z.array(z.string().min(1)).default([]),
  optionalFields: z.array(z.string().min(1)).default([]),
  hiddenFields: z.array(z.string().min(1)).default([]),
  presetValues: z.record(z.string(), JiraFieldValueSchema).optional(),
  fieldOverrides: z.record(z.string(), JiraFieldOverrideSchema).optional(),
  conditionalRules: z.array(JiraConditionalRuleSchema).default([]),
  suggestedLinks: z.array(JiraLinkSuggestionSchema).default([]),
});
export type JiraFindingTypeRule = z.infer<typeof JiraFindingTypeRuleSchema>;

export const JiraProjectProfileSchema = z.object({
  projectKey: z
    .string()
    .min(1)
    .regex(/^[A-Z][A-Z0-9_]{1,15}$/),
  displayName: z.string().min(1),
  defaultIssueType: z.string().min(1).default('Bug'),
  defaultFindingRuleId: z.string().min(1).optional(),
  fieldCatalog: z.array(JiraFieldDefinitionSchema).default([]),
  conditionalRules: z.array(JiraConditionalRuleSchema).default([]),
  findingTypeRules: z.array(JiraFindingTypeRuleSchema).default([]),
});
export type JiraProjectProfile = z.infer<typeof JiraProjectProfileSchema>;

/** team-config.json içindeki opsiyonel Jira bölümü — .strict() ile pat/apiKey yasaklanır */
export const JiraTeamConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    target: JiraTargetSchema.default('data-center'),
    baseUrl: z.string().url(),
    gatewayUrl: z.string().url().optional(),
    defaultProjectKey: z.string().min(1),
    defaultIssueType: z.string().min(1).default('Bug'),
    outputFormat: z.enum(['wiki-markup', 'markdown']).default('wiki-markup'),
    customFieldHints: z.record(z.string(), z.string()).optional(),
    projects: z.array(JiraProjectProfileSchema).default([]),
  })
  .strict();
export type JiraTeamConfig = z.infer<typeof JiraTeamConfigSchema>;
