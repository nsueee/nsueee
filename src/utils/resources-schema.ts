export type MaterialFolderId =
  | 'slides'
  | 'assignments'
  | 'questions-quiz'
  | 'questions-mid'
  | 'questions-final'
  | 'lab-reports'
  | 'simulation'
  | 'research-project';

export interface MaterialFolderDef {
  id: MaterialFolderId;
  label: string;
  shortLabel: string;
  parent?: 'questions';
  requiresLab?: boolean;
  optionalNote?: string;
  description: string;
}

export const MATERIAL_FOLDERS: MaterialFolderDef[] = [
  {
    id: 'slides',
    label: 'Course Slides',
    shortLabel: 'Course Slides',
    description: 'Lecture slides, handouts, and class notes.'
  },
  {
    id: 'assignments',
    label: 'Assignments',
    shortLabel: 'Assignments',
    optionalNote: 'If any',
    description: 'Homework sheets, problem sets, and assignment PDFs.'
  },
  {
    id: 'questions-quiz',
    label: 'Questions / Quiz',
    shortLabel: 'Quiz',
    parent: 'questions',
    description: 'Past quizzes, class tests, and solutions.'
  },
  {
    id: 'questions-mid',
    label: 'Questions / Mid',
    shortLabel: 'Mid',
    parent: 'questions',
    description: 'Midterm question papers and practice sets.'
  },
  {
    id: 'questions-final',
    label: 'Questions / Final',
    shortLabel: 'Final',
    parent: 'questions',
    description: 'Final exam papers and solutions.'
  },
  {
    id: 'lab-reports',
    label: 'Lab Reports',
    shortLabel: 'Lab Reports',
    requiresLab: true,
    description: 'Lab manuals, experiment sheets, and report guides.'
  },
  {
    id: 'simulation',
    label: 'Simulation',
    shortLabel: 'Simulation',
    description: 'MATLAB, Simulink, PSpice, Multisim, Proteus, or HDL files.'
  },
  {
    id: 'research-project',
    label: 'Research Project',
    shortLabel: 'Research Project',
    description: 'Course projects, papers, proposals, and presentations.'
  }
];

export interface EeeCourseInfo {
  code: string;
  slug: string;
  title: string;
  credits: number;
  semester: number | string;
  category: string;
  hasLab: boolean;
  labCode: string | null;
  trail: string | null;
}

export interface ResourceFileItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  uploadedByLabel: string;
  downloadUrl: string;
  viewUrl?: string;
}

export interface FacultyFolderItem {
  key: string; // normalized lowercase key for case-insensitive uniqueness
  name: string; // display name chosen by creator (e.g. "KMM", "LIh")
  createdAt: string;
  fileCount: number;
  folderCounts: Partial<Record<MaterialFolderId, number>>;
}

export interface CourseResourceSummary {
  courseCode: string;
  facultyCount: number;
  fileCount: number;
}

export const COURSE_RESOURCES_MAX_NAME_LEN = 24;
export const FACULTY_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,23}$/;

export function normalizeFacultyKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanFacultyDisplay(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function isValidFacultyName(raw: string): boolean {
  const cleaned = cleanFacultyDisplay(raw);
  return cleaned.length >= 2 && cleaned.length <= COURSE_RESOURCES_MAX_NAME_LEN && FACULTY_NAME_RE.test(cleaned);
}

export function toCourseSlug(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function getFoldersForCourse(hasLab: boolean): MaterialFolderDef[] {
  return MATERIAL_FOLDERS.filter((f) => !f.requiresLab || hasLab);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Dhaka'
  }).format(d);
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    return host === 'drive.google.com' || host === 'docs.google.com';
  } catch {
    return false;
  }
}

export function isNsuEmail(email: string, hd?: string): boolean {
  const norm = email.trim().toLowerCase();
  if (!norm.endsWith('@northsouth.edu')) return false;
  if (hd !== undefined && hd.trim().toLowerCase() !== 'northsouth.edu') return false;
  return true;
}

export function extractFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx < 0 || idx === filename.length - 1) return 'FILE';
  const ext = filename.slice(idx + 1).toUpperCase();
  return ext.length <= 6 ? ext : ext.slice(0, 6);
}
