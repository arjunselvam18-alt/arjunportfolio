import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  FolderGit2,
  Github,
  GripVertical,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FileAttachmentControl } from '../components/FileAttachmentControl';
import { SortableDragPreview } from '../components/SortableDragPreview';
import { usePortfolio } from '../context/PortfolioContext';
import { useSortableGrid } from '../hooks/useSortableGrid';
import { isValidPortfolioUrl } from '../services/portfolioService';
import { ProjectItem } from '../types/portfolio';

function splitLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export const ProjectsPage: React.FC = () => {
  const {
    projects,
    isEditVerified,
    requestOwnerAction,
    upsertProject,
    reorderProjects,
    removeProject,
    showToast,
  } = usePortfolio();
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [editingProject, setEditingProject] = useState<ProjectItem | null>(null);
  const [techInput, setTechInput] = useState('');
  const [featuresInput, setFeaturesInput] = useState('');
  const [contributionsInput, setContributionsInput] = useState('');
  const [challengesInput, setChallengesInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reordering, setReordering] = useState(false);

  useEffect(() => {
    if (!editingProject && !deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteTarget && !deleting) setDeleteTarget(null);
        else if (editingProject && !saving) setEditingProject(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingProject, deleteTarget, deleting, saving]);

  const toggleDetails = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openEditor = (project?: ProjectItem) => {
    setFormError(null);
    const base: ProjectItem = project
      ? {
          ...project,
          overview: project.overview ?? project.shortDescription,
          problemStatement: project.problemStatement ?? '',
          solution: project.solution ?? project.fullDetails,
          keyFeatures: project.keyFeatures ?? [],
          roleIntro: project.roleIntro ?? '',
          roleContributions: project.roleContributions ?? [],
          challengesAndLearning: project.challengesAndLearning ?? [],
          statusDetail: project.statusDetail ?? '',
        }
      : {
          id: `proj-${Date.now()}`,
          title: '',
          shortDescription: '',
          fullDetails: '',
          overview: '',
          problemStatement: '',
          solution: '',
          keyFeatures: [],
          technologies: [],
          roleIntro: '',
          roleContributions: [],
          challengesAndLearning: [],
          status: 'In Development',
          statusDetail: '',
          githubUrl: '',
          liveUrl: '',
          imageUrl: '',
          featured: false,
          order: Math.max(0, ...projects.map((p) => p.order)) + 1,
          isPublic: true,
        };

    setEditingProject(base);
    setTechInput(base.technologies.join(', '));
    setFeaturesInput((base.keyFeatures || []).join('\n'));
    setContributionsInput((base.roleContributions || []).join('\n'));
    setChallengesInput((base.challengesAndLearning || []).join('\n'));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject) return;
    setFormError(null);

    if (!editingProject.title.trim() || !editingProject.shortDescription.trim()) {
      setFormError('Project title and short description are required.');
      return;
    }

    if (
      !isValidPortfolioUrl(editingProject.liveUrl) ||
      !isValidPortfolioUrl(editingProject.githubUrl) ||
      !isValidPortfolioUrl(editingProject.imageUrl)
    ) {
      setFormError(
        'Live URL, GitHub URL, and Screenshot URL must start with https:// or http:// (or be left blank).',
      );
      return;
    }

    setSaving(true);
    try {
      const techs = techInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const overviewText = (editingProject.overview || '').trim() || editingProject.shortDescription.trim();
      const solutionText = (editingProject.solution || '').trim();

      await upsertProject({
        ...editingProject,
        title: editingProject.title.trim(),
        shortDescription: editingProject.shortDescription.trim(),
        overview: overviewText,
        problemStatement: (editingProject.problemStatement || '').trim(),
        solution: solutionText,
        fullDetails: solutionText || editingProject.fullDetails.trim() || overviewText,
        keyFeatures: splitLines(featuresInput),
        technologies: techs.length > 0 ? techs : ['Pending'],
        roleIntro: (editingProject.roleIntro || '').trim(),
        roleContributions: splitLines(contributionsInput),
        challengesAndLearning: splitLines(challengesInput),
        status: editingProject.status.trim() || 'Active',
        statusDetail: (editingProject.statusDetail || '').trim(),
        liveUrl: editingProject.liveUrl.trim(),
        githubUrl: editingProject.githubUrl.trim(),
        imageUrl: editingProject.imageUrl.trim(),
      });
      setEditingProject(null);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Unable to save project.';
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
      await removeProject(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : 'Unable to delete project.');
    } finally {
      setDeleting(false);
    }
  };

  const featuredProjects = useMemo(
    () =>
      projects
        .filter((p) => p.featured)
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [projects],
  );
  const regularProjects = useMemo(
    () =>
      projects
        .filter((p) => !p.featured)
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [projects],
  );

  const handleRequestReorderVerify = useCallback(() => {
    requestOwnerAction(() => showToast('Owner verified. Drag any project handle to reorder.'));
  }, [requestOwnerAction, showToast]);

  const handleReorderFeatured = useCallback(
    async (nextFeatured: ProjectItem[]) => {
      if (reordering) return;
      setReordering(true);
      try {
        const updated = [...nextFeatured, ...regularProjects].map((project, idx) => ({
          ...project,
          order: idx + 1,
        }));
        await reorderProjects(updated, 'Featured project order saved.');
      } catch {
        // Error toast and rollback handled inside PortfolioContext
      } finally {
        setReordering(false);
      }
    },
    [regularProjects, reorderProjects, reordering],
  );

  const handleReorderRegular = useCallback(
    async (nextRegular: ProjectItem[]) => {
      if (reordering) return;
      setReordering(true);
      try {
        const updated = [...featuredProjects, ...nextRegular].map((project, idx) => ({
          ...project,
          order: idx + 1,
        }));
        await reorderProjects(updated, 'Project order saved.');
      } catch {
        // Error toast and rollback handled inside PortfolioContext
      } finally {
        setReordering(false);
      }
    },
    [featuredProjects, reorderProjects, reordering],
  );

  const getProjectLabel = useCallback((project: ProjectItem) => project.title, []);
  const {
    containerRef: featuredContainerRef,
    previewRef: featuredPreviewRef,
    activeId: activeFeaturedId,
    overId: overFeaturedId,
    activeLabel: activeFeaturedLabel,
    getItemProps: getFeaturedItemProps,
    getHandleProps: getFeaturedHandleProps,
  } = useSortableGrid({
    items: featuredProjects,
    enabled: isEditVerified && !saving && !deleting && !reordering && featuredProjects.length > 1,
    getLabel: getProjectLabel,
    onReorder: handleReorderFeatured,
  });

  const {
    containerRef: regularContainerRef,
    previewRef: regularPreviewRef,
    activeId: activeRegularId,
    overId: overRegularId,
    activeLabel: activeRegularLabel,
    getItemProps: getRegularItemProps,
    getHandleProps: getRegularHandleProps,
  } = useSortableGrid({
    items: regularProjects,
    enabled: isEditVerified && !saving && !deleting && !reordering && regularProjects.length > 1,
    getLabel: getProjectLabel,
    onReorder: handleReorderRegular,
  });

  const renderProjectImage = (project: ProjectItem, featured: boolean) => {
    const aspectClass = featured ? 'aspect-[16/10]' : 'aspect-[4/3]';
    const content = project.imageUrl ? (
      <img
        src={project.imageUrl}
        alt={`${project.title} screenshot`}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    ) : (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#F3EDE2] p-6 text-center">
        <FolderGit2 className="w-8 h-8 text-[#8F6D36] mb-2" />
        <span className="text-sm font-medium text-[#2C1E16]">{project.title}</span>
        <span className="text-xs text-[#726155] mt-1">Screenshot Pending</span>
      </div>
    );

    if (project.liveUrl) {
      return (
        <a
          href={project.liveUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${project.title} live website in a new tab`}
          className={`group relative block w-full ${aspectClass} rounded-2xl overflow-hidden border border-[#E3DACD] bg-[#FFFDF9] shadow-[0_14px_42px_rgba(44,30,22,0.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B89352]`}
        >
          {content}
          <span className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFFDF9]/95 text-xs font-medium text-[#2C1E16] border border-[#D6CABB] shadow-sm transition-colors group-hover:border-[#B89352]">
            Open Live Website
            <ExternalLink className="w-3.5 h-3.5 text-[#8F6D36]" />
          </span>
        </a>
      );
    }

    return (
      <div
        className={`relative block w-full ${aspectClass} rounded-2xl overflow-hidden border border-[#E3DACD] bg-[#FFFDF9] shadow-[0_14px_42px_rgba(44,30,22,0.07)]`}
      >
        {content}
      </div>
    );
  };

  const isExistingProject = editingProject
    ? projects.some((p) => p.id === editingProject.id)
    : false;

  return (
    <div className="space-y-16 pt-8 sm:pt-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E3DACD] pb-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#8F6D36]">Selected Work</p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2C1E16]">
            Featured <span className="font-editorial text-[#8F6D36]">projects</span> &amp; builds.
          </h1>
          <p className="text-sm text-[#726155] max-w-2xl">
            Click a project screenshot or Live Demo to visit its deployed site, open GitHub for source code, or expand View Details below each project card for complete project documentation.
          </p>
        </div>

        <button
          type="button"
          onClick={() => requestOwnerAction(() => openEditor())}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Project
        </button>
      </div>

      {(() => {
        const renderProjectCard = (
          project: ProjectItem,
          localIndex: number,
          group: 'featured' | 'regular',
        ) => {
          const isFeaturedCard =
            group === 'featured' || (featuredProjects.length === 0 && localIndex === 0);
          const displayIndex =
            group === 'featured' ? localIndex : featuredProjects.length + localIndex;
          const isExpanded = Boolean(expandedIds[project.id]);
          const overviewText = project.overview || project.shortDescription;
          const solutionText = project.solution || project.fullDetails;
          const keyFeatures = project.keyFeatures || [];
          const roleContributions = project.roleContributions || [];
          const challengesAndLearning = project.challengesAndLearning || [];
          const statusDetailText = project.statusDetail || project.status;
          const isDragging =
            group === 'featured'
              ? activeFeaturedId === project.id
              : activeRegularId === project.id;
          const isDropTarget =
            group === 'featured'
              ? overFeaturedId === project.id
              : overRegularId === project.id;
          const canShowHandle =
            group === 'featured' ? featuredProjects.length > 1 : regularProjects.length > 1;
          const itemProps =
            group === 'featured'
              ? getFeaturedItemProps(project.id)
              : getRegularItemProps(project.id);
          const handleProps =
            group === 'featured'
              ? getFeaturedHandleProps(project, localIndex)
              : getRegularHandleProps(project, localIndex);

          return (
            <motion.article
              key={project.id}
              layout="position"
              transition={{ layout: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
              {...itemProps}
              className={`relative flex flex-col gap-5 rounded-2xl transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
                isFeaturedCard
                  ? 'lg:col-span-2 pb-10 border-b border-[#E3DACD]'
                  : 'pb-8 border-b border-[#E3DACD]'
              } ${
                isDragging
                  ? 'border border-dashed border-[#B89352] bg-[#FFFDF9]/80 p-3 -m-3 opacity-45 scale-[0.99]'
                  : isDropTarget
                    ? 'border border-[#B89352] bg-[#FBF8F3] p-3 -m-3 ring-2 ring-[#B89352]/45 shadow-[0_12px_30px_rgba(44,30,22,0.1)]'
                    : ''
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
              <div
                className={
                  isFeaturedCard ? 'grid lg:grid-cols-12 gap-10 items-center' : 'space-y-6'
                }
              >
                <div className={isFeaturedCard ? 'lg:col-span-7' : ''}>
                  {renderProjectImage(project, isFeaturedCard)}
                </div>

                <div className={isFeaturedCard ? 'lg:col-span-5 space-y-5' : 'space-y-4'}>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-[#726155]">
                        {project.featured ? 'Featured Project' : `Project 0${displayIndex + 1}`}
                        <span aria-hidden="true"> · </span>
                        <span className="font-editorial text-sm text-[#8F6D36]">
                          {project.status}
                        </span>
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canShowHandle && (
                          <button
                            type="button"
                            disabled={reordering}
                            {...handleProps}
                            onClick={!isEditVerified ? handleRequestReorderVerify : undefined}
                            aria-label={`Reorder ${project.title}`}
                            title={
                              isEditVerified
                                ? 'Drag to reorder (or use arrow keys)'
                                : 'Verify owner access to reorder'
                            }
                            className={`p-2 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#726155] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors touch-none select-none disabled:opacity-40 ${
                              isEditVerified ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                            }`}
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => requestOwnerAction(() => openEditor(project))}
                          aria-label={`Edit ${project.title}`}
                          className="p-2 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#726155] hover:text-[#2C1E16]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestOwnerAction(() => setDeleteTarget(project))}
                          aria-label={`Delete ${project.title}`}
                          className="p-2 rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#8A786B] hover:text-[#8E3B2E]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
                      {project.title}
                    </h2>

                    <p className="text-sm sm:text-base text-[#726155] leading-relaxed">
                      {project.shortDescription}
                    </p>
                  </div>

                  <p className="text-xs text-[#726155]">
                    <span className="text-[#2C1E16] font-medium">Stack: </span>
                    {project.technologies.join(' · ')}
                  </p>

                  {/* Dynamic Live Demo & GitHub Action Links */}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {project.liveUrl && (
                      <a
                        href={project.liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${project.title} live demo in a new tab`}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap"
                      >
                        Live Demo
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}

                    {project.githubUrl && (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${project.title} GitHub repository in a new tab`}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#B89352] transition-colors whitespace-nowrap"
                      >
                        <Github className="w-3.5 h-3.5" />
                        GitHub
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Subtle View Details Toggle Below Card */}
              <div className="pt-3 border-t border-[#E3DACD]/70 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => toggleDetails(project.id)}
                  aria-expanded={isExpanded}
                  aria-controls={`project-details-${project.id}`}
                  aria-label={`${isExpanded ? 'Hide' : 'View'} full details for ${project.title}`}
                  className="inline-flex items-center gap-1.5 py-1 text-xs font-medium text-[#8F6D36] hover:text-[#2C1E16] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B89352] rounded"
                >
                  <span>{isExpanded ? 'Hide Details' : 'View Details'}</span>
                  {isExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <span className="text-[11px] text-[#8A786B]">
                  {isExpanded ? 'Showing full case study' : 'Expand overview, features & stack'}
                </span>
              </div>

              <AnimatePresence initial={false}>
                {isExpanded && (
                  <motion.div
                    id={`project-details-${project.id}`}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="rounded-2xl border border-[#E3DACD] bg-[#F3EDE2]/75 p-6 sm:p-8 shadow-[0_6px_24px_rgba(44,30,22,0.04)]"
                  >
                    <div className="space-y-6">
                      {/* 1. Project Overview */}
                      <section className="space-y-1.5">
                        <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                          <span className="font-mono text-xs text-[#8F6D36]">01.</span>
                          <span>Project Overview</span>
                        </h3>
                        <p className="text-sm text-[#4B382C] leading-relaxed whitespace-pre-line">
                          {overviewText}
                        </p>
                      </section>

                      {/* 2. Problem Statement */}
                      {project.problemStatement && (
                        <section className="border-t border-[#E3DACD] pt-5 space-y-1.5">
                          <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                            <span className="font-mono text-xs text-[#8F6D36]">02.</span>
                            <span>Problem Statement</span>
                          </h3>
                          <p className="text-sm text-[#4B382C] leading-relaxed whitespace-pre-line">
                            {project.problemStatement}
                          </p>
                        </section>
                      )}

                      {/* 3. My Solution */}
                      {solutionText && (
                        <section className="border-t border-[#E3DACD] pt-5 space-y-1.5">
                          <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                            <span className="font-mono text-xs text-[#8F6D36]">03.</span>
                            <span>My Solution</span>
                          </h3>
                          <p className="text-sm text-[#4B382C] leading-relaxed whitespace-pre-line">
                            {solutionText}
                          </p>
                        </section>
                      )}

                      {/* 4. Key Features */}
                      {keyFeatures.length > 0 && (
                        <section className="border-t border-[#E3DACD] pt-5 space-y-2.5">
                          <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                            <span className="font-mono text-xs text-[#8F6D36]">04.</span>
                            <span>Key Features</span>
                          </h3>
                          <ul
                            className={`grid gap-x-6 gap-y-1.5 text-sm text-[#4B382C] ${
                              isFeaturedCard ? 'sm:grid-cols-2' : 'grid-cols-1'
                            }`}
                          >
                            {keyFeatures.map((feature, fIdx) => (
                              <li key={`${feature}-${fIdx}`} className="flex items-start gap-2 leading-relaxed">
                                <span
                                  aria-hidden="true"
                                  className="mt-2 w-1.5 h-1.5 rounded-full bg-[#B89352] shrink-0"
                                />
                                <span>{feature}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}

                      {/* 5. Technologies Used */}
                      {project.technologies.length > 0 && (
                        <section className="border-t border-[#E3DACD] pt-5 space-y-2.5">
                          <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                            <span className="font-mono text-xs text-[#8F6D36]">05.</span>
                            <span>Technologies Used</span>
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            {project.technologies.map((tech, tIdx) => (
                              <span
                                key={`${tech}-${tIdx}`}
                                className="rounded-lg border border-[#D6CABB] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#2C1E16]"
                              >
                                {tech}
                              </span>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* 6. My Role & Contributions */}
                      {(project.roleIntro || roleContributions.length > 0) && (
                        <section className="border-t border-[#E3DACD] pt-5 space-y-2.5">
                          <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                            <span className="font-mono text-xs text-[#8F6D36]">06.</span>
                            <span>My Role &amp; Contributions</span>
                          </h3>
                          {project.roleIntro && (
                            <p className="text-xs font-medium text-[#8F6D36]">
                              {project.roleIntro}
                            </p>
                          )}
                          {roleContributions.length > 0 && (
                            <ul
                              className={`grid gap-x-6 gap-y-1.5 text-sm text-[#4B382C] ${
                                isFeaturedCard ? 'sm:grid-cols-2' : 'grid-cols-1'
                              }`}
                            >
                              {roleContributions.map((item, rIdx) => (
                                <li key={`${item}-${rIdx}`} className="flex items-start gap-2 leading-relaxed">
                                  <span
                                    aria-hidden="true"
                                    className="mt-2 w-1.5 h-1.5 rounded-full bg-[#B89352] shrink-0"
                                  />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </section>
                      )}

                      {/* 7. Challenges & Learning */}
                      {challengesAndLearning.length > 0 && (
                        <section className="border-t border-[#E3DACD] pt-5 space-y-2.5">
                          <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                            <span className="font-mono text-xs text-[#8F6D36]">07.</span>
                            <span>Challenges &amp; Learning</span>
                          </h3>
                          <ul
                            className={`grid gap-x-6 gap-y-1.5 text-sm text-[#4B382C] ${
                              isFeaturedCard ? 'sm:grid-cols-2' : 'grid-cols-1'
                            }`}
                          >
                            {challengesAndLearning.map((challenge, cIdx) => (
                              <li key={`${challenge}-${cIdx}`} className="flex items-start gap-2 leading-relaxed">
                                <span
                                  aria-hidden="true"
                                  className="mt-2 w-1.5 h-1.5 rounded-full bg-[#B89352] shrink-0"
                                />
                                <span>{challenge}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}

                      {/* 8. Project Status */}
                      <section className="border-t border-[#E3DACD] pt-5 space-y-1.5">
                        <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                          <span className="font-mono text-xs text-[#8F6D36]">08.</span>
                          <span>Project Status</span>
                        </h3>
                        <p className="text-sm text-[#4B382C] leading-relaxed">
                          {statusDetailText}
                        </p>
                      </section>

                      {/* 9. Live Demo and GitHub Links */}
                      {(project.liveUrl || project.githubUrl) && (
                        <section className="border-t border-[#E3DACD] pt-5 space-y-3">
                          <h3 className="font-display text-sm font-semibold text-[#2C1E16] flex items-center gap-2">
                            <span className="font-mono text-xs text-[#8F6D36]">09.</span>
                            <span>Live Demo and GitHub Links</span>
                          </h3>
                          <div className="flex flex-wrap items-center gap-3">
                            {project.liveUrl && (
                              <a
                                href={project.liveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${project.title} live website in a new tab`}
                                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap"
                              >
                                Live Demo
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {project.githubUrl && (
                              <a
                                href={project.githubUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${project.title} GitHub repository in a new tab`}
                                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FFFDF9] text-[#2C1E16] hover:border-[#B89352] transition-colors whitespace-nowrap"
                              >
                                <Github className="w-3.5 h-3.5" />
                                GitHub Repository
                              </a>
                            )}
                          </div>
                        </section>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.article>
          );
        };

        return (
          <div className="space-y-16">
            {featuredProjects.length > 0 && (
              <>
                <div
                  ref={featuredContainerRef}
                  data-sortable-container=""
                  className="grid lg:grid-cols-2 gap-x-10 gap-y-16 items-start"
                >
                  {featuredProjects.map((project, idx) =>
                    renderProjectCard(project, idx, 'featured'),
                  )}
                </div>
                <SortableDragPreview label={activeFeaturedLabel} previewRef={featuredPreviewRef} />
              </>
            )}

            {regularProjects.length > 0 && (
              <>
                <div
                  ref={regularContainerRef}
                  data-sortable-container=""
                  className="grid lg:grid-cols-2 gap-x-10 gap-y-16 items-start"
                >
                  {regularProjects.map((project, idx) =>
                    renderProjectCard(project, idx, 'regular'),
                  )}
                </div>
                <SortableDragPreview label={activeRegularLabel} previewRef={regularPreviewRef} />
              </>
            )}
          </div>
        );
      })()}

      {/* Owner-Only Add/Edit Project Modal */}
      {editingProject && isEditVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isExistingProject ? `Edit ${editingProject.title}` : 'Add Project'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5 shadow-[0_24px_64px_rgba(44,30,22,0.16)]"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                  {isExistingProject ? `Edit ${editingProject.title}` : 'Add Project'}
                </h3>
                <p className="text-xs text-[#726155]">
                  Edit card summary, screenshot, live/GitHub URLs, and View Details case study
                  sections.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                aria-label="Close project modal"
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

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Project Title</label>
                <input
                  type="text"
                  required
                  value={editingProject.title}
                  onChange={(e) =>
                    setEditingProject({ ...editingProject, title: e.target.value })
                  }
                  placeholder="e.g., SmartBus AI"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Status</label>
                <input
                  type="text"
                  required
                  value={editingProject.status}
                  onChange={(e) =>
                    setEditingProject({ ...editingProject, status: e.target.value })
                  }
                  placeholder="e.g., Working Prototype, Deployed"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Short Description</label>
              <textarea
                rows={2}
                required
                value={editingProject.shortDescription}
                onChange={(e) =>
                  setEditingProject({ ...editingProject, shortDescription: e.target.value })
                }
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Live Website URL</label>
                <input
                  type="url"
                  value={editingProject.liveUrl}
                  onChange={(e) =>
                    setEditingProject({ ...editingProject, liveUrl: e.target.value })
                  }
                  placeholder="https://..."
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">
                  GitHub Repository URL
                </label>
                <input
                  type="url"
                  value={editingProject.githubUrl}
                  onChange={(e) =>
                    setEditingProject({ ...editingProject, githubUrl: e.target.value })
                  }
                  placeholder="https://github.com/..."
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">
                Technologies Used (comma-separated)
              </label>
              <input
                type="text"
                value={techInput}
                onChange={(e) => setTechInput(e.target.value)}
                placeholder="React, TypeScript, Tailwind CSS, Vercel"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            {/* Project Screenshot */}
            <div className="space-y-3 rounded-xl border border-[#E3DACD] bg-[#F3EDE2]/60 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium text-[#2C1E16]">Project Screenshot / Image</p>
                {editingProject.imageUrl && (
                  <img
                    src={editingProject.imageUrl}
                    alt="Project preview"
                    referrerPolicy="no-referrer"
                    className="w-16 h-10 rounded-lg object-cover border border-[#D6CABB]"
                  />
                )}
              </div>
              <FileAttachmentControl
                folder="profile"
                accept="image/*"
                fileUrl={editingProject.imageUrl}
                fileName="Project Screenshot"
                urlLabel="Screenshot Image URL"
                onChange={(url) => setEditingProject({ ...editingProject, imageUrl: url })}
              />
            </div>

            {/* Structured View Details Sections */}
            <div className="border-t border-[#E3DACD] pt-4 space-y-4">
              <p className="text-xs font-semibold text-[#2C1E16]">
                View Details Documentation
              </p>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Project Overview</label>
                <textarea
                  rows={2}
                  value={editingProject.overview || ''}
                  onChange={(e) =>
                    setEditingProject({ ...editingProject, overview: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]">Problem Statement</label>
                  <textarea
                    rows={3}
                    value={editingProject.problemStatement || ''}
                    onChange={(e) =>
                      setEditingProject({ ...editingProject, problemStatement: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]">My Solution</label>
                  <textarea
                    rows={3}
                    value={editingProject.solution || ''}
                    onChange={(e) =>
                      setEditingProject({ ...editingProject, solution: e.target.value })
                    }
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">
                  Key Features (one per line)
                </label>
                <textarea
                  rows={4}
                  value={featuresInput}
                  onChange={(e) => setFeaturesInput(e.target.value)}
                  placeholder="Feature 1&#10;Feature 2"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">
                  Role Summary Note (Optional)
                </label>
                <input
                  type="text"
                  value={editingProject.roleIntro || ''}
                  onChange={(e) =>
                    setEditingProject({ ...editingProject, roleIntro: e.target.value })
                  }
                  placeholder="e.g., This is an individual project."
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]">
                    Role &amp; Contributions (one per line)
                  </label>
                  <textarea
                    rows={4}
                    value={contributionsInput}
                    onChange={(e) => setContributionsInput(e.target.value)}
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#726155]">
                    Challenges &amp; Learning (one per line)
                  </label>
                  <textarea
                    rows={4}
                    value={challengesInput}
                    onChange={(e) => setChallengesInput(e.target.value)}
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">
                  Project Status Details (Shown inside View Details)
                </label>
                <textarea
                  rows={2}
                  value={editingProject.statusDetail || ''}
                  onChange={(e) =>
                    setEditingProject({ ...editingProject, statusDetail: e.target.value })
                  }
                  placeholder="Current scope, working features, and planned improvements..."
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#E3DACD]">
              <label className="inline-flex items-center gap-2 text-xs text-[#4B382C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProject.featured}
                  onChange={(e) =>
                    setEditingProject({ ...editingProject, featured: e.target.checked })
                  }
                  className="rounded border-[#D6CABB]"
                />
                Feature this project (larger card)
              </label>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEditingProject(null)}
                  className="px-5 py-2 text-xs font-medium rounded-full border border-[#D6CABB] text-[#726155]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : isExistingProject ? 'Save Project' : 'Add Project'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Owner-Only Delete Project Confirmation Dialog */}
      {deleteTarget && isEditVerified && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-project-title"
          aria-describedby="delete-project-desc"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5 shadow-[0_24px_64px_rgba(44,30,22,0.18)]">
            <div className="space-y-2">
              <h3
                id="delete-project-title"
                className="font-display text-lg font-semibold text-[#2C1E16]"
              >
                Delete {deleteTarget.title}?
              </h3>
              <p id="delete-project-desc" className="text-sm text-[#726155] leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="font-medium text-[#2C1E16]">{deleteTarget.title}</span>? This will
                also update the Projects count on your About page.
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
                {deleting ? 'Deleting...' : 'Delete Project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
