export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';

const TOKEN_KEY = 'wt_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Body = Record<string, unknown> | FormData | undefined;

export async function api<T = any>(path: string, opts: { method?: string; body?: Body; query?: Record<string, unknown> } = {}): Promise<T> {
  const url = new URL(API_URL + path, window.location.origin);
  Object.entries(opts.query ?? {}).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && url.searchParams.set(k, String(v)));
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(url, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    setToken(null);
    if (!path.startsWith('/auth')) window.location.reload();
  }
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`);
  return data as T;
}

/**
 * Download a CSV / file with the login sent in the header (never in the URL), then save it.
 * Use as onClick={() => download('/reports/export', { type, month })}.
 */
export async function download(path: string, query: Record<string, unknown> = {}, fallbackName = 'download') {
  const url = new URL(API_URL + path, window.location.origin);
  Object.entries(query).forEach(([k, v]) => v != null && v !== '' && url.searchParams.set(k, String(v)));
  const token = getToken();
  const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    alert(e.error || `Download failed (${res.status})`);
    return;
  }
  const cd = res.headers.get('Content-Disposition') ?? '';
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)?.[1] ?? fallbackName;
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = decodeURIComponent(name);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ── File links for <img>/<audio>: a separate 12-hour key that can only open files (not the login token) ──
let mediaKey: string | null = null;
let mediaExp = 0;
let mediaLoading: Promise<void> | null = null;
const mediaListeners = new Set<() => void>();
export async function loadMediaKey(force = false) {
  if (!getToken()) return;
  if (!force && mediaKey && Date.now() < mediaExp) return;
  mediaLoading ??= api<{ key: string; expires_in: number }>('/me/media-key')
    .then((r) => { mediaKey = r.key; mediaExp = Date.now() + (r.expires_in - 600) * 1000; mediaListeners.forEach((f) => f()); })
    .catch(() => {}).finally(() => { mediaLoading = null; });
  return mediaLoading;
}
export const onMediaKey = (f: () => void) => { mediaListeners.add(f); return () => { mediaListeners.delete(f); }; };
/** URL to show / open an uploaded file */
export const fileUrl = (id: number | string) => {
  if (!mediaKey || Date.now() > mediaExp) void loadMediaKey();
  return new URL(`${API_URL}/files/${id}${mediaKey ? `?k=${encodeURIComponent(mediaKey)}` : ''}`, window.location.origin).toString();
};
