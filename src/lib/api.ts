import { useEffect, useState } from 'react';
import { auth } from './firebase';

export interface UploadedFileResponse {
  fileId: string;
  fileUrl: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  visibility: 'public' | 'friends' | 'private';
}

export function sanitizeSafeUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('/api/files/') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('./assets/')
  ) {
    if (trimmed.startsWith('//') || trimmed.includes('..')) return undefined;
    return trimmed;
  }
  if (trimmed.startsWith('blob:')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export async function getIdTokenOrThrow(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  return user.getIdToken();
}

export async function verifyLoginSessionMode(mode: 'user' | 'admin'): Promise<{
  mode: 'user' | 'admin';
  adminSessionToken: string | null;
  expiresAt?: number;
}> {
  const token = await getIdTokenOrThrow();
  const res = await fetch('/api/auth/session-mode', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ mode }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: 'Role verification failed.' }))) as {
      error?: string;
    };
    throw new Error(err.error || 'Role verification failed.');
  }
  return (await res.json()) as {
    mode: 'user' | 'admin';
    adminSessionToken: string | null;
    expiresAt?: number;
  };
}

export async function fetchAdminStorageStats(adminSessionToken: string): Promise<{
  totalFiles: number;
  totalBytes: number;
  byType: Record<string, { count: number; bytes: number }>;
}> {
  const token = await getIdTokenOrThrow();
  const res = await fetch('/api/admin/storage', {
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Admin-Session': adminSessionToken,
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: 'Admin verification required.' }))) as {
      error?: string;
    };
    throw new Error(err.error || 'Unable to load admin storage telemetry.');
  }
  return (await res.json()) as {
    totalFiles: number;
    totalBytes: number;
    byType: Record<string, { count: number; bytes: number }>;
  };
}

export async function uploadMuseumFile(
  file: File,
  visibility: 'public' | 'friends' | 'private',
  category: string,
  allowedUids: string[] = [],
): Promise<UploadedFileResponse> {
  const token = await getIdTokenOrThrow();
  const form = new FormData();
  form.append('file', file);
  form.append('visibility', visibility);
  form.append('category', category);
  if (allowedUids.length > 0) {
    form.append('allowedUids', JSON.stringify(allowedUids));
  }

  const res = await fetch('/api/files/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: form,
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: 'Upload failed' }))) as { error?: string };
    throw new Error(err.error || 'Upload failed');
  }
  return (await res.json()) as UploadedFileResponse;
}

export async function updateFileAccess(
  fileId: string,
  visibility: 'public' | 'friends' | 'private',
  allowedUids: string[],
  adminSessionToken?: string | null,
): Promise<void> {
  const token = await getIdTokenOrThrow();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (adminSessionToken) {
    headers['X-Admin-Session'] = adminSessionToken;
  }
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}/access`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ visibility, allowedUids }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: 'Failed to update access' }))) as { error?: string };
    throw new Error(err.error || 'Failed to update access');
  }
}

export async function deleteUploadedFile(
  fileId: string,
  adminSessionToken?: string | null,
): Promise<void> {
  const token = await getIdTokenOrThrow();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (adminSessionToken) {
    headers['X-Admin-Session'] = adminSessionToken;
  }
  const res = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: 'Failed to delete file' }))) as { error?: string };
    throw new Error(err.error || 'Failed to delete file');
  }
}

/**
 * Resolves protected media using Authorization Bearer headers -> Blob URL
 * instead of putting Firebase ID tokens inside URL query strings.
 */
export function useProtectedMediaUrl(
  url: string | undefined,
  visibility: 'public' | 'friends' | 'private',
  token: string | null,
  adminSessionToken?: string | null,
): string | undefined {
  const safeDirect = sanitizeSafeUrl(url);
  const needsHeaderFetch = Boolean(
    safeDirect && visibility !== 'public' && safeDirect.startsWith('/api/files/'),
  );
  const [blobUrl, setBlobUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!needsHeaderFetch || !safeDirect || !token) {
      setBlobUrl(undefined);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    const controller = new AbortController();

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (adminSessionToken) {
      headers['X-Admin-Session'] = adminSessionToken;
    }

    fetch(safeDirect, { headers, signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('Protected media denied');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setBlobUrl(undefined);
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [needsHeaderFetch, safeDirect, token, adminSessionToken]);

  if (!safeDirect) return undefined;
  if (!needsHeaderFetch) return safeDirect;
  return blobUrl;
}

export async function downloadProtectedFile(
  fileUrl: string,
  fileName: string,
  visibility: 'public' | 'friends' | 'private',
  adminSessionToken?: string | null,
): Promise<void> {
  const safeUrl = sanitizeSafeUrl(fileUrl);
  if (!safeUrl) {
    throw new Error('Blocked unsafe file URL.');
  }
  const headers: Record<string, string> = {};
  if (visibility !== 'public') {
    const token = await getIdTokenOrThrow();
    headers.Authorization = `Bearer ${token}`;
    if (adminSessionToken) {
      headers['X-Admin-Session'] = adminSessionToken;
    }
  }
  const sep = safeUrl.includes('?') ? '&' : '?';
  const res = await fetch(`${safeUrl}${sep}download=1`, { headers });
  if (!res.ok) {
    throw new Error('Unable to download file.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName || 'artifact';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}
