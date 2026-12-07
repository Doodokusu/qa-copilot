import { describe, expect, it } from 'vitest';
import { EnvironmentInfoSchema, JiraFieldDefinitionSchema, JiraFieldTypeSchema } from '../index.js';

describe('JiraFieldDefinitionSchema extensions', () => {
  it('accepts new generic picker and team field types', () => {
    for (const type of ['multi-user', 'issue-picker', 'multi-issue-picker', 'team'] as const) {
      expect(JiraFieldTypeSchema.parse(type)).toBe(type);
    }
  });

  it('accepts optional autoCompleteUrl and operations on field definitions', () => {
    const parsed = JiraFieldDefinitionSchema.parse({
      id: 'customfield_10500',
      label: 'Hedef Ekip',
      type: 'team',
      autoCompleteUrl: '/rest/teams-api/1.0/team?query=',
      operations: ['set'],
    });
    expect(parsed.autoCompleteUrl).toBe('/rest/teams-api/1.0/team?query=');
    expect(parsed.operations).toEqual(['set']);
  });

  it('rejects overly long autoCompleteUrl values', () => {
    expect(() =>
      JiraFieldDefinitionSchema.parse({
        id: 'customfield_10500',
        label: 'Hedef Ekip',
        type: 'text',
        autoCompleteUrl: `https://jira.example.com/${'a'.repeat(2050)}`,
      }),
    ).toThrow();
  });
});

describe('EnvironmentInfoSchema DOM context extensions', () => {
  it('accepts pageTitle, moduleName, and dialogTitle up to 200 chars', () => {
    const parsed = EnvironmentInfoSchema.parse({
      platform: 'web',
      pageTitle: 'Sipariş Yönetimi',
      moduleName: 'İade Onayları',
      dialogTitle: 'İade Sebebi Düzenle',
    });
    expect(parsed.pageTitle).toBe('Sipariş Yönetimi');
    expect(parsed.moduleName).toBe('İade Onayları');
    expect(parsed.dialogTitle).toBe('İade Sebebi Düzenle');
  });

  it('rejects DOM context strings longer than 200 characters', () => {
    expect(() =>
      EnvironmentInfoSchema.parse({
        platform: 'web',
        dialogTitle: 'x'.repeat(201),
      }),
    ).toThrow();
  });
});
