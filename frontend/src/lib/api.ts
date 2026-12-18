import {
  ApiError,
  type AuthLoginRequest,
  type AuthStatusResponse,
  type CodeAgentIngestRequest,
  type CodeAgentStatusResponse,
  type CodeAgentTriggerRequest,
  type CodeNote,
  type CodeNoteCreate,
  type CodeNoteListResponse,
  type CodeNoteUpdate,
  type PaginationQuery,
  type Photo,
  type PhotoCreate,
  type PhotoListResponse,
  type PhotoUpdate,
  type Project,
  type ProjectCreate,
  type ProjectListResponse,
  type ProjectUpdate,
  type Reminder,
  type ReminderCreate,
  type ReminderListResponse,
  type ReminderUpdate,
  type SiteSettings,
  type SiteSettingsUpdate,
  type UploadResult,
} from './types';

interface ErrorEnvelope {
  error?: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };
}

const API_BASE = '/api';

function queryString(query?: PaginationQuery): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let payload: unknown;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = undefined;
    }
  }

  if (!response.ok) {
    const envelope = payload as ErrorEnvelope | undefined;
    const error = envelope?.error;
    const code = typeof error?.code === 'string' ? error.code : 'http_error';
    const message =
      typeof error?.message === 'string'
        ? error.message
        : response.statusText || 'The request could not be completed.';
    throw new ApiError(response.status, code, message, error?.details);
  }

  return payload as T;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'same-origin',
    });
  } catch (error) {
    throw new ApiError(0, 'network_error', error instanceof Error ? error.message : 'Network request failed.');
  }
  return parseResponse<T>(response);
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

function withId(path: string, id: string): string {
  return `${path}/${encodeURIComponent(id)}`;
}

export const authApi = {
  me(): Promise<AuthStatusResponse> {
    return request<AuthStatusResponse>('/auth/me');
  },
  login(input: AuthLoginRequest): Promise<AuthStatusResponse> {
    return request<AuthStatusResponse>('/auth/login', { method: 'POST', body: jsonBody(input) });
  },
  logout(): Promise<AuthStatusResponse> {
    return request<AuthStatusResponse>('/auth/logout', { method: 'POST' });
  },
};

export const uploadsApi = {
  upload(file: File, category: string, onProgress?: (percentage: number) => void): Promise<UploadResult> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/uploads`);
      xhr.withCredentials = true;

      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      });

      xhr.addEventListener('load', () => {
        let payload: unknown;
        try {
          payload = xhr.responseText ? JSON.parse(xhr.responseText) as unknown : undefined;
        } catch {
          payload = undefined;
        }

        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload as UploadResult);
          return;
        }

        const error = (payload as ErrorEnvelope | undefined)?.error;
        reject(new ApiError(
          xhr.status,
          typeof error?.code === 'string' ? error.code : 'http_error',
          typeof error?.message === 'string' ? error.message : xhr.statusText || 'Upload failed.',
          error?.details,
        ));
      });

      xhr.addEventListener('error', () => reject(new ApiError(0, 'network_error', 'Upload request failed.')));
      xhr.addEventListener('abort', () => reject(new ApiError(0, 'request_aborted', 'Upload request was aborted.')));

      const form = new FormData();
      form.append('file', file);
      form.append('category', category);
      xhr.send(form);
    });
  },
};

export const projectsApi = {
  list(query?: PaginationQuery): Promise<ProjectListResponse> {
    return request<ProjectListResponse>(`/projects${queryString(query)}`);
  },
  get(id: string): Promise<Project> {
    return request<Project>(withId('/projects', id));
  },
  create(input: ProjectCreate): Promise<Project> {
    return request<Project>('/projects', { method: 'POST', body: jsonBody(input) });
  },
  update(id: string, input: ProjectUpdate): Promise<Project> {
    return request<Project>(withId('/projects', id), { method: 'PATCH', body: jsonBody(input) });
  },
  remove(id: string): Promise<void> {
    return request<void>(withId('/projects', id), { method: 'DELETE' });
  },
};

export const codeNotesApi = {
  list(query?: PaginationQuery): Promise<CodeNoteListResponse> {
    return request<CodeNoteListResponse>(`/code-notes${queryString(query)}`);
  },
  get(id: string): Promise<CodeNote> {
    return request<CodeNote>(withId('/code-notes', id));
  },
  create(input: CodeNoteCreate): Promise<CodeNote> {
    return request<CodeNote>('/code-notes', { method: 'POST', body: jsonBody(input) });
  },
  update(id: string, input: CodeNoteUpdate): Promise<CodeNote> {
    return request<CodeNote>(withId('/code-notes', id), { method: 'PATCH', body: jsonBody(input) });
  },
  remove(id: string): Promise<void> {
    return request<void>(withId('/code-notes', id), { method: 'DELETE' });
  },
  agentStatus(): Promise<CodeAgentStatusResponse> {
    return request<CodeAgentStatusResponse>('/code-agent/status');
  },
  agentIngest(input: CodeAgentIngestRequest): Promise<unknown> {
    return request<unknown>('/code-agent/ingest', { method: 'POST', body: jsonBody(input) });
  },
  agentTrigger(input: CodeAgentTriggerRequest): Promise<unknown> {
    return request<unknown>('/code-agent/trigger', { method: 'POST', body: jsonBody(input) });
  },
};

export const photosApi = {
  list(query?: PaginationQuery): Promise<PhotoListResponse> {
    return request<PhotoListResponse>(`/photos${queryString(query)}`);
  },
  get(id: string): Promise<Photo> {
    return request<Photo>(withId('/photos', id));
  },
  create(input: PhotoCreate): Promise<Photo> {
    return request<Photo>('/photos', { method: 'POST', body: jsonBody(input) });
  },
  update(id: string, input: PhotoUpdate): Promise<Photo> {
    return request<Photo>(withId('/photos', id), { method: 'PATCH', body: jsonBody(input) });
  },
  remove(id: string): Promise<void> {
    return request<void>(withId('/photos', id), { method: 'DELETE' });
  },
};

export const remindersApi = {
  list(query?: PaginationQuery): Promise<ReminderListResponse> {
    return request<ReminderListResponse>(`/reminders${queryString(query)}`);
  },
  create(input: ReminderCreate): Promise<Reminder> {
    return request<Reminder>('/reminders', { method: 'POST', body: jsonBody(input) });
  },
  update(id: string, input: ReminderUpdate): Promise<Reminder> {
    return request<Reminder>(withId('/reminders', id), { method: 'PATCH', body: jsonBody(input) });
  },
  remove(id: string): Promise<void> {
    return request<void>(withId('/reminders', id), { method: 'DELETE' });
  },
};

export const settingsApi = {
  get(): Promise<SiteSettings> {
    return request<SiteSettings>('/site-settings');
  },
  update(input: SiteSettingsUpdate): Promise<SiteSettings> {
    return request<SiteSettings>('/site-settings', { method: 'PATCH', body: jsonBody(input) });
  },
};
