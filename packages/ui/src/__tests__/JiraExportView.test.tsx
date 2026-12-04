// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EvidenceBundle, JiraProjectProfile } from '@qa-copilot/core';
import { buildDraftFromBundle, type JiraSubmissionResult } from '@qa-copilot/jira-kit';
import { redactEvidenceBundle } from '@qa-copilot/redaction';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JiraExportView } from '../components/JiraExportView.js';
import { DEFAULT_UI_PREFERENCES, type HostBridge, type UiPreferences } from '../host-bridge.js';

afterEach(cleanup);

const BUNDLE: EvidenceBundle = {
  id: 'bundle-ui-1',
  createdAt: '2026-12-03T18:30:00.000Z',
  channel: 'web',
  environment: { platform: 'web', browser: 'Chrome 131', os: 'macOS 15', url: 'https://shop.test.internal/checkout' },
  userNote: 'Kupon uygulanınca toplam değişmedi',
  steps: [{ id: 's1', timestamp: '14:20:03', action: 'click', label: 'Kuponu Uygula tıklandı' }],
  networkErrors: [],
  consoleErrors: [],
  files: [],
  noiseFilteredCount: 0,
};

/** Zorunlu alanı ve zorunlu bağlantısı olmayan sade profil: gönderim doğrulamasını geçer. */
const SIMPLE_PROJECT: JiraProjectProfile = {
  projectKey: 'SIM',
  displayName: 'Sade Proje',
  defaultIssueType: 'Bug',
  defaultFindingRuleId: 'sim-any',
  fieldCatalog: [],
  conditionalRules: [],
  findingTypeRules: [
    {
      id: 'sim-any',
      label: 'Genel Bulgu',
      findingCategory: 'functional',
      requiredFields: [],
      optionalFields: [],
      hiddenFields: [],
      conditionalRules: [],
      suggestedLinks: [],
    },
  ],
};

function makeBridge(opts: { hasPat?: boolean; submit?: JiraSubmissionResult | Error; copy?: boolean } = {}) {
  const submitIssue = vi.fn().mockImplementation(async () => {
    if (opts.submit instanceof Error) throw opts.submit;
    return opts.submit ?? { status: 'created', issueKey: 'SIM-1', issueUrl: 'https://jira.test/browse/SIM-1', attachmentResults: [], linkResults: [] };
  });
  const jira = {
    hasSessionPat: vi.fn().mockResolvedValue(opts.hasPat ?? false),
    fetchCreateMeta: vi.fn().mockRejectedValue(new Error('yok')),
    submitIssue,
    retryArtifacts: vi.fn(),
    setSessionPat: vi.fn(),
    clearSessionPat: vi.fn(),
    testConnection: vi.fn(),
  };
  const bridge = {
    mode: 'web',
    copyText: vi.fn().mockResolvedValue(opts.copy ?? true),
    jira,
  } as unknown as HostBridge;
  return { bridge, jira };
}

function setup(
  bridgeOpts: Parameters<typeof makeBridge>[0] = {},
  prefs: Partial<UiPreferences> = {},
  projects?: JiraProjectProfile[],
) {
  const { bridge, jira } = makeBridge(bridgeOpts);
  const { sanitized, report } = redactEvidenceBundle(BUNDLE);
  const draft = buildDraftFromBundle(sanitized, report);
  const props = {
    bridge,
    prefs: { ...DEFAULT_UI_PREFERENCES, showJiraExport: true, jiraBaseUrl: 'https://jira.test', ...prefs },
    sanitizedBundle: sanitized,
    redactionReport: report,
    draft,
    projects,
    onBack: vi.fn(),
    onOpenSettings: vi.fn(),
    onStartNew: vi.fn(),
    onNotify: vi.fn(),
  };
  render(<JiraExportView {...props} />);
  return { ...props, jira };
}

const footer = () => screen.getByRole('region', { name: 'Jira aktarım işlemleri' });

