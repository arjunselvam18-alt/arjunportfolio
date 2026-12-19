import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  BrainCircuit,
  Code2,
  Cpu,
  Database,
  Edit3,
  GitBranch,
  Globe,
  GripVertical,
  Lightbulb,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { SortableDragPreview } from '../components/SortableDragPreview';
import { usePortfolio } from '../context/PortfolioContext';
import { useSortableGrid } from '../hooks/useSortableGrid';
import { LearningStatus, SkillItem } from '../types/portfolio';

const LEARNING_CATEGORIES = [
  'AI & Machine Learning',
  'Algorithms & Problem Solving',
  'Core Computer Science',
  'Web & Databases',
  'Software Engineering',
  'Other',
];

const ICON_OPTIONS: { id: string; label: string }[] = [
  { id: 'brain', label: 'AI & ML' },
  { id: 'branch', label: 'Algorithms' },
  { id: 'cpu', label: 'Systems' },
  { id: 'globe', label: 'Networks & Web' },
  { id: 'lightbulb', label: 'Problem Solving' },
  { id: 'database', label: 'Databases' },
  { id: 'code', label: 'Programming' },
  { id: 'book', label: 'Coursework' },
];

const SubjectIcon: React.FC<{ icon?: string; name: string }> = ({ icon, name }) => {
  switch (icon) {
    case 'brain':
      return <BrainCircuit className="w-5 h-5 text-[#8F6D36]" />;
    case 'branch':
      return <GitBranch className="w-5 h-5 text-[#8F6D36]" />;
    case 'cpu':
      return <Cpu className="w-5 h-5 text-[#8F6D36]" />;
    case 'globe':
      return <Globe className="w-5 h-5 text-[#8F6D36]" />;
    case 'lightbulb':
      return <Lightbulb className="w-5 h-5 text-[#8F6D36]" />;
    case 'database':
      return <Database className="w-5 h-5 text-[#8F6D36]" />;
    case 'code':
      return <Code2 className="w-5 h-5 text-[#8F6D36]" />;
    case 'book':
      return <BookOpen className="w-5 h-5 text-[#8F6D36]" />;
    default: {
      const key = name.toLowerCase();
      if (key.includes('intelligence') || key.includes('machine learning') || key.includes('ai/ml')) {
        return <BrainCircuit className="w-5 h-5 text-[#8F6D36]" />;
      }
      if (key.includes('data structure')) {
        return <GitBranch className="w-5 h-5 text-[#8F6D36]" />;
      }
      if (key.includes('operating system')) {
        return <Cpu className="w-5 h-5 text-[#8F6D36]" />;
      }
      if (key.includes('network')) {
        return <Globe className="w-5 h-5 text-[#8F6D36]" />;
      }
      if (key.includes('problem solving')) {
        return <Lightbulb className="w-5 h-5 text-[#8F6D36]" />;
      }
      return <BookOpen className="w-5 h-5 text-[#8F6D36]" />;
    }
  }
};

