// @vitest-environment happy-dom
import { useState } from 'react';
import type { JiraFieldValue } from '@qa-copilot/core';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EvidenceBundle, TeamConfig } from '@qa-copilot/core';
import type { JiraCreateMetaSnapshot, ResolvedJiraField } from '@qa-copilot/jira-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DynamicFieldInput } from '../components/DynamicFieldInput.js';
import { JiraExportView } from '../components/JiraExportView.js';
import { buildDraftFromBundle } from '@qa-copilot/jira-kit';
import { DEFAULT_UI_PREFERENCES, type HostBridge, type JiraHostBridge } from '../host-bridge.js';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function makeField(overrides: Partial<ResolvedJiraField>): ResolvedJiraField {
  return {
    id: 'customfield_100',
    label: 'Özel Alan',
    type: 'text',
    required: false,
    createmetaRequired: false,
    visibility: 'always',
    order: 100,
    autoFilled: false,
    source: 'createmeta',
    ...overrides,
  };
}

describe('DynamicFieldInput — Faz 1 combobox, Bana ata, pin ve kopya düğmesi', () => {
  it('assignee alanında "Bana ata" tek tıkla mevcut kullanıcıyı atar ve combobox arama çalışır', async () => {
    const onChange = vi.fn();
    const onSearch = vi.fn(async () => [
      { value: 'omer.u', label: 'Ömer Uçar', sublabel: '@omer.u' },
      { value: 'ayse.k', label: 'Ayşe Kaya', sublabel: '@ayse.k' },
    ]);

    render(
      <DynamicFieldInput
        field={makeField({ id: 'assignee', label: 'Atanan', type: 'user' })}
        value=""
        onChange={onChange}
        onSearch={onSearch}
        currentUser={{ displayName: 'Ömer Uçar', username: 'omer.u' }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Bana ata' }));
    expect(onChange).toHaveBeenCalledWith('omer.u');

    const combo = screen.getByRole('combobox', { name: 'Atanan' });
    fireEvent.focus(combo);
    const opt = await screen.findByRole('option', { name: /Ayşe Kaya/ });
    fireEvent.click(opt);
    expect(onChange).toHaveBeenLastCalledWith('ayse.k');
  });

  it('seçilmemiş arama metnini odak çıkınca önceki kesin seçime döndürür', async () => {
    function ControlledPicker() {
      const [value, setValue] = useState<JiraFieldValue>('first-id');
      return <>
        <DynamicFieldInput
          field={makeField({ id: 'assignee', label: 'Atanan', type: 'user' })}
          value={value}
          onChange={setValue}
          onSearch={async () => [{ value: 'second-id', label: 'İkinci kişi' }]}
        />
        <button type="button">Bitir</button>
        <output>{String(value)}</output>
      </>;
    }
    render(<ControlledPicker />);
    const input = screen.getByRole('combobox', { name: 'Atanan' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'İkinci' } });
    expect(input).toHaveValue('İkinci');
    await userEvent.click(screen.getByRole('button', { name: 'Bitir' }));
    fireEvent.blur(input, { relatedTarget: screen.getByRole('button', { name: 'Bitir' }) });
    expect(input).toHaveValue('first-id');
    expect(screen.getByRole('status')).toHaveTextContent('first-id');
  });

  it('epic-link "Tüm projelerde ara" anahtarını search çağrısına iletir', async () => {
    const onChange = vi.fn();
    const onSearch = vi.fn(async (_field, _q, opts) =>
      opts?.includeAllProjects
        ? [{ value: 'CORE-9', label: 'CORE-9 — Çekirdek Epic' }]
        : [{ value: 'PAY-10', label: 'PAY-10 — Ödeme' }],
    );

    render(
      <DynamicFieldInput
        field={makeField({ id: 'customfield_epic', label: 'Epic Link', type: 'epic-link' })}
        value=""
        onChange={onChange}
        onSearch={onSearch}
      />,
    );

    const combo = screen.getByRole('combobox', { name: 'Epic Link' });
    fireEvent.focus(combo);
    await screen.findByRole('option', { name: /PAY-10/ });

    await userEvent.click(screen.getByRole('checkbox', { name: 'Tüm projelerde ara' }));
    await waitFor(() => expect(onSearch).toHaveBeenLastCalledWith(expect.anything(), '', { includeAllProjects: true }));
    fireEvent.click(await screen.findByRole('option', { name: /CORE-9/ }));
    expect(onChange).toHaveBeenCalledWith('CORE-9');
  });

  it('multi-issue-picker çoklu seçim ve chip kaldırmayı destekler', async () => {
    const onChange = vi.fn();
    const onSearch = vi.fn(async () => [{ value: 'PAY-42', label: 'PAY-42 — Sepet' }]);

    render(
      <DynamicFieldInput
        field={makeField({ id: 'customfield_links', label: 'İlgili Kayıtlar', type: 'multi-issue-picker' })}
        value={['PAY-1']}
        onChange={onChange}
        onSearch={onSearch}
      />,
    );

    const combo = screen.getByRole('combobox', { name: 'İlgili Kayıtlar' });
    fireEvent.focus(combo);
    fireEvent.click(await screen.findByRole('option', { name: /PAY-42/ }));
    expect(onChange).toHaveBeenCalledWith(['PAY-1', 'PAY-42']);

    await userEvent.click(screen.getByRole('button', { name: 'PAY-1 kaldır' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('unsupported alanında şema bilgisini kopyala düğmesi panoya yazar', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(
      <DynamicFieldInput
        field={makeField({
          id: 'customfield_plugin',
          label: 'Özel Alan',
          type: 'unsupported',
          jiraSchema: { type: 'any', custom: 'com.vendor:fancy-field' },
        })}
        value={undefined}
        onChange={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Şema bilgisini kopyala' }));
    expect(writeText).toHaveBeenCalledWith('customfield_plugin (com.vendor:fancy-field)');
    expect(await screen.findByRole('button', { name: 'Kopyalandı' })).toBeInTheDocument();
  });

  it('pano reddederse yakalanmamış hata oluşmaz, düğme "Kopyalanamadı" der', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => { throw new DOMException('Document is not focused.', 'NotAllowedError'); }) },
      configurable: true,
    });
    render(
      <DynamicFieldInput
        field={makeField({ id: 'customfield_plugin', label: 'Özel Alan', type: 'unsupported', jiraSchema: { type: 'any', custom: 'x' } })}
        value={undefined}
        onChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Şema bilgisini kopyala' }));
    expect(await screen.findByRole('button', { name: 'Kopyalanamadı' })).toBeInTheDocument();
    await new Promise((done) => setTimeout(done, 0));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});

function sampleBundle(): EvidenceBundle {
  return {
    id: 'bundle-f1-1',
    channel: 'web',
    createdAt: '2026-12-07T12:00:00Z',
    environment: { platform: 'web', url: 'https://app.example.com/checkout' },
    steps: [],
    consoleErrors: [],
    networkErrors: [],
    files: [],
    noiseFilteredCount: 0,
  };
}

describe('JiraExportView — Faz 1 sabitleme, 400 öğrenme, filtreleme ve bağlı kullanıcı', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('400 hatası veren isteğe bağlı alanı öğrenir, yeniden açılışta zorunlu öne çıkarır ve oturum kilidini uygular', async () => {
    const bundle = sampleBundle();
    const report = { totalRedactions: 0, byCategory: {}, findings: [] };
    const draft = buildDraftFromBundle(bundle, report);
    const meta: JiraCreateMetaSnapshot = {
      projectKey: 'PAY',
      issueTypeId: '1',
      issueTypeName: 'Bug',
      apiFlavor: 'dc-9x',
      fetchedAt: '2026-12-07T12:00:00Z',
      fields: [
        {
          id: 'customfield_work',
          label: 'Zorunlu Süreç',
          type: 'text',
          required: false,
          visibility: 'optional',
          order: 100,
        },
        ...Array.from({ length: 6 }, (_, i) => ({
          id: `customfield_opt_${i}`,
          label: `Opsiyonel ${i}`,
          type: 'text' as const,
          required: false,
          visibility: 'optional' as const,
          order: 110 + i,
        })),
      ],
    };

    let attempt = 0;
    const submitIssue = vi.fn(async () => {
      attempt++;
      if (attempt === 1) {
        return {
          status: 'failed' as const,
          attachmentResults: [],
          linkResults: [],
          fieldErrors: { customfield_work: 'Bu alan iş akışı gereği zorunludur.' },
        };
      }
      return {
        status: 'created' as const,
        issueKey: 'PAY-88',
        issueUrl: 'https://jira.example.com/browse/PAY-88',
        attachmentResults: [],
        linkResults: [],
      };
    });
    const retryArtifacts = vi.fn(async () => ({
      status: 'created' as const,
      issueKey: 'PAY-88',
      issueUrl: 'https://jira.example.com/browse/PAY-88',
      attachmentResults: [],
      linkResults: [],
    }));

    const jira: JiraHostBridge = {
      hasSessionPat: vi.fn(async () => true),
      setSessionPat: vi.fn(async () => undefined),
      clearSessionPat: vi.fn(async () => undefined),
      testConnection: vi.fn(async () => ({ displayName: 'Ömer Uçar', username: 'omer.u' })),
      listProjects: vi.fn(async () => [{ key: 'PAY', name: 'Ödeme' }]),
      listIssueTypes: vi.fn(async () => [{ id: '1', name: 'Bug', subtask: false }]),
      fetchCreateMeta: vi.fn(async () => meta),
      submitIssue,
      retryArtifacts,
    };

    const bridge: HostBridge = {
      mode: 'web',
      appVersion: '0.3.17',
      loadPreferences: () => ({
        ...DEFAULT_UI_PREFERENCES,
        jiraBaseUrl: 'https://jira.example.com',
        jiraProjectKey: 'PAY',
        jiraIssueType: 'Bug',
      }),
      savePreferences: vi.fn(),
      copyText: vi.fn(async () => true),
      downloadBinary: vi.fn(),
      jira,
    };

    const onSubmissionRecorded = vi.fn();
    const { unmount } = render(
      <JiraExportView
        bridge={bridge}
        prefs={bridge.loadPreferences()}
        sanitizedBundle={bundle}
        redactionReport={report}
        draft={draft}
        jiraUser={{ displayName: 'Ömer Uçar', username: 'omer.u' }}
        onSubmissionRecorded={onSubmissionRecorded}
        onBack={vi.fn()}
        onOpenSettings={vi.fn()}
        onStartNew={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(await screen.findByText('Bağlı: Ömer Uçar')).toBeInTheDocument();

    // İsteğe bağlı alanlar (>5) açılınca arama kutusu ve sabitleme görünür
    await userEvent.click(await screen.findByRole('button', { name: /İsteğe bağlı alanlar/ }));
    const filterBox = screen.getByPlaceholderText('İsteğe bağlı alanlarda ara…');
    await userEvent.type(filterBox, 'Opsiyonel 3');
    expect(screen.getByLabelText('Opsiyonel 3')).toBeInTheDocument();
    expect(screen.queryByLabelText('Opsiyonel 1')).not.toBeInTheDocument();
    await userEvent.clear(filterBox);

    // 400 hatası sonrası Zorunlu Süreç otomatik öğrenilip ana forma taşınmalı
    await userEvent.click(screen.getByRole('button', { name: /Jira kaydı oluştur/ }));
    await waitFor(() => expect(submitIssue).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Zorunluluğu kaldır' })).toBeInTheDocument();

    // Doldurup gönder -> created
    await userEvent.type(screen.getByLabelText(/Zorunlu Süreç/), 'Kabul');
    await userEvent.click(screen.getByRole('button', { name: /Jira kaydı oluştur/ }));
    expect(await screen.findByText('PAY-88 Jira kaydı oluşturuldu.')).toBeInTheDocument();
    expect(onSubmissionRecorded).toHaveBeenCalledWith('bundle-f1-1', expect.objectContaining({ issueKey: 'PAY-88' }));

    // Yeniden mount edildiğinde öğrenilen zorunluluk yerel depodan geri yüklenmeli
    unmount();
    render(
      <JiraExportView
        bridge={bridge}
        prefs={bridge.loadPreferences()}
        sanitizedBundle={bundle}
        redactionReport={report}
        draft={draft}
        jiraUser={{ displayName: 'Ömer Uçar', username: 'omer.u' }}
        onBack={vi.fn()}
        onOpenSettings={vi.fn()}
        onStartNew={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(await screen.findByLabelText(/Zorunlu Süreç/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zorunluluğu kaldır' })).toBeInTheDocument();

    // Opsiyonel alanı sabitleme
    await userEvent.click(screen.getByRole('button', { name: /İsteğe bağlı alanlar/ }));
    const pinButtons = screen.getAllByRole('button', { name: 'Öne sabitle' });
    await userEvent.click(pinButtons[0]!);
    expect(screen.getByText('Öne çıkan alanlar')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sabiti kaldır' }));
    expect(screen.queryByText('Öne çıkan alanlar')).not.toBeInTheDocument();
  });

  it('oturumda zaten oluşturulmuş bulgu yeniden açıldığında mükerrer submit yerine kaydedilen sonucu gösterir', async () => {
    const bundle = sampleBundle();
    const report = { totalRedactions: 0, byCategory: {}, findings: [] };
    const draft = buildDraftFromBundle(bundle, report);
    const submitIssue = vi.fn();
    const jira: JiraHostBridge = {
      hasSessionPat: vi.fn(async () => true),
      setSessionPat: vi.fn(async () => undefined),
      clearSessionPat: vi.fn(async () => undefined),
      testConnection: vi.fn(async () => ({ displayName: 'Ömer Uçar', username: 'omer.u' })),
      fetchCreateMeta: vi.fn(async () => ({
        projectKey: 'PAY',
        issueTypeId: '1',
        issueTypeName: 'Bug',
        apiFlavor: 'dc-9x' as const,
        fetchedAt: '2026-12-07T12:00:00Z',
        fields: [],
      })),
      submitIssue,
      retryArtifacts: vi.fn(),
    };
    const bridge: HostBridge = {
      mode: 'web',
      appVersion: '0.3.17',
      loadPreferences: () => ({ ...DEFAULT_UI_PREFERENCES, jiraBaseUrl: 'https://jira.example.com', jiraProjectKey: 'PAY' }),
      savePreferences: vi.fn(),
      copyText: vi.fn(async () => true),
      downloadBinary: vi.fn(),
      jira,
    };

    render(
      <JiraExportView
        bridge={bridge}
        prefs={bridge.loadPreferences()}
        sanitizedBundle={bundle}
        redactionReport={report}
        draft={draft}
        createdSubmission={{
          status: 'created',
          issueKey: 'PAY-88',
          issueUrl: 'https://jira.example.com/browse/PAY-88',
          attachmentResults: [],
          linkResults: [],
        }}
        onBack={vi.fn()}
        onOpenSettings={vi.fn()}
        onStartNew={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(await screen.findByText('PAY-88 Jira kaydı oluşturuldu.')).toBeInTheDocument();
    expect(submitIssue).not.toHaveBeenCalled();
  });
});
