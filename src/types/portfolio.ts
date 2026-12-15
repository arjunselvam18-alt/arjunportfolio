export type PageId =
  | 'home'
  | 'about'
  | 'skills'
  | 'learning'
  | 'projects'
  | 'education'
  | 'certificates'
  | 'contact'
  | 'resume';

export type AppRoute = PageId | 'admin-login' | 'admin-dashboard';

export type SkillLevel =
  | 'Beginner'
  | 'Elementary'
  | 'Pre-Intermediate'
  | 'Intermediate'
  | 'Upper-Intermediate'
  | 'Advanced';

export const SKILL_LEVELS: SkillLevel[] = [
  'Beginner',
  'Elementary',
  'Pre-Intermediate',
  'Intermediate',
  'Upper-Intermediate',
  'Advanced',
];

export type SkillCategory = 'technical' | 'learning' | 'soft';

export type TechnicalSubGroup = 'languages' | 'frontend' | 'database' | 'other';

export type LearningStatus = 'Currently Learning' | 'Currently Exploring' | 'Completed';

export type CertificateCategory = 'certificate' | 'achievement' | 'workshop';

export type HomeSecondaryTarget = 'resume-download' | PageId;

export interface PortfolioProfile {
  name: string;
  role: string;
  headline: string;
  intro: string;
  bio: string;
  location: string;
  email: string;
  githubUrl: string;
  linkedinUrl: string;
  avatarUrl: string;
  careerGoals: string;
  availability: string;
  technicalInterests: string[];
  strengths: string[];
  primaryCtaLabel?: string;
  primaryCtaTarget?: PageId;
  secondaryCtaLabel?: string;
  secondaryCtaTarget?: HomeSecondaryTarget;
  heroCohortLabel?: string;
  heroHighlightAvailability?: string;
}

export interface SkillItem {
  id: string;
  name: string;
  category: SkillCategory;
  level: SkillLevel;
  description: string;
  order: number;
  isPublic: boolean;
  subGroup?: TechnicalSubGroup;
  learningCategory?: string;
  learningStatus?: LearningStatus;
  icon?: string;
}

export interface CodingProfile {
  id: string;
  platform: string;
  username: string;
  profileUrl: string;
  order: number;
  isPublic: boolean;
}

export interface ProjectItem {
  id: string;
  title: string;
  shortDescription: string;
  fullDetails: string;
  technologies: string[];
  status: string;
  githubUrl: string;
  liveUrl: string;
  imageUrl: string;
  featured: boolean;
  order: number;
  isPublic: boolean;
  createdAt?: unknown;
  overview?: string;
  problemStatement?: string;
  solution?: string;
  keyFeatures?: string[];
  roleIntro?: string;
  roleContributions?: string[];
  challengesAndLearning?: string[];
  statusDetail?: string;
}

export interface EducationProfile {
  tenthSchoolName: string;
  tenthPercentage: string;
  tenthMarksheetUrl: string;
  tenthMarksheetName: string;
  twelfthSchoolName: string;
  twelfthPercentage: string;
  twelfthMarksheetUrl: string;
  twelfthMarksheetName: string;
  collegeName: string;
  collegeLocation?: string;
  degree: string;
  duration: string;
  currentYear: string;
  currentCgpa: string;
}

export interface SemesterRecord {
  id: string;
  semesterNumber: number;
  sgpa: string;
  marksheetUrl: string;
  marksheetName: string;
  isPublic: boolean;
}

export interface CertificateItem {
  id: string;
  title: string;
  category: CertificateCategory;
  organization: string;
  issueDate: string;
  fileUrl: string;
  certificateUrl: string;
  description: string;
  isPublic: boolean;
  createdAt?: unknown;
}

export interface ResumeDocument {
  fileName: string;
  fileUrl: string;
  updatedAtLabel?: string;
}

export interface SharedProfilePhoto {
  url: string | null;
  fileName?: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes?: number;
  updatedAt?: string;
  source: 'cloud' | 'local' | 'default' | 'deleted';
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAtLabel: string;
}

export const BLUEPRINT_LIMITS = {
  NAME: 100,
  ROLE: 120,
  HEADLINE: 200,
  INTRO: 800,
  BIO: 2000,
  LOCATION: 120,
  EMAIL: 160,
  URL: 400,
  LONG_URL: 1000,
  GOALS: 1000,
  AVAILABILITY: 200,
  CTA_LABEL: 60,
  COHORT_LABEL: 80,
  SKILL_NAME: 100,
  SKILL_DESC: 300,
  LEARNING_CATEGORY: 80,
  LEARNING_ICON: 40,
  PROJECT_TITLE: 120,
  PROJECT_SHORT: 500,
  PROJECT_DETAILS: 3000,
  PROJECT_SECTION: 1500,
  PROJECT_STATUS_DETAIL: 1000,
  STATUS: 60,
  SCHOOL_NAME: 200,
  PERCENTAGE: 30,
  FILENAME: 160,
  CERT_TITLE: 160,
  CERT_ORG: 160,
  CERT_DATE: 60,
  CERT_DESC: 600,
  MESSAGE_SUBJECT: 160,
  MESSAGE_BODY: 2000,
} as const;