export const LearningPage: React.FC = () => {
  const {
    skills,
    isEditVerified,
    requestOwnerAction,
    upsertSkill,
    reorderSkills,
    removeSkill,
    showToast,
  } = usePortfolio();
  const [editing, setEditing] = useState<SkillItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SkillItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const learningTopics = useMemo(
    () =>
      skills
        .filter((s) => s.category === 'learning')
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [skills],
  );

  const handleReorderTopics = useCallback(
    async (nextTopics: SkillItem[]) => {
      if (reordering) return;
      setReordering(true);
      try {
        const updated = nextTopics.map((topic, idx) => ({
          ...topic,
          order: idx + 1,
        }));
        await reorderSkills(updated, 'Learning topics order saved.');
      } catch {
        // Error toast and state rollback are handled inside PortfolioContext
      } finally {
        setReordering(false);
      }
    },
    [reorderSkills, reordering],
  );

  const getTopicLabel = useCallback((topic: SkillItem) => topic.name, []);

  const { containerRef, previewRef, activeId, overId, activeLabel, getItemProps, getHandleProps } =
    useSortableGrid({
      items: learningTopics,
      enabled: isEditVerified && !saving && !deleting && !reordering && learningTopics.length > 1,
      getLabel: getTopicLabel,
      onReorder: handleReorderTopics,
    });

  useEffect(() => {
    if (!editing && !deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteTarget && !deleting) setDeleteTarget(null);
        else if (editing && !saving) setEditing(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, deleteTarget, deleting, saving]);

  const openEditor = (subject?: SkillItem) => {
    setFormError(null);
    if (subject) {
      setEditing({
        ...subject,
        learningCategory: subject.learningCategory || 'Core Computer Science',
        learningStatus: subject.learningStatus || 'Currently Learning',
        icon: subject.icon || 'book',
      });
    } else {
      setEditing({
        id: `learn-${Date.now()}`,
        name: '',
        category: 'learning',
        level: 'Intermediate',
        description: '',
        learningCategory: 'AI & Machine Learning',
        learningStatus: 'Currently Learning',
        icon: 'book',
        order: Math.max(0, ...learningTopics.map((s) => s.order)) + 1,
        isPublic: true,
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFormError(null);

    const trimmedName = editing.name.trim();
    if (!trimmedName) {
      setFormError('Topic name is required.');
      return;
    }

    const duplicate = learningTopics.some(
      (s) => s.id !== editing.id && s.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      setFormError(`${trimmedName} is already in your learning list.`);
      return;
    }

    setSaving(true);
    try {
      await upsertSkill({
        ...editing,
        name: trimmedName,
        description: editing.description.trim(),
        category: 'learning',
        learningCategory: editing.learningCategory || 'Other',
        learningStatus: editing.learningStatus || 'Currently Learning',
        icon: editing.icon || 'book',
      });
      setEditing(null);
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : 'Unable to save learning topic.';
      setFormError(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await removeSkill(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      showToast(
        err instanceof Error && err.message ? err.message : 'Unable to delete learning topic.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const isExistingTopic = editing ? learningTopics.some((s) => s.id === editing.id) : false;

  return (
    <div className="space-y-16 pt-8 sm:pt-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E3DACD] pb-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#8F6D36]">Academic &amp; Domain Focus</p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2C1E16]">
            Currently <span className="font-editorial text-[#8F6D36]">Exploring</span>
          </h1>
          <p className="text-sm text-[#726155] max-w-2xl">
            Core computer science subjects, algorithmic practice, and emerging domains I am actively studying during my undergraduate coursework.
          </p>
        </div>

        <button
          type="button"
          onClick={() => requestOwnerAction(() => openEditor())}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Learning
        </button>
      </div>

      <section className="space-y-6">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
            Currently Exploring
          </h2>
          <p className="text-sm text-[#726155]">
            Foundational computer science subjects and structured engineering study areas.
          </p>
        </div>

        <div
          ref={containerRef}
          data-sortable-container=""
          className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {learningTopics.map((subject, idx) => {
            const topicStatus: LearningStatus = subject.learningStatus || 'Currently Learning';
            const isDragging = activeId === subject.id;
            const isDropTarget = overId === subject.id;
            const canShowHandle = learningTopics.length > 1;
            const handleProps = getHandleProps(subject, idx);
            return (
              <motion.article
                key={subject.id}
                layout="position"
                transition={{ layout: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
                {...getItemProps(subject.id)}
                className={`relative rounded-2xl border p-7 flex flex-col justify-between gap-6 transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
                  isDragging
                    ? 'border-dashed border-[#B89352] bg-[#FFFDF9] opacity-45 scale-[0.99] shadow-none'
                    : isDropTarget
                      ? 'border-[#B89352] bg-[#FBF8F3] ring-2 ring-[#B89352]/45 shadow-[0_12px_28px_rgba(44,30,22,0.1)]'
                      : 'border-[#E3DACD] bg-[#FFFDF9] shadow-[0_4px_20px_rgba(44,30,22,0.03)] hover:-translate-y-0.5 hover:border-[#B89352]/70'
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
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl border border-[#E3DACD] bg-[#F3EDE2] flex items-center justify-center shrink-0">
                        <SubjectIcon icon={subject.icon} name={subject.name} />
                      </div>
                      <div className="min-w-0">
                        <span className="font-mono text-xs tabular-nums text-[#8A786B]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {subject.learningCategory && (
                          <p className="text-[11px] font-medium text-[#8F6D36] truncate">
                            {subject.learningCategory}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {canShowHandle && (
                        <button
                          type="button"
                          disabled={reordering}
                          {...handleProps}
                          onClick={
                            !isEditVerified
                              ? () =>
                                  requestOwnerAction(() =>
                                    showToast('Owner verified. Drag any topic handle to reorder.'),
                                  )
                              : undefined
                          }
                          aria-label={`Reorder ${subject.name}`}
                          title={
                            isEditVerified
                              ? 'Drag to reorder (or use arrow keys)'
                              : 'Verify owner access to reorder'
                          }
                          className={`p-1.5 rounded-lg text-[#8A786B] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors touch-none select-none disabled:opacity-40 ${
                            isEditVerified ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          }`}
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => requestOwnerAction(() => openEditor(subject))}
                        aria-label={`Edit ${subject.name}`}
                        className="p-1.5 text-[#8A786B] hover:text-[#2C1E16] transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => requestOwnerAction(() => setDeleteTarget(subject))}
                        aria-label={`Delete ${subject.name}`}
                        className="p-1.5 text-[#8A786B] hover:text-[#8E3B2E] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className="font-display text-xl font-semibold text-[#2C1E16] leading-snug">
                    {subject.name}
                  </h3>

                  <p className="text-sm text-[#726155] leading-relaxed">
                    {subject.description ||
                      'Structured academic coursework and practical problem-solving focus.'}
                  </p>
                </div>

                <div className="pt-4 border-t border-[#E3DACD] flex items-center justify-between text-xs">
                  <span className="text-[#8A786B]">Status</span>
                  <span
                    className={`font-editorial text-sm ${
                      topicStatus === 'Completed' ? 'text-[#2C1E16]' : 'text-[#8F6D36]'
                    }`}
                  >
                    {topicStatus}
                  </span>
                </div>
              </motion.article>
            );
          })}
        </div>
        <SortableDragPreview label={activeLabel} previewRef={previewRef} />
      </section>

      {/* Owner-Only Add/Edit Learning Modal */}
      {editing && isEditVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Manage Learning Topic"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/35 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.14)]"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                {isExistingTopic ? 'Edit Learning Topic' : 'Add Learning'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close learning modal"
                className="p-1.5 text-[#726155] hover:text-[#2C1E16]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#DFC0B9] bg-[#FAF1EE] px-3 py-2 text-xs text-[#8E3B2E]"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Topic Name</label>
              <input
                type="text"
                required
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="e.g., Distributed Systems"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Category</label>
                <select
                  value={editing.learningCategory || 'Core Computer Science'}
                  onChange={(e) =>
                    setEditing({ ...editing, learningCategory: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C1E16]"
                >
                  {LEARNING_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Status</label>
                <select
                  value={editing.learningStatus || 'Currently Learning'}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      learningStatus: e.target.value as LearningStatus,
                    })
                  }
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C1E16]"
                >
                  <option value="Currently Learning">Currently Learning</option>
                  <option value="Currently Exploring">Currently Exploring</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Topic Icon</label>
              <div className="grid grid-cols-4 gap-2">
                {ICON_OPTIONS.map((opt) => {
                  const selected = (editing.icon || 'book') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEditing({ ...editing, icon: opt.id })}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 px-1 text-[10px] font-medium transition-colors ${
                        selected
                          ? 'border-[#2C1E16] bg-[#F3EDE2] text-[#2C1E16]'
                          : 'border-[#E3DACD] bg-[#FBF8F3] text-[#726155] hover:border-[#B89352]'
                      }`}
                    >
                      <SubjectIcon icon={opt.id} name={opt.label} />
                      <span className="truncate w-full text-center">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Short Description</label>
              <textarea
                rows={3}
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                placeholder="Topics and concepts under active exploration..."
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
              <button
                type="button"
                onClick={() => setEditing(null)}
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
                {saving ? 'Saving...' : isExistingTopic ? 'Save Changes' : 'Add Learning'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Owner-Only Delete Learning Confirmation Dialog */}
      {deleteTarget && isEditVerified && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-learning-title"
          aria-describedby="delete-learning-desc"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5 shadow-[0_24px_64px_rgba(44,30,22,0.18)]">
            <div className="space-y-2">
              <h3
                id="delete-learning-title"
                className="font-display text-lg font-semibold text-[#2C1E16]"
              >
                Delete {deleteTarget.name}?
              </h3>
              <p id="delete-learning-desc" className="text-sm text-[#726155] leading-relaxed">
                Are you sure you want to remove{' '}
                <span className="font-medium text-[#2C1E16]">{deleteTarget.name}</span> from your
                Currently Exploring list?
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E3DACD]">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#2C1E16] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#8E3B2E] text-[#FBF8F3] hover:bg-[#742E23] disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Deleting...' : 'Delete Topic'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
