import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Edit3,
  ExternalLink,
  GripVertical,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { SortableDragPreview } from '../components/SortableDragPreview';
import { usePortfolio } from '../context/PortfolioContext';
import { useSortableGrid } from '../hooks/useSortableGrid';
import { isValidPortfolioUrl } from '../services/portfolioService';
import {
  CodingProfile,
  SKILL_LEVELS,
  SkillCategory,
  SkillItem,
  SkillLevel,
  TechnicalSubGroup,
} from '../types/portfolio';

const LEVEL_INFO: Record<SkillLevel, { number: number; label: SkillLevel }> = {
  Beginner: { number: 1, label: 'Beginner' },
  Elementary: { number: 2, label: 'Elementary' },
  'Pre-Intermediate': { number: 3, label: 'Pre-Intermediate' },
  Intermediate: { number: 4, label: 'Intermediate' },
  'Upper-Intermediate': { number: 5, label: 'Upper-Intermediate' },
  Advanced: { number: 6, label: 'Advanced' },
};

const TECHNICAL_GROUPS: {
  id: TechnicalSubGroup;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'languages',
    title: 'Programming Languages',
    subtitle: 'Core procedural, scripting, and object-oriented languages.',
  },
  {
    id: 'frontend',
    title: 'Frontend Development',
    subtitle: 'Web structure, styling, and browser interactivity.',
  },
  {
    id: 'database',
    title: 'Database',
    subtitle: 'Relational querying and structured data modeling.',
  },
  {
    id: 'other',
    title: 'Additional Technologies',
    subtitle: 'Frameworks, tooling, and specialized technical skills.',
  },
];

function resolveTechnicalGroup(skill: SkillItem): TechnicalSubGroup {
  if (skill.subGroup && ['languages', 'frontend', 'database', 'other'].includes(skill.subGroup)) {
    return skill.subGroup;
  }
  const key = skill.name.trim().toLowerCase();
  if (['python', 'c', 'java'].includes(key)) return 'languages';
  if (['html', 'css', 'javascript'].includes(key)) return 'frontend';
  if (['sql'].includes(key)) return 'database';
  return 'other';
}

const VERIFIED_CODING_PROFILES: Record<string, { username: string; url: string }> = {
  LeetCode: {
    username: 'Arjun Selvam',
    url: 'https://leetcode.com/u/8qCxLFlAKZ/',
  },
  SkillRack: {
    username: 'ARJUN S',
    url: 'https://www.skillrack.com/faces/resume.xhtml?id=537375&key=efa24573528d3b4a19f2d2d58598fb85bb63e0ef',
  },
  HackerRank: {
    username: 'Arjun Selvam',
    url: 'https://www.hackerrank.com/profile/arjun_selvam18',
  },
  GeeksforGeeks: {
    username: 'Arjun Selvam',
    url: 'https://www.geeksforgeeks.org/profile/arjunsesnya?tab=overview',
  },
  AtCoder: {
    username: 'Arjun1806',
    url: 'https://atcoder.jp/users/Arjun1806',
  },
  Codeforces: {
    username: 'Arjun180608',
    url: 'https://codeforces.com/profile/Arjun180608',
  },
  CodeChef: {
    username: 'arjun_2008_06',
    url: 'https://www.codechef.com/users/arjun_2008_06',
  },
};

