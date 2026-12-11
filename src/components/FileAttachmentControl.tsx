import React, { useState } from 'react';
import { Link2, Upload } from 'lucide-react';
import { uploadPortfolioFile } from '../services/portfolioService';

interface FileAttachmentControlProps {
  folder: 'resume' | 'marksheets' | 'certificates' | 'profile';
  accept: string;
  fileUrl: string;
  fileName: string;
  onChange: (nextUrl: string, nextName: string) => void;
  onUploadFile?: (file: File) => Promise<{ url: string; fileName: string }>;
  urlLabel?: string;
  placeholder?: string;
}

export const FileAttachmentControl: React.FC<FileAttachmentControlProps> = ({
  folder,
  accept,
  fileUrl,
  fileName,
  onChange,
  onUploadFile,
  urlLabel = 'File URL (https://...)',
  placeholder = 'https://...',
}) => {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const targetFolder = folder === 'profile' ? 'profile-photo' : folder;
      const res = onUploadFile
        ? await onUploadFile(file)
        : await uploadPortfolioFile(targetFolder, file);
      onChange(res.url, res.fileName);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setUploadError(
        `Upload failed (${msg}). You can also paste a hosted PDF/Image URL below instead.`,
      );
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] cursor-pointer transition-colors">
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
          <input
            type="file"
            accept={accept}
            onChange={(e) => void handleFileChange(e)}
            disabled={uploading}
            className="sr-only"
          />
        </label>
        {fileName && (
          <span className="text-xs text-[#726155] truncate max-w-[220px]">{fileName}</span>
        )}
      </div>

      {uploadError && (
        <p className="text-xs text-[#5A4A3F] bg-[#F3EDE2] border border-[#C5A265]/40 rounded-lg px-3 py-2 leading-relaxed">
          {uploadError}
        </p>
      )}

      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-xs font-medium text-[#726155]">
          <Link2 className="w-3.5 h-3.5" />
          <span>{urlLabel}</span>
        </label>
        <input
          type="text"
          inputMode="url"
          value={fileUrl}
          onChange={(e) => onChange(e.target.value, fileName || 'Linked Document')}
          placeholder={placeholder}
          className="w-full rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3.5 py-2.5 text-sm text-[#2C1E16] placeholder:text-[#A49488] focus:outline-none focus:border-[#2C1E16]"
        />
      </div>
    </div>
  );
};
