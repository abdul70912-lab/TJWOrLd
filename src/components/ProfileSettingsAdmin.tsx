import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Camera,
  CheckCircle2,
  Copy,
  Download,
  FolderPlus,
  HardDrive,
  Lock,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  fetchAdminStorageStats,
  getIdTokenOrThrow,
  sanitizeSafeUrl,
  uploadMuseumFile,
} from '../lib/api';
import { MUSEUM_ASSETS } from '../lib/assets';
import {
  LanguageCode,
  MemoryItem,
  ModerationReport,
  MuseumCategory,
  SecurityLog,
  ThemeCode,
  UserPrivateSettings,
  UserProfile,
  VisibilityLevel,
} from '../types/museum';

interface ProfileViewProps {
  profile: UserProfile;
  memories: MemoryItem[];
  friendCount: number;
  onEditProfile: () => void;
  onRefresh: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  memories,
  friendCount,
  onEditProfile,
  onRefresh,
}) => {
  const [uploadingImage, setUploadingImage] = useState<'avatar' | 'cover' | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const myMemories = memories.filter((m) => m.ownerId === profile.uid);
  const collections = Array.from(
    new Set(myMemories.map((m) => m.collectionName).filter(Boolean)),
  ) as string[];

  const handlePhotoUpload = async (file: File, kind: 'avatar' | 'cover') => {
    setUploadingImage(kind);
    try {
      const uploaded = await uploadMuseumFile(file, 'public', kind);
      await updateDoc(doc(db, 'users', profile.uid), {
        [kind === 'avatar' ? 'avatarUrl' : 'coverUrl']: uploaded.fileUrl,
        updatedAt: serverTimestamp(),
      });
      onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    } finally {
      setUploadingImage(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl overflow-hidden bg-[#090f24] border border-slate-800/80">
        <div className="relative h-56 sm:h-72 bg-slate-900">
          <img
            src={sanitizeSafeUrl(profile.coverUrl) || MUSEUM_ASSETS.atriumBanner}
            alt="Cover"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <label className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/75 text-xs text-white cursor-pointer hover:bg-black">
            <Camera className="w-3.5 h-3.5 text-cyan-300" />
            {uploadingImage === 'cover' ? 'Uploading...' : 'Change Cover'}
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={(e) => e.target.files?.[0] && handlePhotoUpload(e.target.files[0], 'cover')}
              className="sr-only"
            />
          </label>
        </div>

        <div className="p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-end gap-5 -mt-16 relative z-10">
            <div className="relative w-28 h-28 shrink-0">
              <img
                src={sanitizeSafeUrl(profile.avatarUrl) || MUSEUM_ASSETS.vaultRelic}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-28 h-28 rounded-2xl object-cover border-4 border-[#090f24]"
              />
              <label className="absolute -bottom-2 -right-2 p-2 rounded-lg bg-cyan-500 text-slate-950 cursor-pointer hover:bg-cyan-400">
                <Camera className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={(e) =>
                    e.target.files?.[0] && handlePhotoUpload(e.target.files[0], 'avatar')
                  }
                  className="sr-only"
                />
              </label>
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-3xl font-semibold text-white">
                {profile.displayName}
              </h2>
              <p className="text-xs text-slate-400">
                @{profile.username} · {profile.villageName || 'Museum Member'} ·{' '}
                <span className="capitalize">{profile.privacyMode} profile</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(profile.uid);
                  setCopiedUid(true);
                  setTimeout(() => setCopiedUid(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 hover:text-cyan-300"
              >
                <span>User ID: {profile.uid}</span>
                <Copy className="w-3 h-3" />
                {copiedUid && <span className="text-emerald-300 font-sans">Copied</span>}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onEditProfile}
            className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-white hover:bg-slate-700 self-start md:self-auto"
          >
            Edit Profile &amp; About Me
          </button>
        </div>

        <div className="px-6 sm:px-8 pb-8 grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-slate-800/70 pt-6">
          <div className="lg:col-span-8 space-y-4">
            <h3 className="text-xs uppercase tracking-wider text-cyan-300">About Me</h3>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
              {profile.bio ||
                'Add a biography in Settings to tell friends and visitors about your heritage, village, and personal museum collections.'}
            </p>

            {(profile.socialWebsite || profile.socialX || profile.socialInstagram) && (
              <div className="flex flex-wrap gap-4 text-xs text-slate-300 pt-2">
                {profile.socialWebsite && <span>Website: {profile.socialWebsite}</span>}
                {profile.socialX && <span>X: {profile.socialX}</span>}
                {profile.socialInstagram && <span>Instagram: {profile.socialInstagram}</span>}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-3 border-t lg:border-t-0 lg:border-l border-slate-800/70 pt-4 lg:pt-0 lg:pl-6">
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Preserved Artifacts</span>
              <span className="font-mono tabular-nums text-white">{myMemories.length}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Friends Connected</span>
              <span className="font-mono tabular-nums text-white">{friendCount}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Custom Collections</span>
              <span className="font-mono tabular-nums text-white">{collections.length}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SettingsViewProps {
  profile: UserProfile;
  privateSettings: UserPrivateSettings | null;
  users: UserProfile[];
  onRefresh: () => void;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  privateSettings,
  users,
  onRefresh,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [villageName, setVillageName] = useState(profile.villageName || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [socialWebsite, setSocialWebsite] = useState(profile.socialWebsite || '');
  const [socialX, setSocialX] = useState(profile.socialX || '');
  const [socialInstagram, setSocialInstagram] = useState(profile.socialInstagram || '');
  const [privacyMode, setPrivacyMode] = useState<VisibilityLevel>(profile.privacyMode);
  const [language, setLanguage] = useState<LanguageCode>(profile.language || 'en');
  const [theme, setTheme] = useState<ThemeCode>(profile.theme || 'obsidian');

  const [notifyFriends, setNotifyFriends] = useState(privateSettings?.notifyFriends ?? true);
  const [notifyMessages, setNotifyMessages] = useState(privateSettings?.notifyMessages ?? true);
  const [notifyComments, setNotifyComments] = useState(privateSettings?.notifyComments ?? true);
  const [notifySecurity, setNotifySecurity] = useState(privateSettings?.notifySecurity ?? true);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const saveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    try {
      const safeWebsite = socialWebsite.trim() ? sanitizeSafeUrl(socialWebsite.trim()) : '';
      if (socialWebsite.trim() && !safeWebsite) {
        setNotice('Website URL must begin with https://');
        setSaving(false);
        return;
      }

      await updateDoc(doc(db, 'users', profile.uid), {
        displayName: displayName.trim().slice(0, 80) || profile.displayName,
        username: username.replace(/[^a-zA-Z0-9_.\-]/g, '').slice(0, 40) || profile.username,
        villageName: villageName.trim().slice(0, 120),
        bio: bio.trim().slice(0, 800),
        socialWebsite: (safeWebsite || '').slice(0, 250),
        socialX: socialX.trim().slice(0, 120),
        socialInstagram: socialInstagram.trim().slice(0, 120),
        privacyMode,
        language,
        theme,
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'users', profile.uid, 'private', 'settings'), {
        notifyFriends,
        notifyMessages,
        notifyComments,
        notifySecurity,
        updatedAt: serverTimestamp(),
      });

      setNotice('Profile, privacy, language, and notification settings saved.');
      onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const unblockUser = async (uid: string) => {
    const next = (privateSettings?.blockedUids || []).filter((id) => id !== uid);
    await updateDoc(doc(db, 'users', profile.uid, 'private', 'settings'), {
      blockedUids: next,
      updatedAt: serverTimestamp(),
    });
    onRefresh();
  };

  const exportMyData = async () => {
    try {
      const token = await getIdTokenOrThrow();
      const res = await fetch('/api/export/files', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const filesManifest = await res.json();
      const bundle = {
        profile,
        privateSettings,
        uploadedFiles: filesManifest,
      };
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `memory-museum-export-${profile.username}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Data export failed.');
    }
  };

  const deleteMyAccountRecord = async () => {
    try {
      await deleteDoc(doc(db, 'users', profile.uid, 'private', 'settings'));
      await deleteDoc(doc(db, 'users', profile.uid));
      onSignOut();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${profile.uid}`);
    }
  };

  const blockedProfiles = (privateSettings?.blockedUids || []).map(
    (uid) => users.find((u) => u.uid === uid) || { uid, displayName: uid, username: 'blocked' },
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="p-6 rounded-2xl bg-[#090f24] border border-slate-800">
        <p className="text-xs uppercase tracking-[0.18em] text-cyan-300">Account Controls</p>
        <h2 className="font-display text-3xl font-semibold text-white">Settings &amp; Privacy</h2>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-cyan-950/50 border border-cyan-500/30 text-xs text-cyan-200">
          {notice}
        </div>
      )}

      <form onSubmit={saveAll} className="p-6 rounded-2xl bg-[#090f24] border border-slate-800 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>Full Name</span>
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            />
          </label>
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>Username</span>
            <input
              type="text"
              required
              maxLength={40}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            />
          </label>
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>Village / Hometown</span>
            <input
              type="text"
              maxLength={120}
              value={villageName}
              onChange={(e) => setVillageName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            />
          </label>
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>Profile Privacy</span>
            <select
              value={privacyMode}
              onChange={(e) => setPrivacyMode(e.target.value as VisibilityLevel)}
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            >
              <option value="public">Public Museum Directory</option>
              <option value="friends">Friends Only</option>
              <option value="private">Private</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1.5 text-xs text-slate-300">
          <span>About Me Biography</span>
          <textarea
            rows={3}
            maxLength={800}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>Website</span>
            <input
              type="text"
              value={socialWebsite}
              onChange={(e) => setSocialWebsite(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            />
          </label>
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>X / Twitter</span>
            <input
              type="text"
              value={socialX}
              onChange={(e) => setSocialX(e.target.value)}
              placeholder="@handle"
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            />
          </label>
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>Instagram</span>
            <input
              type="text"
              value={socialInstagram}
              onChange={(e) => setSocialInstagram(e.target.value)}
              placeholder="@handle"
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-800">
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>Language (English / اردو)</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            >
              <option value="en">English</option>
              <option value="ur">اردو (Urdu)</option>
            </select>
          </label>
          <label className="space-y-1.5 text-xs text-slate-300">
            <span>Museum Theme</span>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeCode)}
              className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
            >
              <option value="obsidian">Obsidian Cyan &amp; Navy</option>
              <option value="twilight">Twilight Royal Violet</option>
              <option value="gold">Sovereign Archive Gold</option>
            </select>
          </label>
        </div>

        <div className="pt-4 border-t border-slate-800 space-y-2">
          <p className="text-xs uppercase tracking-wider text-slate-400">Notification Preferences</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyFriends} onChange={(e) => setNotifyFriends(e.target.checked)} />
              Friend Requests
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyMessages} onChange={(e) => setNotifyMessages(e.target.checked)} />
              Direct Messages
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyComments} onChange={(e) => setNotifyComments(e.target.checked)} />
              Comments &amp; Likes
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifySecurity} onChange={(e) => setNotifySecurity(e.target.checked)} />
              Security Alerts
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Blocked Users, Security & Export */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="p-6 rounded-2xl bg-[#090f24] border border-slate-800 space-y-3">
          <h3 className="font-display text-xl text-white">Blocked Users</h3>
          {blockedProfiles.length === 0 ? (
            <p className="text-xs text-slate-400">You have not blocked any accounts.</p>
          ) : (
            <div className="space-y-2">
              {blockedProfiles.map((b) => (
                <div key={b.uid} className="flex items-center justify-between text-xs bg-[#050816] px-3 py-2 rounded-lg">
                  <span className="text-slate-200">{b.displayName}</span>
                  <button
                    type="button"
                    onClick={() => unblockUser(b.uid)}
                    className="text-cyan-300 hover:underline"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-6 rounded-2xl bg-[#090f24] border border-slate-800 space-y-3">
          <h3 className="font-display text-xl text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-300" />
            Security, Export &amp; Session
          </h3>
          <p className="text-xs text-slate-400">
            Authentication is secured via verified Google OAuth sessions ({privateSettings?.email}).
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={exportMyData}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 text-xs text-white hover:bg-slate-700"
            >
              <Download className="w-3.5 h-3.5 text-cyan-300" />
              Export My Data (JSON)
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="px-3 py-2 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-slate-700"
            >
              End Current Session
            </button>
            <button
              type="button"
              onClick={deleteMyAccountRecord}
              className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 hover:bg-rose-500/25"
            >
              Delete Profile Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface AdminDashboardProps {
  currentUser: UserProfile;
  adminSessionToken: string;
  users: UserProfile[];
  memories: MemoryItem[];
  categories: MuseumCategory[];
  onRefresh: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  adminSessionToken,
  users,
  memories,
  categories,
  onRefresh,
}) => {
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [logs, setLogs] = useState<SecurityLog[]>([]);
  const [storageStats, setStorageStats] = useState<{
    totalFiles: number;
    totalBytes: number;
    byType: Record<string, { count: number; bytes: number }>;
  } | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatSection, setNewCatSection] = useState<'personal' | 'history' | 'village' | 'incidents'>('history');
  const [notice, setNotice] = useState('');

  const loadAdminData = async () => {
    try {
      const [repSnap, logSnap] = await Promise.all([
        getDocs(query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(40))),
        getDocs(query(collection(db, 'securityLogs'), orderBy('createdAt', 'desc'), limit(40))),
      ]);
      setReports(repSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModerationReport, 'id'>) })));
      setLogs(logSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SecurityLog, 'id'>) })));

      const stats = await fetchAdminStorageStats(adminSessionToken);
      setStorageStats(stats);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to load admin telemetry.');
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [adminSessionToken]);

  const verifyMemory = async (m: MemoryItem) => {
    await updateDoc(doc(db, 'memories', m.id), {
      verificationStatus: m.verificationStatus === 'verified' ? 'community' : 'verified',
      updatedAt: serverTimestamp(),
    });
    await addDoc(collection(db, 'securityLogs'), {
      actorId: currentUser.uid,
      actorName: currentUser.displayName,
      action: `Toggled verification on memory ${m.title}`,
      target: m.id,
      severity: 'info',
      createdAt: serverTimestamp(),
    });
    onRefresh();
    loadAdminData();
  };

  const setMemoryOfTheDay = async (m: MemoryItem) => {
    await updateDoc(doc(db, 'memories', m.id), {
      isMemoryOfTheDay: !m.isMemoryOfTheDay,
      updatedAt: serverTimestamp(),
    });
    onRefresh();
  };

  const resolveReport = async (rep: ModerationReport, status: 'resolved' | 'dismissed') => {
    await updateDoc(doc(db, 'reports', rep.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await addDoc(collection(db, 'securityLogs'), {
      actorId: currentUser.uid,
      actorName: currentUser.displayName,
      action: `Marked report ${status}`,
      target: rep.targetId,
      severity: 'warning',
      createdAt: serverTimestamp(),
    });
    loadAdminData();
  };

  const toggleUserRole = async (u: UserProfile) => {
    const nextRole = u.role === 'curator' ? 'user' : 'curator';
    await updateDoc(doc(db, 'users', u.uid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    onRefresh();
  };

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    await addDoc(collection(db, 'categories'), {
      name: newCatName.trim().slice(0, 60),
      section: newCatSection,
      description: 'Curated platform category',
      createdBy: currentUser.uid,
      createdAt: serverTimestamp(),
    });
    setNewCatName('');
    onRefresh();
  };

  const deleteCategory = async (id: string) => {
    await deleteDoc(doc(db, 'categories', id));
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-[#090f24] border border-amber-500/30 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-amber-300">Platform Governance</p>
          <h2 className="font-display text-3xl font-semibold text-white">
            Admin Control Center
          </h2>
        </div>
        <div className="flex items-center gap-6 text-xs">
          <div>
            <p className="text-slate-400">Members</p>
            <p className="font-mono tabular-nums text-lg text-white">{users.length}</p>
          </div>
          <div>
            <p className="text-slate-400">Exhibits</p>
            <p className="font-mono tabular-nums text-lg text-white">{memories.length}</p>
          </div>
          <div>
            <p className="text-slate-400">Open Reports</p>
            <p className="font-mono tabular-nums text-lg text-amber-300">
              {reports.filter((r) => r.status === 'open').length}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Server Storage</p>
            <p className="font-mono tabular-nums text-lg text-cyan-300">
              {storageStats ? `${(storageStats.totalBytes / (1024 * 1024)).toFixed(2)} MB` : '0.00 MB'}
            </p>
          </div>
        </div>
      </div>

      {notice && <p className="text-xs text-rose-300">{notice}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Content Moderation & Memory of the Day */}
        <div className="p-5 rounded-2xl bg-[#090f24] border border-slate-800 space-y-3">
          <h3 className="font-display text-xl text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-cyan-300" />
            Exhibit Verification &amp; Curation
          </h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {memories.slice(0, 15).map((m) => (
              <div
                key={m.id}
                className="p-3 rounded-lg bg-[#050816] border border-slate-800 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-white truncate">{m.title}</p>
                  <p className="text-slate-400">
                    {m.section} · {m.verificationStatus}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => verifyMemory(m)}
                    className={`px-2 py-1 rounded ${
                      m.verificationStatus === 'verified'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
                    {m.verificationStatus === 'verified' ? 'Verified' : 'Verify'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemoryOfTheDay(m)}
                    className={`px-2 py-1 rounded ${
                      m.isMemoryOfTheDay
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 inline" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Reports Queue */}
        <div className="p-5 rounded-2xl bg-[#090f24] border border-slate-800 space-y-3">
          <h3 className="font-display text-xl text-white">Moderation Reports</h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {reports.length === 0 ? (
              <p className="text-xs text-slate-400">No reports in queue.</p>
            ) : (
              reports.map((rep) => (
                <div
                  key={rep.id}
                  className="p-3 rounded-lg bg-[#050816] border border-slate-800 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-white font-medium truncate">
                      {rep.targetType}: {rep.reason}
                    </p>
                    <p className="text-slate-400 truncate">{rep.details || rep.targetId}</p>
                  </div>
                  {rep.status === 'open' ? (
                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => resolveReport(rep, 'resolved')}
                        className="px-2 py-1 rounded bg-emerald-500 text-slate-950 font-semibold"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => resolveReport(rep, 'dismissed')}
                        className="px-2 py-1 rounded bg-slate-800 text-slate-300"
                      >
                        Dismiss
                      </button>
                    </div>
                  ) : (
                    <span className="text-slate-400 capitalize">{rep.status}</span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* User Roles & Categories */}
        <div className="p-5 rounded-2xl bg-[#090f24] border border-slate-800 space-y-4">
          <h3 className="font-display text-xl text-white">User Permissions &amp; Categories</h3>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {users.map((u) => (
              <div key={u.uid} className="flex items-center justify-between text-xs bg-[#050816] px-3 py-2 rounded-lg">
                <span className="text-white truncate">{u.displayName} (@{u.username})</span>
                {u.role !== 'admin' ? (
                  <button
                    type="button"
                    onClick={() => toggleUserRole(u)}
                    className="px-2 py-1 rounded bg-slate-800 text-cyan-300"
                  >
                    Role: {u.role} (Toggle Curator)
                  </button>
                ) : (
                  <span className="text-amber-300">Admin</span>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={addCategory} className="flex gap-2 pt-2 border-t border-slate-800">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New category..."
              className="flex-1 px-3 py-1.5 rounded-lg bg-[#050816] border border-slate-800 text-xs text-white"
            />
            <select
              value={newCatSection}
              onChange={(e) => setNewCatSection(e.target.value as typeof newCatSection)}
              className="px-2 py-1.5 rounded-lg bg-[#050816] border border-slate-800 text-xs text-white"
            >
              <option value="history">History</option>
              <option value="village">Village</option>
              <option value="personal">Personal</option>
              <option value="incidents">Incidents</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1.5 text-xs text-slate-300 bg-[#050816] px-2.5 py-1 rounded border border-slate-800"
              >
                {c.name} ({c.section})
                <button type="button" onClick={() => deleteCategory(c.id)} className="text-rose-400">
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>

        {/* Storage & Security Logs */}
        <div className="p-5 rounded-2xl bg-[#090f24] border border-slate-800 space-y-3">
          <h3 className="font-display text-xl text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-cyan-300" />
            Storage Breakdown &amp; Security Logs
          </h3>
          {storageStats && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {Object.entries(storageStats.byType).map(([type, info]) => (
                <div key={type} className="p-2.5 rounded-lg bg-[#050816] border border-slate-800">
                  <p className="text-slate-400 capitalize">{type}</p>
                  <p className="font-mono tabular-nums text-white">
                    {info.count} files · {(info.bytes / 1024).toFixed(0)} KB
                  </p>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-1.5 max-h-44 overflow-y-auto pt-2 border-t border-slate-800">
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500">No security audit events recorded yet.</p>
            ) : (
              logs.map((l) => (
                <div key={l.id} className="text-[11px] text-slate-300 flex justify-between gap-2">
                  <span className="truncate">
                    {l.actorName || l.actorId}: {l.action}
                  </span>
                  <span className="text-slate-500 shrink-0">{l.severity}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
