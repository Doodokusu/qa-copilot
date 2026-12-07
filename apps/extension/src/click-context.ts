import type { ClickContext } from './capture-guard.js';

/**
 * Tıklanan öğenin YAPISAL bağlamını DOM'dan toplar (bkz. `describeClickStep`).
 *
 * Alan değerleri, tablo hücreleri ve hassas alt ağaçlar okunmaz. Etkileşim adımı güvenli etiketleri,
 * sayfa bağlamı yalnız geliştiricinin paylaşım için işaretlediği yapısal kimlikleri kullanır.
 */

const TEST_ID_ATTRS = ['data-testid', 'data-test', 'data-test-id', 'data-qa', 'data-cy'] as const;

type StructuralRole = Exclude<NonNullable<ClickContext['role']>, 'clickable'>;

const ROLE_ATTR: Readonly<Record<string, StructuralRole>> = {
  option: 'option',
  listitem: 'listitem',
  row: 'row',
  cell: 'cell',
  gridcell: 'cell',
  treeitem: 'treeitem',
};
const ROLE_TAG: Readonly<Record<string, StructuralRole>> = { li: 'listitem', tr: 'row', td: 'cell', th: 'cell' };

const OWNER_ROLES = new Set([
  'listbox', 'menu', 'menubar', 'tree', 'grid', 'table', 'tablist', 'list', 'dialog', 'alertdialog', 'form',
  'navigation', 'region', 'group',
]);
const OWNER_TAGS = new Set(['form', 'dialog', 'nav', 'table', 'ul', 'ol', 'section']);

/** Yapısal olmayan tıklanabilir öğeyi aramak için yukarı tırmanılacak en çok basamak. */
const MAX_CLIMB = 5;
const OWNER_CLIMB = 8;
/** Odaktaki alan, tıklamadan en fazla bu kadar önce odak almışsa "alan açıkken" sayılır. */
export const RECENT_FIELD_MS = 10_000;

export interface RecentField {
  el: Element;
  at: number;
}

export interface ClickResolution {
  /** Adımın konusu olan öğe (etkileşimli ata, yapısal/tıklanabilir ata ya da ham hedef). */
  target: HTMLElement;
  /** `target` buton/bağlantı gibi gerçekten etkileşimli mi? (yalnızca bu durumda metni okunabilir) */
  interactive: boolean;
  ctx: ClickContext;
}

function structuralRole(el: Element): StructuralRole | undefined {
  const role = el.getAttribute('role')?.trim().toLowerCase().split(/\s+/)[0];
  return (role ? ROLE_ATTR[role] : undefined) ?? ROLE_TAG[el.tagName.toLowerCase()];
}

function isClickableHint(el: HTMLElement): boolean {
  if (el.hasAttribute('onclick')) return true;
  const tabindex = el.getAttribute('tabindex');
  if (tabindex !== null && tabindex.trim() !== '' && Number(tabindex) >= 0) return true;
  try {
    return window.getComputedStyle(el).cursor === 'pointer';
  } catch {
    return false;
  }
}

function testIdOf(el: Element): string | undefined {
  for (const attr of TEST_ID_ATTRS) {
    const value = el.getAttribute(attr)?.trim();
    if (value) return value;
  }
  return undefined;
}