describe('JiraExportView — bağlantısız (PAT yok) akış', () => {
  it('footer: tek birincil eylem (kopyala) + geri; Bağlan bağlantısı üstteki cümlede', async () => {
    const { onOpenSettings } = setup();
    const buttons = within(footer()).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    const primaries = buttons.filter((b) => b.className.includes('qc-btn-primary'));
    expect(primaries).toHaveLength(1);
    expect(primaries[0]).toHaveTextContent('Jira Wiki Kopyala');

    await userEvent.click(screen.getByRole('button', { name: /Ayarlar’dan bağlan/ }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('Cloud hedefinde kopyalama etiketi Markdown olur', () => {
    setup({}, { jiraTarget: 'cloud', outputFormat: 'markdown' });
    expect(within(footer()).getByRole('button', { name: /Jira Markdown Kopyala/ })).toBeInTheDocument();
  });

  it('kopyalama başarısızsa hata gösterir ve metni elle kopyalamak için önizlemeyi açar', async () => {
    const { onNotify } = setup({ copy: false });
    await userEvent.click(within(footer()).getByRole('button', { name: /Jira Wiki Kopyala/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Panoya kopyalanamadı');
    expect(onNotify).toHaveBeenCalledWith(expect.stringContaining('Panoya kopyalanamadı'));
  });
});

describe('JiraExportView — bağlı (PAT var) gönderim', () => {
  it('footer: Geri + ikincil kopyala + TEK birincil gönder', async () => {
    setup({ hasPat: true });
    const send = await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ });
    const primaries = within(footer())
      .getAllByRole('button')
      .filter((b) => b.className.includes('qc-btn-primary'));
    expect(primaries).toEqual([send]);
  });

  it('zorunlu alan/bağlantı eksikse gönderim köprüye HİÇ gitmez ve sayı bildirilir', async () => {
    const { jira, onNotify } = setup({ hasPat: true });
    await userEvent.click(await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ }));
    expect(jira.submitIssue).not.toHaveBeenCalled();
    expect(onNotify).toHaveBeenCalledWith(expect.stringMatching(/zorunlu alan eksik/));
  });

  it('Cloud ve e-posta boşken gönderim engellenir', async () => {
    const { jira } = setup({ hasPat: true }, { jiraTarget: 'cloud', jiraEmail: '' }, [SIMPLE_PROJECT]);
    await userEvent.click(await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ }));
    expect(jira.submitIssue).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent('e-posta adresi girilmelidir');
  });

  it('gönderimde idempotencyKey olarak paket kimliği gider (çift tıklama mükerrer kayıt açmaz)', async () => {
    const { jira } = setup({ hasPat: true }, {}, [SIMPLE_PROJECT]);
    await userEvent.click(await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ }));
    await waitFor(() => expect(jira.submitIssue).toHaveBeenCalledTimes(1));
    const payload = jira.submitIssue.mock.calls[0]![1];
    expect(JSON.stringify(payload)).toContain('bundle-ui-1');
  });

  it('başarılı sonuç: kayıt anahtarı ve Jira bağlantısı gösterilir', async () => {
    setup({ hasPat: true }, {}, [SIMPLE_PROJECT]);
    await userEvent.click(await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ }));
    expect(await screen.findByText('SIM-1 Jira kaydı oluşturuldu.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Jira’da Aç|Jira'da Aç/ })).toHaveAttribute(
      'href',
      'https://jira.test/browse/SIM-1',
    );
  });

  it('http(s) olmayan issueUrl (javascript:) asla bağlantıya dönüşmez', async () => {
    setup(
      {
        hasPat: true,
        submit: {
          status: 'created',
          issueKey: 'SIM-2',
          issueUrl: 'javascript:alert(1)',
          attachmentResults: [],
          linkResults: [],
        },
      },
      {},
      [SIMPLE_PROJECT],
    );
    await userEvent.click(await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ }));
    await screen.findByText('SIM-2 Jira kaydı oluşturuldu.');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it("'unknown' sonuç: mükerrer kayıt uyarısı gösterilir, başarı gösterilmez; forma dönülebilir", async () => {
    setup(
      {
        hasPat: true,
        submit: { status: 'unknown', attachmentResults: [], linkResults: [] },
      },
      {},
      [SIMPLE_PROJECT],
    );
    await userEvent.click(await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('kayıt oluşmuş olabilir');
    expect(screen.queryByText(/Jira kaydı oluşturuldu/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Forma Dön/ }));
    expect(await screen.findByRole('button', { name: /Jira Kaydı Oluştur/ })).toBeInTheDocument();
  });

  it('kısmi sonuç: başarısız ek görünür ve tekrar deneme düğmesi sunulur', async () => {
    setup(
      {
        hasPat: true,
        submit: {
          status: 'partial',
          issueKey: 'SIM-3',
          attachmentResults: [{ filename: 'evidence.zip', ok: false, error: 'Çok büyük' }],
          linkResults: [],
        },
      },
      {},
      [SIMPLE_PROJECT],
    );
    await userEvent.click(await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ }));
    expect(await screen.findByText(/SIM-3 oluşturuldu; bazı ek/)).toBeInTheDocument();
    expect(screen.getByText('Çok büyük')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eksik Ekleri Tekrar Dene' })).toBeInTheDocument();
  });

  it('köprü hata fırlatırsa hata gösterilir ve form kullanılabilir kalır', async () => {
    setup({ hasPat: true, submit: new Error('Ağ koptu') }, {}, [SIMPLE_PROJECT]);
    await userEvent.click(await within(footer()).findByRole('button', { name: /Jira Kaydı Oluştur/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ağ koptu');
    expect(within(footer()).getByRole('button', { name: /Jira Kaydı Oluştur/ })).toBeEnabled();
  });
});
