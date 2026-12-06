import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Download,
  FileArchive,
  FileText,
  Flag,
  Heart,
  Image as ImageIcon,
  Lock,
  MapPin,
  Music,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  deleteUploadedFile,
  downloadProtectedFile,
  updateFileAccess,
} from '../lib/api';
import { ProtectedMedia } from './ProtectedMedia';
import {
  MemoryCategory,
  MemoryItem,
  MemorySection,
  UserProfile,
  VisibilityLevel,
} from '../types/museum';

interface ArchiveExplorerProps {
  section: MemorySection;
  title: string;
  subtitle: string;
  bannerImage: string;
  memories: MemoryItem[];
  favoriteIds: Set<string>;
  recentlyViewedIds: string[];
  currentUser: UserProfile | null;
  authToken: string | null;
  adminSessionToken?: string | null;
  friendUids: string[];
  isAdmin: boolean;
  onOpenUpload: (section: MemorySection, category?: MemoryCategory) => void;
  onBack?: () => void;
  onRecordView: (memoryId: string) => void;
  onViewOwner?: (ownerId: string, ownerName: string, ownerAvatar?: string) => void;
  onRefresh: () => void;
}

const FILTER_CATEGORIES: { id: 'all' | MemoryCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'photo', label: 'Photos' },
  { id: 'video', label: 'Videos' },
  { id: 'pdf', label: 'PDFs' },
  { id: 'document', label: 'Docs' },
  { id: 'apk', label: 'APKs' },
  { id: 'audio', label: 'Audio' },
  { id: 'heritage', label: 'Heritage' },
  { id: 'incident', label: 'Incidents' },
];

