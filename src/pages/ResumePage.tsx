import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Download,
  ExternalLink,
  FileText,
  Lock,
  RefreshCw,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { usePortfolio } from '../context/PortfolioContext';
import {
  ACCEPTED_PHOTO_INPUT,
  ACCEPTED_RESUME_INPUT,
  AllowedPhotoMime,
  deletePrivateResume,
  formatResumeDate,
  formatResumeFileSize,
  getPhotoTypeLabel,
  getPrivateResume,
  ResumeMetadata,
  savePrivateResume,
  validateProfilePhoto,
} from '../services/resumeStorage';

interface PendingPhotoPreview {
  file: File;
  mimeType: AllowedPhotoMime;
  objectUrl: string;
}

export const ResumePage: React.FC = () => {
  const {
    isEditVerified,
    resumeIsPublic,
    requestOwnerAction,
    assertOwner,
    refreshResumeStatus,
    profilePhoto,
    uploadProfilePhoto,
    deleteProfilePhoto,
    showToast,
  } = usePortfolio();

  // Resume PDF state
  const [meta, setMeta] = useState<ResumeMetadata | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const pdfUrlRef = useRef<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Resume Profile Photo interaction state (source of truth lives in PortfolioContext.profilePhoto)
  const [photoBroken, setPhotoBroken] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhotoPreview | null>(null);
  const pendingPhotoUrlRef = useRef<string | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [confirmDeletePhotoOpen, setConfirmDeletePhotoOpen] = useState(false);
  const [deletingPhoto, setDeletingPhoto] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const replacePdfUrl = useCallback((nextBlob?: Blob) => {
    if (pdfUrlRef.current) {
      URL.revokeObjectURL(pdfUrlRef.current);
      pdfUrlRef.current = null;
    }
    if (nextBlob) {
      const url = URL.createObjectURL(nextBlob);
      pdfUrlRef.current = url;
      setPdfBlob(nextBlob);
      setPdfUrl(url);
    } else {
      setPdfBlob(null);
      setPdfUrl(null);
    }
  }, []);

  const clearPendingPhoto = useCallback(() => {
    if (pendingPhotoUrlRef.current) {
      URL.revokeObjectURL(pendingPhotoUrlRef.current);
      pendingPhotoUrlRef.current = null;
    }
    setPendingPhoto(null);
  }, []);

  useEffect(() => {
    setPhotoBroken(false);
  }, [profilePhoto.url]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      if (pdfUrlRef.current) {
        URL.revokeObjectURL(pdfUrlRef.current);
        pdfUrlRef.current = null;
      }
      if (pendingPhotoUrlRef.current) {
        URL.revokeObjectURL(pendingPhotoUrlRef.current);
        pendingPhotoUrlRef.current = null;
      }
    };
  }, []);

  // Load persisted resume publicly for all visitors
  useEffect(() => {
    let active = true;
    setLoading(true);
    getPrivateResume()
      .then((resumeRecord) => {
        if (!active) return;

        if (resumeRecord) {
          setMeta({
            id: resumeRecord.id,
            fileName: resumeRecord.fileName,
            mimeType: resumeRecord.mimeType,
            sizeBytes: resumeRecord.sizeBytes,
            updatedAt: resumeRecord.updatedAt,
            isPublic: resumeRecord.isPublic,
            storagePath: resumeRecord.storagePath,
          });
          replacePdfUrl(resumeRecord.blob);
        } else {
          setMeta(null);
          replacePdfUrl(undefined);
        }

        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load stored resume from storage.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isEditVerified, replacePdfUrl]);

  // Escape key closes active confirmation dialogs
  useEffect(() => {
    if (!confirmDeleteOpen && !confirmDeletePhotoOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDeleteOpen && !deleting) setConfirmDeleteOpen(false);
      if (confirmDeletePhotoOpen && !deletingPhoto) setConfirmDeletePhotoOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteOpen, deleting, confirmDeletePhotoOpen, deletingPhoto]);

  // ---------- Profile Photo Handlers ----------

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;

    setPhotoError(null);
    const validation = validateProfilePhoto(file);
    if (!validation.valid) {
      setPhotoError(validation.error);
      return;
    }

    if (pendingPhotoUrlRef.current) {
      URL.revokeObjectURL(pendingPhotoUrlRef.current);
      pendingPhotoUrlRef.current = null;
    }

    const previewUrl = URL.createObjectURL(file);
    pendingPhotoUrlRef.current = previewUrl;
    setPendingPhoto({
      file,
      mimeType: validation.mimeType,
      objectUrl: previewUrl,
    });
  };

  const handleSaveProfilePhoto = async () => {
    if (!pendingPhoto) return;
    setSavingPhoto(true);
    setPhotoError(null);

    try {
      await uploadProfilePhoto(pendingPhoto.file);
      clearPendingPhoto();
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to save profile photo.');
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleConfirmDeletePhoto = async () => {
    setDeletingPhoto(true);
    setPhotoError(null);
    try {
      await deleteProfilePhoto();
      clearPendingPhoto();
      setConfirmDeletePhotoOpen(false);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to delete profile photo.');
      setConfirmDeletePhotoOpen(false);
    } finally {
      setDeletingPhoto(false);
    }
  };

  // ---------- Resume PDF Handlers ----------

  const processFileUpload = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      setUploading(true);
      setUploadProgress(10);

      try {
        assertOwner();
        const hadExisting = Boolean(meta);
        const targetIsPublic = meta?.isPublic ?? resumeIsPublic;
        const saved = await savePrivateResume(
          file,
          (pct) => setUploadProgress(pct),
          targetIsPublic,
        );
        setMeta({
          id: saved.id,
          fileName: saved.fileName,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          updatedAt: saved.updatedAt,
          isPublic: saved.isPublic,
          storagePath: saved.storagePath,
        });
        replacePdfUrl(saved.blob);
        await refreshResumeStatus();
        showToast(hadExisting ? 'Resume updated successfully.' : 'Resume uploaded successfully.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to upload resume PDF.';
        setErrorMsg(msg);
      } finally {
        setUploading(false);
        setUploadProgress(null);
      }
    },
    [assertOwner, meta, refreshResumeStatus, replacePdfUrl, resumeIsPublic, showToast],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (file) {
      void processFileUpload(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (uploading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      requestOwnerAction(() => {
        void processFileUpload(file);
      });
    }
  };

  const handleDownloadResume = () => {
    if (!pdfUrl || !meta) return;
    const anchor = document.createElement('a');
    anchor.href = pdfUrl;
    anchor.download = meta.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    showToast(`Downloading ${meta.fileName}`);
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    setErrorMsg(null);
    try {
      assertOwner();
      await deletePrivateResume();
      setMeta(null);
      replacePdfUrl(undefined);
      await refreshResumeStatus();
      setConfirmDeleteOpen(false);
      showToast('Resume deleted from portfolio storage.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete resume.');
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-12 pt-8 sm:pt-12">
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_RESUME_INPUT}
        aria-label="Upload resume PDF"
        onChange={handleFileChange}
        className="sr-only"
      />
      <input
        ref={photoInputRef}
        type="file"
        accept={ACCEPTED_PHOTO_INPUT}
        aria-label="Upload resume profile photo"
        onChange={handlePhotoFileChange}
        className="sr-only"
      />

      {/* 1. Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#E3DACD] pb-6">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#8F6D36]">
            <FileText className="w-4 h-4 text-[#B89352]" />
            <span>Curriculum Vitae</span>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2C1E16] text-balance">
            My <span className="font-editorial text-[#8F6D36]">Resume</span>
          </h1>

          <p className="text-sm sm:text-base text-[#726155] max-w-2xl leading-relaxed">
            Explore my academic background, technical skills, projects, and professional journey.
          </p>
        </div>

        <div className="flex flex-col lg:items-end gap-2.5 shrink-0">
          {meta && pdfUrl ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                View Resume
              </a>

              <button
                type="button"
                onClick={handleDownloadResume}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download Resume
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => requestOwnerAction(() => fileInputRef.current?.click())}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#8F6D36] hover:text-[#8F6D36] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {uploading ? 'Updating...' : 'Update Resume'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploading || loading}
              onClick={() => requestOwnerAction(() => fileInputRef.current?.click())}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors self-start lg:self-auto whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload Resume PDF'}
            </button>
          )}

          <p className="inline-flex items-center gap-1.5 text-[11px] text-[#8A786B]">
            <Lock className="w-3 h-3 text-[#8F6D36]" />
            Public Curriculum Vitae · PDF (Owner verification required to edit, max 10 MB)
          </p>
        </div>
      </div>

      {/* ================================================================= */}
      {/* Profile Photo (Resume-only)                                       */}
      {/* ================================================================= */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        aria-labelledby="resume-profile-photo-heading"
        className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-5 sm:p-6 space-y-5 shadow-[0_8px_30px_rgba(44,30,22,0.03)]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E3DACD] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#B89352]" />
              <h2
                id="resume-profile-photo-heading"
                className="font-display text-xl font-bold text-[#2C1E16]"
              >
                Profile Photo
              </h2>
            </div>
            <p className="text-xs text-[#726155]">
              Shared across Resume, Home, and About. Supports JPG, JPEG, PNG, and WEBP (max 10 MB).
            </p>
          </div>

          <span className="text-[11px] text-[#8A786B] font-mono tabular-nums">
            {pendingPhoto
              ? 'Preview ready to save'
              : profilePhoto.url && !photoBroken
                ? profilePhoto.mimeType && profilePhoto.sizeBytes
                  ? `${getPhotoTypeLabel(profilePhoto.mimeType)} · ${formatResumeFileSize(profilePhoto.sizeBytes)}`
                  : 'Active portfolio photo'
                : 'No photo uploaded'}
          </span>
        </div>

        {photoError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] px-4 py-3 text-xs text-[#8E3B2E]"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{photoError}</span>
            </div>
            <button
              type="button"
              onClick={() => setPhotoError(null)}
              className="underline underline-offset-4 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center gap-6">
          {/* Photo Preview / Default Placeholder maintaining original aspect ratio */}
          <div className="w-full md:w-64 shrink-0 rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] p-3 flex items-center justify-center min-h-[180px]">
            {pendingPhoto ? (
              <img
                src={pendingPhoto.objectUrl}
                alt="Preview of selected profile photo"
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-60 object-contain rounded-xl"
              />
            ) : profilePhoto.url && !photoBroken ? (
              <img
                src={profilePhoto.url}
                alt={profilePhoto.fileName || 'Portfolio profile photo'}
                referrerPolicy="no-referrer"
                onError={() => setPhotoBroken(true)}
                className="w-full h-auto max-h-60 object-contain rounded-xl"
              />
            ) : (
              <div className="py-8 px-4 flex flex-col items-center justify-center text-center gap-2.5">
                <div className="w-12 h-12 rounded-full border border-[#D6CABB] bg-[#FFFDF9] flex items-center justify-center text-[#8F6D36]">
                  <User className="w-5 h-5" />
                </div>
                <p className="text-xs text-[#726155]">No profile photo uploaded</p>
              </div>
            )}
          </div>

          {/* Photo Metadata & Owner Action Controls */}
          <div className="flex-1 space-y-4">
            {isEditVerified && pendingPhoto ? (
              <div className="space-y-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#8F6D36]">Image Preview Before Saving</p>
                  <p className="text-sm font-semibold text-[#2C1E16] break-all">
                    {pendingPhoto.file.name}
                  </p>
                  <p className="text-xs text-[#726155] font-mono tabular-nums">
                    {getPhotoTypeLabel(pendingPhoto.mimeType)} ·{' '}
                    {formatResumeFileSize(pendingPhoto.file.size)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={savingPhoto}
                    onClick={() => void handleSaveProfilePhoto()}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savingPhoto ? 'Saving...' : 'Save Photo'}
                  </button>

                  <button
                    type="button"
                    disabled={savingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Choose Another
                  </button>

                  <button
                    type="button"
                    disabled={savingPhoto}
                    onClick={clearPendingPhoto}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] text-[#726155] hover:text-[#2C1E16] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                </div>
              </div>
            ) : profilePhoto.url && !photoBroken ? (
              <div className="space-y-4">
                <div className="space-y-1">
                  <p className="text-xs text-[#8A786B]">Current Profile Photo</p>
                  <p className="text-sm font-semibold text-[#2C1E16] break-all">
                    {profilePhoto.fileName || 'Portfolio Profile Photo'}
                  </p>
                  <p className="text-xs text-[#726155] font-mono tabular-nums">
                    {profilePhoto.mimeType && profilePhoto.sizeBytes && profilePhoto.updatedAt
                      ? `${getPhotoTypeLabel(profilePhoto.mimeType)} · ${formatResumeFileSize(profilePhoto.sizeBytes)} · Updated ${formatResumeDate(profilePhoto.updatedAt)}`
                      : 'Displayed across Resume, Home, and About'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => requestOwnerAction(() => photoInputRef.current?.click())}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#8F6D36] hover:text-[#8F6D36] transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Replace Photo
                  </button>

                  <button
                    type="button"
                    onClick={() => requestOwnerAction(() => setConfirmDeletePhotoOpen(true))}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full border border-[#E3DACD] bg-[#FFFDF9] text-[#8E3B2E] hover:border-[#8E3B2E] hover:bg-[#FAF1EE] transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Photo
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[#2C1E16]">
                    Add a profile photo for your portfolio
                  </p>
                  <p className="text-xs text-[#726155] leading-relaxed max-w-lg">
                    Your uploaded photo automatically syncs across Resume, Home, and About while
                    preserving its original aspect ratio.
                  </p>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => requestOwnerAction(() => photoInputRef.current?.click())}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload Photo
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.section>

      {/* Inline Resume PDF Upload Progress */}
      {uploadProgress !== null && (
        <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#2C1E16] font-mono tabular-nums">
            <span>Saving resume PDF...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#E3DACD] overflow-hidden">
            <div
              className="h-full bg-[#B89352] transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Validation / Storage Error Banner */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-[#DFC0B9] bg-[#FAF1EE] px-5 py-4 text-sm text-[#8E3B2E]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dismiss error"
            className="text-xs underline underline-offset-4 shrink-0 hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 2. Resume Preview or Empty/Private State */}
      {loading ? (
        <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-14 text-center">
          <p className="text-sm text-[#726155]">Loading resume...</p>
        </div>
      ) : meta && pdfUrl && pdfBlob ? (
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-5 sm:p-6 space-y-5 shadow-[0_8px_30px_rgba(44,30,22,0.03)]"
        >
          {/* Uploaded File Metadata & Owner-Only Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E3DACD] pb-4">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl border border-[#E3DACD] bg-[#F3EDE2] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-[#8F6D36]" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p title={meta.fileName} className="text-sm font-semibold text-[#2C1E16] truncate">
                  {meta.fileName}
                </p>
                <p className="text-xs text-[#726155] font-mono tabular-nums">
                  PDF · {formatResumeFileSize(meta.sizeBytes)} · Last updated{' '}
                  {formatResumeDate(meta.updatedAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => requestOwnerAction(() => setConfirmDeleteOpen(true))}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#E3DACD] bg-[#FFFDF9] text-[#8E3B2E] hover:border-[#8E3B2E] hover:bg-[#FAF1EE] transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Resume
              </button>
            </div>
          </div>

          {/* Embedded PDF.js Viewer */}
          <div className="h-[68vh] min-h-[460px] lg:h-[78vh] rounded-xl overflow-hidden border border-[#E3DACD] bg-[#F3EDE2]">
            <PdfPreviewViewer
              blob={pdfBlob}
              fileName={meta.fileName}
              onDownload={handleDownloadResume}
              errorFallbackHint="You can still try View Resume in a new tab or download the PDF."
            />
          </div>
        </motion.section>
      ) : (
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border border-dashed p-12 sm:p-16 text-center space-y-5 transition-colors shadow-[0_4px_20px_rgba(44,30,22,0.025)] ${
            isDragging
              ? 'border-[#8F6D36] bg-[#F3EDE2]/80'
              : 'border-[#D6CABB] bg-[#FFFDF9]'
          }`}
        >
          <div className="w-12 h-12 rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] flex items-center justify-center mx-auto text-[#8F6D36]">
            <FileText className="w-5 h-5" />
          </div>

          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-xl font-semibold text-[#2C1E16]">
              No resume uploaded yet
            </h2>
            <p className="text-sm text-[#726155] leading-relaxed">
              Upload your official resume as a PDF file to preview, view in a new tab, or download
              it directly from this page.
            </p>
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={uploading}
              onClick={() => requestOwnerAction(() => fileInputRef.current?.click())}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors"
            >
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload Resume PDF'}
            </button>
            <p className="text-[11px] text-[#8A786B]">
              Or drag and drop a PDF file here · Max 10 MB
            </p>
          </div>
        </motion.section>
      )}

      {/* Delete Resume PDF Confirmation Dialog */}
      <AnimatePresence>
        {confirmDeleteOpen && isEditVerified && meta && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-resume-title"
            aria-describedby="delete-resume-desc"
            onClick={() => {
              if (!deleting) setConfirmDeleteOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5 shadow-[0_24px_64px_rgba(44,30,22,0.18)]"
            >
              <div className="space-y-2">
                <h3
                  id="delete-resume-title"
                  className="font-display text-lg font-semibold text-[#2C1E16]"
                >
                  Delete Resume?
                </h3>
                <p id="delete-resume-desc" className="text-sm text-[#726155] leading-relaxed">
                  Are you sure you want to remove{' '}
                  <span className="font-medium text-[#2C1E16] break-all">{meta.fileName}</span>?
                  This permanently deletes the PDF from portfolio storage.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E3DACD]">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#8E3B2E] text-[#FBF8F3] hover:bg-[#742E23] disabled:opacity-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleting ? 'Deleting...' : 'Delete Resume'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Profile Photo Confirmation Dialog */}
      <AnimatePresence>
        {confirmDeletePhotoOpen && isEditVerified && profilePhoto.url && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-photo-title"
            aria-describedby="delete-photo-desc"
            onClick={() => {
              if (!deletingPhoto) setConfirmDeletePhotoOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5 shadow-[0_24px_64px_rgba(44,30,22,0.18)]"
            >
              <div className="space-y-2">
                <h3
                  id="delete-photo-title"
                  className="font-display text-lg font-semibold text-[#2C1E16]"
                >
                  Delete Profile Photo?
                </h3>
                <p id="delete-photo-desc" className="text-sm text-[#726155] leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-medium text-[#2C1E16] break-all">
                    {profilePhoto.fileName || 'your profile photo'}
                  </span>
                  ? This removes the photo across Resume, Home, and About and restores the default
                  placeholder.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E3DACD]">
                <button
                  type="button"
                  disabled={deletingPhoto}
                  onClick={() => setConfirmDeletePhotoOpen(false)}
                  className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingPhoto}
                  onClick={() => void handleConfirmDeletePhoto()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#8E3B2E] text-[#FBF8F3] hover:bg-[#742E23] disabled:opacity-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingPhoto ? 'Deleting...' : 'Delete Photo'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
