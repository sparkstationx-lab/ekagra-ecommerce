const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  isUnreachable: boolean;

  constructor(message: string, options: { status?: number; isUnreachable?: boolean } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status ?? 0;
    this.isUnreachable = Boolean(options.isUnreachable);
  }
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return RAW_API_BASE ? `${RAW_API_BASE}${normalizedPath}` : normalizedPath;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(path), {
      method: options.method || 'GET',
      headers,
      body:
        options.body === undefined
          ? undefined
          : typeof options.body === 'string'
            ? options.body
            : JSON.stringify(options.body),
    });
  } catch (err) {
    throw new ApiError(
      err instanceof Error ? err.message : 'Unable to reach the server.',
      { status: 0, isUnreachable: true },
    );
  }

  const rawText = await res.text().catch(() => '');
  let data: unknown = null;
  let parsedAsJson = false;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
      parsedAsJson = true;
    } catch {
      parsedAsJson = false;
    }
  }

  if (!parsedAsJson) {
    throw new ApiError(
      res.ok
        ? 'API endpoint returned a non-JSON response.'
        : `Request failed (${res.status})`,
      {
        status: res.status,
        isUnreachable: res.ok || res.status === 404 || res.status === 405 || res.status >= 502,
      },
    );
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new ApiError(errMsg, {
      status: res.status,
      isUnreachable: res.status >= 502,
    });
  }

  return (data ?? {}) as T;
}