export const ArchiveExplorer: React.FC<ArchiveExplorerProps> = ({
  section,
  title,
  subtitle,
  bannerImage,
  memories,
  favoriteIds,
  recentlyViewedIds,
  currentUser,
  authToken,
  adminSessionToken,
  friendUids,
  isAdmin,
  onOpenUpload,
  onBack,
  onRecordView,
  onViewOwner,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryCategory>('all');
  const [viewMode, setViewMode] = useState<'gallery' | 'timeline' | 'book' | 'vault' | 'favorites'>('gallery');
  const [selectedItem, setSelectedItem] = useState<MemoryItem | null>(null);
  const [reportTarget, setReportTarget] = useState<MemoryItem | null>(null);
  const [reportReason, setReportReason] = useState('Inappropriate or unverified content');
  const [statusMessage, setStatusMessage] = useState('');

  const sectionItems = useMemo(() => {
    return memories.filter((m) => {
      if (m.section !== section) return false;
      if (viewMode === 'vault') {
        return m.isVault && m.ownerId === currentUser?.uid;
      }
      if (viewMode === 'favorites') {
        return favoriteIds.has(m.id);
      }
      if (section === 'personal' && m.isVault) {
        // Keep vault items separated inside Private Digital Vault tab
        return false;
      }
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${m.title} ${m.description || ''} ${m.location || ''} ${m.eraOrDate || ''} ${m.fileName || ''} ${(m.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [memories, section, viewMode, categoryFilter, searchQuery, currentUser?.uid, favoriteIds]);

  const recentItems = useMemo(() => {
    const map = new Map(memories.map((m) => [m.id, m]));
    return recentlyViewedIds.map((id) => map.get(id)).filter((m): m is MemoryItem => Boolean(m && m.section === section));
  }, [memories, recentlyViewedIds, section]);

  const toggleFavorite = async (item: MemoryItem) => {
    if (!currentUser) return;
    const favId = `${currentUser.uid}_${item.id}`;
    const ref = doc(db, 'favorites', favId);
    try {
      if (favoriteIds.has(item.id)) {
        await deleteDoc(ref);
      } else {
        await setDoc(ref, {
          userId: currentUser.uid,
          memoryId: item.id,
          createdAt: serverTimestamp(),
        });
      }
      onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `favorites/${favId}`);
    }
  };

  const toggleLike = async (item: MemoryItem) => {
    if (!currentUser) return;
    try {
      await updateDoc(doc(db, 'memories', item.id), {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `memories/${item.id}`);
    }
  };

  const handleVisibilityChange = async (item: MemoryItem, nextVis: VisibilityLevel) => {
    try {
      if (item.fileId) {
        await updateFileAccess(
          item.fileId,
          nextVis,
          nextVis === 'friends' ? friendUids : [],
          adminSessionToken,
        );
      }
      await updateDoc(doc(db, 'memories', item.id), {
        visibility: nextVis,
        updatedAt: serverTimestamp(),
      });
      setStatusMessage(`Visibility updated to ${nextVis}.`);
      onRefresh();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to update privacy.');
    }
  };

  const handleDelete = async (item: MemoryItem) => {
    try {
      if (item.fileId) {
        await deleteUploadedFile(item.fileId, adminSessionToken).catch(() => undefined);
      }
      await deleteDoc(doc(db, 'memories', item.id));
      setSelectedItem(null);
      onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `memories/${item.id}`);
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !reportTarget) return;
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: currentUser.uid,
        targetType: 'memory',
        targetId: reportTarget.id,
        reason: reportReason.slice(0, 120),
        details: `Reported from ${section} archive: ${reportTarget.title}`,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReportTarget(null);
      setStatusMessage('Report submitted to museum moderators.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    }
  };

  const renderCategoryIcon = (cat: MemoryCategory) => {
    switch (cat) {
      case 'photo': return <ImageIcon className="w-4 h-4 text-cyan-300" />;
      case 'video': return <Video className="w-4 h-4 text-violet-300" />;
      case 'audio': return <Music className="w-4 h-4 text-emerald-300" />;
      case 'apk': return <FileArchive className="w-4 h-4 text-amber-300" />;
      default: return <FileText className="w-4 h-4 text-slate-300" />;
    }
  };

  return (
    <div className="space-y-8">
      {/* Curatorial Exhibition Header */}
      <section className="relative rounded-2xl overflow-hidden border border-slate-800/80 bg-[#090f24]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#050816] border border-slate-700/80 text-xs font-medium text-cyan-300 hover:border-cyan-400 hover:text-white transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
              )}
              <p className="text-xs uppercase tracking-[0.18em] text-cyan-300 font-medium">
                {section === 'personal'
                  ? 'Personal File Sanctuary'
                  : section === 'history'
                  ? 'Historical Heritage Wing'
                  : section === 'village'
                  ? 'Village Roots & Traditions'
                  : 'Public-Interest Safety Archive'}
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white text-balance">
                {title}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">{subtitle}</p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenUpload(section, 'photo')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Upload Picture
                </button>
                <button
                  type="button"
                  onClick={() => onOpenUpload(section, 'video')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-slate-100 text-xs font-medium hover:border-cyan-400 transition-colors whitespace-nowrap"
                >
                  <Video className="w-3.5 h-3.5 text-violet-300" />
                  Upload Video
                </button>
                <button
                  type="button"
                  onClick={() => onOpenUpload(section, 'pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-slate-100 text-xs font-medium hover:border-cyan-400 transition-colors whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-300" />
                  Upload PDF / Doc
                </button>
                <button
                  type="button"
                  onClick={() => onOpenUpload(section, 'apk')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-slate-100 text-xs font-medium hover:border-cyan-400 transition-colors whitespace-nowrap"
                >
                  <FileArchive className="w-3.5 h-3.5 text-amber-300" />
                  Upload APK / File
                </button>
                <button
                  type="button"
                  onClick={() => onOpenUpload(section, 'audio')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-slate-100 text-xs font-medium hover:border-cyan-400 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-300" />
                  More / Audio
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#050816] border border-slate-800 w-fit">
                {(
                  [
                    { id: 'gallery', label: 'Exhibition Grid' },
                    { id: 'timeline', label: 'Timeline' },
                    { id: 'book', label: 'Memory Book' },
                    ...(section === 'personal' ? [{ id: 'vault', label: 'Private Vault' }] : []),
                    ...(currentUser ? [{ id: 'favorites', label: 'Favorites' }] : []),
                  ] as { id: typeof viewMode; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setViewMode(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      viewMode === tab.id
                        ? 'bg-slate-800 text-cyan-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 min-h-[220px] relative">
            <img
              src={bannerImage}
              alt={title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:h-full"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#090f24] via-transparent to-transparent hidden lg:block" />
          </div>
        </div>
      </section>

      {statusMessage && (
        <div className="px-4 py-2.5 rounded-lg bg-cyan-950/50 border border-cyan-500/30 text-xs text-cyan-200 flex items-center justify-between">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage('')} className="text-cyan-300 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Category Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by title, location, year, file name, or tag..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-[#0b1128] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0b1128] border border-slate-800">
          {FILTER_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                categoryFilter === cat.id
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Recently Viewed Strip */}
      {recentItems.length > 0 && viewMode === 'gallery' && (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wider text-slate-400">Recently Viewed</p>
          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            {recentItems.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedItem(item)}
                className="px-3 py-2 rounded-lg bg-[#0b1128] border border-slate-800 hover:border-cyan-500/40 text-left shrink-0 transition-colors"
              >
                <p className="text-xs font-medium text-white truncate max-w-[180px]">{item.title}</p>
                <p className="text-[11px] text-slate-400">
                  {item.category} · {item.eraOrDate || 'Archive'}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Content View */}
      {sectionItems.length === 0 ? (
        <div className="p-12 rounded-2xl bg-[#090f24] border border-slate-800/80 text-center space-y-4">
          <p className="font-display text-2xl text-slate-200">This gallery wing awaits its next artifact</p>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Upload photos, videos, PDFs, documents, village chronicles, or APK builds to preserve them in this wing.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onOpenUpload(section, 'photo')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Upload Picture
            </button>
            <button
              type="button"
              onClick={() => onOpenUpload(section, 'video')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#050816] border border-slate-700 text-slate-200 text-xs font-medium hover:border-cyan-400 transition-colors"
            >
              <Video className="w-3.5 h-3.5 text-violet-300" />
              Upload Video
            </button>
            <button
              type="button"
              onClick={() => onOpenUpload(section, 'pdf')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#050816] border border-slate-700 text-slate-200 text-xs font-medium hover:border-cyan-400 transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-amber-300" />
              Upload File / APK
            </button>
          </div>
        </div>
      ) : viewMode === 'timeline' ? (
        <div className="space-y-4">
          {sectionItems.map((item, idx) => (
            <div
              key={item.id}
              onClick={() => {
                onRecordView(item.id);
                setSelectedItem(item);
              }}
              className="cursor-pointer p-5 rounded-xl bg-[#090f24] border border-slate-800/80 hover:border-cyan-500/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <p className="font-mono text-xs tabular-nums text-amber-300">
                  {String(idx + 1).padStart(2, '0')}. {item.eraOrDate || 'Undated'} · {item.location || 'Archive'}
                </p>
                <h3 className="font-display text-2xl font-semibold text-white">{item.title}</h3>
                {item.description && (
                  <p className="text-sm text-slate-300 line-clamp-2 max-w-2xl">{item.description}</p>
                )}
              </div>
              <div className="text-xs text-slate-400 shrink-0">
                {item.category} · {item.verificationStatus}
              </div>
            </div>
          ))}
        </div>
      ) : viewMode === 'book' ? (
        <div className="max-w-3xl mx-auto p-8 sm:p-10 rounded-2xl bg-[#090f24] border border-amber-500/20 space-y-8">
          <div className="border-b border-slate-800 pb-4 flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-amber-300">Curated Folio</p>
              <h3 className="font-display text-3xl text-white">Personal &amp; Heritage Memory Book</h3>
            </div>
            <BookOpen className="w-6 h-6 text-amber-300" />
          </div>
          {sectionItems.map((item, idx) => (
            <article key={item.id} className="space-y-3 border-b border-slate-800/60 pb-6 last:border-none">
              <p className="text-xs text-slate-400">
                Chapter {idx + 1} · {item.eraOrDate || 'Timeless'} · Preserved by {item.ownerName}
              </p>
              <h4 className="font-display text-2xl font-semibold text-white">{item.title}</h4>
              <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                {item.description || 'Preserved digital artifact.'}
              </p>
              {item.sourceCitation && (
                <p className="text-xs italic text-slate-400">Source: {item.sourceCitation}</p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {sectionItems.map((item) => {
            const isImage = item.mimeType?.startsWith('image/');
            const isVideo = item.mimeType?.startsWith('video/');
            const isFav = favoriteIds.has(item.id);
            const fallbackIcon = (
              <div className="p-6 text-center space-y-2">
                <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center mx-auto">
                  {renderCategoryIcon(item.category)}
                </div>
                <p className="text-xs font-mono text-slate-300 truncate max-w-[220px]">
                  {item.fileName || item.category.toUpperCase()}
                </p>
              </div>
            );

            return (
              <article
                key={item.id}
                className="rounded-xl bg-[#090f24] border border-slate-800/80 hover:border-cyan-500/40 transition-colors overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      onRecordView(item.id);
                      setSelectedItem(item);
                    }}
                    className="w-full text-left block"
                  >
                    <div className="aspect-[4/3] w-full bg-[#050816] overflow-hidden relative flex items-center justify-center">
                      {isImage && item.fileUrl ? (
                        <ProtectedMedia
                          kind="image"
                          url={item.fileUrl}
                          alt={item.title}
                          visibility={item.visibility}
                          authToken={authToken}
                          adminSessionToken={adminSessionToken}
                          className="w-full h-full object-cover"
                          fallback={fallbackIcon}
                        />
                      ) : isVideo && item.fileUrl ? (
                        <ProtectedMedia
                          kind="video"
                          url={item.fileUrl}
                          visibility={item.visibility}
                          authToken={authToken}
                          adminSessionToken={adminSessionToken}
                          muted
                          className="w-full h-full object-cover"
                          fallback={fallbackIcon}
                        />
                      ) : (
                        fallbackIcon
                      )}
                    </div>
                  </button>

                  <div className="p-5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span className="truncate">
                        {item.category} · {item.eraOrDate || 'Archive'} · {item.visibility}
                      </span>
                      {item.verificationStatus === 'verified' && (
                        <span className="inline-flex items-center gap-1 text-amber-300 shrink-0">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onRecordView(item.id);
                        setSelectedItem(item);
                      }}
                      className="text-left block w-full"
                    >
                      <h3 className="font-display text-2xl font-semibold text-white hover:text-cyan-300 transition-colors line-clamp-1">
                        {item.title}
                      </h3>
                    </button>

                    {item.description && (
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    )}

                    <div className="text-[11px] text-slate-400 flex items-center gap-3 pt-1">
                      <span>By {item.ownerName}</span>
                      {item.location && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3" />
                          {item.location}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-slate-800/60 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => toggleLike(item)}
                      disabled={!currentUser}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-rose-300 disabled:opacity-40 transition-colors tabular-nums"
                    >
                      <Heart className="w-3.5 h-3.5" />
                      {item.likesCount}
                    </button>
                    {currentUser && (
                      <button
                        type="button"
                        onClick={() => toggleFavorite(item)}
                        className={`inline-flex items-center gap-1 transition-colors ${
                          isFav ? 'text-amber-300' : 'text-slate-400 hover:text-amber-300'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {item.fileUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          downloadProtectedFile(
                            item.fileUrl!,
                            item.fileName || item.title,
                            item.visibility,
                            adminSessionToken,
                          )
                        }
                        className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>
                    )}
                    {currentUser && item.ownerId !== currentUser.uid && (
                      <button
                        type="button"
                        onClick={() => setReportTarget(item)}
                        aria-label="Report artifact"
                        className="text-slate-500 hover:text-amber-300 transition-colors"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Detail Inspection Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-[#0b1128] border border-slate-700/70 overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Gallery
                </button>
                <p className="text-xs text-slate-400">
                  {selectedItem.section.toUpperCase()} · {selectedItem.category} · {selectedItem.verificationStatus}
                  {selectedItem.ownerName && (
                    <>
                      {' · '}
                      <button
                        type="button"
                        onClick={() => {
                          onViewOwner?.(
                            selectedItem.ownerId,
                            selectedItem.ownerName,
                            selectedItem.ownerAvatar,
                          );
                          setSelectedItem(null);
                        }}
                        className="text-cyan-300 hover:underline"
                      >
                        by {selectedItem.ownerName}
                      </button>
                    </>
                  )}
                </p>
                <h3 className="font-display text-2xl font-semibold text-white">
                  {selectedItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close detail modal"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 self-start"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {selectedItem.fileUrl && (
                <div className="rounded-xl overflow-hidden bg-[#050816] border border-slate-800">
                  {selectedItem.mimeType?.startsWith('image/') && (
                    <ProtectedMedia
                      kind="image"
                      url={selectedItem.fileUrl}
                      alt={selectedItem.title}
                      visibility={selectedItem.visibility}
                      authToken={authToken}
                      adminSessionToken={adminSessionToken}
                      className="max-h-[420px] w-full object-contain mx-auto"
                    />
                  )}
                  {selectedItem.mimeType?.startsWith('video/') && (
                    <ProtectedMedia
                      kind="video"
                      url={selectedItem.fileUrl}
                      visibility={selectedItem.visibility}
                      authToken={authToken}
                      adminSessionToken={adminSessionToken}
                      controls
                      className="max-h-[420px] w-full"
                    />
                  )}
                  {selectedItem.mimeType?.startsWith('audio/') && (
                    <div className="p-6">
                      <ProtectedMedia
                        kind="audio"
                        url={selectedItem.fileUrl}
                        visibility={selectedItem.visibility}
                        authToken={authToken}
                        adminSessionToken={adminSessionToken}
                        controls
                        className="w-full"
                      />
                    </div>
                  )}
                  {selectedItem.mimeType === 'application/pdf' && (
                    <ProtectedMedia
                      kind="pdf"
                      url={selectedItem.fileUrl}
                      alt={selectedItem.title}
                      visibility={selectedItem.visibility}
                      authToken={authToken}
                      adminSessionToken={adminSessionToken}
                      className="w-full h-[380px]"
                    />
                  )}
                  {selectedItem.fileName && (
                    <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-300">
                      <span className="font-mono truncate">
                        {selectedItem.fileName} ·{' '}
                        {selectedItem.fileSize
                          ? `${(selectedItem.fileSize / 1024).toFixed(1)} KB`
                          : 'Stored file'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadProtectedFile(
                            selectedItem.fileUrl!,
                            selectedItem.fileName || selectedItem.title,
                            selectedItem.visibility,
                            adminSessionToken,
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold hover:bg-cyan-400"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download File
                      </button>
                    </div>
                  )}
                </div>
              )}

              <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                {selectedItem.description || 'No additional curatorial notes provided.'}
              </p>

              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-800 text-xs">
                <div>
                  <dt className="text-slate-400 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" /> Era / Date
                  </dt>
                  <dd className="text-white mt-1">{selectedItem.eraOrDate || 'Unspecified'}</dd>
                </div>
                <div>
                  <dt className="text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> Location
                  </dt>
                  <dd className="text-white mt-1">{selectedItem.location || 'Unspecified'}</dd>
                </div>
                <div>
                  <dt className="text-slate-400 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" /> Access Level
                  </dt>
                  <dd className="text-white mt-1 capitalize">{selectedItem.visibility}</dd>
                </div>
              </dl>

              {selectedItem.sourceCitation && (
                <p className="text-xs text-slate-400">
                  Source &amp; Reference: <span className="text-slate-200">{selectedItem.sourceCitation}</span>
                </p>
              )}

              {(currentUser?.uid === selectedItem.ownerId || isAdmin) && (
                <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-400">Privacy:</span>
                    {(['private', 'friends', 'public'] as VisibilityLevel[]).map((vis) => (
                      <button
                        key={vis}
                        type="button"
                        onClick={() => handleVisibilityChange(selectedItem, vis)}
                        className={`px-2.5 py-1 rounded-md capitalize ${
                          selectedItem.visibility === vis
                            ? 'bg-cyan-500 text-slate-950 font-semibold'
                            : 'bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {vis}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(selectedItem)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30 text-xs hover:bg-rose-500/25"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Artifact
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={submitReport}
            className="w-full max-w-md rounded-2xl bg-[#0b1128] border border-slate-700 p-6 space-y-4"
          >
            <h3 className="font-display text-2xl text-white">Report Artifact</h3>
            <p className="text-xs text-slate-400">
              Flag &ldquo;{reportTarget.title}&rdquo; for moderator review.
            </p>
            <input
              type="text"
              required
              maxLength={120}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 rounded-lg text-xs text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
