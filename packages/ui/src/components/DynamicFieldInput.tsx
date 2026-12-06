import { useState } from 'react';
import type { JiraFieldValue } from '@qa-copilot/core';
import type { ResolvedJiraField } from '@qa-copilot/jira-kit';

/** Virgülle ayrılmış metni boşluksuz, boş öğesiz listeye çevirir. */
export function parseCommaList(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

interface CommaListInputProps {
  id: string;
  required: boolean;
  invalid: boolean;
  describedBy: string | undefined;
  placeholder: string;
  values: readonly string[];
  onChange: (value: string[]) => void;
}

/**
 * Virgülle ayrılmış liste kutusu (sürüm, bileşen, etiket). Yazılan ham metin yerelde tutulur: değer her tuşta
 * listeye çevrilip geri yazılsaydı "1.0," yazılır yazılmaz virgül silinir, ikinci değer hiç girilemezdi
 * (pilot sonrası tarama). Dışarıdan farklı bir liste gelirse (ör. ekip kuralı değeri değiştirdi) metin ona uyar.
 */
function CommaListInput({ id, required, invalid, describedBy, placeholder, values, onChange }: CommaListInputProps) {
  const [text, setText] = useState(() => values.join(', '));
  const shown = parseCommaList(text).join('\u0000') === values.join('\u0000') ? text : values.join(', ');
  return (
    <input
      id={id}
      type="text"
      className="qc-input"
      aria-required={required}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      placeholder={placeholder}
      value={shown}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseCommaList(e.target.value));
      }}
    />
  );
}

export interface DynamicFieldInputProps {
  field: ResolvedJiraField;
  value: JiraFieldValue | undefined;
  error?: string | undefined;
  onChange: (value: JiraFieldValue) => void;
}

/**
 * Her JiraFieldType için erişilebilir (WCAG 2.1 AA), Zero-Confusion uyumlu dinamik form alanı.
 */
