import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  Check,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  GripVertical,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { SortableDragPreview } from '../components/SortableDragPreview';
import { usePortfolio } from '../context/PortfolioContext';
import { useSortableGrid } from '../hooks/useSortableGrid';
import {
  ACCEPTED_CERT_INPUT,
  AchievementMeta,
  AllowedCertMime,
  CertificateMeta,
  deletePrivateAchievement,
  deletePrivateCertificate,
  deletePrivateWorkshop,
  formatCertFileSize,
  getCertTypeLabel,
  getKeyHighlightsConfig,
  getPrivateAchievementRecord,
  getPrivateCertificateRecord,
  getPrivateWorkshopRecord,
  listPrivateAchievements,
  listPrivateCertificates,
  listPrivateWorkshops,
  reorderPrivateAchievements,
  reorderPrivateCertificates,
  reorderPrivateWorkshops,
  savePrivateAchievement,
  savePrivateCertificate,
  savePrivateWorkshop,
  saveProblemsSolvedCount,
  validateCertificateFile,
  WORKSHOP_TYPES,
  WorkshopEntryType,
  WorkshopMeta,
} from '../services/certificateStorage';

type RecordKind = 'certificate' | 'achievement' | 'workshop';

interface CertificateFormState {
  id?: string;
  title: string;
  organization: string;
  issueDate: string;
  skillsText: string;
  credentialId: string;
  credentialUrl: string;
  isPublic: boolean;
  existingFileName?: string;
  existingMimeType?: AllowedCertMime;
  existingSizeBytes?: number;
  selectedFile: File | null;
}

interface AchievementFormState {
  id?: string;
  title: string;
  organization: string;
  date: string;
  description: string;
  result: string;
  isPublic: boolean;
  existingFileName?: string;
  existingMimeType?: AllowedCertMime;
  existingSizeBytes?: number;
  selectedFile: File | null;
  removeFile: boolean;
}

interface WorkshopFormState {
  id?: string;
  title: string;
  organization: string;
  entryType: WorkshopEntryType;
  durationOrDate: string;
  skillsText: string;
  description: string;
  isPublic: boolean;
  existingFileName?: string;
  existingMimeType?: AllowedCertMime;
  existingSizeBytes?: number;
  selectedFile: File | null;
  removeFile: boolean;
}

interface ViewerState {
  kind: RecordKind;
  id: string;
  title: string;
  subtitle: string;
  fileName: string;
  mimeType: AllowedCertMime;
  sizeBytes: number;
  blob?: Blob;
  objectUrl?: string;
  errorMessage?: string;
}

interface DeleteTarget {
  kind: RecordKind;
  id: string;
  title: string;
  fileName?: string;
}

