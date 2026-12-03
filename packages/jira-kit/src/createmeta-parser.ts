import type { JiraFieldDefinition, JiraFieldOption, JiraFieldType } from '@qa-copilot/core';
import { JiraCreateMetaSnapshotSchema, type JiraCreateMetaSnapshot } from './schemas.js';

/** İstenen Jira kayıt tipi (issuetype) projede bulunamadığında fırlatılır (sessiz fallback yok). */
export class JiraIssueTypeNotFoundError extends Error {
  readonly requestedIssueType: string;
  readonly projectKey: string;
  readonly availableIssueTypes: string[];

  constructor(projectKey: string, requestedIssueType: string, availableIssueTypes: string[]) {
    const listPart =
      availableIssueTypes.length > 0
        ? ` Mevcut tipler: ${availableIssueTypes.join(', ')}.`
        : ' Projede erişilebilir kayıt tipi bulunamadı.';
    super(`"${projectKey}" projesinde "${requestedIssueType}" kayıt tipi bulunamadı.${listPart}`);
    this.name = 'JiraIssueTypeNotFoundError';
    this.projectKey = projectKey;
    this.requestedIssueType = requestedIssueType;
    this.availableIssueTypes = [...availableIssueTypes];
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Sistem tarafından otomatik yönetilen alanlar (dinamik customfield formunda tekrar gösterilmez) */
const SYSTEM_MANAGED_FIELDS = new Set([
  'project',
  'issuetype',
  'summary',
  'description',
  'attachment',
  'issuelinks',
  'reporter',
]);

interface RawJiraSchema {
  type?: string;
  items?: string;
  system?: string;
  custom?: string;
  customId?: number;
}

interface RawJiraAllowedValue {
  id?: string | number;
  value?: string;
  name?: string;
  children?: RawJiraAllowedValue[];
}

export interface RawCreateMetaField {
  fieldId?: string;
  key?: string;
  name?: string;
  required?: boolean;
  schema?: RawJiraSchema;
  allowedValues?: RawJiraAllowedValue[];
  hasDefaultValue?: boolean;
}

function mapJiraSchemaToFieldType(
  schema: RawJiraSchema | undefined,
  hasAllowedValues: boolean,
): JiraFieldType {
  if (!schema) {
    return hasAllowedValues ? 'select' : 'text';
  }

  const custom = (schema.custom ?? '').toLowerCase();
  const system = (schema.system ?? '').toLowerCase();
  const type = (schema.type ?? '').toLowerCase();
  const items = (schema.items ?? '').toLowerCase();

  // 1. Bilinen Jira custom alan tipleri
  if (custom.endsWith(':cascadingselect')) return 'cascading-select';
  if (custom.endsWith(':multicheckboxes')) return 'checkbox';
  if (custom.endsWith(':multiselect')) return 'multi-select';
  if (custom.endsWith(':select') || custom.endsWith(':radiobuttons')) return 'select';
  if (custom.endsWith(':textarea')) return 'textarea';
  if (custom.endsWith(':textfield') || custom.endsWith(':url')) return 'text';
  if (custom.endsWith(':float')) return 'number';
  if (custom.endsWith(':datepicker')) return 'date';
  if (custom.endsWith(':datetime')) return 'datetime';
  if (custom.endsWith(':multiversion')) return 'multi-version';
  if (custom.endsWith(':version')) return 'version';
  if (custom.endsWith(':labels')) return 'labels';
  if (custom.endsWith(':userpicker')) return 'user';
  if (custom.endsWith(':gh-sprint')) return 'sprint';
  if (custom.endsWith(':gh-epic-link')) return 'epic-link';

  // 2. Bilinen sistem ve standart Jira şema tipleri
  if (system === 'labels') return 'labels';
  if (system === 'assignee' || type === 'user') return 'user';
  if (system === 'priority' || type === 'priority') return 'select';
  if (system === 'versions' || system === 'fixversions' || (type === 'array' && items === 'version')) {
    return 'multi-version';
  }
  if (system === 'components' || (type === 'array' && items === 'component')) {
    return 'multi-component';
  }
  if (type === 'array' && items === 'option') return 'multi-select';
  if (type === 'array' && items === 'string') return 'labels';
  if (type === 'number') return 'number';
  if (type === 'date') return 'date';
  if (type === 'datetime') return 'datetime';
  if (type === 'option') return 'select';
  if (type === 'version') return 'version';
  if (type === 'component') return 'component';

  // 3. Seçenek listesi (allowedValues) varsa seçim alanı olarak kullan
  if (hasAllowedValues) {
    return type === 'array' ? 'multi-select' : 'select';
  }

  // 4. Düz metin (bilinmeyen custom plugin URI taşımayan string veya boş şema)
  if ((type === 'string' && !custom) || (!type && !custom && !system)) {
    return 'text';
  }

  // 5. Tanınmayan şema/eklenti tipleri sessizce metin olarak gönderilmez
  return 'unsupported';
}

function normalizeOptions(raw?: RawJiraAllowedValue[]): JiraFieldOption[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const options: JiraFieldOption[] = [];

  for (const item of raw) {
    const val = item.value ?? item.name;
    if (!val) continue;
    const opt: JiraFieldOption = { value: val };
    if (item.id !== undefined) opt.id = String(item.id);
    if (item.name && item.name !== val) opt.label = item.name;

    if (Array.isArray(item.children) && item.children.length > 0) {
      const children = item.children
        .map((ch) => {
          const cv = ch.value ?? ch.name;
          if (!cv) return null;
          const entry: { id?: string; value: string; label?: string } = { value: cv };
          if (ch.id !== undefined) entry.id = String(ch.id);
          if (ch.name && ch.name !== cv) entry.label = ch.name;
          return entry;
        })
        .filter((x): x is { id?: string; value: string; label?: string } => x !== null);
      if (children.length > 0) opt.children = children;
    }
    options.push(opt);
  }

  return options.length > 0 ? options : undefined;
}

function normalizeFieldEntry(id: string, raw: RawCreateMetaField, index: number): JiraFieldDefinition | null {
  if (!id || SYSTEM_MANAGED_FIELDS.has(id.toLowerCase())) return null;
  const options = normalizeOptions(raw.allowedValues);
  const fieldType = mapJiraSchemaToFieldType(raw.schema, Boolean(options));
  const required = Boolean(raw.required);

  const def: JiraFieldDefinition = {
    id,
    label: raw.name?.trim() || id,
    type: fieldType,
    required,
    ...(typeof raw.hasDefaultValue === 'boolean' ? { hasDefaultValue: raw.hasDefaultValue } : {}),
    visibility: required ? 'always' : 'optional',
    order: 100 + index,
  };
  if (options) def.options = options;
  if (raw.schema?.type || raw.schema?.custom) {
    def.jiraSchema = {
      type: raw.schema.type || 'unknown',
      ...(raw.schema.items ? { items: raw.schema.items } : {}),
      ...(raw.schema.system ? { system: raw.schema.system } : {}),
      ...(raw.schema.custom ? { custom: raw.schema.custom } : {}),
      ...(typeof raw.schema.customId === 'number' ? { customId: raw.schema.customId } : {}),
    };
  }
  return def;
}

export interface ParseCreateMetaOptions {
  apiFlavor?: 'dc-9x' | 'cloud-v3' | undefined;
  availableIssueTypes?: string[] | undefined;
}

/** Jira DC 9.x / Cloud v3: /rest/api/{2|3}/issue/createmeta/{projectKey}/issuetypes/{issueTypeId} */
export function parseCreateMetaDc9(
  projectKey: string,
  issueTypeId: string,
  issueTypeName: string,
  rawFields: RawCreateMetaField[],
  options?: ParseCreateMetaOptions,
): JiraCreateMetaSnapshot {
  const fields: JiraFieldDefinition[] = [];
  rawFields.forEach((raw, idx) => {
    const id = raw.fieldId ?? raw.key ?? '';
    const parsed = normalizeFieldEntry(id, raw, idx);
    if (parsed) fields.push(parsed);
  });

  return JiraCreateMetaSnapshotSchema.parse({
    fetchedAt: new Date().toISOString(),
    apiFlavor: options?.apiFlavor ?? 'dc-9x',
    projectKey,
    issueTypeId,
    issueTypeName,
    ...(options?.availableIssueTypes ? { availableIssueTypes: options.availableIssueTypes } : {}),
    fields,
  });
}

/** Jira DC/Server 8.x fallback: /rest/api/2/issue/createmeta?projectKeys=...&expand=projects.issuetypes.fields */
export function parseCreateMetaLegacy8(
  projectKey: string,
  issueTypeName: string,
  legacyResponse: {
    projects?: Array<{
      key?: string;
      issuetypes?: Array<{
        id?: string;
        name?: string;
        fields?: Record<string, RawCreateMetaField>;
      }>;
    }>;
  },
): JiraCreateMetaSnapshot {
  const proj =
    legacyResponse.projects?.find((p) => p.key?.toUpperCase() === projectKey.toUpperCase()) ??
    (legacyResponse.projects?.length === 1 && !legacyResponse.projects[0]?.key
      ? legacyResponse.projects[0]
      : undefined);

  const availableIssueTypes = Array.from(
    new Set(
      (proj?.issuetypes ?? [])
        .map((t) => t.name?.trim())
        .filter((n): n is string => Boolean(n)),
    ),
  );

  const normalizedRequested = issueTypeName.trim().toLowerCase();
  const issueType = proj?.issuetypes?.find(
    (t) => t.name?.trim().toLowerCase() === normalizedRequested,
  );

  if (!issueType) {
    throw new JiraIssueTypeNotFoundError(
      proj?.key ?? projectKey,
      issueTypeName,
      availableIssueTypes,
    );
  }

  const fields: JiraFieldDefinition[] = [];
  Object.entries(issueType.fields ?? {}).forEach(([id, raw], idx) => {
    const parsed = normalizeFieldEntry(id, raw, idx);
    if (parsed) fields.push(parsed);
  });

  return JiraCreateMetaSnapshotSchema.parse({
    fetchedAt: new Date().toISOString(),
    apiFlavor: 'dc-8x-fallback',
    projectKey: proj?.key ?? projectKey,
    issueTypeId: issueType.id ?? 'unknown',
    issueTypeName: issueType.name ?? issueTypeName,
    availableIssueTypes,
    fields,
  });
}
