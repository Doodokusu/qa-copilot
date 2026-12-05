import { useEffect, useRef, useState } from 'react';
import { EyeOff, Square, Undo2, X } from 'lucide-react';
import { isMacPlatform } from '../platform.js';

export type AnnotationTool = 'blur' | 'highlight';

export interface CanvasAnnotation {
  tool: AnnotationTool;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BlurModalSaveSummary {
  blurredAreasCount: number;
  highlightedAreasCount: number;
}

export interface BlurModalProps {
  imageDataUrl: string;
  onClose: () => void;
  /**
   * 2. parametre geriye dönük uyumluluk için YALNIZCA gizlenen (blur) alan sayısını döner;
   * vurgulanan çerçeveler gizlilik sayacını şişirmez (özet 3. parametrede verilir).
   */
  onSave: (redactedDataUrl: string, blurredAreasCount: number, summary?: BlurModalSaveSummary) => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const MIN_PIXELATION_SIDE = 6;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readThemeToken(name: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return '';
  return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * Odaklı Görsel Düzenleme (Gizle & Vurgula) Modalı.
 * - "Gizle": seçilen pikseller HTML5 Canvas üzerinde geri alınamaz blok pikselizasyonuyla ezilir
 *   ve yeni PNG olarak dışa aktarılır (EXIF metadata otomatik silinir).
 * - "Vurgula": hata bölgesini çift halkalı yüksek kontrastlı çerçeveyle işaretler.
 * - İşaretçiyle sürükleme, klavyeyle alan seçimi, Tab odak hapsi ve Ctrl/⌘+Z geri alma destekli.
 * - Sıfır sabit hex renk: tüm çizim renkleri tokens.css değişkenlerinden okunur.
 */
export function BlurModal({ imageDataUrl, onClose, onSave }: BlurModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<AnnotationTool>('blur');
  const [annotations, setAnnotations] = useState<CanvasAnnotation[]>([]);
  const [draftRect, setDraftRect] = useState<CanvasAnnotation | null>(null);
  const [keyboardRect, setKeyboardRect] = useState<CanvasAnnotation | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const undoShortcutLabel = isMacPlatform() ? '⌘Z' : 'Ctrl+Z';

  // onClose çoğu zaman satır içi bir fonksiyondur (her render'da yeni kimlik). Efekt ona bağlanırsa üst bileşenin
  // her yeniden render'ında (ör. toast kapanışı) odak yeniden Kapat düğmesine sıçrar: güncel değeri ref'te tut.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Odak yönetimi: açılışta modal içine odaklan, Escape ile kapat, Tab ile odak hapsi kur,
  // Ctrl/⌘+Z ile son işlemi geri al, kapanışta eski odağı geri ver. Yalnızca mount/unmount'ta çalışır.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setAnnotations((prev) => {
          if (prev.length === 0) return prev;
          setAnnouncement('Son çizim geri alındı.');
          return prev.slice(0, -1);
        });
        return;
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      drawCanvas([], null);
    };
    img.src = imageDataUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageDataUrl]);

  useEffect(() => {
    drawCanvas(annotations, draftRect ?? keyboardRect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annotations, draftRect, keyboardRect]);

  function drawHighlightRect(
    ctx: CanvasRenderingContext2D,
    cw: number,
    r: CanvasAnnotation,
    isPreview: boolean,
  ) {
    const danger = readThemeToken('--status-danger');
    const halo = readThemeToken('--focus-ring-gap');
    const lineWidth = Math.max(3, Math.round(cw / 260));

    if (isPreview && danger) {
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = danger;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
    }
    if (halo) {
      ctx.strokeStyle = halo;
      ctx.lineWidth = lineWidth + 2;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
    if (danger) {
      ctx.strokeStyle = danger;
      ctx.lineWidth = lineWidth;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
  }

  function drawCanvas(current: CanvasAnnotation[], preview: CanvasAnnotation | null) {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const maxW = 1200;
    const scale = img.width > maxW ? maxW / img.width : 1;
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Önce tüm kalıcı gizlemeler (pikselizasyon), ardından vurgu çerçeveleri çizilir
    for (const item of current) {
      if (item.tool === 'blur') {
        pixelateRegion(ctx, canvas.width, canvas.height, item);
      }
    }
    for (const item of current) {
      if (item.tool === 'highlight') {
        drawHighlightRect(ctx, canvas.width, item, false);
      }
    }

    if (preview) {
      if (preview.tool === 'highlight') {
        drawHighlightRect(ctx, canvas.width, preview, true);
      } else {
        const overlay = readThemeToken('--canvas-overlay');
        const stroke = readThemeToken('--canvas-stroke');
        if (overlay) {
          ctx.fillStyle = overlay;
          ctx.fillRect(preview.x, preview.y, preview.w, preview.h);
        }
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 2;
          ctx.strokeRect(preview.x, preview.y, preview.w, preview.h);
        }
      }
    }
  }

  function pixelateRegion(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    r: CanvasAnnotation,
  ) {
    const x = Math.max(0, Math.round(r.x));
    const y = Math.max(0, Math.round(r.y));
    const w = Math.min(cw - x, Math.round(r.w));
    const h = Math.min(ch - y, Math.round(r.h));
    if (w < MIN_PIXELATION_SIDE || h < MIN_PIXELATION_SIDE) return;

    const block = 12;
    const imgData = ctx.getImageData(x, y, w, h);
    const data = imgData.data;

    for (let py = 0; py < h; py += block) {
      for (let px = 0; px < w; px += block) {
        const i = (py * w + px) * 4;
        const red = data[i] ?? 0;
        const green = data[i + 1] ?? 0;
        const blue = data[i + 2] ?? 0;
        for (let dy = 0; dy < block && py + dy < h; dy++) {
          for (let dx = 0; dx < block && px + dx < w; dx++) {
            const j = ((py + dy) * w + (px + dx)) * 4;
            data[j] = red;
            data[j + 1] = green;
            data[j + 2] = blue;
            data[j + 3] = 255;
          }
        }
      }
    }

    ctx.putImageData(imgData, x, y);
  }

  function getPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return { x: 0, y: 0 };
    return {
      x: (e.clientX - box.left) * (canvas.width / box.width),
      y: (e.clientY - box.top) * (canvas.height / box.height),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    cancelKeyboardSelection();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getPoint(e);
    dragStart.current = pt;
    setDraftRect({ tool, x: pt.x, y: pt.y, w: 0, h: 0 });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragStart.current) return;
    const pt = getPoint(e);
    setDraftRect({
      tool,
      x: Math.min(dragStart.current.x, pt.x),
      y: Math.min(dragStart.current.y, pt.y),
      w: Math.abs(pt.x - dragStart.current.x),
      h: Math.abs(pt.y - dragStart.current.y),
    });
  }

  function finishPointerDrag(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragStart.current) return;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // Zaten bırakılmışsa yoksay
    }
    dragStart.current = null;
    if (draftRect && draftRect.w > 10 && draftRect.h > 8) {
      addAnnotation(draftRect);
    }
    setDraftRect(null);
  }

  function addAnnotation(area: CanvasAnnotation) {
    setAnnotations((prev) => [...prev, area]);
    setAnnouncement(area.tool === 'blur' ? 'Gizlenecek alan eklendi.' : 'Vurgu çerçevesi eklendi.');
  }

  function cancelKeyboardSelection() {
    if (!keyboardRect) return;
    setKeyboardRect(null);
    setAnnouncement('Seçim iptal edildi.');
  }

  function handleSelectionKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.ctrlKey || e.metaKey || e.altKey || dragStart.current) return;
    const canvas = canvasRef.current;
    if (!canvas || !imgRef.current) return;
    const { width, height } = canvas;
    if (width < MIN_PIXELATION_SIDE || height < MIN_PIXELATION_SIDE) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (keyboardRect) {
        addAnnotation(keyboardRect);
        setKeyboardRect(null);
      } else {
        const w = Math.max(MIN_PIXELATION_SIDE, Math.round(width / 4));
        const h = Math.max(MIN_PIXELATION_SIDE, Math.round(height / 4));
        setKeyboardRect({ tool, x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), w, h });
        setAnnouncement('Seçim başladı.');
      }
      return;
    }
    if (!keyboardRect) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelKeyboardSelection();
      return;
    }

    const stepX = Math.max(1, Math.round(width / 60));
    const stepY = Math.max(1, Math.round(height / 60));
    const dx = e.key === 'ArrowLeft' ? -stepX : e.key === 'ArrowRight' ? stepX : 0;
    const dy = e.key === 'ArrowUp' ? -stepY : e.key === 'ArrowDown' ? stepY : 0;
    if (dx === 0 && dy === 0) return;
    e.preventDefault();

    if (e.shiftKey) {
      setKeyboardRect({
        ...keyboardRect,
        w: clamp(keyboardRect.w + dx, MIN_PIXELATION_SIDE, width - keyboardRect.x),
        h: clamp(keyboardRect.h + dy, MIN_PIXELATION_SIDE, height - keyboardRect.y),
      });
    } else {
      setKeyboardRect({
        ...keyboardRect,
        x: clamp(keyboardRect.x + dx, 0, width - keyboardRect.w),
        y: clamp(keyboardRect.y + dy, 0, height - keyboardRect.h),
      });
    }
  }

  function handleUndo() {
    setAnnotations((prev) => {
      if (prev.length === 0) return prev;
      setAnnouncement('Son çizim geri alındı.');
      return prev.slice(0, -1);
    });
  }

  const blurredCount = annotations.filter((a) => a.tool === 'blur').length;
  const highlightedCount = annotations.filter((a) => a.tool === 'highlight').length;

  function statusSummaryLabel(): string {
    if (blurredCount > 0 && highlightedCount > 0) {
      return `${blurredCount} gizlendi, ${highlightedCount} vurgulandı`;
    }
    if (highlightedCount > 0) {
      return `${highlightedCount} alan vurgulandı`;
    }
    return `${blurredCount} alan gizlendi`;
  }

  function handleSave() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawCanvas(annotations, null);
    const dataUrl = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : imageDataUrl;
    onSave(dataUrl, blurredCount, {
      blurredAreasCount: blurredCount,
      highlightedAreasCount: highlightedCount,
    });
  }

  return (
    <div
      className="qc-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="blur-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="qc-modal" ref={modalRef}>
        <div className="qc-modal-head">
          <div className="qc-minw-0">
            <h2 id="blur-modal-title" style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 650 }}>
              Görselde alan gizle ve vurgula
            </h2>
            <p id="blur-selection-hint" style={{ margin: '2px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
              Sürükle veya Tab ile görsele geç. Enter ile başla, oklarla taşı, Shift + oklarla boyutlandır. Enter ile ekle.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="qc-btn qc-btn-sm qc-btn-ghost"
            onClick={onClose}
            aria-label="Kapat"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="qc-modal-body">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div className="qc-seg" role="group" aria-label="Görsel araçları">
              <button
                type="button"
                aria-pressed={tool === 'blur'}
                onClick={() => {
                  setTool('blur');
                  setAnnouncement('Gizle aracı seçildi.');
                }}
              >
                <EyeOff size={14} aria-hidden="true" /> Gizle
              </button>
              <button
                type="button"
                aria-pressed={tool === 'highlight'}
                onClick={() => {
                  setTool('highlight');
                  setAnnouncement('Vurgula aracı seçildi.');
                }}
              >
                <Square size={14} aria-hidden="true" /> Vurgula
              </button>
            </div>
            <span className="qc-pill">{statusSummaryLabel()}</span>
          </div>

          <div
            className="qc-canvas-frame"
            role="group"
            aria-label="Görsel alan seçimi"
            aria-describedby="blur-selection-hint"
            tabIndex={0}
            onKeyDown={handleSelectionKeyDown}
            onBlur={cancelKeyboardSelection}
          >
            <canvas
              ref={canvasRef}
              className="qc-canvas"
              role="img"
              aria-label="Ekran görüntüsü maskeleme alanı"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishPointerDrag}
              onPointerCancel={finishPointerDrag}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="qc-btn qc-btn-sm qc-btn-ghost"
              disabled={annotations.length === 0}
              onClick={handleUndo}
              title={`Son çizimi geri al (${undoShortcutLabel})`}
            >
              <Undo2 size={14} aria-hidden="true" /> Geri Al
            </button>
            <button type="button" className="qc-btn qc-btn-sm qc-btn-primary" onClick={handleSave}>
              Kaydet
            </button>
          </div>
          <div className="qc-sr-only" role="status" aria-live="polite" aria-atomic="true">
            {announcement}
          </div>
        </div>
      </div>
    </div>
  );
}