function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function parseSkillsList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const CertificatesPage: React.FC = () => {
  const { isEditVerified, requestOwnerAction, assertOwner, showToast } = usePortfolio();

  // Data state
  const [certificates, setCertificates] = useState<CertificateMeta[]>([]);
  const [achievements, setAchievements] = useState<AchievementMeta[]>([]);
  const [workshops, setWorkshops] = useState<WorkshopMeta[]>([]);
  const [problemsSolved, setProblemsSolved] = useState<string>('');

  // Thumbnail blob URLs (strictly ephemeral & revoked cleanly)
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const previewUrlsRef = useRef<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Forms & modals
  const [certForm, setCertForm] = useState<CertificateFormState | null>(null);
  const [achForm, setAchForm] = useState<AchievementFormState | null>(null);
  const [workForm, setWorkForm] = useState<WorkshopFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // Problems solved inline editor
  const [editingProblems, setEditingProblems] = useState(false);
  const [problemsDraft, setProblemsDraft] = useState('');
  const [savingProblems, setSavingProblems] = useState(false);

  // Viewer & delete confirmation
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [viewerFullscreen, setViewerFullscreen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);

  const handleReorderCertificates = useCallback(
    async (nextItems: CertificateMeta[], previousItems: CertificateMeta[]) => {
      if (reordering) return;
      setReordering(true);
      const updated = nextItems.map((item, idx) => ({
        ...item,
        sortOrder: idx,
      }));
      setCertificates(updated);

      try {
        assertOwner();
        await reorderPrivateCertificates(updated.map((item) => item.id));
        showToast('Certificate order saved.');
      } catch (err) {
        setCertificates(previousItems);
        showToast(
          err instanceof Error && err.message ? err.message : 'Unable to save certificate order.',
        );
      } finally {
        setReordering(false);
      }
    },
    [assertOwner, reordering, showToast],
  );

  const getCertificateLabel = useCallback((item: CertificateMeta) => item.title, []);
  const {
    containerRef: certContainerRef,
    previewRef: certPreviewRef,
    activeId: activeCertId,
    overId: overCertId,
    activeLabel: activeCertLabel,
    getItemProps: getCertItemProps,
    getHandleProps: getCertHandleProps,
  } = useSortableGrid({
    items: certificates,
    enabled: isEditVerified && !saving && !deleting && !reordering && certificates.length > 1,
    getLabel: getCertificateLabel,
    onReorder: handleReorderCertificates,
  });

  const handleReorderWorkshops = useCallback(
    async (nextWorkshops: WorkshopMeta[]) => {
      if (reordering) return;
      const previousItems = workshops;
      const updated = nextWorkshops.map((item, idx) => ({
        ...item,
        sortOrder: idx,
      }));
      setWorkshops(updated);
      setReordering(true);

      try {
        assertOwner();
        await reorderPrivateWorkshops(updated.map((item) => item.id));
        showToast('Workshop order saved.');
      } catch (err) {
        setWorkshops(previousItems);
        showToast(
          err instanceof Error && err.message ? err.message : 'Unable to save workshop order.',
        );
      } finally {
        setReordering(false);
      }
    },
    [assertOwner, reordering, showToast, workshops],
  );

  const getWorkshopLabel = useCallback((item: WorkshopMeta) => item.title, []);
  const {
    containerRef: workContainerRef,
    previewRef: workPreviewRef,
    activeId: activeWorkId,
    overId: overWorkId,
    activeLabel: activeWorkLabel,
    getItemProps: getWorkItemProps,
    getHandleProps: getWorkHandleProps,
  } = useSortableGrid({
    items: workshops,
    enabled: isEditVerified && !saving && !deleting && !reordering && workshops.length > 1,
    getLabel: getWorkshopLabel,
    onReorder: handleReorderWorkshops,
  });

  const handleReorderAchievements = useCallback(
    async (nextAchievements: AchievementMeta[]) => {
      if (reordering) return;
      const previousItems = achievements;
      const updated = nextAchievements.map((item, idx) => ({
        ...item,
        sortOrder: idx,
      }));
      setAchievements(updated);
      setReordering(true);

      try {
        assertOwner();
        await reorderPrivateAchievements(updated.map((item) => item.id));
        showToast('Achievement order saved.');
      } catch (err) {
        setAchievements(previousItems);
        showToast(
          err instanceof Error && err.message ? err.message : 'Unable to save achievement order.',
        );
      } finally {
        setReordering(false);
      }
    },
    [achievements, assertOwner, reordering, showToast],
  );

  const getAchievementLabel = useCallback((item: AchievementMeta) => item.title, []);
  const {
    containerRef: achContainerRef,
    previewRef: achPreviewRef,
    activeId: activeAchId,
    overId: overAchId,
    activeLabel: activeAchLabel,
    getItemProps: getAchItemProps,
    getHandleProps: getAchHandleProps,
  } = useSortableGrid({
    items: achievements,
    enabled: isEditVerified && !saving && !deleting && !reordering && achievements.length > 1,
    getLabel: getAchievementLabel,
    onReorder: handleReorderAchievements,
  });

  const certFileInputRef = useRef<HTMLInputElement>(null);
  const achFileInputRef = useRef<HTMLInputElement>(null);
  const workFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    previewUrlsRef.current = previewUrls;
  }, [previewUrls]);

  // Revoke all preview URLs on unmount
  useEffect(() => {
    return () => {
      Object.values(previewUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // Revoke viewer objectUrl when closed or unmounted
  useEffect(() => {
    const url = viewer?.objectUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [viewer]);

  // Load all certificates, workshops, and achievements publicly
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    Promise.all([
      listPrivateCertificates(),
      listPrivateAchievements(),
      listPrivateWorkshops(),
      getKeyHighlightsConfig(),
    ])
      .then(([certRes, achRes, workRes, highlightsRes]) => {
        if (!active) return;

        Object.values(previewUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
        const createdUrls: Record<string, string> = {};
        for (const [id, blob] of Object.entries(certRes.imageBlobs)) {
          createdUrls[`certificate:${id}`] = URL.createObjectURL(blob);
        }
        for (const [id, blob] of Object.entries(achRes.imageBlobs)) {
          createdUrls[`achievement:${id}`] = URL.createObjectURL(blob);
        }
        for (const [id, blob] of Object.entries(workRes.imageBlobs)) {
          createdUrls[`workshop:${id}`] = URL.createObjectURL(blob);
        }

        setCertificates(certRes.items);
        setAchievements(achRes.items);
        setWorkshops(workRes.items);
        setProblemsSolved(highlightsRes?.problemsSolved ?? '');
        setPreviewUrls(createdUrls);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load credentials from storage.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isEditVerified]);

  // Escape handler for open modals
  useEffect(() => {
    if (!viewer && !deleteTarget && !certForm && !achForm && !workForm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteTarget && !deleting) {
        setDeleteTarget(null);
      } else if (viewer) {
        setViewer(null);
        setViewerFullscreen(false);
      } else if (!saving) {
        setCertForm(null);
        setAchForm(null);
        setWorkForm(null);
        setFormError(null);
        setUploadProgress(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewer, deleteTarget, deleting, certForm, achForm, workForm, saving]);

  const setOrRevokePreview = useCallback(
    (key: string, imageBlob?: Blob, shouldReplace = false) => {
      setPreviewUrls((prev) => {
        const next = { ...prev };
        if (shouldReplace || !imageBlob) {
          if (next[key]) {
            URL.revokeObjectURL(next[key]);
            delete next[key];
          }
        }
        if (imageBlob && (shouldReplace || !next[key])) {
          next[key] = URL.createObjectURL(imageBlob);
        }
        return next;
      });
    },
    [],
  );

  // ---------- Generic View & Download ----------

  const closeViewer = useCallback(() => {
    setViewer(null);
    setViewerFullscreen(false);
  }, []);

  const handleViewDocument = useCallback(
    async (kind: RecordKind, id: string, title: string, subtitle: string) => {
      const busyKey = `${kind}:${id}`;
      setActionBusyKey(busyKey);
      try {
        const record =
          kind === 'certificate'
            ? await getPrivateCertificateRecord(id)
            : kind === 'achievement'
              ? await getPrivateAchievementRecord(id)
              : await getPrivateWorkshopRecord(id);

        if (!record || !record.fileName || !record.mimeType) {
          showToast('Document file could not be found.');
          return;
        }

        setViewerFullscreen(false);

        if (!record.blob || record.blob.size === 0) {
          setViewer({
            kind,
            id,
            title,
            subtitle,
            fileName: record.fileName,
            mimeType: record.mimeType,
            sizeBytes: record.sizeBytes ?? 0,
            errorMessage:
              'This stored document appears empty or unavailable. Use Edit to upload a replacement file.',
          });
          return;
        }

        if (record.mimeType === 'application/pdf') {
          setViewer({
            kind,
            id,
            title,
            subtitle,
            fileName: record.fileName,
            mimeType: record.mimeType,
            sizeBytes: record.sizeBytes ?? record.blob.size,
            blob: record.blob,
          });
          return;
        }

        const objectUrl = URL.createObjectURL(record.blob);
        setViewer({
          kind,
          id,
          title,
          subtitle,
          fileName: record.fileName,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes ?? record.blob.size,
          objectUrl,
        });
      } catch {
        showToast('Unable to open document preview.');
      } finally {
        setActionBusyKey(null);
      }
    },
    [showToast],
  );

  const handleDownloadDocument = useCallback(
    async (kind: RecordKind, id: string) => {
      const busyKey = `${kind}:${id}`;
      setActionBusyKey(busyKey);
      try {
        const record =
          kind === 'certificate'
            ? await getPrivateCertificateRecord(id)
            : kind === 'achievement'
              ? await getPrivateAchievementRecord(id)
              : await getPrivateWorkshopRecord(id);

        if (!record || !record.blob || !record.fileName) {
          showToast('Document file could not be found.');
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
        showToast(`Downloading ${record.fileName}`);
      } catch {
        showToast('Unable to download document.');
      } finally {
        setActionBusyKey(null);
      }
    },
    [showToast],
  );

  // ---------- 1. Certificate Handlers ----------

  const openAddCertificate = () => {
    setFormError(null);
    setUploadProgress(null);
    setCertForm({
      title: '',
      organization: '',
      issueDate: '',
      skillsText: '',
      credentialId: '',
      credentialUrl: '',
      isPublic: true,
      selectedFile: null,
    });
  };

  const openEditCertificate = (item: CertificateMeta) => {
    setFormError(null);
    setUploadProgress(null);
    setCertForm({
      id: item.id,
      title: item.title,
      organization: item.organization,
      issueDate: item.issueDate,
      skillsText: item.skills.join(', '),
      credentialId: item.credentialId,
      credentialUrl: item.credentialUrl,
      isPublic: true,
      existingFileName: item.fileName,
      existingMimeType: item.mimeType,
      existingSizeBytes: item.sizeBytes,
      selectedFile: null,
    });
  };

  const handleCertFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file || !certForm) return;
    const check = validateCertificateFile(file);
    if (!check.valid) {
      setFormError(check.error);
      return;
    }
    setFormError(null);
    setCertForm({ ...certForm, selectedFile: file });
  };

  const handleSaveCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certForm) return;

    if (!certForm.title.trim()) {
      setFormError('Please enter the Certificate Name.');
      return;
    }
    if (!certForm.organization.trim()) {
      setFormError('Please enter the Issuing Organization.');
      return;
    }
    if (!certForm.issueDate.trim()) {
      setFormError('Please enter the Issue Date.');
      return;
    }
    if (!isValidHttpUrl(certForm.credentialUrl)) {
      setFormError('Credential URL must start with https:// or http://.');
      return;
    }
    if (!certForm.id && !certForm.selectedFile) {
      setFormError('Please upload a certificate file (PDF, JPG, or PNG).');
      return;
    }

    setSaving(true);
    setFormError(null);
    setUploadProgress(certForm.selectedFile ? 10 : null);

    try {
      assertOwner();
      const isEditing = Boolean(certForm.id);
      const replaced = Boolean(certForm.selectedFile);

      const { meta, imageBlob } = await savePrivateCertificate(
        {
          id: certForm.id,
          title: certForm.title,
          organization: certForm.organization,
          issueDate: certForm.issueDate,
          skills: parseSkillsList(certForm.skillsText),
          credentialId: certForm.credentialId,
          credentialUrl: certForm.credentialUrl,
          isPublic: true,
          file: certForm.selectedFile,
        },
        (pct) => setUploadProgress(pct),
      );

      setCertificates((prev) =>
        prev.some((c) => c.id === meta.id)
          ? prev.map((c) =>
              c.id === meta.id ? { ...meta, sortOrder: meta.sortOrder ?? c.sortOrder } : c,
            )
          : [meta, ...prev],
      );
      setOrRevokePreview(`certificate:${meta.id}`, imageBlob, replaced);

      setCertForm(null);
      setUploadProgress(null);
      showToast(
        isEditing && replaced
          ? 'Certificate updated and file replaced.'
          : isEditing
            ? 'Certificate details updated.'
            : 'Certificate added successfully.',
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save certificate.');
      setUploadProgress(null);
    } finally {
      setSaving(false);
    }
  };

  // ---------- 2. Achievement Handlers ----------

  const openAddAchievement = () => {
    setFormError(null);
    setUploadProgress(null);
    setAchForm({
      title: '',
      organization: '',
      date: '',
      description: '',
      result: '',
      isPublic: true,
      selectedFile: null,
      removeFile: false,
    });
  };

  const openEditAchievement = (item: AchievementMeta) => {
    setFormError(null);
    setUploadProgress(null);
    setAchForm({
      id: item.id,
      title: item.title,
      organization: item.organization,
      date: item.date,
      description: item.description,
      result: item.result,
      isPublic: true,
      existingFileName: item.fileName,
      existingMimeType: item.mimeType,
      existingSizeBytes: item.sizeBytes,
      selectedFile: null,
      removeFile: false,
    });
  };

  const handleAchFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file || !achForm) return;
    const check = validateCertificateFile(file);
    if (!check.valid) {
      setFormError(check.error);
      return;
    }
    setFormError(null);
    setAchForm({ ...achForm, selectedFile: file, removeFile: false });
  };

  const handleSaveAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!achForm) return;

    if (!achForm.title.trim()) {
      setFormError('Please enter the achievement title.');
      return;
    }
    if (!achForm.organization.trim()) {
      setFormError('Please enter the organization or platform.');
      return;
    }
    if (!achForm.date.trim()) {
      setFormError('Please enter the achievement date.');
      return;
    }

    setSaving(true);
    setFormError(null);
    setUploadProgress(achForm.selectedFile ? 10 : null);

    try {
      assertOwner();
      const isEditing = Boolean(achForm.id);
      const shouldReplacePreview = Boolean(achForm.selectedFile || achForm.removeFile);

      const { meta, imageBlob } = await savePrivateAchievement(
        {
          id: achForm.id,
          title: achForm.title,
          organization: achForm.organization,
          date: achForm.date,
          description: achForm.description,
          result: achForm.result,
          isPublic: true,
          file: achForm.selectedFile,
          removeFile: achForm.removeFile,
        },
        (pct) => setUploadProgress(pct),
      );

      setAchievements((prev) =>
        prev.some((a) => a.id === meta.id)
          ? prev.map((a) =>
              a.id === meta.id ? { ...meta, sortOrder: meta.sortOrder ?? a.sortOrder } : a,
            )
          : [meta, ...prev],
      );
      setOrRevokePreview(`achievement:${meta.id}`, imageBlob, shouldReplacePreview);

      setAchForm(null);
      setUploadProgress(null);
      showToast(isEditing ? 'Achievement updated.' : 'Achievement saved.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save achievement.');
      setUploadProgress(null);
    } finally {
      setSaving(false);
    }
  };

  // ---------- 3. Workshops & Trainings Handlers ----------

  const openAddWorkshop = () => {
    setFormError(null);
    setUploadProgress(null);
    setWorkForm({
      title: '',
      organization: '',
      entryType: 'Workshop',
      durationOrDate: '',
      skillsText: '',
      description: '',
      isPublic: true,
      selectedFile: null,
      removeFile: false,
    });
  };

  const openEditWorkshop = (item: WorkshopMeta) => {
    setFormError(null);
    setUploadProgress(null);
    setWorkForm({
      id: item.id,
      title: item.title,
      organization: item.organization,
      entryType: item.entryType,
      durationOrDate: item.durationOrDate,
      skillsText: item.skills.join(', '),
      description: item.description,
      isPublic: true,
      existingFileName: item.fileName,
      existingMimeType: item.mimeType,
      existingSizeBytes: item.sizeBytes,
      selectedFile: null,
      removeFile: false,
    });
  };

  const handleWorkFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file || !workForm) return;
    const check = validateCertificateFile(file);
    if (!check.valid) {
      setFormError(check.error);
      return;
    }
    setFormError(null);
    setWorkForm({ ...workForm, selectedFile: file, removeFile: false });
  };

  const handleSaveWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workForm) return;

    if (!workForm.title.trim()) {
      setFormError('Please enter the program, workshop, or internship title.');
      return;
    }
    if (!workForm.organization.trim()) {
      setFormError('Please enter the organization name.');
      return;
    }
    if (!workForm.durationOrDate.trim()) {
      setFormError('Please enter the duration or date.');
      return;
    }

    setSaving(true);
    setFormError(null);
    setUploadProgress(workForm.selectedFile ? 10 : null);

    try {
      assertOwner();
      const isEditing = Boolean(workForm.id);
      const shouldReplacePreview = Boolean(workForm.selectedFile || workForm.removeFile);

      const { meta, imageBlob } = await savePrivateWorkshop(
        {
          id: workForm.id,
          title: workForm.title,
          organization: workForm.organization,
          entryType: workForm.entryType,
          durationOrDate: workForm.durationOrDate,
          skills: parseSkillsList(workForm.skillsText),
          description: workForm.description,
          isPublic: true,
          file: workForm.selectedFile,
          removeFile: workForm.removeFile,
        },
        (pct) => setUploadProgress(pct),
      );

      setWorkshops((prev) =>
        prev.some((w) => w.id === meta.id)
          ? prev.map((w) =>
              w.id === meta.id ? { ...meta, sortOrder: meta.sortOrder ?? w.sortOrder } : w,
            )
          : [meta, ...prev],
      );
      setOrRevokePreview(`workshop:${meta.id}`, imageBlob, shouldReplacePreview);

      setWorkForm(null);
      setUploadProgress(null);
      showToast(isEditing ? `${meta.entryType} updated.` : `${meta.entryType} saved.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save entry.');
      setUploadProgress(null);
    } finally {
      setSaving(false);
    }
  };

  // ---------- 4. Delete Confirmation ----------

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      assertOwner();
      if (deleteTarget.kind === 'certificate') {
        await deletePrivateCertificate(deleteTarget.id);
        setCertificates((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      } else if (deleteTarget.kind === 'achievement') {
        await deletePrivateAchievement(deleteTarget.id);
        setAchievements((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      } else {
        await deletePrivateWorkshop(deleteTarget.id);
        setWorkshops((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      }

      setOrRevokePreview(`${deleteTarget.kind}:${deleteTarget.id}`, undefined, true);
      if (viewer && viewer.kind === deleteTarget.kind && viewer.id === deleteTarget.id) {
        closeViewer();
      }
      showToast(`Deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch {
      showToast('Unable to delete entry.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }, [assertOwner, closeViewer, deleteTarget, setOrRevokePreview, showToast, viewer]);

  // ---------- 5. Key Highlights (Problems Solved) ----------

  const handleSaveProblemsSolved = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProblems(true);
    try {
      assertOwner();
      const saved = await saveProblemsSolvedCount(problemsDraft);
      setProblemsSolved(saved.problemsSolved);
      setEditingProblems(false);
      showToast(
        saved.problemsSolved
          ? 'Problems Solved count updated.'
          : 'Problems Solved reset to Not updated.',
      );
    } catch {
      showToast('Unable to save Problems Solved count.');
    } finally {
      setSavingProblems(false);
    }
  };

  return (
    <div className="space-y-16 sm:space-y-20 pt-8 sm:pt-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 border-b border-[#E3DACD] pb-6">
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#8F6D36]">
            <Award className="w-4 h-4 text-[#B89352]" />
            <span>Verified Credentials &amp; Milestones</span>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2C1E16] text-balance">
            Certifications &amp; <span className="font-editorial text-[#8F6D36]">Achievements</span>
          </h1>

          <p className="text-sm sm:text-base text-[#726155] max-w-2xl leading-relaxed">
            My certifications, technical achievements, workshops, and continuous learning journey.
          </p>
        </div>

        <p className="inline-flex items-center gap-1.5 text-[11px] text-[#8A786B] shrink-0">
          <Lock className="w-3.5 h-3.5 text-[#8F6D36]" />
          Public credentials · Add &amp; Edit require Owner Verification
        </p>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[#DFC0B9] bg-[#FAF1EE] p-5 text-sm text-[#8E3B2E]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {/* ================================================================= */}
      {/* 1. My Certificates                                                */}
      {/* ================================================================= */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E3DACD] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Award className="w-5 h-5 text-[#B89352]" />
              <h2 className="font-display text-2xl font-bold text-[#2C1E16]">My Certificates</h2>
            </div>
            <p className="text-xs text-[#726155]">
              Course completions and technical credentials publicly available as PDF, JPG, or PNG.
            </p>
          </div>

          <button
            type="button"
            onClick={() => requestOwnerAction(openAddCertificate)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Certificate
          </button>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-10 text-center">
            <p className="text-sm text-[#726155]">Loading certificates...</p>
          </div>
        ) : certificates.length === 0 ? (
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-10 sm:p-12 text-center space-y-4 shadow-[0_4px_18px_rgba(44,30,22,0.025)]">
            <div className="mx-auto w-11 h-11 rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] flex items-center justify-center">
              <Award className="w-5 h-5 text-[#8F6D36]" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                No certificates uploaded yet
              </h3>
              <p className="text-xs text-[#726155] leading-relaxed">
                Upload PDF, JPG, or PNG certificates to build your verified certificate gallery.
              </p>
            </div>
            <button
              type="button"
              onClick={() => requestOwnerAction(openAddCertificate)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Certificate
            </button>
          </div>
        ) : (
          <div
            ref={certContainerRef}
            data-sortable-container=""
            className="grid md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {certificates.map((item, idx) => {
              const isBusy = actionBusyKey === `certificate:${item.id}`;
              const imagePreview = previewUrls[`certificate:${item.id}`];
              const isPdf = item.mimeType === 'application/pdf';
              const isDragging = activeCertId === item.id;
              const isDropTarget = overCertId === item.id;
              const canShowHandle = certificates.length > 1;
              const handleProps = getCertHandleProps(item, idx);

              return (
                <motion.article
                  key={item.id}
                  layout="position"
                  transition={{ layout: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
                  {...getCertItemProps(item.id)}
                  className={`relative rounded-2xl border overflow-hidden flex flex-col justify-between transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
                    isDragging
                      ? 'border-dashed border-[#B89352] bg-[#FFFDF9] opacity-45 scale-[0.99] shadow-none'
                      : isDropTarget
                        ? 'border-[#B89352] bg-[#FBF8F3] ring-2 ring-[#B89352]/45 shadow-[0_12px_30px_rgba(44,30,22,0.12)]'
                        : 'border-[#E3DACD] bg-[#FFFDF9] shadow-[0_4px_18px_rgba(44,30,22,0.03)] hover:shadow-[0_10px_28px_rgba(44,30,22,0.06)]'
                  }`}
                >
                  {isDropTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-10 rounded-full bg-[#B89352] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#FFFDF9] shadow-xs"
                    >
                      Move here
                    </span>
                  )}
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleViewDocument(
                          'certificate',
                          item.id,
                          item.title,
                          `${item.organization}${item.issueDate ? ` · ${item.issueDate}` : ''}`,
                        )
                      }
                      aria-label={`Preview ${item.title}`}
                      className="w-full aspect-[16/10] bg-[#F3EDE2] border-b border-[#E3DACD] overflow-hidden flex items-center justify-center group focus-visible:outline-2 focus-visible:outline-[#8F6D36]"
                    >
                      {!isPdf && imagePreview ? (
                        <img
                          src={imagePreview}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      ) : (
                        <div className="w-full h-full p-5 flex flex-col items-center justify-center text-center gap-2 bg-gradient-to-br from-[#FBF8F3] to-[#EDE4D5]">
                          <div className="w-11 h-11 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] flex items-center justify-center">
                            <FileText className="w-5 h-5 text-[#8F6D36]" />
                          </div>
                          <div className="space-y-0.5 max-w-full px-2">
                            <p className="text-xs font-medium text-[#2C1E16] truncate">
                              {item.fileName}
                            </p>
                            <p className="text-[11px] text-[#726155] font-mono tabular-nums">
                              {getCertTypeLabel(item.mimeType)} Preview ·{' '}
                              {formatCertFileSize(item.sizeBytes)}
                            </p>
                          </div>
                        </div>
                      )}
                    </button>

                    <div className="p-6 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs text-[#726155]">
                            <span>{item.organization}</span>
                            {item.issueDate && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono tabular-nums text-[#8F6D36]">
                                  {item.issueDate}
                                </span>
                              </>
                            )}
                          </p>
                          <h3 className="font-display text-lg font-semibold text-[#2C1E16] leading-snug">
                            {item.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {canShowHandle && (
                            <button
                              type="button"
                              disabled={reordering || isBusy}
                              {...handleProps}
                              onClick={
                                !isEditVerified
                                  ? () =>
                                      requestOwnerAction(() =>
                                        showToast(
                                          'Owner verified. Drag any certificate handle to reorder.',
                                        ),
                                      )
                                  : undefined
                              }
                              aria-label={`Reorder ${item.title}`}
                              title={
                                isEditVerified
                                  ? 'Drag to reorder (or use arrow keys)'
                                  : 'Verify owner access to reorder'
                              }
                              className={`p-1.5 rounded-lg text-[#726155] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors touch-none select-none disabled:opacity-40 ${
                                isEditVerified ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                              }`}
                            >
                              <GripVertical className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => requestOwnerAction(() => openEditCertificate(item))}
                            aria-label={`Edit ${item.title}`}
                            title="Edit details or replace file"
                            className="p-1.5 rounded-lg text-[#726155] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {item.skills.length > 0 && (
                        <p className="text-xs text-[#726155] leading-relaxed">
                          <span className="font-medium text-[#2C1E16]">Skills: </span>
                          {item.skills.join(' · ')}
                        </p>
                      )}

                      {(item.credentialId || item.credentialUrl) && (
                        <div className="space-y-1 text-xs text-[#726155]">
                          {item.credentialId && (
                            <p className="font-mono tabular-nums break-all">
                              <span className="font-sans text-[#8A786B]">Credential ID: </span>
                              {item.credentialId}
                            </p>
                          )}
                          {item.credentialUrl && isValidHttpUrl(item.credentialUrl) && (
                            <a
                              href={item.credentialUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#8F6D36] hover:text-[#2C1E16] underline underline-offset-4 transition-colors"
                            >
                              Verify Credential
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-3 border-t border-[#E3DACD] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleViewDocument(
                          'certificate',
                          item.id,
                          item.title,
                          `${item.organization}${item.issueDate ? ` · ${item.issueDate}` : ''}`,
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Certificate
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDownloadDocument('certificate', item.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        requestOwnerAction(() =>
                          setDeleteTarget({
                            kind: 'certificate',
                            id: item.id,
                            title: item.title,
                            fileName: item.fileName,
                          }),
                        )
                      }
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#E3DACD] bg-[#FFFDF9] text-[#8E3B2E] hover:border-[#8E3B2E] hover:bg-[#FAF1EE] disabled:opacity-50 transition-colors whitespace-nowrap ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
        <SortableDragPreview label={activeCertLabel} previewRef={certPreviewRef} />
      </motion.section>

      {/* ================================================================= */}
      {/* 2. Workshops & Trainings                                          */}
      {/* ================================================================= */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6 border-t border-[#E3DACD] pt-12"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E3DACD] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-5 h-5 text-[#B89352]" />
              <h2 className="font-display text-2xl font-bold text-[#2C1E16]">
                Workshops &amp; Trainings
              </h2>
            </div>
            <p className="text-xs text-[#726155]">
              Hands-on workshops, structured training programs, and verified internships.
            </p>
          </div>

          <button
            type="button"
            onClick={() => requestOwnerAction(openAddWorkshop)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#8F6D36]" />
            Add Entry
          </button>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-10 text-center">
            <p className="text-sm text-[#726155]">Loading workshops and trainings...</p>
          </div>
        ) : workshops.length === 0 ? (
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-10 text-center space-y-3 shadow-[0_4px_18px_rgba(44,30,22,0.025)]">
            <div className="mx-auto w-11 h-11 rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-[#8F6D36]" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                No workshops or trainings added yet
              </h3>
              <p className="text-xs text-[#726155]">
                Record attended workshops, training programs, or internships along with skills
                learned and supporting documents.
              </p>
            </div>
            <button
              type="button"
              onClick={() => requestOwnerAction(openAddWorkshop)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Entry
            </button>
          </div>
        ) : (
          <div
            ref={workContainerRef}
            data-sortable-container=""
            className="grid md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {workshops.map((item, idx) => {
              const isBusy = actionBusyKey === `workshop:${item.id}`;
              const imagePreview = previewUrls[`workshop:${item.id}`];
              const isPdf = item.mimeType === 'application/pdf';
              const isDragging = activeWorkId === item.id;
              const isDropTarget = overWorkId === item.id;
              const canShowHandle = workshops.length > 1;
              const handleProps = getWorkHandleProps(item, idx);

              return (
                <motion.article
                  key={item.id}
                  layout="position"
                  transition={{ layout: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
                  {...getWorkItemProps(item.id)}
                  className={`relative rounded-2xl border overflow-hidden flex flex-col justify-between transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
                    isDragging
                      ? 'border-dashed border-[#B89352] bg-[#FFFDF9] opacity-45 scale-[0.99] shadow-none'
                      : isDropTarget
                        ? 'border-[#B89352] bg-[#FBF8F3] ring-2 ring-[#B89352]/45 shadow-[0_12px_30px_rgba(44,30,22,0.12)]'
                        : 'border-[#E3DACD] bg-[#FFFDF9] shadow-[0_4px_18px_rgba(44,30,22,0.03)] hover:shadow-[0_10px_28px_rgba(44,30,22,0.06)]'
                  }`}
                >
                  {isDropTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-10 rounded-full bg-[#B89352] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#FFFDF9] shadow-xs"
                    >
                      Move here
                    </span>
                  )}
                  <div>
                    {item.hasFile && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleViewDocument(
                            'workshop',
                            item.id,
                            item.title,
                            `${item.entryType} · ${item.organization} · ${item.durationOrDate}`,
                          )
                        }
                        aria-label={`View document for ${item.title}`}
                        className="w-full aspect-[16/10] bg-[#F3EDE2] border-b border-[#E3DACD] overflow-hidden flex items-center justify-center group"
                      >
                        {!isPdf && imagePreview ? (
                          <img
                            src={imagePreview}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        ) : (
                          <div className="w-full h-full p-5 flex flex-col items-center justify-center text-center gap-2 bg-gradient-to-br from-[#FBF8F3] to-[#EDE4D5]">
                            <div className="w-10 h-10 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] flex items-center justify-center">
                              <FileText className="w-5 h-5 text-[#8F6D36]" />
                            </div>
                            <p className="text-xs font-medium text-[#2C1E16] truncate max-w-full px-2">
                              {item.fileName}
                            </p>
                          </div>
                        )}
                      </button>
                    )}

                    <div className="p-6 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs text-[#726155]">
                            <span className="font-medium text-[#8F6D36]">{item.entryType}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">{item.durationOrDate}</span>
                          </p>
                          <h3 className="font-display text-lg font-semibold text-[#2C1E16] leading-snug">
                            {item.title}
                          </h3>
                          <p className="text-xs font-medium text-[#726155]">{item.organization}</p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {canShowHandle && (
                            <button
                              type="button"
                              disabled={reordering || isBusy}
                              {...handleProps}
                              onClick={
                                !isEditVerified
                                  ? () =>
                                      requestOwnerAction(() =>
                                        showToast(
                                          'Owner verified. Drag any workshop handle to reorder.',
                                        ),
                                      )
                                  : undefined
                              }
                              aria-label={`Reorder ${item.title}`}
                              title={
                                isEditVerified
                                  ? 'Drag to reorder (or use arrow keys)'
                                  : 'Verify owner access to reorder'
                              }
                              className={`p-1.5 rounded-lg text-[#726155] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors touch-none select-none disabled:opacity-40 ${
                                isEditVerified ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                              }`}
                            >
                              <GripVertical className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => requestOwnerAction(() => openEditWorkshop(item))}
                            aria-label={`Edit ${item.title}`}
                            className="p-1.5 rounded-lg text-[#726155] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {item.description && (
                        <p className="text-xs text-[#726155] leading-relaxed">{item.description}</p>
                      )}

                      {item.skills.length > 0 && (
                        <p className="text-xs text-[#726155] leading-relaxed">
                          <span className="font-medium text-[#2C1E16]">Skills learned: </span>
                          {item.skills.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-3 border-t border-[#E3DACD] flex flex-wrap items-center gap-2">
                    {item.hasFile && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleViewDocument(
                              'workshop',
                              item.id,
                              item.title,
                              `${item.entryType} · ${item.organization} · ${item.durationOrDate}`,
                            )
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Document
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDownloadDocument('workshop', item.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        requestOwnerAction(() =>
                          setDeleteTarget({
                            kind: 'workshop',
                            id: item.id,
                            title: item.title,
                            fileName: item.fileName,
                          }),
                        )
                      }
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#E3DACD] bg-[#FFFDF9] text-[#8E3B2E] hover:border-[#8E3B2E] hover:bg-[#FAF1EE] disabled:opacity-50 transition-colors whitespace-nowrap ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
        <SortableDragPreview label={activeWorkLabel} previewRef={workPreviewRef} />
      </motion.section>

      {/* ================================================================= */}
      {/* 3. Achievements                                                   */}
      {/* ================================================================= */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6 border-t border-[#E3DACD] pt-12"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E3DACD] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-[#B89352]" />
              <h2 className="font-display text-2xl font-bold text-[#2C1E16]">Achievements</h2>
            </div>
            <p className="text-xs text-[#726155]">
              Coding milestones, LeetCode / HackerRank / SkillRack recognitions, hackathons, and
              competition results.
            </p>
          </div>

          <button
            type="button"
            onClick={() => requestOwnerAction(openAddAchievement)}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] transition-colors self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#8F6D36]" />
            Add Achievement
          </button>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-10 text-center">
            <p className="text-sm text-[#726155]">Loading achievements...</p>
          </div>
        ) : achievements.length === 0 ? (
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-10 text-center space-y-3 shadow-[0_4px_18px_rgba(44,30,22,0.025)]">
            <div className="mx-auto w-11 h-11 rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] flex items-center justify-center">
              <Trophy className="w-5 h-5 text-[#8F6D36]" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                No achievements added yet
              </h3>
              <p className="text-xs text-[#726155]">
                Add verified coding platform milestones, hackathon placements, or competition
                results.
              </p>
            </div>
            <button
              type="button"
              onClick={() => requestOwnerAction(openAddAchievement)}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#2C1E16] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Achievement
            </button>
          </div>
        ) : (
          <div
            ref={achContainerRef}
            data-sortable-container=""
            className="grid md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {achievements.map((item, idx) => {
              const isBusy = actionBusyKey === `achievement:${item.id}`;
              const imagePreview = previewUrls[`achievement:${item.id}`];
              const isPdf = item.mimeType === 'application/pdf';
              const isDragging = activeAchId === item.id;
              const isDropTarget = overAchId === item.id;
              const canShowHandle = achievements.length > 1;
              const handleProps = getAchHandleProps(item, idx);

              return (
                <motion.article
                  key={item.id}
                  layout="position"
                  transition={{ layout: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
                  {...getAchItemProps(item.id)}
                  className={`relative rounded-2xl border overflow-hidden flex flex-col justify-between transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
                    isDragging
                      ? 'border-dashed border-[#B89352] bg-[#FFFDF9] opacity-45 scale-[0.99] shadow-none'
                      : isDropTarget
                        ? 'border-[#B89352] bg-[#FBF8F3] ring-2 ring-[#B89352]/45 shadow-[0_12px_30px_rgba(44,30,22,0.12)]'
                        : 'border-[#E3DACD] bg-[#FFFDF9] shadow-[0_4px_18px_rgba(44,30,22,0.03)] hover:shadow-[0_10px_28px_rgba(44,30,22,0.06)]'
                  }`}
                >
                  {isDropTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-10 rounded-full bg-[#B89352] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#FFFDF9] shadow-xs"
                    >
                      Move here
                    </span>
                  )}
                  <div>
                    {item.hasFile && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleViewDocument(
                            'achievement',
                            item.id,
                            item.title,
                            `${item.organization}${item.date ? ` · ${item.date}` : ''}`,
                          )
                        }
                        aria-label={`View proof for ${item.title}`}
                        className="w-full aspect-[16/10] bg-[#F3EDE2] border-b border-[#E3DACD] overflow-hidden flex items-center justify-center group"
                      >
                        {!isPdf && imagePreview ? (
                          <img
                            src={imagePreview}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        ) : (
                          <div className="w-full h-full p-5 flex flex-col items-center justify-center text-center gap-2 bg-gradient-to-br from-[#FBF8F3] to-[#EDE4D5]">
                            <div className="w-10 h-10 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] flex items-center justify-center">
                              <FileText className="w-5 h-5 text-[#8F6D36]" />
                            </div>
                            <p className="text-xs font-medium text-[#2C1E16] truncate max-w-full px-2">
                              {item.fileName}
                            </p>
                          </div>
                        )}
                      </button>
                    )}

                    <div className="p-6 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs text-[#726155]">
                            <span>{item.organization}</span>
                            {item.date && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono tabular-nums text-[#8F6D36]">
                                  {item.date}
                                </span>
                              </>
                            )}
                          </p>
                          <h3 className="font-display text-lg font-semibold text-[#2C1E16] leading-snug">
                            {item.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {canShowHandle && (
                            <button
                              type="button"
                              disabled={reordering || isBusy}
                              {...handleProps}
                              onClick={
                                !isEditVerified
                                  ? () =>
                                      requestOwnerAction(() =>
                                        showToast(
                                          'Owner verified. Drag any achievement handle to reorder.',
                                        ),
                                      )
                                  : undefined
                              }
                              aria-label={`Reorder ${item.title}`}
                              title={
                                isEditVerified
                                  ? 'Drag to reorder (or use arrow keys)'
                                  : 'Verify owner access to reorder'
                              }
                              className={`p-1.5 rounded-lg text-[#726155] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors touch-none select-none disabled:opacity-40 ${
                                isEditVerified ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                              }`}
                            >
                              <GripVertical className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => requestOwnerAction(() => openEditAchievement(item))}
                            aria-label={`Edit ${item.title}`}
                            className="p-1.5 rounded-lg text-[#726155] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {item.result && (
                        <p className="text-xs font-mono tabular-nums font-medium text-[#8F6D36]">
                          Result: {item.result}
                        </p>
                      )}

                      {item.description && (
                        <p className="text-xs text-[#726155] leading-relaxed">{item.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-3 border-t border-[#E3DACD] flex flex-wrap items-center gap-2">
                    {item.hasFile && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleViewDocument(
                              'achievement',
                              item.id,
                              item.title,
                              `${item.organization}${item.date ? ` · ${item.date}` : ''}`,
                            )
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Proof
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDownloadDocument('achievement', item.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        requestOwnerAction(() =>
                          setDeleteTarget({
                            kind: 'achievement',
                            id: item.id,
                            title: item.title,
                            fileName: item.fileName,
                          }),
                        )
                      }
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-full border border-[#E3DACD] bg-[#FFFDF9] text-[#8E3B2E] hover:border-[#8E3B2E] hover:bg-[#FAF1EE] disabled:opacity-50 transition-colors whitespace-nowrap ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
        <SortableDragPreview label={activeAchLabel} previewRef={achPreviewRef} />
      </motion.section>

      {/* ================================================================= */}
      {/* 4. Key Highlights                                                 */}
      {/* ================================================================= */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-6 border-t border-[#E3DACD] pt-12"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-[#B89352]" />
            <h2 className="font-display text-2xl font-bold text-[#2C1E16]">Key Highlights</h2>
          </div>
          <p className="text-xs text-[#726155]">
            Live summary counts derived from your saved records above.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-2 shadow-[0_4px_16px_rgba(44,30,22,0.025)]">
            <p className="text-xs text-[#8A786B]">Total Certificates</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#2C1E16]">
              {certificates.length}
            </p>
            <p className="text-[11px] text-[#726155]">Calculated from My Certificates</p>
          </div>

          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-2 shadow-[0_4px_16px_rgba(44,30,22,0.025)]">
            <p className="text-xs text-[#8A786B]">Total Achievements</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#2C1E16]">
              {achievements.length}
            </p>
            <p className="text-[11px] text-[#726155]">Calculated from Achievements</p>
          </div>

          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-2 shadow-[0_4px_16px_rgba(44,30,22,0.025)]">
            <p className="text-xs text-[#8A786B]">Workshops &amp; Trainings</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#2C1E16]">
              {workshops.length}
            </p>
            <p className="text-[11px] text-[#726155]">Calculated from Workshops &amp; Trainings</p>
          </div>

          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-2 shadow-[0_4px_16px_rgba(44,30,22,0.025)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[#8A786B]">Problems Solved</p>
              {!(isEditVerified && editingProblems) && (
                <button
                  type="button"
                  onClick={() =>
                    requestOwnerAction(() => {
                      setProblemsDraft(problemsSolved);
                      setEditingProblems(true);
                    })
                  }
                  aria-label="Edit Problems Solved count"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8F6D36] hover:text-[#2C1E16] transition-colors"
                >
                  <Edit3 className="w-3 h-3" />
                  Edit
                </button>
              )}
            </div>

            {isEditVerified && editingProblems ? (
              <form onSubmit={(e) => void handleSaveProblemsSolved(e)} className="space-y-2 pt-1">
                <input
                  type="text"
                  value={problemsDraft}
                  onChange={(e) => setProblemsDraft(e.target.value)}
                  placeholder="e.g., 145 (or blank)"
                  aria-label="Problems Solved count"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-1.5 text-sm font-mono text-[#2C1E16]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingProblems}
                    className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
                  >
                    <Check className="w-3 h-3" />
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={savingProblems}
                    onClick={() => setEditingProblems(false)}
                    className="px-3 py-1 text-[11px] font-medium rounded-full border border-[#D6CABB] text-[#726155] hover:text-[#2C1E16]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p
                  className={
                    problemsSolved
                      ? 'font-mono tabular-nums text-3xl font-bold text-[#8F6D36]'
                      : 'text-lg font-semibold text-[#726155] pt-1'
                  }
                >
                  {problemsSolved || 'Not updated'}
                </p>
                <p className="text-[11px] text-[#726155]">Manually verified count</p>
              </>
            )}
          </div>
        </div>
      </motion.section>

      {/* ================================================================= */}
      {/* Modal 1: Add / Edit Certificate                                   */}
      {/* ================================================================= */}
      <AnimatePresence>
        {isEditVerified && certForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-modal="true"
            aria-label={certForm.id ? 'Edit Certificate' : 'Add Certificate'}
            onClick={() => {
              if (!saving) {
                setCertForm(null);
                setFormError(null);
                setUploadProgress(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSaveCertificate(e)}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.18)]"
            >
              <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
                <h2 className="font-display text-lg font-semibold text-[#2C1E16]">
                  {certForm.id ? 'Edit Certificate' : 'Add Certificate'}
                </h2>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setCertForm(null);
                    setFormError(null);
                    setUploadProgress(null);
                  }}
                  aria-label="Close certificate form"
                  className="p-1.5 text-[#726155] hover:text-[#2C1E16]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] px-3.5 py-2.5 text-xs text-[#8E3B2E]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="cert-name">
                  Certificate Name
                </label>
                <input
                  id="cert-name"
                  type="text"
                  required
                  value={certForm.title}
                  onChange={(e) => setCertForm({ ...certForm, title: e.target.value })}
                  placeholder="e.g., Python Programming Specialization"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]" htmlFor="cert-org">
                    Issuing Organization
                  </label>
                  <input
                    id="cert-org"
                    type="text"
                    required
                    value={certForm.organization}
                    onChange={(e) => setCertForm({ ...certForm, organization: e.target.value })}
                    placeholder="e.g., Coursera / NPTEL"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]" htmlFor="cert-date">
                    Issue Date
                  </label>
                  <input
                    id="cert-date"
                    type="text"
                    required
                    value={certForm.issueDate}
                    onChange={(e) => setCertForm({ ...certForm, issueDate: e.target.value })}
                    placeholder="e.g., Aug 2026"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="cert-skills">
                  Skills Covered (Optional)
                </label>
                <input
                  id="cert-skills"
                  type="text"
                  value={certForm.skillsText}
                  onChange={(e) => setCertForm({ ...certForm, skillsText: e.target.value })}
                  placeholder="Comma-separated, e.g., Python, Data Analysis"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]" htmlFor="cert-cred-id">
                    Credential ID (Optional)
                  </label>
                  <input
                    id="cert-cred-id"
                    type="text"
                    value={certForm.credentialId}
                    onChange={(e) => setCertForm({ ...certForm, credentialId: e.target.value })}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16] font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]" htmlFor="cert-cred-url">
                    Credential URL (Optional)
                  </label>
                  <input
                    id="cert-cred-url"
                    type="url"
                    value={certForm.credentialUrl}
                    onChange={(e) => setCertForm({ ...certForm, credentialUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-[#E3DACD] bg-[#F3EDE2]/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#2C1E16]">
                    Certificate File (PDF, JPG, PNG)
                  </p>
                  <span className="text-[11px] text-[#8A786B]">Max 10 MB</span>
                </div>

                <input
                  ref={certFileInputRef}
                  type="file"
                  accept={ACCEPTED_CERT_INPUT}
                  onChange={handleCertFileChange}
                  className="sr-only"
                />

                {certForm.selectedFile ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#2C1E16] truncate">
                        {certForm.selectedFile.name}
                      </p>
                      <p className="text-[11px] text-[#8F6D36] font-mono tabular-nums">
                        Ready · {formatCertFileSize(certForm.selectedFile.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => certFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#2C1E16] shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Change
                    </button>
                  </div>
                ) : certForm.existingFileName ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#2C1E16] truncate">
                        {certForm.existingFileName}
                      </p>
                      <p className="text-[11px] text-[#726155] font-mono tabular-nums">
                        {certForm.existingMimeType && getCertTypeLabel(certForm.existingMimeType)}
                        {certForm.existingSizeBytes
                          ? ` · ${formatCertFileSize(certForm.existingSizeBytes)}`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => certFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#8F6D36] hover:text-[#8F6D36] shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Replace File
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => certFileInputRef.current?.click()}
                    className="w-full rounded-xl border border-dashed border-[#D6CABB] bg-[#FFFDF9] px-4 py-5 flex flex-col items-center justify-center gap-1.5 text-center hover:border-[#8F6D36] transition-colors"
                  >
                    <Upload className="w-4 h-4 text-[#8F6D36]" />
                    <span className="text-xs font-medium text-[#2C1E16]">
                      Select PDF, JPG, or PNG file
                    </span>
                    <span className="text-[11px] text-[#8A786B]">
                      Stored in portfolio storage
                    </span>
                  </button>
                )}

                {uploadProgress !== null && (
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] text-[#726155] font-mono tabular-nums">
                      <span>Saving file...</span>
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
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setCertForm(null);
                    setFormError(null);
                    setUploadProgress(null);
                  }}
                  className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] text-[#726155] hover:text-[#2C1E16]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : certForm.id ? 'Save Changes' : 'Save Certificate'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* Modal 2: Add / Edit Achievement                                   */}
      {/* ================================================================= */}
      <AnimatePresence>
        {isEditVerified && achForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-modal="true"
            aria-label={achForm.id ? 'Edit Achievement' : 'Add Achievement'}
            onClick={() => {
              if (!saving) {
                setAchForm(null);
                setFormError(null);
                setUploadProgress(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSaveAchievement(e)}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.18)]"
            >
              <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
                <h2 className="font-display text-lg font-semibold text-[#2C1E16]">
                  {achForm.id ? 'Edit Achievement' : 'Add Achievement'}
                </h2>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setAchForm(null);
                    setFormError(null);
                    setUploadProgress(null);
                  }}
                  aria-label="Close achievement form"
                  className="p-1.5 text-[#726155] hover:text-[#2C1E16]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] px-3.5 py-2.5 text-xs text-[#8E3B2E]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="ach-title">
                  Achievement Title
                </label>
                <input
                  id="ach-title"
                  type="text"
                  required
                  value={achForm.title}
                  onChange={(e) => setAchForm({ ...achForm, title: e.target.value })}
                  placeholder="e.g., Smart India Hackathon Finalist"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]" htmlFor="ach-org">
                    Organization or Platform
                  </label>
                  <input
                    id="ach-org"
                    type="text"
                    required
                    value={achForm.organization}
                    onChange={(e) => setAchForm({ ...achForm, organization: e.target.value })}
                    placeholder="e.g., LeetCode / HackerRank / College"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]" htmlFor="ach-date">
                    Date
                  </label>
                  <input
                    id="ach-date"
                    type="text"
                    required
                    value={achForm.date}
                    onChange={(e) => setAchForm({ ...achForm, date: e.target.value })}
                    placeholder="e.g., Oct 2026"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="ach-result">
                  Rank / Score / Result (Optional)
                </label>
                <input
                  id="ach-result"
                  type="text"
                  value={achForm.result}
                  onChange={(e) => setAchForm({ ...achForm, result: e.target.value })}
                  placeholder="e.g., 1st Place / 5-Star Gold Badge"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="ach-desc">
                  Short Description
                </label>
                <textarea
                  id="ach-desc"
                  rows={3}
                  value={achForm.description}
                  onChange={(e) => setAchForm({ ...achForm, description: e.target.value })}
                  placeholder="Briefly describe the milestone, hackathon, or competition outcome."
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="space-y-2.5 rounded-xl border border-[#E3DACD] bg-[#F3EDE2]/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#2C1E16]">
                    Supporting Image or Proof (Optional · PDF, JPG, PNG)
                  </p>
                  <span className="text-[11px] text-[#8A786B]">Max 10 MB</span>
                </div>

                <input
                  ref={achFileInputRef}
                  type="file"
                  accept={ACCEPTED_CERT_INPUT}
                  onChange={handleAchFileChange}
                  className="sr-only"
                />

                {achForm.selectedFile ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#2C1E16] truncate">
                        {achForm.selectedFile.name}
                      </p>
                      <p className="text-[11px] text-[#8F6D36] font-mono tabular-nums">
                        Ready · {formatCertFileSize(achForm.selectedFile.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => achFileInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16]"
                    >
                      Change
                    </button>
                  </div>
                ) : achForm.existingFileName && !achForm.removeFile ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#2C1E16] truncate">
                        {achForm.existingFileName}
                      </p>
                      <p className="text-[11px] text-[#726155] font-mono tabular-nums">
                        {achForm.existingMimeType && getCertTypeLabel(achForm.existingMimeType)}
                        {achForm.existingSizeBytes
                          ? ` · ${formatCertFileSize(achForm.existingSizeBytes)}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => achFileInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16]"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => setAchForm({ ...achForm, removeFile: true })}
                        className="px-3 py-1.5 text-xs font-medium rounded-full border border-[#E3DACD] text-[#8E3B2E]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => achFileInputRef.current?.click()}
                    className="w-full rounded-xl border border-dashed border-[#D6CABB] bg-[#FFFDF9] px-4 py-4 flex flex-col items-center justify-center gap-1 text-center hover:border-[#8F6D36] transition-colors"
                  >
                    <Upload className="w-4 h-4 text-[#8F6D36]" />
                    <span className="text-xs font-medium text-[#2C1E16]">
                      Upload Supporting Proof (Optional)
                    </span>
                  </button>
                )}

                {uploadProgress !== null && (
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] text-[#726155] font-mono tabular-nums">
                      <span>Saving file...</span>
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
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setAchForm(null);
                    setFormError(null);
                    setUploadProgress(null);
                  }}
                  className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] text-[#726155] hover:text-[#2C1E16]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : achForm.id ? 'Save Changes' : 'Save Achievement'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* Modal 3: Add / Edit Workshop / Training / Internship              */}
      {/* ================================================================= */}
      <AnimatePresence>
        {isEditVerified && workForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-modal="true"
            aria-label={workForm.id ? 'Edit Workshop or Training' : 'Add Workshop or Training'}
            onClick={() => {
              if (!saving) {
                setWorkForm(null);
                setFormError(null);
                setUploadProgress(null);
              }
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSaveWorkshop(e)}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.18)]"
            >
              <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
                <h2 className="font-display text-lg font-semibold text-[#2C1E16]">
                  {workForm.id ? 'Edit Workshop / Training' : 'Add Workshop / Training'}
                </h2>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setWorkForm(null);
                    setFormError(null);
                    setUploadProgress(null);
                  }}
                  aria-label="Close workshop form"
                  className="p-1.5 text-[#726155] hover:text-[#2C1E16]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] px-3.5 py-2.5 text-xs text-[#8E3B2E]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="work-title">
                  Program / Workshop / Internship Title
                </label>
                <input
                  id="work-title"
                  type="text"
                  required
                  value={workForm.title}
                  onChange={(e) => setWorkForm({ ...workForm, title: e.target.value })}
                  placeholder="e.g., Full-Stack Web Development Bootcamp"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]" htmlFor="work-type">
                    Type
                  </label>
                  <select
                    id="work-type"
                    value={workForm.entryType}
                    onChange={(e) =>
                      setWorkForm({
                        ...workForm,
                        entryType: e.target.value as WorkshopEntryType,
                      })
                    }
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  >
                    {WORKSHOP_TYPES.map((typeOption) => (
                      <option key={typeOption} value={typeOption}>
                        {typeOption}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]" htmlFor="work-duration">
                    Duration or Date
                  </label>
                  <input
                    id="work-duration"
                    type="text"
                    required
                    value={workForm.durationOrDate}
                    onChange={(e) =>
                      setWorkForm({ ...workForm, durationOrDate: e.target.value })
                    }
                    placeholder="e.g., May – Jun 2026 (4 Weeks)"
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="work-org">
                  Organization Name
                </label>
                <input
                  id="work-org"
                  type="text"
                  required
                  value={workForm.organization}
                  onChange={(e) => setWorkForm({ ...workForm, organization: e.target.value })}
                  placeholder="e.g., St. Joseph's College of Engineering / Organization"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="work-skills">
                  Skills Learned
                </label>
                <input
                  id="work-skills"
                  type="text"
                  value={workForm.skillsText}
                  onChange={(e) => setWorkForm({ ...workForm, skillsText: e.target.value })}
                  placeholder="Comma-separated, e.g., React, SQL, REST APIs"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]" htmlFor="work-desc">
                  Short Description
                </label>
                <textarea
                  id="work-desc"
                  rows={3}
                  value={workForm.description}
                  onChange={(e) => setWorkForm({ ...workForm, description: e.target.value })}
                  placeholder="Summarize key topics, hands-on tasks, or deliverables."
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="space-y-2.5 rounded-xl border border-[#E3DACD] bg-[#F3EDE2]/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#2C1E16]">
                    Certificate or Supporting Document (Optional · PDF, JPG, PNG)
                  </p>
                  <span className="text-[11px] text-[#8A786B]">Max 10 MB</span>
                </div>

                <input
                  ref={workFileInputRef}
                  type="file"
                  accept={ACCEPTED_CERT_INPUT}
                  onChange={handleWorkFileChange}
                  className="sr-only"
                />

                {workForm.selectedFile ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#2C1E16] truncate">
                        {workForm.selectedFile.name}
                      </p>
                      <p className="text-[11px] text-[#8F6D36] font-mono tabular-nums">
                        Ready · {formatCertFileSize(workForm.selectedFile.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => workFileInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16]"
                    >
                      Change
                    </button>
                  </div>
                ) : workForm.existingFileName && !workForm.removeFile ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D6CABB] bg-[#FFFDF9] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#2C1E16] truncate">
                        {workForm.existingFileName}
                      </p>
                      <p className="text-[11px] text-[#726155] font-mono tabular-nums">
                        {workForm.existingMimeType && getCertTypeLabel(workForm.existingMimeType)}
                        {workForm.existingSizeBytes
                          ? ` · ${formatCertFileSize(workForm.existingSizeBytes)}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => workFileInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16]"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => setWorkForm({ ...workForm, removeFile: true })}
                        className="px-3 py-1.5 text-xs font-medium rounded-full border border-[#E3DACD] text-[#8E3B2E]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => workFileInputRef.current?.click()}
                    className="w-full rounded-xl border border-dashed border-[#D6CABB] bg-[#FFFDF9] px-4 py-4 flex flex-col items-center justify-center gap-1 text-center hover:border-[#8F6D36] transition-colors"
                  >
                    <Upload className="w-4 h-4 text-[#8F6D36]" />
                    <span className="text-xs font-medium text-[#2C1E16]">
                      Upload Supporting Document (Optional)
                    </span>
                  </button>
                )}

                {uploadProgress !== null && (
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] text-[#726155] font-mono tabular-nums">
                      <span>Saving file...</span>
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
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setWorkForm(null);
                    setFormError(null);
                    setUploadProgress(null);
                  }}
                  className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] text-[#726155] hover:text-[#2C1E16]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : workForm.id ? 'Save Changes' : 'Save Entry'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* Document Viewer Modal                                             */}
      {/* ================================================================= */}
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
                  <Award className="w-4 h-4 text-[#8F6D36] shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#2C1E16] truncate">
                      {viewer.title}
                    </h3>
                    <p className="text-xs text-[#726155] truncate">
                      {viewer.subtitle} ·{' '}
                      <span className="font-mono tabular-nums">
                        {getCertTypeLabel(viewer.mimeType)} · {formatCertFileSize(viewer.sizeBytes)}
                      </span>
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
                    onClick={() => void handleDownloadDocument(viewer.kind, viewer.id)}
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
                    errorFallbackHint="You can still download the original file or replace this certificate with a valid PDF."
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
                      <span>Document preview is unavailable. Please try downloading the original file.</span>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* Delete Confirmation Dialog                                        */}
      {/* ================================================================= */}
      <AnimatePresence>
        {isEditVerified && deleteTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-entry-title"
            aria-describedby="delete-entry-desc"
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
                  id="delete-entry-title"
                  className="font-display text-lg font-semibold text-[#2C1E16]"
                >
                  Delete{' '}
                  {deleteTarget.kind === 'certificate'
                    ? 'Certificate'
                    : deleteTarget.kind === 'achievement'
                      ? 'Achievement'
                      : 'Entry'}
                  ?
                </h3>
                <p id="delete-entry-desc" className="text-sm text-[#726155] leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-medium text-[#2C1E16]">{deleteTarget.title}</span>
                  {deleteTarget.fileName ? (
                    <>
                      {' '}
                      (<span className="break-all">{deleteTarget.fileName}</span>)
                    </>
                  ) : null}
                  ? This permanently removes the entry from portfolio storage.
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
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
