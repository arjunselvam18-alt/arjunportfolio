import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Edit3,
  Eye,
  FileText,
  GraduationCap,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  RefreshCw,
  Save,
  School,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { usePortfolio } from '../context/PortfolioContext';
import {
  ACCEPTED_MARKSHEET_INPUT,
  AllowedMarksheetMime,
  deletePrivateMarksheet,
  formatFileSize,
  getPrivateMarksheetRecord,
  getShortFileTypeLabel,
  listPrivateMarksheets,
  MarksheetMetadata,
  savePrivateMarksheet,
} from '../services/marksheetStorage';
import { EducationProfile, SemesterRecord } from '../types/portfolio';

interface ViewerState {
  slotId: string;
  title: string;
  fileName: string;
  mimeType: AllowedMarksheetMime;
  sizeBytes: number;
  blob?: Blob;
  objectUrl?: string;
  errorMessage?: string;
}

interface DeleteTarget {
  slotId: string;
  label: string;
  fileName: string;
}

interface MarksheetControlsProps {
  slotId: string;
  slotLabel: string;
  meta?: MarksheetMetadata;
  busy?: boolean;
  error?: string | null;
  compact?: boolean;
  onRequestUpload: (triggerPicker: () => void) => void;
  onUpload: (slotId: string, file: File) => void;
  onView: (slotId: string, label: string) => void;
  onDownload: (slotId: string) => void;
  onRequestDelete: (target: DeleteTarget) => void;
}

