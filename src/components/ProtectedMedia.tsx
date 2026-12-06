import React from 'react';
import { useProtectedMediaUrl } from '../lib/api';
import { VisibilityLevel } from '../types/museum';

interface ProtectedMediaProps {
  kind: 'image' | 'video' | 'audio' | 'pdf';
  url?: string;
  alt?: string;
  visibility: VisibilityLevel;
  authToken: string | null;
  adminSessionToken?: string | null;
  className?: string;
  controls?: boolean;
  muted?: boolean;
  fallback?: React.ReactNode;
}

export const ProtectedMedia: React.FC<ProtectedMediaProps> = ({
  kind,
  url,
  alt = '',
  visibility,
  authToken,
  adminSessionToken,
  className,
  controls,
  muted,
  fallback = null,
}) => {
  const src = useProtectedMediaUrl(url, visibility, authToken, adminSessionToken);

  if (!src) return <>{fallback}</>;

  if (kind === 'image') {
    return <img src={src} alt={alt} referrerPolicy="no-referrer" className={className} />;
  }
  if (kind === 'video') {
    return <video src={src} controls={controls} muted={muted} className={className} />;
  }
  if (kind === 'audio') {
    return <audio src={src} controls={controls ?? true} className={className} />;
  }
  return <iframe title={alt || 'Document Preview'} src={src} className={className} />;
};
