import type { JiraFieldDefinition, JiraFieldOption, JiraFieldType } from '@qa-copilot/core';
import { JiraCreateMetaSnapshotSchema, type JiraCreateMetaSnapshot } from './schemas.js';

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
  const custom = (schema?.custom ?? '').toLowerCase();
  const system = (schema?.system ?? '').toLowerCase();
  const type = (schema?.type ?? '').toLowerCase();
  const items = (schema?.items ?? '').toLowerCase();

  if (custom.endsWith(':cascadingselect')) return 'cascading-select';
  if (custom.endsWith(':multicheckboxes')) return 'checkbox';
  if (custom.endsWith(':multiselect')) return 'multi-select';
  if (custom.endsWith(':select') || custom.endsWith(':radiobuttons')) return 'select';
  if (custom.endsWith(':textarea')) return 'textarea';
  if (custom.endsWith(':textfield') || custom.endsWith(':url')) return 'text';
  if (custom.endsWith(':float') || type === 'number') return 'number';
  if (custom.endsWith(':datepicker') || type === 'date') return 'date';
  if (custom.endsWith(':datetime') || type === 'datetime') return 'datetime';
  if (custom.endsWith(':multiversion')) return 'multi-version';
  if (custom.endsWith(':version')) return 'version';
  if (custom.endsWith(':labels') || system === 'labels') return 'labels';
  if (custom.endsWith(':userpicker') || system === 'assignee' || type === 'user') return 'user';
  if (custom.endsWith(':gh-sprint')) return 'sprint';
  if (custom.endsWith(':gh-epic-link')) return 'epic-link';

  if (system === 'priority' || type === 'priority') return 'select';
  if (system === 'versions' || system === 'fixversions' || (type === 'array' && items === 'version')) {
    return 'multi-version';
  }
  if (system === 'components' || (type === 'array' && items === 'component')) {
    return 'multi-component';
  }
  if (type === 'array' && items === 'option') return 'multi-select';
  if (type === 'array' && items === 'string') return 'labels';
  if (type === 'option') return 'select';
  if (type === 'version') return 'version';
  if (type === 'component') return 'component';

  return hasAllowedValues ? 'select' : 'text';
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
    visibility: required ? 'always' : 'optional',
    order: 100 + index,
  };
  if (options) def.options = options;
  if (raw.schema?.type) {
    def.jiraSchema = {
      type: raw.schema.type,
      ...(raw.schema.items ? { items: raw.schema.items } : {}),
      ...(raw.schema.system ? { system: raw.schema.system } : {}),
      ...(raw.schema.custom ? { custom: raw.schema.custom } : {}),
      ...(typeof raw.schema.customId === 'number' ? { customId: raw.schema.customId } : {}),
    };
  }
  return def;
}

/** Jira DC 9.x: /rest/api/2/issue/createmeta/{projectKey}/issuetypes/{issueTypeId} */
export function parseCreateMetaDc9(
  projectKey: string,
  issueTypeId: string,
  issueTypeName: string,
  rawFields: RawCreateMetaField[],
): JiraCreateMetaSnapshot {
  const fields: JiraFieldDefinition[] = [];
  rawFields.forEach((raw, idx) => {
    const id = raw.fieldId ?? raw.key ?? '';
    const parsed = normalizeFieldEntry(id, raw, idx);
    if (parsed) fields.push(parsed);
  });

  return JiraCreateMetaSnapshotSchema.parse({
    fetchedAt: new Date().toISOString(),
    apiFlavor: 'dc-9x',
    projectKey,
    issueTypeId,
    issueTypeName,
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
    legacyResponse.projects?.[0];
  const issueType =
    proj?.issuetypes?.find((t) => t.name?.toLowerCase() === issueTypeName.toLowerCase()) ??
    proj?.issuetypes?.[0];

  if (!issueType) {
    throw new Error(`Jira createmeta içinde "${projectKey}" / "${issueTypeName}" bulunamadı.`);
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
    fields,
  });
}
