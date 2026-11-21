import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AlertCircle, ExternalLink } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasViewerProps {
  fileUrl: string;
  zoom: number;
  onPageCount?: (count: number) => void;
}

export function PdfCanvasViewer({ fileUrl, zoom, onPageCount }: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;

    const renderPdf = async () => {
      setLoading(true);
      setError(null);

      try {
        loadingTask = pdfjsLib.getDocument({ url: fileUrl });
        pdfDoc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy().catch(() => undefined);
          return;
        }

        const total = pdfDoc.numPages;
        setNumPages(total);
        onPageCount?.(total);

        const container = containerRef.current;
        if (!container) return;
        container.innerHTML = '';

        const containerWidth = Math.max(container.clientWidth || 340, 320);
        const renderWidth = Math.min(Math.max(containerWidth, 720), 1200);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNum = 1; pageNum <= total; pageNum++) {
          if (cancelled) break;
          const page = await pdfDoc.getPage(pageNum);
          const unscaledViewport = page.getViewport({ scale: 1 });
          const targetScale = (renderWidth / unscaledViewport.width) * Math.max(1, zoom / 100);
          const viewport = page.getViewport({ scale: targetScale });

          const pageWrapper = document.createElement('div');
          pageWrapper.className =
            'bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden mx-auto';
          pageWrapper.style.width = `${zoom}%`;
          if (zoom <= 100) {
            pageWrapper.style.maxWidth = '100%';
          }

          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.className = 'block';
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          pageWrapper.appendChild(canvas);
          container.appendChild(pageWrapper);

          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to render PDF document inline.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void renderPdf();

    return () => {
      cancelled = true;
      try {
        if (loadingTask && typeof loadingTask.destroy === 'function') {
          void Promise.resolve(loadingTask.destroy()).catch(() => undefined);
        }
      } catch {
        // Ignore pdfjs teardown errors on rapid unmount
      }
    };
  }, [fileUrl, zoom]);

  if (error) {
    return (
      <div className="p-8 text-center bg-white rounded-xl border border-slate-200">
        <AlertCircle className="w-6 h-6 text-amber-600 mx-auto mb-2" />
        <p className="text-sm font-semibold text-[#17152C]">Inline PDF preview unavailable</p>
        <p className="text-xs text-slate-500 mt-1">{error}</p>
        <a
          href={fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#7657F6] rounded-lg"
        >
          Open PDF Document
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  return (
    <div className="relative w-full">
      {loading && (
        <div className="py-12 text-center text-xs text-slate-500">
          Rendering PDF document...
        </div>
      )}
      <div
        ref={containerRef}
        data-testid="pdf-canvas-pages"
        data-page-count={numPages}
        className="space-y-4 w-full"
      />
    </div>
  );
}