/** Alanın ETİKETİ (değeri değil): aria-label > <label> > placeholder > name > id. */
export function fieldDisplayName(field: Element): string | undefined {
  const aria = field.getAttribute('aria-label')?.trim();
  if (aria) return aria;
  const labels = (field as HTMLInputElement).labels;
  const labelText = labels
    ? Array.from(labels).slice(0, 4)
        .map((label) => readInteractionLabel(label) ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';
  if (labelText) return labelText.slice(0, 120);
  return (
    field.getAttribute('placeholder')?.trim() ||
    field.getAttribute('name')?.trim() ||
    (field as HTMLElement).id ||
    undefined
  );
}

function sameKind(a: Element, b: Element): boolean {
  return a.tagName === b.tagName && structuralRole(a) === structuralRole(b);
}

function positionOf(target: HTMLElement, role: StructuralRole | undefined): Pick<ClickContext, 'position' | 'rowPosition'> {
  if (role === 'cell') {
    const row = target.closest('tr') as HTMLTableRowElement | null;
    const column = target.parentElement
      ? Array.from(target.parentElement.children).indexOf(target) + 1
      : undefined;
    const rowIndex = row ? (row.sectionRowIndex >= 0 ? row.sectionRowIndex : row.rowIndex) + 1 : undefined;
    return { ...(column ? { position: column } : {}), ...(rowIndex ? { rowPosition: rowIndex } : {}) };
  }
  const parent = target.parentElement;
  if (!parent) return {};
  const siblings = Array.from(parent.children).filter((c) => sameKind(c, target));
  return siblings.length > 1 ? { position: siblings.indexOf(target) + 1 } : {};
}

function ownerLabelOf(target: HTMLElement): string | undefined {
  let el = target.parentElement;
  for (let hop = 0; el && el !== document.body && hop < OWNER_CLIMB; hop++, el = el.parentElement) {
    const role = el.getAttribute('role')?.trim().toLowerCase();
    const tag = el.tagName.toLowerCase();
    if (!(role && OWNER_ROLES.has(role)) && !OWNER_TAGS.has(tag)) continue;
    const label =
      el.getAttribute('aria-label')?.trim() ||
      (tag === 'form' ? el.getAttribute('name')?.trim() || el.id || undefined : undefined);
    if (label) return label;
  }
  return undefined;
}

/** Listeyi/öğeyi kontrol eden alan: aria-controls/aria-owns, aria-activedescendant ya da yakın zamanda odaklanan alan. */
function controllingField(target: HTMLElement, recent: RecentField | null | undefined, now: number): Element | undefined {
  const list = target.closest('[role="listbox"],[role="menu"],[role="list"]');
  const listId = list?.id;
  if (listId) {
    for (const el of Array.from(document.querySelectorAll('[aria-controls],[aria-owns]'))) {
      const ids = `${el.getAttribute('aria-controls') ?? ''} ${el.getAttribute('aria-owns') ?? ''}`.split(/\s+/);
      if (ids.includes(listId)) return el;
    }
  }
  if (target.id) {
    const active = Array.from(document.querySelectorAll('[aria-activedescendant]')).find(
      (el) => el.getAttribute('aria-activedescendant') === target.id,
    );
    if (active) return active;
  }
  if (recent && recent.el.isConnected && recent.el !== target && now - recent.at <= RECENT_FIELD_MS) return recent.el;
  return undefined;
}

export function collectClickContext(
  raw: HTMLElement,
  interactive: HTMLElement | null,
  opts: { recentField?: RecentField | null; now?: number; editable?: boolean } = {},
): ClickResolution {
  const now = opts.now ?? Date.now();

  let target: HTMLElement = interactive ?? raw;
  let role: StructuralRole | 'clickable' | undefined;
  if (!interactive && !opts.editable) {
    // 1) Yapısal rol (option/li/tr/td…) önceliklidir: `cursor` KALITIMLI olduğundan imleç ipucuna göre
    //    en içteki öğe hep "tıklanabilir" görünür ve gerçek satırı gölgelerdi.
    let el: HTMLElement | null = raw;
    for (let hop = 0; el && el !== document.body && hop <= MAX_CLIMB && !role; hop++, el = el.parentElement) {
      const structural = structuralRole(el);
      if (structural) {
        target = el;
        role = structural;
      }
    }
    // 2) Yapısal rol yoksa imleç/onclick/tabindex ipucu: ipucunu GERÇEKTEN tanımlayan en dıştaki öğe seçilir.
    if (!role) {
      el = raw;
      for (let hop = 0; el && el !== document.body && hop <= MAX_CLIMB; hop++, el = el.parentElement) {
        if (!isClickableHint(el)) continue;
        let top: HTMLElement = el;
        for (
          let up = top.parentElement, n = 0;
          up && up !== document.body && n < MAX_CLIMB && isClickableHint(up);
          up = up.parentElement, n++
        ) {
          top = up;
        }
        target = top;
        role = 'clickable';
        break;
      }
    }
  }

  const ctx: ClickContext = {};
  // Ham hedeften hedefe kadar olan yoldaki ilk test kimliği (ör. sarmalayıcı div)
  for (let el: HTMLElement | null = raw, hop = 0; el && hop <= MAX_CLIMB; hop++, el = el.parentElement) {
    const id = testIdOf(el);
    if (id) {
      ctx.testId = id;
      break;
    }
    if (el === target) break;
  }
  if (role && role !== 'clickable') {
    ctx.role = role;
    Object.assign(ctx, positionOf(target, role));
  } else if (role) {
    ctx.role = role;
  }
  const owner = ownerLabelOf(target);
  if (owner) ctx.ownerLabel = owner;

  if (!interactive && !opts.editable) {
    const field = controllingField(target, opts.recentField, now);
    const name = field ? fieldDisplayName(field) : undefined;
    if (name) ctx.fieldLabel = name;
  }
  return { target, interactive: interactive !== null, ctx };
}

export interface DomContextSnapshot {
  pageTitle?: string | undefined;
  moduleName?: string | undefined;
  dialogTitle?: string | undefined;
}

const PRIVATE_TREE = [
  'input', 'textarea', 'select', 'option', 'table', 'td', 'th',
  '[role="table"]', '[role="grid"]', '[role="treegrid"]', '[role="row"]', '[role="cell"]', '[role="gridcell"]',
  '[contenteditable]', '[data-sensitive]', '[data-private]', '[hidden]', '[inert]', '[aria-hidden="true"]',
  'script', 'style', 'template',
].join(',');

function isPrivateElement(el: Element): boolean {
  if (el.matches(PRIVATE_TREE)) return true;
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  return style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse';
}

function hasPrivateAncestor(el: Element): boolean {
  let current: Element | null | undefined = el;
  for (let depth = 0; current && depth < 32; depth++) {
    if (isPrivateElement(current)) return true;
    current = current.parentElement ?? (current.getRootNode() as ShadowRoot).host;
  }
  return Boolean(current);
}

/** Küçük bir etkileşim etiketi okur. Alt ağaç metnini topluca okumaz. */
export function readInteractionLabel(el: Element): string | undefined {
  if (hasPrivateAncestor(el)) return undefined;
  let remainingNodes = 32;
  let label = '';
  function collect(container: Element) {
    for (let node = container.firstChild; node && remainingNodes > 0 && label.length < 120; node = node.nextSibling) {
      remainingNodes--;
      if (node.nodeType === Node.TEXT_NODE) {
        label += (node.nodeValue ?? '').slice(0, 120 - label.length);
      } else if (node instanceof Element && !isPrivateElement(node)) {
        collect(node);
      }
    }
  }
  collect(el);
  return label.replace(/\s+/g, ' ').trim() || undefined;
}

function contextLabel(el: Element | null): string | undefined {
  if (!el || hasPrivateAncestor(el)) return undefined;
  const id = el.getAttribute('data-qa-context');
  if (!id || id.length > 80 || !/^\p{L}[\p{L}\p{M}]*(?:[-_][\p{L}\p{M}]+)*$/u.test(id)) return undefined;
  return id.replace(/[-_]/g, ' ');
}

/** Genel DOM metni kişisel veri taşıyabilir. Yalnızca açıkça işaretlenmiş yapısal bağlamı kullan. */
export function collectDomContext(doc: Document = document): DomContextSnapshot {
  const pageTitle = contextLabel(doc.body);
  const moduleName = contextLabel(doc.querySelector('main[data-qa-context], [role="main"][data-qa-context]'));
  const dialogTitle = contextLabel(doc.querySelector(
    'dialog[open][data-qa-context], [role="dialog"][data-qa-context], [role="alertdialog"][data-qa-context]',
  ));
  return { ...(pageTitle ? { pageTitle } : {}), ...(moduleName ? { moduleName } : {}), ...(dialogTitle ? { dialogTitle } : {}) };
}