const MarksheetControls: React.FC<MarksheetControlsProps> = ({
  slotId,
  slotLabel,
  meta,
  busy = false,
  error,
  compact = false,
  onRequestUpload,
  onUpload,
  onView,
  onDownload,
  onRequestDelete,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (file) {
      onUpload(slotId, file);
    }
  };

  return (
    <div className="space-y-3 pt-3 border-t border-[#E3DACD]">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_MARKSHEET_INPUT}
        aria-label={`Upload marksheet for ${slotLabel}`}
        onChange={handleFileChange}
        className="sr-only"
      />

      {meta ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#E3DACD] bg-[#FBF8F3] px-3.5 py-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span
                title={meta.fileName}
                className="text-xs font-medium text-[#2C1E16] truncate"
              >
                {meta.fileName}
              </span>
            </div>
            <p className="text-[11px] text-[#726155] font-mono tabular-nums">
              {getShortFileTypeLabel(meta.mimeType)} · {formatFileSize(meta.sizeBytes)}
            </p>
          </div>

          <div className={compact ? 'grid grid-cols-2 gap-2' : 'flex flex-wrap items-center gap-2'}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onView(slotId, `${slotLabel} Marksheet`)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              View
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onDownload(slotId)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              Download
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onRequestUpload(() => inputRef.current?.click())}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#8F6D36] hover:text-[#8F6D36] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              {busy ? 'Saving...' : 'Replace'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onRequestDelete({
                  slotId,
                  label: slotLabel,
                  fileName: meta.fileName,
                })
              }
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#E3DACD] bg-[#FFFDF9] text-[#8E3B2E] hover:border-[#8E3B2E] hover:bg-[#FAF1EE] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              Delete
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="rounded-xl border border-dashed border-[#D6CABB] bg-[#F3EDE2]/55 px-3.5 py-3 text-center">
            <p className="text-xs text-[#726155]">No marksheet uploaded</p>
            <p className="text-[11px] text-[#8A786B] mt-0.5">PDF, JPG, or PNG · Max 10 MB</p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => onRequestUpload(() => inputRef.current?.click())}
            className="inline-flex items-center justify-center gap-1.5 w-full px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] hover:bg-[#F3EDE2]/60 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 shrink-0 text-[#8F6D36]" />
            {busy ? 'Uploading...' : 'Upload Marksheet'}
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] px-3 py-2 text-xs text-[#8E3B2E]"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};

export const EducationPage: React.FC = () => {
  const {
    education,
    semesters,
    isEditVerified,
    requestOwnerAction,
    assertOwner,
    updateEducation,
    updateSemester,
    showToast,
  } = usePortfolio();

  const [marksheets, setMarksheets] = useState<Record<string, MarksheetMetadata>>({});
  const [storageReady, setStorageReady] = useState(false);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [slotErrors, setSlotErrors] = useState<Record<string, string>>({});
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [viewerFullscreen, setViewerFullscreen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [editingCollege, setEditingCollege] = useState(false);
  const [eduDraft, setEduDraft] = useState<EducationProfile>(education);
  const [editingSem, setEditingSem] = useState<SemesterRecord | null>(null);
  const [savingAdmin, setSavingAdmin] = useState(false);

  // Normalize any legacy placeholder strings from cached portfolio docs
  const collegeName =
    !education.collegeName ||
    education.collegeName === "St. Joseph's College of Engineering, Chennai"
      ? "St. Joseph's College of Engineering"
      : education.collegeName;

  const collegeDegree =
    !education.degree || education.degree === 'B.Tech – Computer Science and Business Systems'
      ? 'B.Tech – Computer Science and Business Systems (CSBS)'
      : education.degree;

  const collegeLocation = education.collegeLocation || 'Chennai, Tamil Nadu';

  const tenthSchoolName =
    !education.tenthSchoolName || education.tenthSchoolName.includes('School name pending')
      ? 'Government Boys Hr. Sec. School, Thiyagadurugam'
      : education.tenthSchoolName;

  const twelfthSchoolName =
    !education.twelfthSchoolName || education.twelfthSchoolName.includes('School name pending')
      ? 'Mount Park Hr. Sec. School, Thiyagadurugam'
      : education.twelfthSchoolName;

  const orderedSemesters = useMemo(() => {
    const byNum = new Map<number, SemesterRecord>();
    for (const s of semesters) {
      byNum.set(s.semesterNumber, s);
    }
    return Array.from({ length: 8 }, (_, idx) => {
      const semesterNumber = idx + 1;
      return (
        byNum.get(semesterNumber) ?? {
          id: `sem-${semesterNumber}`,
          semesterNumber,
          sgpa: '',
          marksheetUrl: '',
          marksheetName: '',
          isPublic: true,
        }
      );
    });
  }, [semesters]);

  useEffect(() => {
    let active = true;
    setStorageReady(false);
    listPrivateMarksheets()
      .then((records) => {
        if (active) {
          setMarksheets(records);
          setStorageReady(true);
        }
      })
      .catch(() => {
        if (active) {
          setMarksheets({});
          setStorageReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, [isEditVerified]);

  // Revoke ephemeral object URLs when viewer closes or unmounts
  useEffect(() => {
    const currentUrl = viewer?.objectUrl;
    return () => {
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [viewer]);

  const closeViewer = useCallback(() => {
    setViewer(null);
    setViewerFullscreen(false);
  }, []);

  useEffect(() => {
    if (!viewer && !deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteTarget && !deleting) setDeleteTarget(null);
        else if (viewer) closeViewer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewer, deleteTarget, deleting, closeViewer]);

  const handleUploadMarksheet = useCallback(
    async (slotId: string, file: File) => {
      setBusySlotId(slotId);
      setSlotErrors((prev) => {
        const next = { ...prev };
        delete next[slotId];
        return next;
      });

      try {
        assertOwner();
        const hadExisting = Boolean(marksheets[slotId]);
        const saved = await savePrivateMarksheet(slotId, file);
        setMarksheets((prev) => ({ ...prev, [slotId]: saved }));
        showToast(hadExisting ? 'Marksheet replaced successfully.' : 'Marksheet uploaded successfully.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to upload marksheet.';
        setSlotErrors((prev) => ({ ...prev, [slotId]: msg }));
      } finally {
        setBusySlotId(null);
      }
    },
    [assertOwner, marksheets, showToast],
  );

  const handleViewMarksheet = useCallback(async (slotId: string, title: string) => {
    setBusySlotId(slotId);
    setSlotErrors((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });

    try {
      const record = await getPrivateMarksheetRecord(slotId);
      if (!record) {
        setSlotErrors((prev) => ({
          ...prev,
          [slotId]: 'Marksheet file could not be found in storage.',
        }));
        return;
      }

      setViewerFullscreen(false);

      if (!record.blob || record.blob.size === 0) {
        setViewer({
          slotId,
          title,
          fileName: record.fileName,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes ?? 0,
          errorMessage:
            'This stored marksheet appears empty or unavailable in storage. Use Replace to upload a valid file.',
        });
        return;
      }

      if (record.mimeType === 'application/pdf') {
        setViewer({
          slotId,
          title,
          fileName: record.fileName,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes ?? record.blob.size,
          blob: record.blob,
        });
        return;
      }

      const objectUrl = URL.createObjectURL(record.blob);
      setViewer({
        slotId,
        title,
        fileName: record.fileName,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes ?? record.blob.size,
        objectUrl,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open marksheet.';
      setSlotErrors((prev) => ({ ...prev, [slotId]: msg }));
    } finally {
      setBusySlotId(null);
    }
  }, []);

  const handleDownloadMarksheet = useCallback(async (slotId: string) => {
    setBusySlotId(slotId);
    setSlotErrors((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });

    try {
      const record = await getPrivateMarksheetRecord(slotId);
      if (!record) {
        setSlotErrors((prev) => ({
          ...prev,
          [slotId]: 'Marksheet file could not be found in storage.',
        }));
        return;
      }

      const objectUrl = URL.createObjectURL(record.blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = record.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to download marksheet.';
      setSlotErrors((prev) => ({ ...prev, [slotId]: msg }));
    } finally {
      setBusySlotId(null);
    }
  }, []);

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      assertOwner();
      await deletePrivateMarksheet(deleteTarget.slotId);
      setMarksheets((prev) => {
        const next = { ...prev };
        delete next[deleteTarget.slotId];
        return next;
      });
      if (viewer?.slotId === deleteTarget.slotId) {
        closeViewer();
      }
      showToast(`${deleteTarget.label} marksheet deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to delete marksheet.';
      setSlotErrors((prev) => ({ ...prev, [deleteTarget.slotId]: msg }));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }, [assertOwner, closeViewer, deleteTarget, showToast, viewer]);

  const handleSaveCollegeStanding = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdmin(true);
    try {
      await updateEducation({
        ...eduDraft,
        degree: eduDraft.degree.trim(),
        collegeName: eduDraft.collegeName.trim(),
        collegeLocation: (eduDraft.collegeLocation || 'Chennai, Tamil Nadu').trim(),
        duration: eduDraft.duration.trim(),
        currentYear: eduDraft.currentYear.trim(),
        currentCgpa: eduDraft.currentCgpa.trim(),
      });
      setEditingCollege(false);
    } catch (err) {
      showToast(
        err instanceof Error && err.message ? err.message : 'Unable to save education details.',
      );
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleSaveSemesterSgpa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSem) return;
    setSavingAdmin(true);
    try {
      await updateSemester(editingSem);
      setEditingSem(null);
    } catch (err) {
      showToast(
        err instanceof Error && err.message ? err.message : 'Unable to save semester SGPA.',
      );
    } finally {
      setSavingAdmin(false);
    }
  };

  const uploadedSemesterCount = orderedSemesters.filter((s) => Boolean(marksheets[s.id])).length;

  return (
    <div className="space-y-16 sm:space-y-20 pt-8 sm:pt-12">
      {/* Page Header */}
      <div className="space-y-2 border-b border-[#E3DACD] pb-6">
        <p className="text-xs font-medium text-[#8F6D36]">Academic Record</p>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2C1E16] text-balance">
          Education &amp; <span className="font-editorial text-[#8F6D36]">transcripts.</span>
        </h1>
        <p className="text-sm text-[#726155] max-w-2xl leading-relaxed">
          Undergraduate degree standing, semester-wise marksheet records, and higher secondary
          qualifications.
        </p>
      </div>

      {/* 1. College Education */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="w-5 h-5 text-[#B89352]" />
            <h2 className="font-display text-2xl font-bold text-[#2C1E16]">College Education</h2>
          </div>
          <button
            type="button"
            onClick={() =>
              requestOwnerAction(() => {
                setEduDraft({
                  ...education,
                  collegeName,
                  collegeLocation,
                  degree: collegeDegree,
                  tenthSchoolName,
                  twelfthSchoolName,
                });
                setEditingCollege(true);
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors self-start sm:self-auto"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Education
          </button>
        </div>

        <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-8 shadow-[0_8px_30px_rgba(44,30,22,0.03)]">
          <div className="relative pl-6 sm:pl-8 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-[#D6CABB]">
            <span
              aria-hidden="true"
              className="absolute left-0 top-1.5 w-[15px] h-[15px] rounded-full border-2 border-[#B89352] bg-[#FFFDF9]"
            />

            <div className="space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-[#E3DACD] pb-6">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[#8F6D36]">Undergraduate Degree</p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#2C1E16]">
                    {collegeDegree}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#726155] pt-0.5">
                    <span className="font-medium text-[#2C1E16]">{collegeName}</span>
                    <span aria-hidden="true" className="text-[#B89352]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#8F6D36]" />
                      {collegeLocation}
                    </span>
                  </div>
                </div>

                <div className="lg:text-right shrink-0 space-y-1">
                  <p className="text-xs text-[#8A786B]">Duration</p>
                  <p className="font-mono tabular-nums text-sm font-semibold text-[#8F6D36]">
                    {education.duration || '2025–2029'}
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E3DACD]">
                <div className="py-3 sm:py-0 sm:pr-6 space-y-1">
                  <p className="text-xs text-[#8A786B]">Current Year</p>
                  <p className="text-lg font-semibold text-[#2C1E16]">
                    {education.currentYear || '2nd Year'}
                  </p>
                </div>
                <div className="py-3 sm:py-0 sm:px-6 space-y-1">
                  <p className="text-xs text-[#8A786B]">Current CGPA</p>
                  <p className="text-lg font-semibold text-[#8F6D36] font-mono tabular-nums">
                    {education.currentCgpa || '8.43'}
                  </p>
                </div>
                <div className="py-3 sm:py-0 sm:pl-6 space-y-1">
                  <p className="text-xs text-[#8A786B]">Degree Location</p>
                  <p className="text-lg font-semibold text-[#2C1E16]">{collegeLocation}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 2. Semester-wise Marksheets (Semester 1 to Semester 8) */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6 border-t border-[#E3DACD] pt-12"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <FileText className="w-5 h-5 text-[#B89352]" />
              <h2 className="font-display text-2xl font-bold text-[#2C1E16]">
                Semester-wise Marksheets
              </h2>
            </div>
            <p className="text-xs text-[#726155]">
              Manage marksheets for Semesters 1 through 8. Supports PDF, JPG, and PNG files.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#726155] font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-[#8F6D36]">
              <Lock className="w-3.5 h-3.5" />
              Private Documents · Owner Access Only
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {storageReady ? `${uploadedSemesterCount} / 8 Uploaded` : 'Loading records...'}
            </span>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {orderedSemesters.map((sem) => {
            const meta = marksheets[sem.id];
            const semLabel = `Semester ${sem.semesterNumber}`;
            return (
              <article
                key={sem.id}
                className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-5 flex flex-col justify-between gap-4 shadow-[0_4px_16px_rgba(44,30,22,0.025)]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-[#B89352] font-mono tabular-nums">
                        0{sem.semesterNumber}
                      </p>
                      <h3 className="font-display text-base font-semibold text-[#2C1E16] mt-0.5">
                        {semLabel}
                      </h3>
                    </div>

                    <div className="text-right">
                      <p className="text-[11px] text-[#8A786B]">SGPA</p>
                      <p className="text-sm font-mono tabular-nums font-semibold text-[#2C1E16] mt-0.5">
                        {sem.sgpa || 'Pending'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#8A786B]">Marksheet</span>
                    <span className={meta ? 'font-medium text-[#8F6D36]' : 'text-[#726155]'}>
                      {meta ? 'Uploaded' : 'Not Uploaded'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <MarksheetControls
                    slotId={sem.id}
                    slotLabel={semLabel}
                    meta={meta}
                    busy={busySlotId === sem.id}
                    error={slotErrors[sem.id]}
                    compact
                    onRequestUpload={(triggerPicker) => requestOwnerAction(triggerPicker)}
                    onUpload={(id, file) => void handleUploadMarksheet(id, file)}
                    onView={(id, label) => void handleViewMarksheet(id, label)}
                    onDownload={(id) => void handleDownloadMarksheet(id)}
                    onRequestDelete={(target) => requestOwnerAction(() => setDeleteTarget(target))}
                  />

                  <button
                    type="button"
                    onClick={() => requestOwnerAction(() => setEditingSem(sem))}
                    className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 text-[11px] font-medium rounded-full border border-[#E3DACD] text-[#726155] hover:text-[#2C1E16] hover:border-[#D6CABB] transition-colors"
                  >
                    <Edit3 className="w-3 h-3" />
                    Edit SGPA
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </motion.section>

      {/* 3. School Education */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6 border-t border-[#E3DACD] pt-12"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <School className="w-5 h-5 text-[#B89352]" />
            <h2 className="font-display text-2xl font-bold text-[#2C1E16]">School Education</h2>
          </div>
          <p className="text-xs text-[#726155]">
            Secondary and higher secondary school board results and academic marksheet documents.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* 10th Standard */}
          <article className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 flex flex-col justify-between gap-5 shadow-[0_4px_18px_rgba(44,30,22,0.025)]">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#8F6D36]">10th Standard</p>
                <h3 className="font-display text-lg font-semibold text-[#2C1E16] leading-snug">
                  {tenthSchoolName}
                </h3>
                <p className="text-xs text-[#726155]">
                  Marksheet status:{' '}
                  <span className={marksheets['tenth'] ? 'font-medium text-[#8F6D36]' : ''}>
                    {marksheets['tenth'] ? 'Uploaded' : 'Not Uploaded'}
                  </span>
                </p>
              </div>

              <div className="text-right shrink-0">
                <p className="text-[11px] text-[#8A786B]">Score</p>
                <span className="font-mono tabular-nums text-xl font-semibold text-[#8F6D36]">
                  {education.tenthPercentage || '71.2%'}
                </span>
              </div>
            </div>

            <MarksheetControls
              slotId="tenth"
              slotLabel="10th Standard"
              meta={marksheets['tenth']}
              busy={busySlotId === 'tenth'}
              error={slotErrors['tenth']}
              onRequestUpload={(triggerPicker) => requestOwnerAction(triggerPicker)}
              onUpload={(id, file) => void handleUploadMarksheet(id, file)}
              onView={(id, label) => void handleViewMarksheet(id, label)}
              onDownload={(id) => void handleDownloadMarksheet(id)}
              onRequestDelete={(target) => requestOwnerAction(() => setDeleteTarget(target))}
            />
          </article>

          {/* 12th Standard */}
          <article className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 flex flex-col justify-between gap-5 shadow-[0_4px_18px_rgba(44,30,22,0.025)]">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#8F6D36]">12th Standard</p>
                <h3 className="font-display text-lg font-semibold text-[#2C1E16] leading-snug">
                  {twelfthSchoolName}
                </h3>
                <p className="text-xs text-[#726155]">
                  Marksheet status:{' '}
                  <span className={marksheets['twelfth'] ? 'font-medium text-[#8F6D36]' : ''}>
                    {marksheets['twelfth'] ? 'Uploaded' : 'Not Uploaded'}
                  </span>
                </p>
              </div>

              <div className="text-right shrink-0">
                <p className="text-[11px] text-[#8A786B]">Score</p>
                <span className="font-mono tabular-nums text-xl font-semibold text-[#8F6D36]">
                  {education.twelfthPercentage || '85.16%'}
                </span>
              </div>
            </div>

            <MarksheetControls
              slotId="twelfth"
              slotLabel="12th Standard"
              meta={marksheets['twelfth']}
              busy={busySlotId === 'twelfth'}
              error={slotErrors['twelfth']}
              onRequestUpload={(triggerPicker) => requestOwnerAction(triggerPicker)}
              onUpload={(id, file) => void handleUploadMarksheet(id, file)}
              onView={(id, label) => void handleViewMarksheet(id, label)}
              onDownload={(id) => void handleDownloadMarksheet(id)}
              onRequestDelete={(target) => requestOwnerAction(() => setDeleteTarget(target))}
            />
          </article>
        </div>
      </motion.section>

      {/* Private Marksheet Viewer Modal (no public URLs exposed) */}
      <AnimatePresence>
        {viewer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-modal="true"
            aria-label={viewer.title}
            onClick={closeViewer}
            className={`fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm ${
              viewerFullscreen ? 'p-0' : 'p-2 sm:p-6'
            }`}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className={`flex flex-col bg-[#FFFDF9] overflow-hidden shadow-[0_24px_64px_rgba(44,30,22,0.18)] transition-all duration-200 ${
                viewerFullscreen
                  ? 'w-screen h-screen rounded-none border-0'
                  : 'w-full max-w-5xl h-[90vh] sm:h-[88vh] rounded-2xl border border-[#E3DACD]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#E3DACD] bg-[#FBF8F3] shrink-0">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <FileText className="w-4 h-4 text-[#8F6D36] shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#2C1E16] truncate">
                      {viewer.title}
                    </h3>
                    <p className="text-xs text-[#726155] truncate font-mono tabular-nums">
                      {viewer.fileName} · {getShortFileTypeLabel(viewer.mimeType)} ·{' '}
                      {formatFileSize(viewer.sizeBytes)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewerFullscreen((prev) => !prev)}
                    aria-label={viewerFullscreen ? 'Exit full screen' : 'Full screen'}
                    title={viewerFullscreen ? 'Exit full screen' : 'View full screen'}
                    className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#8F6D36] transition-colors whitespace-nowrap"
                  >
                    {viewerFullscreen ? (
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

                  <button
                    type="button"
                    onClick={() => void handleDownloadMarksheet(viewer.slotId)}
                    className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{viewer.mimeType === 'application/pdf' ? 'Download PDF' : 'Download'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={closeViewer}
                    aria-label="Close document preview"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#726155] hover:text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 bg-[#F3EDE2] flex flex-col overflow-hidden">
                {viewer.errorMessage ? (
                  <div className="flex-1 p-6 flex items-center justify-center">
                    <div
                      role="alert"
                      className="max-w-md rounded-2xl border border-[#DFC0B9] bg-[#FAF1EE] p-5 text-xs sm:text-sm text-[#8E3B2E] flex items-start gap-2.5 leading-relaxed"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{viewer.errorMessage}</span>
                    </div>
                  </div>
                ) : viewer.mimeType === 'application/pdf' && viewer.blob ? (
                  <PdfPreviewViewer
                    blob={viewer.blob}
                    fileName={viewer.fileName}
                    showFullscreenButton={false}
                    errorFallbackHint="You can still download the original file or replace this marksheet with a valid PDF."
                  />
                ) : viewer.objectUrl ? (
                  <div className="flex-1 p-4 flex items-center justify-center overflow-auto">
                    <img
                      src={viewer.objectUrl}
                      alt={viewer.title}
                      referrerPolicy="no-referrer"
                      className="max-w-full max-h-full object-contain rounded-xl shadow-[0_8px_30px_rgba(44,30,22,0.08)]"
                    />
                  </div>
                ) : (
                  <div className="flex-1 p-6 flex items-center justify-center">
                    <div
                      role="alert"
                      className="max-w-md rounded-2xl border border-[#DFC0B9] bg-[#FAF1EE] p-5 text-xs sm:text-sm text-[#8E3B2E] flex items-start gap-2.5 leading-relaxed"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>Marksheet preview is unavailable. Please try downloading the original file.</span>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Dialog */}
      <AnimatePresence>
        {deleteTarget && isEditVerified && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-marksheet-title"
            aria-describedby="delete-marksheet-desc"
            onClick={() => {
              if (!deleting) setDeleteTarget(null);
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
                  id="delete-marksheet-title"
                  className="font-display text-lg font-semibold text-[#2C1E16]"
                >
                  Delete {deleteTarget.label} Marksheet?
                </h3>
                <p id="delete-marksheet-desc" className="text-sm text-[#726155] leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-medium text-[#2C1E16] break-all">
                    {deleteTarget.fileName}
                  </span>
                  ? This permanently removes the marksheet from portfolio storage.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E3DACD]">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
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
                  {deleting ? 'Deleting...' : 'Delete Marksheet'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Admin College Education Modal */}
      {editingCollege && isEditVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit College Education"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => void handleSaveCollegeStanding(e)}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.16)]"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                  Edit College Education
                </h3>
                <p className="text-xs text-[#726155]">
                  Changes automatically sync to your Home and About pages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCollege(false)}
                aria-label="Close modal"
                className="p-1.5 text-[#726155] hover:text-[#2C1E16]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Degree</label>
              <input
                type="text"
                required
                value={eduDraft.degree}
                onChange={(e) => setEduDraft({ ...eduDraft, degree: e.target.value })}
                placeholder="e.g., B.Tech – Computer Science and Business Systems (CSBS)"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">College / University Name</label>
              <input
                type="text"
                required
                value={eduDraft.collegeName}
                onChange={(e) => setEduDraft({ ...eduDraft, collegeName: e.target.value })}
                placeholder="e.g., St. Joseph's College of Engineering"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Location</label>
                <input
                  type="text"
                  required
                  value={eduDraft.collegeLocation || ''}
                  onChange={(e) =>
                    setEduDraft({ ...eduDraft, collegeLocation: e.target.value })
                  }
                  placeholder="e.g., Chennai, Tamil Nadu"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Duration</label>
                <input
                  type="text"
                  required
                  value={eduDraft.duration}
                  onChange={(e) => setEduDraft({ ...eduDraft, duration: e.target.value })}
                  placeholder="e.g., 2025–2029"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16] font-mono"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Current Year</label>
                <input
                  type="text"
                  required
                  value={eduDraft.currentYear}
                  onChange={(e) => setEduDraft({ ...eduDraft, currentYear: e.target.value })}
                  placeholder="e.g., 2nd Year"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Current CGPA</label>
                <input
                  type="text"
                  required
                  value={eduDraft.currentCgpa}
                  onChange={(e) => setEduDraft({ ...eduDraft, currentCgpa: e.target.value })}
                  placeholder="e.g., 8.43"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16] font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
              <button
                type="button"
                onClick={() => setEditingCollege(false)}
                className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] text-[#726155]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAdmin}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingAdmin ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Semester SGPA Modal */}
      {editingSem && isEditVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Update Semester ${editingSem.semesterNumber} SGPA`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => void handleSaveSemesterSgpa(e)}
            className="w-full max-w-sm rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.16)]"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                Semester {editingSem.semesterNumber} SGPA
              </h3>
              <button
                type="button"
                onClick={() => setEditingSem(null)}
                className="p-1.5 text-[#726155] hover:text-[#2C1E16]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Semester SGPA</label>
              <input
                type="text"
                value={editingSem.sgpa}
                onChange={(e) => setEditingSem({ ...editingSem, sgpa: e.target.value })}
                placeholder="Leave blank if pending"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16] font-mono"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingSem(null)}
                className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] text-[#726155]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAdmin}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingAdmin ? 'Saving...' : 'Save SGPA'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
