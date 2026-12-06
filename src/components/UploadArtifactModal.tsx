import React, { useEffect, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  ArrowLeft,
  FileArchive,
  FileText,
  FileUp,
  Image as ImageIcon,
  Lock,
  LogIn,
  Music,
  ShieldAlert,
  Video,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { uploadMuseumFile } from '../lib/api';
import {
  MemoryCategory,
  MemorySection,
  UserProfile,
  VisibilityLevel,
} from '../types/museum';

interface UploadArtifactModalProps {
  open: boolean;
  defaultSection: MemorySection;
  defaultCategory?: MemoryCategory;
  profile: UserProfile | null;
  friendUids: string[];
  onSignIn: () => void;
  onClose: () => void;
  onSuccess: () => void;
}

const CATEGORIES: { value: MemoryCategory; label: string }[] = [
  { value: 'photo', label: 'Photograph' },
  { value: 'video', label: 'Video' },
  { value: 'pdf', label: 'PDF Document' },
  { value: 'document', label: 'Text / Document' },
  { value: 'apk', label: 'Android APK' },
  { value: 'audio', label: 'Audio Recording' },
  { value: 'project', label: 'Personal Project' },
  { value: 'memory', label: 'Important Memory' },
  { value: 'heritage', label: 'Heritage Record' },
  { value: 'incident', label: 'Incident Report' },
];

const QUICK_CATEGORY_CHIPS: {
  value: MemoryCategory;
  label: string;
  accept: string;
  icon: React.ReactNode;
}[] = [
  { value: 'photo', label: 'Picture', accept: '.jpg,.jpeg,.png,.webp,.gif', icon: <ImageIcon className="w-3.5 h-3.5 text-cyan-300" /> },
  { value: 'video', label: 'Video', accept: '.mp4,.webm,.mov', icon: <Video className="w-3.5 h-3.5 text-violet-300" /> },
  { value: 'pdf', label: 'PDF', accept: '.pdf', icon: <FileText className="w-3.5 h-3.5 text-amber-300" /> },
  { value: 'document', label: 'Document', accept: '.txt,.md,.doc,.docx,.csv,.pdf', icon: <FileText className="w-3.5 h-3.5 text-slate-300" /> },
  { value: 'apk', label: 'APK', accept: '.apk', icon: <FileArchive className="w-3.5 h-3.5 text-amber-300" /> },
  { value: 'audio', label: 'Audio', accept: '.mp3,.wav,.ogg,.m4a', icon: <Music className="w-3.5 h-3.5 text-emerald-300" /> },
];

export const UploadArtifactModal: React.FC<UploadArtifactModalProps> = ({
  open,
  defaultSection,
  defaultCategory,
  profile,
  friendUids,
  onSignIn,
  onClose,
  onSuccess,
}) => {
  const [section, setSection] = useState<MemorySection>(defaultSection);
  const [category, setCategory] = useState<MemoryCategory>(
    defaultCategory ||
      (defaultSection === 'incidents' ? 'incident' : defaultSection === 'history' ? 'heritage' : 'photo'),
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eraOrDate, setEraOrDate] = useState('');
  const [location, setLocation] = useState(
    defaultSection === 'village' ? profile?.villageName || '' : '',
  );
  const [sourceCitation, setSourceCitation] = useState('');
  const [collectionName, setCollectionName] = useState('');
  const [visibility, setVisibility] = useState<VisibilityLevel>(
    defaultSection === 'personal' ? 'private' : 'public',
  );
  const [isVault, setIsVault] = useState(false);
  const [tagsRaw, setTagsRaw] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setSection(defaultSection);
    setCategory(
      defaultCategory ||
        (defaultSection === 'incidents' ? 'incident' : defaultSection === 'history' ? 'heritage' : 'photo'),
    );
    setVisibility(defaultSection === 'personal' ? 'private' : 'public');
    setLocation(defaultSection === 'village' ? profile?.villageName || '' : '');
    setError('');
  }, [open, defaultSection, defaultCategory, profile?.villageName]);

  if (!open) return null;

  const activeAccept =
    QUICK_CATEGORY_CHIPS.find((c) => c.value === category)?.accept ||
    '.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.mov,.pdf,.txt,.md,.doc,.docx,.csv,.apk,.mp3,.wav,.ogg,.m4a';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      setError('Please sign in with Google first to save and upload files to your museum.');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a title for this exhibit.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      let uploaded: Awaited<ReturnType<typeof uploadMuseumFile>> | null = null;
      const effectiveVisibility: VisibilityLevel = isVault ? 'private' : visibility;

      if (file) {
        uploaded = await uploadMuseumFile(
          file,
          effectiveVisibility,
          category,
          effectiveVisibility === 'friends' ? friendUids : [],
        );
      }

      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 8);

      const payload: Record<string, unknown> = {
        ownerId: profile.uid,
        ownerName: profile.displayName.slice(0, 80),
        section,
        category,
        title: title.trim().slice(0, 160),
        description: description.trim().slice(0, 2500),
        eraOrDate: eraOrDate.trim().slice(0, 80),
        location: location.trim().slice(0, 160),
        sourceCitation: sourceCitation.trim().slice(0, 400),
        verificationStatus: 'community',
        visibility: effectiveVisibility,
        isVault,
        collectionName: collectionName.trim().slice(0, 80),
        tags,
        likesCount: 0,
        isMemoryOfTheDay: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (profile.avatarUrl) payload.ownerAvatar = profile.avatarUrl.slice(0, 500);
      if (uploaded) {
        payload.fileId = uploaded.fileId;
        payload.fileUrl = uploaded.fileUrl;
        payload.fileName = uploaded.fileName;
        payload.mimeType = uploaded.mimeType;
        payload.fileSize = uploaded.fileSize;
      }

      try {
        await addDoc(collection(db, 'memories'), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'memories');
      }

      setTitle('');
      setDescription('');
      setEraOrDate('');
      setSourceCitation('');
      setCollectionName('');
      setTagsRaw('');
      setFile(null);
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to preserve artifact.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-[#0b1128] border border-slate-700/70 p-6 space-y-5 my-8">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Museum
            </button>
            <h2 className="font-display text-2xl font-semibold text-white">
              Upload &amp; Preserve Museum Artifact
            </h2>
            <p className="text-xs text-slate-400">
              Upload pictures, videos, PDFs, documents, audio recordings, or Android APK builds.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors self-start"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!profile && (
          <div className="p-4 rounded-xl bg-cyan-950/40 border border-cyan-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-cyan-100 space-y-0.5">
              <p className="font-semibold text-white">Sign in required to save uploads</p>
              <p className="text-cyan-200/80">
                You can pick your file and prepare details below, then sign in with Google to upload securely.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In with Google
            </button>
          </div>
        )}

        {/* Quick File Type Selector */}
        <div className="space-y-1.5">
          <p className="text-xs text-slate-400">Select Upload Type</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_CATEGORY_CHIPS.map((chip) => (
              <button
                key={chip.value}
                type="button"
                onClick={() => setCategory(chip.value)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  category === chip.value
                    ? 'bg-cyan-500/20 border-cyan-400 text-white'
                    : 'bg-[#050816] border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                {chip.icon}
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {section === 'incidents' && (
          <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-200">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Dignity &amp; Safety Standard: Incident records must respect victims&apos; privacy and dignity. Graphic, sensational, or exploitative uploads are strictly prohibited.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Museum Wing</span>
              <select
                value={section}
                onChange={(e) => setSection(e.target.value as MemorySection)}
                className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
              >
                <option value="personal">My Museum (Personal Archive)</option>
                <option value="history">History Museum</option>
                <option value="village">My Village Museum</option>
                <option value="incidents">Accidents &amp; Incidents Archive</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Artifact Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="p-4 rounded-xl bg-[#050816] border border-dashed border-cyan-500/40 space-y-2">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="flex items-center gap-3 min-w-0">
                <FileUp className="w-5 h-5 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {file ? file.name : 'Choose Picture, Video, PDF, Document, Audio, or APK'}
                  </p>
                  <p className="text-xs text-slate-400">
                    {file
                      ? `${(file.size / (1024 * 1024)).toFixed(2)} MB ready for secure server upload`
                      : 'Up to 50 MB · Stored securely with permission enforcement'}
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-lg bg-cyan-500 text-xs font-semibold text-slate-950 whitespace-nowrap shrink-0">
                Choose File
              </span>
              <input
                type="file"
                accept={`${activeAccept},.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.mov,.pdf,.txt,.md,.doc,.docx,.csv,.apk,.mp3,.wav,.ogg,.m4a`}
                onChange={(e) => {
                  const chosen = e.target.files?.[0] || null;
                  setFile(chosen);
                  if (chosen && !title.trim()) {
                    setTitle(chosen.name.replace(/\.[^.]+$/, '').slice(0, 120));
                  }
                }}
                className="sr-only"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-xs text-slate-300">
            <span>Title *</span>
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Old Stone Bridge Harvest, 1988 or Family Archive Build v1.2"
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs text-slate-300">
            <span>Story &amp; Curatorial Notes</span>
            <textarea
              rows={3}
              maxLength={2500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the memory, context, people, or historical significance..."
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Date / Era</span>
              <input
                type="text"
                maxLength={80}
                value={eraOrDate}
                onChange={(e) => setEraOrDate(e.target.value)}
                placeholder="e.g., 1974 or March 2026"
                className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Location / Village</span>
              <input
                type="text"
                maxLength={160}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Town, street, or region"
                className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Collection Album</span>
              <input
                type="text"
                maxLength={80}
                value={collectionName}
                onChange={(e) => setCollectionName(e.target.value)}
                placeholder="e.g., Childhood, Elders"
                className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Source / Reference (Optional)</span>
              <input
                type="text"
                maxLength={400}
                value={sourceCitation}
                onChange={(e) => setSourceCitation(e.target.value)}
                placeholder="Oral history, newspaper archive, or family ledger"
                className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="space-y-1.5 text-xs text-slate-300">
              <span>Tags (comma-separated)</span>
              <input
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="heritage, lantern, school, apk"
                className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>Visibility</span>
                <select
                  disabled={isVault}
                  value={isVault ? 'private' : visibility}
                  onChange={(e) => setVisibility(e.target.value as VisibilityLevel)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white"
                >
                  <option value="private">Private (Only Me)</option>
                  <option value="friends">Friends Only</option>
                  <option value="public">Public Museum</option>
                </select>
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isVault}
                  onChange={(e) => setIsVault(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-amber-400"
                />
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                Private Digital Vault
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/10 transition-colors"
              >
                Back / Cancel
              </button>
              {profile ? (
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Uploading...' : 'Save to Museum'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign In to Upload
                </button>
              )}
            </div>
          </div>

          {error && <p className="text-xs text-rose-400">{error}</p>}
        </form>
      </div>
    </div>
  );
};
