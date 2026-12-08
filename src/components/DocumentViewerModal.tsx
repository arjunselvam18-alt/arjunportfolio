import React, { useEffect } from 'react';
import { ExternalLink, FileText, X } from 'lucide-react';

interface DocumentViewerModalProps {
  title: string;
  fileUrl: string;
  isImage?: boolean;
  onClose: () => void;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  title,
  fileUrl,
  isImage,
  onClose,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const looksLikeImage =
    isImage || /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(fileUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4 sm:p-6"
    >
      <div className="w-full max-w-4xl h-[85vh] flex flex-col rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] overflow-hidden shadow-[0_24px_64px_rgba(44,30,22,0.16)]">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#E3DACD] bg-[#FBF8F3]">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-[#2C1E16] shrink-0" />
            <h2 className="text-sm font-semibold text-[#2C1E16] truncate">{title}</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open in New Tab
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document viewer"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#726155] hover:text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-[#F3EDE2] p-4 flex items-center justify-center overflow-auto">
          {looksLikeImage ? (
            <img
              src={fileUrl}
              alt={title}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain rounded-xl shadow-[0_8px_30px_rgba(44,30,22,0.08)]"
            />
          ) : (
            <iframe
              src={fileUrl}
              title={title}
              className="w-full h-full rounded-xl border border-[#E3DACD] bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
};