const TechLogo: React.FC<{ name: string }> = ({ name }) => {
  const key = name.trim().toLowerCase();

  if (key === 'python') {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
        <path
          d="M11.9 2C7.8 2 8.1 3.8 8.1 3.8v1.9h4v.6H6.5S4 6 4 10.1s2.2 4 2.2 4h1.3v-2s-.1-2.2 2.2-2.2h3.8s2.1 0 2.1-2V4.1S16 2 11.9 2zm-2.1 1.2a.7.7 0 1 1 0 1.4.7.7 0 0 1 0-1.4z"
          fill="#2C1E16"
        />
        <path
          d="M12.1 22c4.1 0 3.8-1.8 3.8-1.8v-1.9h-4v-.6h5.6s2.5.3 2.5-3.8-2.2-4-2.2-4h-1.3v2s.1 2.2-2.2 2.2h-3.8s-2.1 0-2.1 2v3.8S8 22 12.1 22zm2.1-1.2a.7.7 0 1 1 0-1.4.7.7 0 0 1 0 1.4z"
          fill="#B89352"
        />
      </svg>
    );
  }

  if (key === 'c') {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
        <polygon
          points="12,2 20.7,7 20.7,17 12,22 3.3,17 3.3,7"
          fill="none"
          stroke="#2C1E16"
          strokeWidth="1.7"
        />
        <path
          d="M15.4 9.3a4.2 4.2 0 1 0 0 5.4"
          fill="none"
          stroke="#8F6D36"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (key === 'java') {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
        <path
          d="M10.2 3.5c.8 1.1-.8 2-.2 3.2m3.2-3.5c.9 1.2-.9 2.1-.1 3.5"
          fill="none"
          stroke="#B89352"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M6.5 9.5h9.5v4.3a4.2 4.2 0 0 1-4.2 4.2h-1.1a4.2 4.2 0 0 1-4.2-4.2V9.5z"
          fill="none"
          stroke="#2C1E16"
          strokeWidth="1.7"
        />
        <path
          d="M16 10.5h1.8a2 2 0 0 1 0 4H16"
          fill="none"
          stroke="#2C1E16"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M5 20.5h13"
          stroke="#8F6D36"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (key === 'html') {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
        <path
          d="M4.5 3h15l-1.4 15.2L12 20.8l-6.1-2.6L4.5 3z"
          fill="none"
          stroke="#2C1E16"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M15.4 7.5H8.8l.3 3.4h6l-.4 4.2-2.7.9-2.7-.9-.2-1.8"
          fill="none"
          stroke="#8F6D36"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (key === 'css') {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
        <path
          d="M4.5 3h15l-1.4 15.2L12 20.8l-6.1-2.6L4.5 3z"
          fill="none"
          stroke="#2C1E16"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M8.5 7.6h7l-.3 3.2h-5.6m5.4 0-.4 4.3-2.6.9-2.6-.9-.2-1.8"
          fill="none"
          stroke="#B89352"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (key === 'javascript') {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
        <rect
          x="3.5"
          y="3.5"
          width="17"
          height="17"
          rx="3"
          fill="#F3EDE2"
          stroke="#2C1E16"
          strokeWidth="1.7"
        />
        <path
          d="M10.5 10.5v5a1.8 1.8 0 0 1-3.3 1"
          fill="none"
          stroke="#2C1E16"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M16.5 11.4c-.3-.7-1-.9-1.7-.9-.9 0-1.6.5-1.6 1.3 0 .9.7 1.2 1.7 1.5 1.1.3 1.8.7 1.8 1.8 0 1-.9 1.6-2 1.6-1 0-1.8-.4-2.1-1.2"
          fill="none"
          stroke="#8F6D36"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (key === 'sql') {
    return (
      <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
        <ellipse
          cx="12"
          cy="6.2"
          rx="7"
          ry="2.6"
          fill="none"
          stroke="#2C1E16"
          strokeWidth="1.7"
        />
        <path
          d="M5 6.2v5.6c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6.2"
          fill="none"
          stroke="#2C1E16"
          strokeWidth="1.7"
        />
        <path
          d="M5 11.8v5.8c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-5.8"
          fill="none"
          stroke="#8F6D36"
          strokeWidth="1.7"
        />
      </svg>
    );
  }

  return (
    <span className="font-mono text-xs font-semibold text-[#2C1E16]">
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
};

const PlatformLogo: React.FC<{ platform: string }> = ({ platform }) => {
  switch (platform) {
    case 'LeetCode':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
          <path
            d="M13.8 4.2 7.2 10.8a2.2 2.2 0 0 0 0 3.1l5.7 5.7a2.2 2.2 0 0 0 3.1 0l1.9-1.9"
            fill="none"
            stroke="#2C1E16"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M11 12.4h8"
            fill="none"
            stroke="#B89352"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'SkillRack':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
          <rect
            x="3.5"
            y="4"
            width="17"
            height="16"
            rx="3"
            fill="none"
            stroke="#2C1E16"
            strokeWidth="1.7"
          />
          <path
            d="M7 9.5h10M7 14.5h6"
            stroke="#8F6D36"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'HackerRank':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
          <polygon
            points="12,2.5 20,7.2 20,16.8 12,21.5 4,16.8 4,7.2"
            fill="none"
            stroke="#2C1E16"
            strokeWidth="1.7"
          />
          <path
            d="M9 8v8M15 8v8M9 12h6"
            stroke="#8F6D36"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'GeeksforGeeks':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
          <path
            d="M11 9.5A3.5 3.5 0 1 0 11 15h-2m4-5.5a3.5 3.5 0 1 1 0 5.5h2"
            fill="none"
            stroke="#2C1E16"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path d="M9 12h6" stroke="#8F6D36" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'AtCoder':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
          <path
            d="M12 4 5.5 19h2.8l1.4-3.4h4.6l1.4 3.4h2.8L12 4z"
            fill="none"
            stroke="#2C1E16"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M9.6 13.4h4.8" stroke="#8F6D36" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'Codeforces':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
          <rect x="4" y="10" width="4" height="9" rx="1" fill="#B89352" />
          <rect x="10" y="5" width="4" height="14" rx="1" fill="#2C1E16" />
          <rect x="16" y="8" width="4" height="11" rx="1" fill="#8F6D36" />
        </svg>
      );
    case 'CodeChef':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
          <path
            d="M7.5 14.5v-1.2a3.5 3.5 0 0 1-1.3-6.7 3.8 3.8 0 0 1 7.6-.5 3.6 3.6 0 0 1 3.9 5.5c-.3.6-.8 1.2-1.2 1.7v1.2"
            fill="none"
            stroke="#2C1E16"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect
            x="7"
            y="14.5"
            width="10"
            height="4"
            rx="1.2"
            fill="none"
            stroke="#8F6D36"
            strokeWidth="1.7"
          />
        </svg>
      );
    default:
      return (
        <span className="font-mono text-xs font-semibold text-[#2C1E16]">
          {platform.slice(0, 2).toUpperCase()}
        </span>
      );
  }
};

const GitHubOfficialLogo: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6 text-[#2C1E16]" fill="currentColor" aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
    />
  </svg>
);

const LinkedInOfficialLogo: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6 text-[#2C1E16]" fill="currentColor" aria-hidden="true">
    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
  </svg>
);

interface SortableTechnicalGroupGridProps {
  groupSkills: SkillItem[];
  isEditVerified: boolean;
  disabled: boolean;
  reordering: boolean;
  onRequestVerify: () => void;
  onReorder: (nextGroupSkills: SkillItem[]) => Promise<void>;
  onEdit: (skill: SkillItem) => void;
  onDelete: (skill: SkillItem) => void;
  onLevelChange: (skill: SkillItem, nextLevel: SkillLevel) => void;
}

const SortableTechnicalGroupGrid: React.FC<SortableTechnicalGroupGridProps> = ({
  groupSkills,
  isEditVerified,
  disabled,
  reordering,
  onRequestVerify,
  onReorder,
  onEdit,
  onDelete,
  onLevelChange,
}) => {
  const getSkillLabel = useCallback((skill: SkillItem) => skill.name, []);
  const { containerRef, previewRef, activeId, overId, activeLabel, getItemProps, getHandleProps } =
    useSortableGrid({
      items: groupSkills,
      enabled: isEditVerified && !disabled && groupSkills.length > 1,
      getLabel: getSkillLabel,
      onReorder,
    });

  const canShowHandle = groupSkills.length > 1;

  return (
    <>
      <div
        ref={containerRef}
        data-sortable-container=""
        className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6"
      >
        {groupSkills.map((skill, idx) => {
          const levelMeta = LEVEL_INFO[skill.level] || LEVEL_INFO.Intermediate;
          const isDragging = activeId === skill.id;
          const isDropTarget = overId === skill.id;
          const handleProps = getHandleProps(skill, idx);

          return (
            <motion.article
              key={skill.id}
              layout="position"
              transition={{ layout: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
              {...getItemProps(skill.id)}
              className={`relative rounded-2xl border p-6 flex flex-col justify-between gap-5 transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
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
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl border border-[#E3DACD] bg-[#F3EDE2] flex items-center justify-center shrink-0">
                      <TechLogo name={skill.name} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-display text-lg font-semibold text-[#2C1E16] truncate">
                        {skill.name}
                      </h4>
                      <p className="text-xs text-[#8F6D36] font-medium mt-0.5">
                        Level {levelMeta.number} · {levelMeta.label}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {canShowHandle && (
                      <button
                        type="button"
                        disabled={reordering}
                        {...handleProps}
                        onClick={!isEditVerified ? onRequestVerify : undefined}
                        aria-label={`Reorder ${skill.name}`}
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
                      onClick={() => onEdit(skill)}
                      aria-label={`Edit ${skill.name}`}
                      className="p-1.5 text-[#8A786B] hover:text-[#2C1E16] transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(skill)}
                      aria-label={`Delete ${skill.name}`}
                      className="p-1.5 text-[#8A786B] hover:text-[#8E3B2E] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {skill.description && (
                  <p className="text-xs text-[#726155] leading-relaxed">{skill.description}</p>
                )}
              </div>

              <div className="pt-3.5 border-t border-[#E3DACD] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono tabular-nums font-semibold text-[#2C1E16]">
                    Level {levelMeta.number} of 6
                  </span>
                  <span className="font-editorial text-sm text-[#8F6D36]">{levelMeta.label}</span>
                </div>

                <div
                  className="grid grid-cols-6 gap-1.5"
                  role="img"
                  aria-label={`Level ${levelMeta.number} out of 6: ${levelMeta.label}`}
                >
                  {Array.from({ length: 6 }, (_, stepIdx) => (
                    <span
                      key={stepIdx}
                      className={`h-1 rounded-xs transition-colors ${
                        stepIdx < levelMeta.number ? 'bg-[#B89352]' : 'bg-[#ECE3D5]'
                      }`}
                    />
                  ))}
                </div>

                <div className="pt-1">
                  <label className="sr-only">Skill level for {skill.name}</label>
                  <select
                    value={skill.level}
                    onChange={(e) => onLevelChange(skill, e.target.value as SkillLevel)}
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-xs text-[#2C1E16]"
                  >
                    {SKILL_LEVELS.map((lvl, levelIdx) => (
                      <option key={lvl} value={lvl}>
                        Level {levelIdx + 1} — {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </motion.article>
          );
        })}
      </div>
      <SortableDragPreview label={activeLabel} previewRef={previewRef} />
    </>
  );
};

export const SkillsPage: React.FC = () => {
  const {
    profile,
    skills,
    technicalSkills,
    codingProfiles,
    isEditVerified,
    requestOwnerAction,
    upsertSkill,
    reorderSkills,
    removeSkill,
    updateCodingProfile,
    reorderCodingProfiles,
    showToast,
  } = usePortfolio();

  const [editingSkill, setEditingSkill] = useState<SkillItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SkillItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reordering, setReordering] = useState(false);

  const [editingCp, setEditingCp] = useState<CodingProfile | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const advancedTechnical = useMemo(
    () =>
      technicalSkills
        .filter((s) => s.level === 'Advanced')
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [technicalSkills],
  );
  const inProgressTechnical = useMemo(
    () =>
      technicalSkills
        .filter((s) => s.level !== 'Advanced')
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [technicalSkills],
  );
  const softSkills = useMemo(
    () =>
      skills
        .filter((s) => s.category === 'soft')
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [skills],
  );
  const sortedCodingProfiles = useMemo(
    () => [...codingProfiles].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [codingProfiles],
  );

  const handleRequestReorderVerify = useCallback(() => {
    requestOwnerAction(() => showToast('Owner verified. Drag any skill handle to reorder.'));
  }, [requestOwnerAction, showToast]);

  const handleReorderTechnicalGroup = useCallback(
    async (nextGroupSkills: SkillItem[]) => {
      if (reordering) return;
      setReordering(true);
      try {
        const orderedTechnical = [...technicalSkills].sort(
          (a, b) => a.order - b.order || a.id.localeCompare(b.id),
        );
        const groupIdSet = new Set(nextGroupSkills.map((s) => s.id));
        let cursor = 0;
        const replaced = orderedTechnical.map((item) => {
          if (groupIdSet.has(item.id)) {
            const replacement = nextGroupSkills[cursor];
            cursor += 1;
            return replacement;
          }
          return item;
        });
        const updatedTechnical = replaced.map((item, idx) => ({
          ...item,
          order: idx + 1,
        }));
        await reorderSkills(updatedTechnical, 'Technical skills order saved.');
      } catch {
        // Error toast and rollback handled by PortfolioContext
      } finally {
        setReordering(false);
      }
    },
    [reorderSkills, reordering, technicalSkills],
  );

  const handleReorderSoftSkills = useCallback(
    async (nextSoftSkills: SkillItem[]) => {
      if (reordering) return;
      setReordering(true);
      try {
        const updatedSoft = nextSoftSkills.map((item, idx) => ({
          ...item,
          order: idx + 1,
        }));
        await reorderSkills(updatedSoft, 'Soft skills order saved.');
      } catch {
        // Error toast and rollback handled by PortfolioContext
      } finally {
        setReordering(false);
      }
    },
    [reorderSkills, reordering],
  );

  const getSoftSkillLabel = useCallback((skill: SkillItem) => skill.name, []);
  const {
    containerRef: softContainerRef,
    previewRef: softPreviewRef,
    activeId: activeSoftId,
    overId: overSoftId,
    activeLabel: activeSoftLabel,
    getItemProps: getSoftItemProps,
    getHandleProps: getSoftHandleProps,
  } = useSortableGrid({
    items: softSkills,
    enabled: isEditVerified && !saving && !deleting && !reordering && softSkills.length > 1,
    getLabel: getSoftSkillLabel,
    onReorder: handleReorderSoftSkills,
  });

  const handleRequestCodingProfileReorderVerify = useCallback(() => {
    requestOwnerAction(() =>
      showToast('Owner verified. Drag any coding profile handle to reorder.'),
    );
  }, [requestOwnerAction, showToast]);

  const handleReorderCodingProfiles = useCallback(
    async (nextProfiles: CodingProfile[]) => {
      if (reordering) return;
      setReordering(true);
      try {
        const updatedProfiles = nextProfiles.map((item, idx) => ({
          ...item,
          order: idx + 1,
        }));
        await reorderCodingProfiles(updatedProfiles, 'Coding profile order saved.');
      } catch {
        // Error toast and rollback handled by PortfolioContext
      } finally {
        setReordering(false);
      }
    },
    [reorderCodingProfiles, reordering],
  );

  const getCodingProfileLabel = useCallback((cp: CodingProfile) => cp.platform, []);
  const {
    containerRef: cpContainerRef,
    previewRef: cpPreviewRef,
    activeId: activeCpId,
    overId: overCpId,
    activeLabel: activeCpLabel,
    getItemProps: getCpItemProps,
    getHandleProps: getCpHandleProps,
  } = useSortableGrid({
    items: sortedCodingProfiles,
    enabled:
      isEditVerified && !saving && !deleting && !reordering && sortedCodingProfiles.length > 1,
    getLabel: getCodingProfileLabel,
    onReorder: handleReorderCodingProfiles,
  });

  useEffect(() => {
    if (!deleteTarget && !editingSkill && !editingCp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteTarget && !deleting) setDeleteTarget(null);
        else if (editingSkill && !saving) setEditingSkill(null);
        else if (editingCp && !saving) setEditingCp(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteTarget, deleting, editingSkill, editingCp, saving]);

  const openSkillModal = (skill?: SkillItem) => {
    setFormError(null);
    if (skill) {
      setEditingSkill({
        ...skill,
        subGroup: skill.subGroup || resolveTechnicalGroup(skill),
      });
    } else {
      setEditingSkill({
        id: `skill-${Date.now()}`,
        name: '',
        category: 'technical',
        subGroup: 'languages',
        level: 'Intermediate',
        description: '',
        order: Math.max(0, ...technicalSkills.map((s) => s.order)) + 1,
        isPublic: true,
      });
    }
  };

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSkill) return;
    setFormError(null);

    const trimmedName = editingSkill.name.trim();
    if (!trimmedName) {
      setFormError('Skill name is required.');
      return;
    }

    const duplicate = skills.some(
      (s) =>
        s.id !== editingSkill.id &&
        s.category === editingSkill.category &&
        s.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      setFormError(`${trimmedName} already exists in this category.`);
      return;
    }

    const exists = skills.some((s) => s.id === editingSkill.id);
    const nextOrder = exists
      ? editingSkill.order
      : Math.max(
          0,
          ...skills.filter((s) => s.category === editingSkill.category).map((s) => s.order),
        ) + 1;

    setSaving(true);
    try {
      await upsertSkill({
        ...editingSkill,
        name: editingSkill.name.trim(),
        description: editingSkill.description.trim(),
        order: nextOrder,
        subGroup:
          editingSkill.category === 'technical'
            ? editingSkill.subGroup || 'other'
            : undefined,
      });
      setEditingSkill(null);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Unable to save skill.';
      setFormError(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteSkill = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await removeSkill(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Unable to delete skill.';
      showToast(msg);
    } finally {
      setDeleting(false);
    }
  };

  const handleLevelChange = async (skill: SkillItem, nextLevel: SkillLevel) => {
    try {
      await upsertSkill({ ...skill, level: nextLevel });
    } catch (err) {
      showToast(
        err instanceof Error && err.message ? err.message : 'Unable to update skill level.',
      );
    }
  };

  const handleSaveCodingProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCp) return;
    setFormError(null);

    if (!isValidPortfolioUrl(editingCp.profileUrl)) {
      setFormError('Profile URL must start with https:// or http://.');
      return;
    }

    setSaving(true);
    try {
      await updateCodingProfile(editingCp);
      setEditingCp(null);
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : 'Unable to update coding profile.';
      setFormError(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const renderCategorizedTechnicalGroups = (pool: SkillItem[]) => {
    return (
      <div className="space-y-12">
        {TECHNICAL_GROUPS.map((group) => {
          const groupSkills = pool
            .filter((s) => resolveTechnicalGroup(s) === group.id)
            .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

          if (groupSkills.length === 0) return null;

          return (
            <div key={group.id} className="space-y-5">
              <div className="border-b border-[#E3DACD] pb-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                  {group.title}
                </h3>
                <p className="text-xs text-[#726155]">{group.subtitle}</p>
              </div>

              <SortableTechnicalGroupGrid
                groupSkills={groupSkills}
                isEditVerified={isEditVerified}
                disabled={saving || deleting || reordering}
                reordering={reordering}
                onRequestVerify={handleRequestReorderVerify}
                onReorder={handleReorderTechnicalGroup}
                onEdit={(skill) => requestOwnerAction(() => openSkillModal(skill))}
                onDelete={(skill) => requestOwnerAction(() => setDeleteTarget(skill))}
                onLevelChange={(skill, nextLevel) =>
                  requestOwnerAction(() => void handleLevelChange(skill, nextLevel))
                }
              />
            </div>
          );
        })}
      </div>
    );
  };

  const isExistingSkill = editingSkill ? skills.some((s) => s.id === editingSkill.id) : false;

  return (
    <div className="space-y-20 pt-8 sm:pt-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E3DACD] pb-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#8F6D36]">Capabilities &amp; Profiles</p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2C1E16]">
            Skills &amp; <span className="font-editorial text-[#8F6D36]">proficiency</span> overview.
          </h1>
          <p className="text-sm text-[#726155] max-w-2xl">
            Structured across a six-tier proficiency scale from Beginner (Level 1) to Advanced (Level 6). Level 6 skills appear in Technical Skills, while Levels 1–5 are tracked under Skills in Progress.
          </p>
        </div>

        <button
          type="button"
          onClick={() => requestOwnerAction(() => openSkillModal())}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Skill
        </button>
      </div>

      {/* 1. Technical Skills (Level 6 Advanced Only) */}
      <section className="space-y-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-1">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
              Technical Skills
            </h2>
            <p className="text-sm text-[#726155]">
              Technologies mastered at Level 6 (Advanced) proficiency.
            </p>
          </div>

          {/* 6-Level Scale Reference Legend */}
          <div
            aria-label="Six-tier skill level scale"
            className="rounded-2xl border border-[#E3DACD] bg-[#F3EDE2]/75 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#5A4A3F]"
          >
            {SKILL_LEVELS.map((lvl, idx) => (
              <span key={lvl} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="font-mono tabular-nums font-semibold text-[#8F6D36]">
                  L{idx + 1}
                </span>
                <span>{lvl}</span>
              </span>
            ))}
          </div>
        </div>

        {advancedTechnical.length === 0 ? (
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-7 text-sm text-[#726155]">
            No technical skills are currently at Level 6 (Advanced). Active skills across Programming Languages, Frontend Development, and Database are tracked below under Skills in Progress.
          </div>
        ) : (
          renderCategorizedTechnicalGroups(advancedTechnical)
        )}
      </section>

      {/* 2. Skills in Progress (Levels 1-5) */}
      <section className="space-y-10 border-t border-[#E3DACD] pt-12">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
            Skills in Progress
          </h2>
          <p className="text-sm text-[#726155]">
            Technical skills currently progressing through Levels 1 to 5 toward Advanced mastery.
          </p>
        </div>

        {inProgressTechnical.length === 0 ? (
          <div className="rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 text-sm text-[#726155]">
            All tracked technical skills have reached Level 6 (Advanced).
          </div>
        ) : (
          renderCategorizedTechnicalGroups(inProgressTechnical)
        )}
      </section>

      {/* 3. Soft Skills Section */}
      <section className="space-y-6 border-t border-[#E3DACD] pt-12">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
            Soft Skills
          </h2>
          <p className="text-sm text-[#726155]">
            Interpersonal, collaborative, and problem-solving strengths rated on the six-level scale.
          </p>
        </div>

        <div
          ref={softContainerRef}
          data-sortable-container=""
          className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {softSkills.map((item, idx) => {
            const levelMeta = LEVEL_INFO[item.level] || LEVEL_INFO.Intermediate;
            const isDragging = activeSoftId === item.id;
            const isDropTarget = overSoftId === item.id;
            const canShowHandle = softSkills.length > 1;
            const handleProps = getSoftHandleProps(item, idx);
            return (
              <motion.div
                key={item.id}
                layout="position"
                transition={{ layout: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
                {...getSoftItemProps(item.id)}
                className={`relative rounded-2xl border p-6 flex flex-col justify-between gap-4 transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
                  isDragging
                    ? 'border-dashed border-[#B89352] bg-[#FFFDF9] opacity-45 scale-[0.99] shadow-none'
                    : isDropTarget
                      ? 'border-[#B89352] bg-[#FBF8F3] ring-2 ring-[#B89352]/45 shadow-[0_12px_28px_rgba(44,30,22,0.1)]'
                      : 'border-[#E3DACD] bg-[#FFFDF9] shadow-[0_4px_18px_rgba(44,30,22,0.025)] hover:-translate-y-0.5 hover:border-[#B89352]/70'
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
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-[#2C1E16]">
                      {item.name}
                    </h3>
                    <div className="flex items-center gap-1 shrink-0">
                      {canShowHandle && (
                        <button
                          type="button"
                          disabled={reordering}
                          {...handleProps}
                          onClick={!isEditVerified ? handleRequestReorderVerify : undefined}
                          aria-label={`Reorder ${item.name}`}
                          title={
                            isEditVerified
                              ? 'Drag to reorder (or use arrow keys)'
                              : 'Verify owner access to reorder'
                          }
                          className={`p-1 rounded-lg text-[#8A786B] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors touch-none select-none disabled:opacity-40 ${
                            isEditVerified ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          }`}
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => requestOwnerAction(() => openSkillModal(item))}
                        aria-label={`Edit ${item.name}`}
                        className="p-1 text-[#8A786B] hover:text-[#2C1E16]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => requestOwnerAction(() => setDeleteTarget(item))}
                        aria-label={`Delete ${item.name}`}
                        className="p-1 text-[#8A786B] hover:text-[#8E3B2E]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {item.description && (
                    <p className="text-xs text-[#726155] leading-relaxed">{item.description}</p>
                  )}
                </div>

                <div className="pt-3.5 border-t border-[#E3DACD] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono tabular-nums font-semibold text-[#2C1E16]">
                      Level {levelMeta.number} of 6
                    </span>
                    <span className="font-editorial text-sm text-[#8F6D36]">
                      {levelMeta.label}
                    </span>
                  </div>

                  <div
                    className="grid grid-cols-6 gap-1.5"
                    role="img"
                    aria-label={`Level ${levelMeta.number} out of 6: ${levelMeta.label}`}
                  >
                    {Array.from({ length: 6 }, (_, stepIdx) => (
                      <span
                        key={stepIdx}
                        className={`h-1 rounded-xs transition-colors ${
                          stepIdx < levelMeta.number ? 'bg-[#B89352]' : 'bg-[#ECE3D5]'
                        }`}
                      />
                    ))}
                  </div>

                  <select
                    value={item.level}
                    onChange={(e) => {
                      const nextLevel = e.target.value as SkillLevel;
                      requestOwnerAction(() => void handleLevelChange(item, nextLevel));
                    }}
                    className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-1.5 text-xs text-[#2C1E16]"
                  >
                    {SKILL_LEVELS.map((lvl, idx) => (
                      <option key={lvl} value={lvl}>
                        Level {idx + 1} — {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </motion.div>
            );
          })}
        </div>
        <SortableDragPreview label={activeSoftLabel} previewRef={softPreviewRef} />
      </section>

      {/* 4. Coding & Problem-Solving Profiles */}
      <section className="space-y-6 border-t border-[#E3DACD] pt-12">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
            Coding Profiles
          </h2>
          <p className="text-sm text-[#726155]">
            Verified competitive programming and coding practice profiles across seven platforms.
          </p>
        </div>

        <div
          ref={cpContainerRef}
          data-sortable-container=""
          className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
        >
          {sortedCodingProfiles.map((cp, idx) => {
            const verified = VERIFIED_CODING_PROFILES[cp.platform];
            const displayUsername = cp.username || verified?.username || '';
            const targetUrl = cp.profileUrl || verified?.url || '';
            const isDragging = activeCpId === cp.id;
            const isDropTarget = overCpId === cp.id;
            const canShowHandle = sortedCodingProfiles.length > 1;
            const handleProps = getCpHandleProps(cp, idx);

            return (
              <motion.div
                key={cp.id}
                layout="position"
                transition={{ layout: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } }}
                {...getCpItemProps(cp.id)}
                className={`relative h-full rounded-2xl border p-5 flex flex-col justify-between gap-5 transition-[border-color,background-color,box-shadow,opacity] duration-200 ${
                  isDragging
                    ? 'border-dashed border-[#B89352] bg-[#FFFDF9] opacity-45 scale-[0.99] shadow-none'
                    : isDropTarget
                      ? 'border-[#B89352] bg-[#FBF8F3] ring-2 ring-[#B89352]/45 shadow-[0_12px_28px_rgba(44,30,22,0.1)]'
                      : 'border-[#E3DACD] bg-[#FFFDF9] shadow-[0_4px_16px_rgba(44,30,22,0.025)] hover:-translate-y-0.5 hover:border-[#B89352]/70'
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
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl border border-[#D6CABB] bg-[#F3EDE2] flex items-center justify-center shrink-0">
                        <PlatformLogo platform={cp.platform} />
                      </div>
                      <h3 className="font-display text-sm font-semibold text-[#2C1E16] truncate">
                        {cp.platform}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {canShowHandle && (
                        <button
                          type="button"
                          disabled={reordering}
                          {...handleProps}
                          onClick={!isEditVerified ? handleRequestCodingProfileReorderVerify : undefined}
                          aria-label={`Reorder ${cp.platform} profile`}
                          title={
                            isEditVerified
                              ? 'Drag to reorder (or use arrow keys)'
                              : 'Verify owner access to reorder'
                          }
                          className={`p-1 rounded-lg text-[#8A786B] hover:text-[#2C1E16] hover:bg-[#F3EDE2] transition-colors touch-none select-none disabled:opacity-40 ${
                            isEditVerified ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          }`}
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          requestOwnerAction(() => {
                            setFormError(null);
                            setEditingCp({
                              ...cp,
                              username: displayUsername,
                              profileUrl: targetUrl,
                            });
                          })
                        }
                        aria-label={`Edit ${cp.platform} profile`}
                        className="p-1.5 text-[#8A786B] hover:text-[#2C1E16] transition-colors shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-[#E3DACD] pt-3 text-xs space-y-1">
                    <p className="text-[#8A786B]">Username</p>
                    <p className="font-medium text-[#2C1E16] truncate" title={displayUsername}>
                      {displayUsername}
                    </p>
                  </div>
                </div>

                <a
                  href={targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full px-4 py-2.5 text-xs font-medium rounded-full border border-[#D6CABB] bg-[#FBF8F3] text-[#2C1E16] hover:border-[#B89352] hover:bg-[#F3EDE2] transition-colors whitespace-nowrap"
                >
                  View Profile
                  <ExternalLink className="w-3.5 h-3.5 text-[#8F6D36]" />
                </a>
              </motion.div>
            );
          })}
        </div>
        <SortableDragPreview label={activeCpLabel} previewRef={cpPreviewRef} />
      </section>

      {/* 5. Separate GitHub Profile Section */}
      <section className="border-t border-[#E3DACD] pt-12 space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
            GitHub Profile
          </h2>
          <p className="text-sm text-[#726155]">
            Source code repositories, project builds, and ongoing development work.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] p-7 sm:p-9 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl border border-[#D6CABB] bg-[#FFFDF9] flex items-center justify-center shrink-0">
              <GitHubOfficialLogo />
            </div>
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-[#8F6D36]">Code &amp; Repositories</p>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#2C1E16]">
                GitHub — {profile.name}
              </h3>
              <p className="text-xs sm:text-sm font-mono text-[#5A4A3F] break-all">
                {profile.githubUrl}
              </p>
            </div>
          </div>

          <a
            href={profile.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            View GitHub Profile
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </section>

      {/* 6. Separate LinkedIn Profile Section */}
      <section className="border-t border-[#E3DACD] pt-12 space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#2C1E16]">
            LinkedIn Profile
          </h2>
          <p className="text-sm text-[#726155]">
            Professional background, academic updates, and software engineering connections.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E3DACD] bg-[#F3EDE2] p-7 sm:p-9 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl border border-[#D6CABB] bg-[#FFFDF9] flex items-center justify-center shrink-0">
              <LinkedInOfficialLogo />
            </div>
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-[#8F6D36]">Professional Network</p>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#2C1E16]">
                LinkedIn — {profile.name}
              </h3>
              <p className="text-xs sm:text-sm font-mono text-[#5A4A3F] break-all">
                {profile.linkedinUrl || 'https://www.linkedin.com/in/arjun18062008'}
              </p>
            </div>
          </div>

          <a
            href={profile.linkedinUrl || 'https://www.linkedin.com/in/arjun18062008'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            View LinkedIn Profile
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </section>

      {/* Owner-Only Add/Edit Skill Modal */}
      {editingSkill && isEditVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isExistingSkill ? `Edit ${editingSkill.name}` : 'Add Skill'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => void handleSaveSkill(e)}
            className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.16)]"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                {isExistingSkill ? `Edit ${editingSkill.name}` : 'Add Skill'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSkill(null)}
                aria-label="Close skill modal"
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
              <label className="text-xs font-medium text-[#726155]">Skill Name</label>
              <input
                type="text"
                required
                value={editingSkill.name}
                onChange={(e) => setEditingSkill({ ...editingSkill, name: e.target.value })}
                placeholder="e.g., TypeScript"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Section</label>
                <select
                  value={editingSkill.category}
                  onChange={(e) =>
                    setEditingSkill({
                      ...editingSkill,
                      category: e.target.value as SkillCategory,
                    })
                  }
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-sm text-[#2C1E16]"
                >
                  <option value="technical">Technical Skill</option>
                  <option value="soft">Soft Skill</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Proficiency Level</label>
                <select
                  value={editingSkill.level}
                  onChange={(e) =>
                    setEditingSkill({ ...editingSkill, level: e.target.value as SkillLevel })
                  }
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-sm text-[#2C1E16]"
                >
                  {SKILL_LEVELS.map((lvl, idx) => (
                    <option key={lvl} value={lvl}>
                      L{idx + 1} — {lvl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {editingSkill.category === 'technical' && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#726155]">Technical Category</label>
                <select
                  value={editingSkill.subGroup || 'other'}
                  onChange={(e) =>
                    setEditingSkill({
                      ...editingSkill,
                      subGroup: e.target.value as TechnicalSubGroup,
                    })
                  }
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3 py-2 text-sm text-[#2C1E16]"
                >
                  <option value="languages">Programming Languages</option>
                  <option value="frontend">Frontend Development</option>
                  <option value="database">Database</option>
                  <option value="other">Additional Technologies</option>
                </select>
                <p className="text-[11px] text-[#726155]">
                  Level 6 (Advanced) appears in Technical Skills; Levels 1–5 appear in Skills in
                  Progress.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Description (Optional)</label>
              <textarea
                rows={2}
                value={editingSkill.description}
                onChange={(e) =>
                  setEditingSkill({ ...editingSkill, description: e.target.value })
                }
                placeholder="Brief context or application"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
              <button
                type="button"
                onClick={() => setEditingSkill(null)}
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
                {saving ? 'Saving...' : isExistingSkill ? 'Save Skill' : 'Add Skill'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Owner-Only Delete Skill Confirmation Dialog */}
      {deleteTarget && isEditVerified && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-skill-title"
          aria-describedby="delete-skill-desc"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/45 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-5 shadow-[0_24px_64px_rgba(44,30,22,0.18)]">
            <div className="space-y-2">
              <h3 id="delete-skill-title" className="font-display text-lg font-semibold text-[#2C1E16]">
                Delete {deleteTarget.name}?
              </h3>
              <p id="delete-skill-desc" className="text-sm text-[#726155] leading-relaxed">
                Are you sure you want to remove{' '}
                <span className="font-medium text-[#2C1E16]">{deleteTarget.name}</span> from your
                portfolio skills? This will also update the Skills count on your About page.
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
                onClick={() => void handleConfirmDeleteSkill()}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium rounded-full bg-[#8E3B2E] text-[#FBF8F3] hover:bg-[#742E23] disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Deleting...' : 'Delete Skill'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner-Only Edit Coding Platform Modal */}
      {editingCp && isEditVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit ${editingCp.platform}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2C1E16]/40 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={(e) => void handleSaveCodingProfile(e)}
            className="w-full max-w-md rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 space-y-4 shadow-[0_24px_64px_rgba(44,30,22,0.16)]"
          >
            <div className="flex items-center justify-between border-b border-[#E3DACD] pb-3">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                Update {editingCp.platform}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCp(null)}
                aria-label="Close coding profile modal"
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
              <label className="text-xs font-medium text-[#726155]">Username</label>
              <input
                type="text"
                value={editingCp.username}
                onChange={(e) => setEditingCp({ ...editingCp, username: e.target.value })}
                placeholder="Your platform username"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#726155]">Profile URL</label>
              <input
                type="url"
                value={editingCp.profileUrl}
                onChange={(e) => setEditingCp({ ...editingCp, profileUrl: e.target.value })}
                placeholder="https://..."
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2 text-sm text-[#2C1E16]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-[#E3DACD]">
              <button
                type="button"
                onClick={() => setEditingCp(null)}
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
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
