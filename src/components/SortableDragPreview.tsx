import React from 'react';
import { createPortal } from 'react-dom';
import { GripVertical } from 'lucide-react';

interface SortableDragPreviewProps {
  label: string | null;
  previewRef: React.RefObject<HTMLDivElement | null>;
}

export const SortableDragPreview: React.FC<SortableDragPreviewProps> = ({ label, previewRef }) => {
  if (!label || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={previewRef}
      aria-hidden="true"
      className="fixed left-0 top-0 z-50 pointer-events-none flex items-center gap-2 max-w-[260px] rounded-xl border border-[#B89352] bg-[#2C1E16] px-3.5 py-2 text-xs font-medium text-[#FBF8F3] shadow-[0_14px_32px_rgba(44,30,22,0.28)]"
    >
      <GripVertical className="w-3.5 h-3.5 text-[#D8B97E] shrink-0" />
      <span className="truncate">{label}</span>
    </div>,
    document.body,
  );
};
