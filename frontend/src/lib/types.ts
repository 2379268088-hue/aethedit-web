export type TopicId = 'projects' | 'code' | 'photos' | 'reminder';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export interface Pagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface AuthLoginRequest {
  password: string;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  passwordConfigured: boolean;
}

export interface ExifInfo {
  camera: string;
  lens: string;
  focalLength: string;
  aperture: string;
  shutterSpeed: string;
  iso: string;
  takenAt: string;
}

export interface UploadResult {
  id: string;
  url: string;
  thumbUrl: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  aspectRatio: number;
  exif: ExifInfo;
  textContent: string | null;
}

export interface ProjectFields {
  title: string;
  subtitle: string;
  summary: string;
  contentMd: string;
  coverUrl: string;
  canvasPreset: 'wind' | 'winter' | null;
  galleryUrls: string[];
  tags: string[];
  year: number;
  status: 'completed' | 'in_progress' | 'archived';
  repoUrl: string;
  demoUrl: string;
  featured: boolean;
  sortOrder: number;
}

export interface ProjectCreate extends ProjectFields {
  slug: string;
  id?: string | null;
}

export type ProjectUpdate = ProjectFields;

export interface Project extends ProjectFields {
  id: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectListResponse {
  items: Project[];
  pagination: Pagination;
}

export interface CodeNoteFields {
  title: string;
  subtitle: string;
  language: string;
  summary: string;
  codeSnippet: string;
  analysisMd: string;
  interactiveDemo: 'inertia' | null;
  diagramUrl: string;
  repoUrl: string;
  filePath: string;
  tags: string[];
  sourceType: 'manual' | 'agent';
  featured: boolean;
  sortOrder: number;
}

export interface CodeNoteCreate extends CodeNoteFields {
  id?: string | null;
  slug: string;
}

export type CodeNoteUpdate = CodeNoteFields;

export interface CodeNote extends CodeNoteFields {
  id: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}

export interface CodeNoteListResponse {
  items: CodeNote[];
  pagination: Pagination;
}

export interface CodeAgentStatusResponse {
  available: boolean;
  endpoint: string;
}

export interface CodeAgentIngestRequest {
  title: string;
  content: string;
  filePath: string;
  language: string;
}

export interface CodeAgentTriggerRequest {
  prompt: string;
  filePath: string;
}

export interface PhotoFields {
  title: string;
  caption: string;
  location: string;
  takenAt: string;
  series: string;
  imageUrl: string;
  thumbUrl: string;
  canvasPreset: 'window' | 'breath' | null;
  width: number;
  height: number;
  aspectRatio: number;
  camera: string;
  lens: string;
  focalLength: string;
  aperture: string;
  shutterSpeed: string;
  iso: string;
  featured: boolean;
  sortOrder: number;
}

export interface PhotoCreate extends PhotoFields {
  id?: string | null;
}

export type PhotoUpdate = PhotoFields;

export interface Photo extends PhotoFields {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface PhotoListResponse {
  items: Photo[];
  pagination: Pagination;
}

export interface ReminderFields {
  category: string;
  title: string;
  body: string;
  noteDate: string;
  pinned: boolean;
  archived: boolean;
  sortOrder: number;
}

export interface ReminderCreate extends ReminderFields {
  id?: string | null;
}

export type ReminderUpdate = ReminderFields;

export interface Reminder extends ReminderFields {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderListResponse {
  items: Reminder[];
  pagination: Pagination;
}

export interface SiteSettings {
  aboutHeadline: string;
  aboutParagraphs: string[];
  aboutSignature: string;
  visitHeadline: string;
  visitIntro: string;
  bilibiliQrUrl: string;
  bilibiliLabel: string;
  bilibiliNote: string;
  xQrUrl: string;
  xLabel: string;
  xNote: string;
  updatedAt: string;
}

export type SiteSettingsUpdate = Omit<SiteSettings, 'updatedAt'>;

export interface PaginationQuery {
  page?: number;
  pageSize?: number;
  [key: string]: string | number | boolean | undefined;
}
