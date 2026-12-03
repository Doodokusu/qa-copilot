import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface BlurRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BlurModalProps {
  imageDataUrl: string;
  onClose: () => void;
  onSave: (redactedDataUrl: string, blurredAreasCount: number) => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function readThemeToken(name: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return '';
  return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * Odaklı Görsel Maskeleme (Blur) Modalı.
 * - Seçilen pikseller HTML5 Canvas üzerinde geri alınamaz blok pikselizasyonuyla ezilir
 *   ve yeni PNG olarak dışa aktarılır (EXIF metadata otomatik silinir).
 * - Pointer Events (fare + dokunmatik + kalem), Escape ile kapatma, odak hapsi ve odak geri verme destekli.
 * - Sıfır sabit hex renk: seçim katmanı renkleri tokens.css değişkenlerinden okunur.
 */
export function BlurModal({ imageDataUrl, onClose, onSave }: BlurModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [rects, setRects] = useState<BlurRect[]>([]);
  const [draftRect, setDraftRect] = useState<BlurRect | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  // onClose çoğu zaman satır içi bir fonksiyondur (her render'da yeni kimlik). Efekt ona bağlanırsa üst bileşenin
  // her yeniden render'ında (ör. toast kapanışı) odak yeniden Kapat düğmesine sıçrar: güncel değeri ref'te tut.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Odak yönetimi: açılışta modal içine odaklan, Escape ile kapat, Tab ile odak hapsi kur, kapanışta eski odağı geri ver.
  // Yalnızca modal açılırken/kapanırken çalışır (bağımlılık yok).
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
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
    drawCanvas(rects, draftRect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rects, draftRect]);

  function drawCanvas(currentRects: BlurRect[], preview: BlurRect | null) {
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

    for (const r of currentRects) {
      pixelateRegion(ctx, canvas.width, canvas.height, r);
    }

    if (preview) {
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

  function pixelateRegion(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    r: BlurRect,
  ) {
    const x = Math.max(0, Math.round(r.x));
    const y = Math.max(0, Math.round(r.y));
    const w = Math.min(cw - x, Math.round(r.w));
    const h = Math.min(ch - y, Math.round(r.h));
    if (w < 6 || h < 6) return;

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
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getPoint(e);
    dragStart.current = pt;
    setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragStart.current) return;
    const pt = getPoint(e);
    setDraftRect({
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
      setRects((prev) => [...prev, draftRect]);
    }
    setDraftRect(null);
  }

  function handleSave() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawCanvas(rects, null);
    onSave(canvas.toDataURL('image/png'), rects.length);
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
          <div>
            <h2 id="blur-modal-title" style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 650 }}>
              Görselde hassas alan gizle
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)' }}>
              Gizlemek istediğin bölgeyi sürükleyerek seç. Seçilen pikseller kalıcı olarak kapatılır.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="qc-btn qc-btn-sm qc-btn-ghost"
            onClick={onClose}
            aria-label="Kapat"
          >
            <X size={16} />
          </button>
        </div>

        <div className="qc-modal-body">
          <div className="qc-canvas-frame">
            <canvas
              ref={canvasRef}
              className="qc-canvas"
              role="img"
              aria-label="Ekran görüntüsü maskeleme alanı; gizlemek istediğin bölgeleri sürükleyerek seç"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishPointerDrag}
              onPointerCancel={finishPointerDrag}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span className="qc-pill">{rects.length} alan gizlendi</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="qc-btn qc-btn-sm qc-btn-ghost"
                disabled={rects.length === 0}
                onClick={() => setRects((prev) => prev.slice(0, -1))}
              >
                Geri Al
              </button>
              <button type="button" className="qc-btn qc-btn-sm qc-btn-primary" onClick={handleSave}>
                Kaydet
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
