import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfPreviewViewerProps {
  blob: Blob;
  fileName: string;
  errorFallbackHint?: string;
  onDownload?: () => void;
  showFullscreenButton?: boolean;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.15;

export const PdfPreviewViewer: React.FC<PdfPreviewViewerProps> = ({
  blob,
  fileName,
  errorFallbackHint = 'You can still try downloading the original file or uploading a valid PDF.',
  onDownload,
  showFullscreenButton = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [fitToWidth, setFitToWidth] = useState(true);
  const [manualScale, setManualScale] = useState(1);
  const [effectiveScale, setEffectiveScale] = useState(1);
  const [containerWidth, setContainerWidth] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [docLoading, setDocLoading] = useState(true);
  const [pageRendering, setPageRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Close built-in fullscreen with Escape
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  // Measure available preview container width for responsive fit-to-width (re-binds on fullscreen toggle)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      setContainerWidth(el.clientWidth);
    };
    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        updateWidth();
      });
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [isFullscreen]);

  // Load PDF document directly from stored Blob in memory
  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activeDoc: pdfjsLib.PDFDocumentProxy | null = null;

    setDocLoading(true);
    setError(null);
    setPdfDoc(null);
    setNumPages(0);
    setCurrentPage(1);

    blob
      .arrayBuffer()
      .then((buffer) => {
        if (cancelled) return null;
        if (buffer.byteLength === 0) {
          throw new Error('The stored PDF file is empty.');
        }

        loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
        });
        return loadingTask.promise;
      })
      .then((doc) => {
        if (!doc) return;
        if (cancelled) {
          void doc.cleanup();
          void doc.loadingTask.destroy();
          return;
        }
        activeDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);
        setDocLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to parse this PDF file.';
        setError(`Could not render "${fileName}" inline (${message}). ${errorFallbackHint}`);
        setDocLoading(false);
      });

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      if (activeDoc) {
        void activeDoc.cleanup();
        void activeDoc.loadingTask.destroy();
      } else if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [blob, fileName, errorFallbackHint]);

  // Render active page onto high-DPI canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || currentPage < 1 || currentPage > pdfDoc.numPages) {
      return;
    }

    let cancelled = false;

    const renderPage = async () => {
      setPageRendering(true);
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }

        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        let targetScale = manualScale;

        if (fitToWidth && containerWidth > 0) {
          const padding = containerWidth < 640 ? 24 : 48;
          const availableWidth = Math.max(220, containerWidth - padding);
          targetScale = Math.min(MAX_ZOOM, Math.max(0.2, availableWidth / baseViewport.width));
        }

        setEffectiveScale(targetScale);

        const outputScale = Math.min(window.devicePixelRatio || 1, 2.5);
        const viewport = page.getViewport({ scale: targetScale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const transform =
          outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

        const task = page.render({
          canvas,
          viewport,
          transform,
        });
        renderTaskRef.current = task;
        await task.promise;

        if (!cancelled) {
          setError(null);
          setPageRendering(false);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const errName = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
        if (errName === 'RenderingCancelledException') {
          return;
        }
        setError(
          err instanceof Error
            ? `Failed to render page ${currentPage}: ${err.message}`
            : `Failed to render page ${currentPage}.`,
        );
        setPageRendering(false);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, currentPage, fitToWidth, manualScale, containerWidth, isFullscreen]);

  const handleZoomOut = useCallback(() => {
    setFitToWidth(false);
    setManualScale((prev) => {
      const base = fitToWidth ? effectiveScale : prev;
      return Math.max(MIN_ZOOM, Number((base - ZOOM_STEP).toFixed(2)));
    });
  }, [effectiveScale, fitToWidth]);

  const handleZoomIn = useCallback(() => {
    setFitToWidth(false);
    setManualScale((prev) => {
      const base = fitToWidth ? effectiveScale : prev;
      return Math.min(MAX_ZOOM, Number((base + ZOOM_STEP).toFixed(2)));
    });
  }, [effectiveScale, fitToWidth]);

  const handleFitWidth = useCallback(() => {
    setFitToWidth(true);
  }, []);

  const handlePrevPage = useCallback(() => {
    setCurrentPage((p) => Math.max(1, p - 1));
  }, []);

  const handleNextPage = useCallback(() => {
    setCurrentPage((p) => Math.min(numPages, p + 1));
  }, [numPages]);

  const displayZoomPercent = Math.round((fitToWidth ? effectiveScale : manualScale) * 100);

  const viewerBody = (
    <div className="flex flex-col h-full w-full bg-[#F3EDE2]">
      {/* Optional Full-Screen Header Bar */}
      {isFullscreen && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3DACD] bg-[#FBF8F3] px-4 sm:px-6 py-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-[#8F6D36] shrink-0" />
            <span title={fileName} className="text-sm font-semibold text-[#2C1E16] truncate">
              {fileName}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onDownload && (
              <button
                type="button"
                onClick={onDownload}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download PDF
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Exit Full Screen
            </button>
          </div>
        </div>
      )}

      {/* Toolbar: Page Navigation, Zoom, Fit to Width, Full Screen */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3DACD] bg-[#FFFDF9] px-3 sm:px-4 py-2.5 shrink-0">
        {/* Page Navigation */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={docLoading || currentPage <= 1}
            aria-label="Previous page"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#8F6D36] disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span className="px-2 text-xs font-mono tabular-nums text-[#2C1E16] whitespace-nowrap">
            {numPages > 0 ? `Page ${currentPage} of ${numPages}` : 'Loading...'}
          </span>

          <button
            type="button"
            onClick={handleNextPage}
            disabled={docLoading || currentPage >= numPages}
            aria-label="Next page"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#8F6D36] disabled:opacity-40 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Zoom, Fit & Full Screen Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={docLoading || displayZoomPercent <= Math.round(MIN_ZOOM * 100)}
            aria-label="Zoom out"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#8F6D36] disabled:opacity-40 transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <span className="min-w-[3.25rem] text-center text-xs font-mono tabular-nums text-[#5A4A3F]">
            {displayZoomPercent}%
          </span>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={docLoading || displayZoomPercent >= Math.round(MAX_ZOOM * 100)}
            aria-label="Zoom in"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#8F6D36] disabled:opacity-40 transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleFitWidth}
            disabled={docLoading}
            className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
              fitToWidth
                ? 'border-[#8F6D36] bg-[#F3EDE2] text-[#2C1E16]'
                : 'border-[#D6CABB] bg-[#FBF8F3] text-[#726155] hover:border-[#8F6D36] hover:text-[#2C1E16]'
            }`}
          >
            <MoveHorizontal className="w-3.5 h-3.5 text-[#8F6D36]" />
            <span>Fit Width</span>
          </button>

          {showFullscreenButton && (
            <button
              type="button"
              onClick={() => setIsFullscreen((prev) => !prev)}
              aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#8F6D36] transition-colors text-xs font-medium whitespace-nowrap"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-[#8F6D36]" />
                  <span className="hidden sm:inline">Exit Full Screen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-[#8F6D36]" />
                  <span className="hidden sm:inline">Full Screen</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Scrollable PDF Page Canvas Area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto p-3 sm:p-6 flex flex-col items-center justify-start bg-[#F3EDE2]"
      >
        {error ? (
          <div
            role="alert"
            className="my-auto max-w-md rounded-2xl border border-[#DFC0B9] bg-[#FAF1EE] p-5 text-xs sm:text-sm text-[#8E3B2E] flex items-start gap-2.5 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : docLoading ? (
          <div className="my-auto text-sm text-[#726155]">Rendering PDF preview...</div>
        ) : (
          <div className="relative flex justify-center">
            <canvas
              ref={canvasRef}
              aria-label={`PDF preview page ${currentPage} of ${numPages} — ${fileName}`}
              className="block rounded-lg bg-white shadow-[0_10px_30px_rgba(44,30,22,0.12)] border border-[#E3DACD]"
            />
            {pageRendering && (
              <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-[#FFFDF9]/60 backdrop-blur-[1px]">
                <span className="px-3 py-1.5 rounded-full border border-[#E3DACD] bg-[#FFFDF9] text-xs text-[#5A4A3F] shadow-sm">
                  Rendering page...
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Full screen preview: ${fileName}`}
        className="fixed inset-0 z-50 flex flex-col bg-[#F3EDE2]"
      >
        {viewerBody}
      </div>,
      document.body,
    );
  }

  return viewerBody;
};