export function DynamicFieldInput({ field, value, error, onChange }: DynamicFieldInputProps) {
  const inputId = `jira-field-${field.id}`;
  const errId = `${inputId}-err`;
  const hasErr = Boolean(error);

  function renderControl() {
    switch (field.type) {
      case 'textarea':
        return (
          <textarea
            id={inputId}
            className="qc-textarea"
            aria-required={field.required}
            aria-invalid={hasErr}
            aria-describedby={hasErr ? errId : undefined}
            placeholder={field.placeholder ?? ''}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        );

      case 'number':
      case 'sprint':
        return (
          <input
            id={inputId}
            type="number"
            className="qc-input"
            aria-required={field.required}
            aria-invalid={hasErr}
            aria-describedby={hasErr ? errId : undefined}
            placeholder={field.placeholder ?? ''}
            value={typeof value === 'number' || typeof value === 'string' ? String(value) : ''}
            onChange={(e) => {
              const raw = e.target.value;
              onChange(raw === '' ? '' : Number(raw));
            }}
          />
        );

      case 'date':
        return (
          <input
            id={inputId}
            type="date"
            className="qc-input"
            aria-required={field.required}
            aria-invalid={hasErr}
            aria-describedby={hasErr ? errId : undefined}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        );

      case 'select':
        if (field.options && field.options.length > 0) {
          return (
            <select
              id={inputId}
              className="qc-select"
              aria-required={field.required}
              aria-invalid={hasErr}
              aria-describedby={hasErr ? errId : undefined}
              value={typeof value === 'string' ? value : ''}
              onChange={(e) => onChange(e.target.value)}
            >
              <option value="">Seçiniz…</option>
              {field.options.map((opt) => (
                <option key={opt.id ?? opt.value} value={opt.value}>
                  {opt.label ?? opt.value}
                </option>
              ))}
            </select>
          );
        }
        return (
          <input
            id={inputId}
            type="text"
            className="qc-input"
            aria-required={field.required}
            aria-invalid={hasErr}
            aria-describedby={hasErr ? errId : undefined}
            placeholder={field.placeholder ?? ''}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        );

      case 'checkbox':
      case 'multi-select': {
        const selectedArr = Array.isArray(value) ? value : [];
        if (field.options && field.options.length > 0) {
          return (
            <div className="qc-check-group">
              {field.options.map((opt) => {
                const checked = selectedArr.includes(opt.value);
                const optId = `${inputId}-${opt.value}`;
                return (
                  <label key={opt.id ?? opt.value} htmlFor={optId} className="qc-check-chip">
                    <input
                      id={optId}
                      type="checkbox"
                      className="qc-checkbox qc-mt-0"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...selectedArr, opt.value]
                          : selectedArr.filter((v) => v !== opt.value);
                        onChange(next);
                      }}
                    />
                    <span>{opt.label ?? opt.value}</span>
                  </label>
                );
              })}
            </div>
          );
        }
        return (
          <CommaListInput
            id={inputId}
            required={field.required}
            invalid={hasErr}
            describedBy={hasErr ? errId : undefined}
            placeholder={field.placeholder ?? 'Virgülle ayırarak yazın'}
            values={selectedArr}
            onChange={onChange}
          />
        );
      }

      case 'cascading-select': {
        const currentObj =
          value && typeof value === 'object' && !Array.isArray(value)
            ? value
            : { parent: typeof value === 'string' ? value : '' };
        const parentOpt = field.options?.find((o) => o.value === currentObj.parent);
        const children = parentOpt?.children ?? [];

        return (
          <div className="qc-two-col">
            <select
              id={inputId}
              className="qc-select"
              aria-label={`${field.label} ana seçenek`}
              aria-required={field.required}
              aria-invalid={hasErr}
              aria-describedby={hasErr ? errId : undefined}
              value={currentObj.parent}
              onChange={(e) => onChange({ parent: e.target.value })}
            >
              <option value="">Ana kategori seçiniz…</option>
              {(field.options ?? []).map((opt) => (
                <option key={opt.id ?? opt.value} value={opt.value}>
                  {opt.label ?? opt.value}
                </option>
              ))}
            </select>

            <select
              id={`${inputId}-child`}
              className="qc-select"
              aria-label={`${field.label} alt seçenek`}
              disabled={children.length === 0}
              value={currentObj.child ?? ''}
              onChange={(e) =>
                onChange(
                  e.target.value
                    ? { parent: currentObj.parent, child: e.target.value }
                    : { parent: currentObj.parent },
                )
              }
            >
              <option value="">{children.length > 0 ? 'Alt seçenek…' : 'Alt seçenek yok'}</option>
              {children.map((ch) => (
                <option key={ch.id ?? ch.value} value={ch.value}>
                  {ch.label ?? ch.value}
                </option>
              ))}
            </select>
          </div>
        );
      }

      case 'multi-version':
      case 'multi-component':
      case 'labels': {
        const arr = Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [];
        return (
          <CommaListInput
            id={inputId}
            required={field.required}
            invalid={hasErr}
            describedBy={hasErr ? errId : undefined}
            placeholder={field.placeholder ?? 'Virgülle ayırarak yazın'}
            values={arr}
            onChange={onChange}
          />
        );
      }

      case 'unsupported': {
        const schemaHint = field.jiraSchema?.custom ?? field.jiraSchema?.type ?? 'özel tip';
        return (
          <div
            id={inputId}
            tabIndex={-1}
            className="qc-detail-panel qc-mt-0"
            aria-labelledby={`${inputId}-lbl`}
            aria-describedby={hasErr ? errId : undefined}
          >
            <span className="qc-row-meta">
              Bu alan ({schemaHint}) bu sürümde doğrudan desteklenmiyor.
              {field.hasDefaultValue
                ? ' Jira varsayılan değeri uygulayacaktır.'
                : field.required
                  ? ' Kaydı doğrudan Jira arayüzünden tamamlayın.'
                  : ''}
            </span>
          </div>
        );
      }

      default:
        return (
          <input
            id={inputId}
            type="text"
            className="qc-input"
            aria-required={field.required}
            aria-invalid={hasErr}
            aria-describedby={hasErr ? errId : undefined}
            placeholder={field.placeholder ?? ''}
            value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        );
    }
  }

  const isGroupField =
    ((field.type === 'checkbox' || field.type === 'multi-select') &&
      Boolean(field.options && field.options.length > 0)) ||
    field.type === 'cascading-select';

  const labelContent = (
    <>
      <span>{field.label}</span>
      {field.required && (
        <span className="qc-req-mark" aria-hidden="true">
          {' '}
          *
        </span>
      )}
      {field.autoFilled && (
        <span style={{ fontWeight: 400, fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', marginLeft: 6 }}>
          (Otomatik)
        </span>
      )}
      {field.hasDefaultValue && (
        <span style={{ fontWeight: 400, fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', marginLeft: 6 }}>
          (Varsayılanı var)
        </span>
      )}
    </>
  );

  if (field.type === 'unsupported') {
    return (
      <div>
        <div id={`${inputId}-lbl`} className="qc-label">
          {labelContent}
        </div>
        {renderControl()}
        {field.helpText && !hasErr && <div className="qc-row-meta">{field.helpText}</div>}
        {hasErr && (
          <div id={errId} className="qc-field-error" role="alert">
            {error}
          </div>
        )}
      </div>
    );
  }

  if (isGroupField) {
    return (
      <fieldset className="qc-fieldset" aria-describedby={hasErr ? errId : undefined}>
        <legend id={`${inputId}-lbl`} className="qc-label">
          {labelContent}
        </legend>
        {renderControl()}
        {field.helpText && !hasErr && <div className="qc-row-meta">{field.helpText}</div>}
        {hasErr && (
          <div id={errId} className="qc-field-error" role="alert">
            {error}
          </div>
        )}
      </fieldset>
    );
  }

  return (
    <div>
      <label id={`${inputId}-lbl`} className="qc-label" htmlFor={inputId}>
        {labelContent}
      </label>
      {renderControl()}
      {field.helpText && !hasErr && <div className="qc-row-meta">{field.helpText}</div>}
      {hasErr && (
        <div id={errId} className="qc-field-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
