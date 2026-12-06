import React, { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Globe,
  MessageSquare,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { downloadProtectedFile, sanitizeSafeUrl } from '../lib/api';
import { ProtectedMedia } from './ProtectedMedia';
import {
  CommunityPost,
  Friendship,
  MemoryItem,
  UserProfile,
} from '../types/museum';

interface UserProfileModalProps {
  user: UserProfile | null;
  currentUser: UserProfile | null;
  friendship?: Friendship;
  memories: MemoryItem[];
  posts: CommunityPost[];
  isOnline: boolean;
  authToken: string | null;
  adminSessionToken?: string | null;
  onClose: () => void;
  onSendFriendRequest: (target: UserProfile) => void;
  onAcceptFriendRequest: (target: UserProfile) => void;
  onRemoveFriendship: (targetUid: string) => void;
  onStartChat: (partner: UserProfile) => void;
  onBlockUser: (uid: string) => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  user,
  currentUser,
  friendship,
  memories,
  posts,
  isOnline,
  authToken,
  adminSessionToken,
  onClose,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveFriendship,
  onStartChat,
  onBlockUser,
}) => {
  const [tab, setTab] = useState<'memories' | 'posts'>('memories');
  const [userMemories, setUserMemories] = useState<MemoryItem[]>([]);
  const [userPosts, setUserPosts] = useState<CommunityPost[]>([]);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!user) return;
    setTab('memories');
    setCopiedId(false);

    const localMems = memories.filter(
      (m) =>
        m.ownerId === user.uid &&
        (m.visibility === 'public' ||
          m.visibility === 'friends' ||
          currentUser?.uid === user.uid),
    );
    const localPosts = posts.filter(
      (p) => p.authorId === user.uid && p.visibility === 'public',
    );
    setUserMemories(localMems);
    setUserPosts(localPosts);

    let cancelled = false;
    (async () => {
      try {
        const pubMemSnap = await getDocs(
          query(
            collection(db, 'memories'),
            where('ownerId', '==', user.uid),
            where('visibility', '==', 'public'),
            limit(24),
          ),
        );
        if (!cancelled && !pubMemSnap.empty) {
          const merged = new Map<string, MemoryItem>();
          localMems.forEach((m) => merged.set(m.id, m));
          pubMemSnap.docs.forEach((d) =>
            merged.set(d.id, { id: d.id, ...(d.data() as Omit<MemoryItem, 'id'>) }),
          );
          setUserMemories(Array.from(merged.values()));
        }
      } catch {
        // Already populated from local memories
      }

      try {
        const pubPostSnap = await getDocs(
          query(
            collection(db, 'posts'),
            where('authorId', '==', user.uid),
            where('visibility', '==', 'public'),
            limit(24),
          ),
        );
        if (!cancelled && !pubPostSnap.empty) {
          const merged = new Map<string, CommunityPost>();
          localPosts.forEach((p) => merged.set(p.id, p));
          pubPostSnap.docs.forEach((d) =>
            merged.set(d.id, { id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }),
          );
          setUserPosts(Array.from(merged.values()));
        }
      } catch {
        // Already populated from local posts
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, memories, posts, currentUser?.uid]);

  if (!user) return null;

  const isSelf = currentUser?.uid === user.uid;
  const safeWebsite = sanitizeSafeUrl(user.socialWebsite);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-[#0b1128] border border-slate-700 overflow-hidden my-8">
        <div className="relative h-44 bg-slate-900">
          <img
            src={
              sanitizeSafeUrl(user.coverUrl) ||
              '/src/assets/images/community_observatory_1796595980553.jpg'
            }
            alt={user.displayName}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/70 text-xs font-medium text-white hover:bg-black/90"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close member profile"
            className="absolute top-3 right-3 p-2 rounded-lg bg-black/60 text-white hover:bg-black/80"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src={
                  sanitizeSafeUrl(user.avatarUrl) ||
                  '/src/assets/images/memory_vault_relic_1796595980088.jpg'
                }
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border-2 border-cyan-400 shrink-0"
              />
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display text-2xl font-semibold text-white">
                    {user.displayName}
                  </h3>
                  {user.isVerified && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </span>
                  )}
                  {isOnline && (
                    <span className="text-[11px] text-emerald-300 font-medium">● Online</span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  @{user.username} · {user.villageName || 'Global Curator'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(user.uid);
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 hover:text-cyan-300"
                >
                  <span>ID: {user.uid}</span>
                  <Copy className="w-3 h-3" />
                  {copiedId && <span className="text-emerald-300 font-sans">Copied</span>}
                </button>
              </div>
            </div>

            {currentUser && !isSelf && (
              <div className="flex flex-wrap items-center gap-2">
                {friendship?.status === 'accepted' ? (
                  <button
                    type="button"
                    onClick={() => onRemoveFriendship(user.uid)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200 hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-emerald-300" />
                    Friends (Remove)
                  </button>
                ) : friendship?.status === 'pending' && friendship.recipientId === currentUser.uid ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onAcceptFriendRequest(user)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accept Request
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveFriendship(user.uid)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs"
                    >
                      Decline
                    </button>
                  </>
                ) : friendship?.status === 'pending' ? (
                  <button
                    type="button"
                    onClick={() => onRemoveFriendship(user.uid)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Request Sent (Cancel)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSendFriendRequest(user)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-cyan-300" />
                    Add Friend
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartChat(user);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBlockUser(user.uid);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 text-xs"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Block
                </button>
              </div>
            )}
          </div>

          {user.bio && (
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">{user.bio}</p>
          )}

          {(safeWebsite || user.socialX || user.socialInstagram) && (
            <div className="flex flex-wrap gap-4 text-xs text-slate-300">
              {safeWebsite && (
                <a
                  href={safeWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                >
                  <Globe className="w-3.5 h-3.5" /> Website
                </a>
              )}
              {user.socialX && <span>X: {user.socialX}</span>}
              {user.socialInstagram && <span>Instagram: {user.socialInstagram}</span>}
            </div>
          )}

          <div className="pt-4 border-t border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTab('memories')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  tab === 'memories'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-[#050816] text-slate-300 border border-slate-800'
                }`}
              >
                Public &amp; Shared Memories ({userMemories.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('posts')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  tab === 'posts'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-[#050816] text-slate-300 border border-slate-800'
                }`}
              >
                Public Posts ({userPosts.length})
              </button>
            </div>

            {tab === 'memories' ? (
              userMemories.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No public or shared memories visible yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1">
                  {userMemories.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-lg bg-[#050816] border border-slate-800 space-y-2"
                    >
                      {m.mimeType?.startsWith('image/') && m.fileUrl && (
                        <ProtectedMedia
                          kind="image"
                          url={m.fileUrl}
                          alt={m.title}
                          visibility={m.visibility}
                          authToken={authToken}
                          adminSessionToken={adminSessionToken}
                          className="w-full h-32 object-cover rounded-md"
                        />
                      )}
                      {m.mimeType?.startsWith('video/') && m.fileUrl && (
                        <ProtectedMedia
                          kind="video"
                          controls
                          url={m.fileUrl}
                          visibility={m.visibility}
                          authToken={authToken}
                          adminSessionToken={adminSessionToken}
                          className="w-full h-32 rounded-md"
                        />
                      )}
                      <div className="space-y-0.5">
                        <p className="text-sm font-medium text-white line-clamp-1">{m.title}</p>
                        <p className="text-xs text-slate-400">
                          {m.section} · {m.category} · {m.eraOrDate || 'Archive'}
                        </p>
                        {m.description && (
                          <p className="text-xs text-slate-300 line-clamp-2">{m.description}</p>
                        )}
                      </div>
                      {m.fileUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadProtectedFile(
                              m.fileUrl!,
                              m.fileName || m.title,
                              m.visibility,
                              adminSessionToken,
                            )
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                        >
                          <FileText className="w-3 h-3" />
                          Download {m.fileName || m.category}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )
            ) : userPosts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No public community posts yet.</p>
            ) : (
              <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                {userPosts.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-lg bg-[#050816] border border-slate-800 space-y-2"
                  >
                    <p className="text-xs text-slate-200 whitespace-pre-line">{p.content}</p>
                    {p.mediaUrl && p.mediaType === 'image' && sanitizeSafeUrl(p.mediaUrl) && (
                      <img
                        src={sanitizeSafeUrl(p.mediaUrl)}
                        alt={p.fileName || 'Post image'}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-48 object-cover rounded-md"
                      />
                    )}
                    {p.mediaUrl && p.mediaType === 'video' && sanitizeSafeUrl(p.mediaUrl) && (
                      <video
                        controls
                        src={sanitizeSafeUrl(p.mediaUrl)}
                        className="w-full max-h-48 rounded-md"
                      />
                    )}
                    <p className="text-[11px] text-slate-400">
                      {p.likesCount} Likes · {p.commentsCount} Comments
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
