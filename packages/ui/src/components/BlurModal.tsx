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

/**
 * Odaklı Görsel Maskeleme (Blur) Modalı.
 * Seçilen pikseller HTML5 Canvas üzerinde geri alınamaz blok pikselizasyonuyla ezilir
 * ve yeni PNG olarak dışa aktarılır (EXIF metadata otomatik silinir).
 */
export function BlurModal({ imageDataUrl, onClose, onSave }: BlurModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [rects, setRects] = useState<BlurRect[]>([]);
  const [draftRect, setDraftRect] = useState<BlurRect | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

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
      ctx.fillStyle = 'rgba(17, 24, 39, 0.25)';
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2;
      ctx.fillRect(preview.x, preview.y, preview.w, preview.h);
      ctx.strokeRect(preview.x, preview.y, preview.w, preview.h);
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

  function getPoint(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const box = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - box.left) * (canvas.width / box.width),
      y: (e.clientY - box.top) * (canvas.height / box.height),
    };
  }

  function handleMouseDown(e: React.MouseEvent<HTMLCanvasElement>) {
    const pt = getPoint(e);
    dragStart.current = pt;
    setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  }

  function handleMouseMove(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!dragStart.current) return;
    const pt = getPoint(e);
    setDraftRect({
      x: Math.min(dragStart.current.x, pt.x),
      y: Math.min(dragStart.current.y, pt.y),
      w: Math.abs(pt.x - dragStart.current.x),
      h: Math.abs(pt.y - dragStart.current.y),
    });
  }

  function handleMouseUp() {
    if (!dragStart.current) return;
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
      <div className="qc-modal">
        <div className="qc-modal-head">
          <div>
            <h2 id="blur-modal-title" style={{ margin: 0, fontSize: 15, fontWeight: 650 }}>
              Görselde hassas alan gizle
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
              Gizlemek istediğin bölgeyi fareyle seç. Seçilen pikseller kalıcı olarak kapatılır.
            </p>
          </div>
          <button type="button" className="qc-btn qc-btn-sm qc-btn-ghost" onClick={onClose} aria-label="Kapat">
            <X size={16} />
          </button>
        </div>

        <div className="qc-modal-body">
          <div className="qc-canvas-frame">
            <canvas
              ref={canvasRef}
              className="qc-canvas"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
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
