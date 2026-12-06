import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Ban,
  Bookmark,
  Check,
  Copy,
  FileUp,
  Flag,
  Heart,
  LogIn,
  MessageCircle,
  MessageSquare,
  Search,
  Send,
  Share2,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeSafeUrl, uploadMuseumFile } from '../lib/api';
import {
  CommunityPost,
  Friendship,
  PostComment,
  UserProfile,
} from '../types/museum';

interface FriendsViewProps {
  currentUser: UserProfile | null;
  users: UserProfile[];
  friendships: Friendship[];
  onlineUids: Set<string>;
  blockedUids: string[];
  onSendFriendRequest: (target: UserProfile) => Promise<void>;
  onAcceptFriendRequest: (target: UserProfile) => Promise<void>;
  onRemoveFriendship: (targetUid: string) => Promise<void>;
  onViewProfile: (user: UserProfile) => void;
  onLookupUserById?: (uid: string) => Promise<UserProfile | null>;
  onStartChat: (partner: UserProfile) => void;
  onSignIn?: () => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  currentUser,
  users,
  friendships,
  onlineUids,
  blockedUids,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveFriendship,
  onViewProfile,
  onLookupUserById,
  onStartChat,
  onSignIn,
}) => {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'friends' | 'requests' | 'discover'>('discover');
  const [notice, setNotice] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  const friendMap = useMemo(() => {
    const map = new Map<string, Friendship>();
    if (!currentUser) return map;
    for (const f of friendships) {
      const other = f.users.find((u) => u !== currentUser.uid);
      if (other) map.set(other, f);
    }
    return map;
  }, [friendships, currentUser]);

  const acceptedFriends = useMemo(() => {
    return users.filter((u) => {
      if (!currentUser || u.uid === currentUser.uid) return false;
      if (blockedUids.includes(u.uid)) return false;
      return friendMap.get(u.uid)?.status === 'accepted';
    });
  }, [users, currentUser, friendMap, blockedUids]);

  const incomingRequests = useMemo(() => {
    return users.filter((u) => {
      if (!currentUser) return false;
      const rel = friendMap.get(u.uid);
      return rel?.status === 'pending' && rel.recipientId === currentUser.uid;
    });
  }, [users, currentUser, friendMap]);

  const outgoingRequests = useMemo(() => {
    return users.filter((u) => {
      if (!currentUser) return false;
      const rel = friendMap.get(u.uid);
      return rel?.status === 'pending' && rel.requesterId === currentUser.uid;
    });
  }, [users, currentUser, friendMap]);

  const discoverable = useMemo(() => {
    return users.filter((u) => {
      if (currentUser && u.uid === currentUser.uid) return false;
      if (blockedUids.includes(u.uid)) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${u.uid} ${u.displayName} ${u.username} ${u.villageName || ''} ${u.bio || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, currentUser, blockedUids, search]);

  // Direct lookup by exact User ID if typed into search bar
  useEffect(() => {
    const term = search.trim();
    if (!onLookupUserById || term.length < 12 || !/^[a-zA-Z0-9_-]+$/.test(term)) return;
    if (users.some((u) => u.uid.toLowerCase() === term.toLowerCase())) return;
    const timer = window.setTimeout(() => {
      onLookupUserById(term).catch(() => undefined);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, users, onLookupUserById]);

  // Auto-open Requests tab if user has incoming requests & hasn't picked a search yet
  useEffect(() => {
    if (incomingRequests.length > 0 && acceptedFriends.length === 0 && !search.trim()) {
      setTab('requests');
    }
  }, [incomingRequests.length, acceptedFriends.length, search]);

  const wrapAction = async (uid: string, fn: () => Promise<void>, successMsg: string) => {
    setBusyUid(uid);
    setNotice('');
    try {
      await fn();
      setNotice(successMsg);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Action could not be completed.');
    } finally {
      setBusyUid(null);
    }
  };

  const listToRender =
    tab === 'friends'
      ? acceptedFriends
      : tab === 'requests'
      ? [...incomingRequests, ...outgoingRequests]
      : discoverable;

  return (
    <div className="space-y-6">
      <div className="p-6 sm:p-8 rounded-2xl bg-[#090f24] border border-slate-800/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-[0.18em] text-cyan-300">Friends Community</p>
          <h2 className="font-display text-3xl font-semibold text-white">
            Curators, Friends &amp; Requests
          </h2>
          <p className="text-sm text-slate-300">
            Search members by User ID, profile name, or @username, send friend requests, view public profiles, and chat in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#050816] border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === 'discover' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            All Members ({discoverable.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === 'friends' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
            }`}
          >
            My Friends ({acceptedFriends.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === 'requests'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : incomingRequests.length > 0
                ? 'text-amber-300 hover:text-amber-200'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Requests ({incomingRequests.length + outgoingRequests.length})
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-lg">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (tab !== 'discover') setTab('discover');
            }}
            placeholder="Search by User ID, profile name, @username, or village..."
            className="w-full pl-9 pr-4 py-2.5 rounded-lg bg-[#0b1128] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>

        {!currentUser && onSignIn && (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In to Add Friends &amp; Chat
          </button>
        )}
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-cyan-950/50 border border-cyan-500/30 text-xs text-cyan-200 flex justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>Dismiss</button>
        </div>
      )}

      {listToRender.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#090f24] border border-slate-800 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="font-display text-2xl text-slate-200">No members in this view yet</p>
          <p className="text-xs text-slate-400">
            {tab === 'friends'
              ? 'Send friend requests from All Members to connect with fellow curators.'
              : tab === 'requests'
              ? 'No pending incoming or sent friend requests right now.'
              : 'Try searching with another profile name, @username, or exact User ID.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {listToRender.map((u) => {
            const rel = friendMap.get(u.uid);
            const isOnline = onlineUids.has(u.uid);
            const busy = busyUid === u.uid;
            return (
              <div
                key={u.uid}
                className="p-5 rounded-xl bg-[#090f24] border border-slate-800/80 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => onViewProfile(u)}
                    className="shrink-0"
                  >
                    <img
                      src={
                        sanitizeSafeUrl(u.avatarUrl) ||
                        '/src/assets/images/memory_vault_relic_1796595980088.jpg'
                      }
                      alt={u.displayName}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-full object-cover border border-slate-700 hover:border-cyan-400"
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onViewProfile(u)}
                        className="font-display text-xl font-semibold text-white hover:text-cyan-300 truncate text-left"
                      >
                        {u.displayName}
                      </button>
                      {isOnline && (
                        <span className="text-[11px] text-emerald-300 shrink-0">Online</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      @{u.username} {u.villageName ? `· ${u.villageName}` : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(u.uid);
                        setCopiedUid(u.uid);
                        setTimeout(() => setCopiedUid(null), 1500);
                      }}
                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 hover:text-cyan-300 truncate max-w-full"
                    >
                      <span className="truncate">ID: {u.uid}</span>
                      <Copy className="w-2.5 h-2.5 shrink-0" />
                      {copiedUid === u.uid && <span className="text-emerald-300 font-sans">Copied</span>}
                    </button>
                    {u.bio && (
                      <p className="text-xs text-slate-300 mt-2 line-clamp-2">{u.bio}</p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onViewProfile(u)}
                    className="text-cyan-300 hover:text-cyan-200 font-medium"
                  >
                    Profile &amp; Posts
                  </button>

                  {currentUser && (
                    <div className="flex items-center gap-2">
                      {rel?.status === 'accepted' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onStartChat(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold hover:bg-cyan-400"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Chat
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              wrapAction(u.uid, () => onRemoveFriendship(u.uid), 'Friend removed.')
                            }
                            className="px-2 py-1.5 rounded-lg text-slate-400 hover:text-rose-300"
                            title="Remove friend"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : rel?.status === 'pending' && rel.recipientId === currentUser.uid ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              wrapAction(
                                u.uid,
                                () => onAcceptFriendRequest(u),
                                `You are now friends with ${u.displayName}.`,
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              wrapAction(u.uid, () => onRemoveFriendship(u.uid), 'Request declined.')
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                          >
                            Decline
                          </button>
                        </>
                      ) : rel?.status === 'pending' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            wrapAction(u.uid, () => onRemoveFriendship(u.uid), 'Friend request cancelled.')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Cancel Sent
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              wrapAction(
                                u.uid,
                                () => onSendFriendRequest(u),
                                `Friend request sent to ${u.displayName}.`,
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-white hover:bg-slate-700"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-cyan-300" />
                            Add Friend
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartChat(u)}
                            title="Start real-time chat"
                            className="p-1.5 rounded-lg bg-[#050816] border border-slate-700 text-cyan-300 hover:border-cyan-400"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface PublicFeedViewProps {
  currentUser: UserProfile | null;
  users: UserProfile[];
  posts: CommunityPost[];
  blockedUids: string[];
  savedPostIds: Set<string>;
  isAdmin: boolean;
  onSignIn?: () => void;
  onToggleSavePost: (postId: string) => void;
  onBlockUser: (uid: string) => void;
  onViewProfile: (user: UserProfile) => void;
  onSendNotifyEvent?: (payload: {
    recipientId: string;
    eventType: 'friend_request' | 'friend_accept' | 'message' | 'comment' | 'reaction' | 'upload';
    title: string;
    body: string;
    targetSection: string;
  }) => void;
  onRefresh: () => void;
}

export const PublicFeedView: React.FC<PublicFeedViewProps> = ({
  currentUser,
  users,
  posts,
  blockedUids,
  savedPostIds,
  isAdmin,
  onSignIn,
  onToggleSavePost,
  onBlockUser,
  onViewProfile,
  onSendNotifyEvent,
  onRefresh,
}) => {
  const [content, setContent] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [posting, setPosting] = useState(false);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'image' | 'video' | 'saved'>('all');
  const [expandedComments, setExpandedComments] = useState<Record<string, PostComment[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [feedNotice, setFeedNotice] = useState('');

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (blockedUids.includes(p.authorId)) return false;
      if (filterType === 'saved' && !savedPostIds.has(p.id)) return false;
      if (filterType === 'image' && p.mediaType !== 'image') return false;
      if (filterType === 'video' && p.mediaType !== 'video') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!`${p.content} ${p.authorName} ${p.authorId}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [posts, blockedUids, filterType, savedPostIds, search]);

  const openAuthorProfile = (post: CommunityPost) => {
    const found = users.find((u) => u.uid === post.authorId);
    if (found) {
      onViewProfile(found);
      return;
    }
    onViewProfile({
      uid: post.authorId,
      displayName: post.authorName,
      username: post.authorId.slice(0, 10),
      avatarUrl: post.authorAvatar,
      role: 'user',
      privacyMode: 'public',
    });
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !content.trim()) return;
    setPosting(true);
    try {
      let mediaUrl = '';
      let mediaType: CommunityPost['mediaType'] = 'none';
      let fileName = '';

      if (mediaFile) {
        const up = await uploadMuseumFile(mediaFile, 'public', 'feed');
        mediaUrl = up.fileUrl;
        fileName = up.fileName;
        mediaType = up.mimeType.startsWith('image/')
          ? 'image'
          : up.mimeType.startsWith('video/')
          ? 'video'
          : 'file';
      }

      const payload: Record<string, unknown> = {
        authorId: currentUser.uid,
        authorName: currentUser.displayName.slice(0, 80),
        content: content.trim().slice(0, 2000),
        mediaType,
        visibility: 'public',
        likesCount: 0,
        commentsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (currentUser.avatarUrl) payload.authorAvatar = currentUser.avatarUrl;
      if (mediaUrl) payload.mediaUrl = mediaUrl;
      if (fileName) payload.fileName = fileName;

      await addDoc(collection(db, 'posts'), payload);
      setContent('');
      setMediaFile(null);
      onRefresh();
    } catch (err) {
      setFeedNotice(err instanceof Error ? err.message : 'Unable to publish post.');
    } finally {
      setPosting(false);
    }
  };

  const handleReact = async (post: CommunityPost) => {
    if (!currentUser) return;
    const reactionRef = doc(db, 'posts', post.id, 'reactions', currentUser.uid);
    const postRef = doc(db, 'posts', post.id);
    try {
      const batch = writeBatch(db);
      batch.set(reactionRef, {
        userId: currentUser.uid,
        reaction: 'love',
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      if (post.authorId !== currentUser.uid) {
        const bodyText = `${currentUser.displayName} appreciated your community post.`;
        await addDoc(collection(db, 'notifications'), {
          recipientId: post.authorId,
          actorId: currentUser.uid,
          actorName: currentUser.displayName || 'Member',
          type: 'reaction',
          title: 'New Post Reaction',
          body: bodyText,
          targetSection: 'feed',
          isRead: false,
          createdAt: serverTimestamp(),
        });
        onSendNotifyEvent?.({
          recipientId: post.authorId,
          eventType: 'reaction',
          title: 'New Post Reaction',
          body: bodyText,
          targetSection: 'feed',
        });
      }
      onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/reactions`);
    }
  };

  const loadComments = async (postId: string) => {
    try {
      const q = query(
        collection(db, 'posts', postId, 'comments'),
        orderBy('createdAt', 'asc'),
        limit(30),
      );
      const snap = await getDocs(q);
      setExpandedComments((prev) => ({
        ...prev,
        [postId]: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostComment, 'id'>) })),
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `posts/${postId}/comments`);
    }
  };

  const submitComment = async (post: CommunityPost) => {
    if (!currentUser) return;
    const text = (commentDrafts[post.id] || '').trim();
    if (!text) return;
    try {
      await addDoc(collection(db, 'posts', post.id, 'comments'), {
        authorId: currentUser.uid,
        authorName: currentUser.displayName.slice(0, 80),
        ...(currentUser.avatarUrl ? { authorAvatar: currentUser.avatarUrl } : {}),
        text: text.slice(0, 1000),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      if (post.authorId !== currentUser.uid) {
        await addDoc(collection(db, 'notifications'), {
          recipientId: post.authorId,
          actorId: currentUser.uid,
          actorName: currentUser.displayName || 'Member',
          type: 'comment',
          title: 'New Comment',
          body: text.slice(0, 120),
          targetSection: 'feed',
          isRead: false,
          createdAt: serverTimestamp(),
        });
        onSendNotifyEvent?.({
          recipientId: post.authorId,
          eventType: 'comment',
          title: `Comment from ${currentUser.displayName || 'Member'}`,
          body: text.slice(0, 120),
          targetSection: 'feed',
        });
      }
      setCommentDrafts((prev) => ({ ...prev, [post.id]: '' }));
      await loadComments(post.id);
      onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `posts/${post.id}/comments`);
    }
  };

  const deletePost = async (postId: string) => {
    try {
      await deleteDoc(doc(db, 'posts', postId));
      onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${postId}`);
    }
  };

  const reportPost = async (post: CommunityPost) => {
    if (!currentUser) return;
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: currentUser.uid,
        targetType: 'post',
        targetId: post.id,
        reason: 'Community feed moderation report',
        details: post.content.slice(0, 200),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFeedNotice('Post reported to moderators.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="p-6 rounded-2xl bg-[#090f24] border border-slate-800/80 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-cyan-300">Public Observatory</p>
            <h2 className="font-display text-3xl font-semibold text-white">Community Feed</h2>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#050816] border border-slate-800">
            {(['all', 'image', 'video', 'saved'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterType(f)}
                className={`px-2.5 py-1 rounded-md text-xs capitalize ${
                  filterType === f ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search community posts, authors, or User IDs..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-[#050816] border border-slate-800 text-sm text-white focus:border-cyan-400 focus:outline-none"
          />
        </div>
      </div>

      {feedNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-cyan-950/50 border border-cyan-500/30 text-xs text-cyan-200 flex justify-between">
          <span>{feedNotice}</span>
          <button type="button" onClick={() => setFeedNotice('')}>Dismiss</button>
        </div>
      )}

      {currentUser ? (
        <form onSubmit={handlePublish} className="p-5 rounded-2xl bg-[#090f24] border border-slate-800 space-y-3">
          <textarea
            rows={3}
            maxLength={2000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={`Share a memory, village story, or museum update as ${currentUser.displayName}...`}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#050816] border border-slate-800 text-sm text-white focus:border-cyan-400 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#050816] border border-slate-700 text-xs text-slate-200 hover:border-cyan-400 cursor-pointer">
              <FileUp className="w-4 h-4 text-cyan-400" />
              <span>{mediaFile ? mediaFile.name : 'Upload Picture, Video, PDF, or APK'}</span>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.pdf,.apk,.mp3"
                onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                className="sr-only"
              />
            </label>
            <button
              type="submit"
              disabled={posting || !content.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {posting ? 'Publishing...' : 'Publish Post'}
            </button>
          </div>
        </form>
      ) : (
        <div className="p-5 rounded-2xl bg-[#090f24] border border-cyan-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-white">
              Share Pictures, Videos &amp; Files to the Community Feed
            </p>
            <p className="text-xs text-slate-300">
              Sign in with Google to post photos, videos, PDFs, or APK attachments and join discussions.
            </p>
          </div>
          {onSignIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In to Post &amp; Upload
            </button>
          )}
        </div>
      )}

      {filteredPosts.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#090f24] border border-slate-800 text-center text-sm text-slate-400">
          No community posts match your current filter.
        </div>
      ) : (
        <div className="space-y-5">
          {filteredPosts.map((post) => {
            const comments = expandedComments[post.id];
            const isSaved = savedPostIds.has(post.id);
            return (
              <article
                key={post.id}
                className="p-5 rounded-2xl bg-[#090f24] border border-slate-800/80 space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openAuthorProfile(post)}
                    className="flex items-center gap-3 text-left group"
                  >
                    <img
                      src={
                        sanitizeSafeUrl(post.authorAvatar) ||
                        '/src/assets/images/memory_vault_relic_1796595980088.jpg'
                      }
                      alt={post.authorName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-slate-700 group-hover:border-cyan-400"
                    />
                    <div>
                      <p className="text-sm font-semibold text-white group-hover:text-cyan-300">
                        {post.authorName}
                      </p>
                      <p className="text-xs text-slate-400">
                        Public Exhibition Post · View Profile
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 text-slate-400">
                    {currentUser && post.authorId !== currentUser.uid && (
                      <>
                        <button
                          type="button"
                          onClick={() => reportPost(post)}
                          title="Report post"
                          className="p-1.5 hover:text-amber-300"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onBlockUser(post.authorId)}
                          title="Block user"
                          className="p-1.5 hover:text-rose-300"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    {(currentUser?.uid === post.authorId || isAdmin) && (
                      <button
                        type="button"
                        onClick={() => deletePost(post.id)}
                        title="Delete post"
                        className="p-1.5 hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                  {post.content}
                </p>

                {post.mediaUrl && post.mediaType === 'image' && sanitizeSafeUrl(post.mediaUrl) && (
                  <img
                    src={sanitizeSafeUrl(post.mediaUrl)}
                    alt={post.fileName || 'Post attachment'}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[400px] object-cover rounded-xl border border-slate-800"
                  />
                )}
                {post.mediaUrl && post.mediaType === 'video' && sanitizeSafeUrl(post.mediaUrl) && (
                  <video
                    controls
                    src={sanitizeSafeUrl(post.mediaUrl)}
                    className="w-full max-h-[400px] rounded-xl border border-slate-800"
                  />
                )}
                {post.mediaUrl && post.mediaType === 'file' && sanitizeSafeUrl(post.mediaUrl) && (
                  <a
                    href={`${sanitizeSafeUrl(post.mediaUrl)}?download=1`}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs text-cyan-300"
                  >
                    Download Attachment: {post.fileName || 'Artifact'}
                  </a>
                )}

                <div className="pt-3 border-t border-slate-800/70 flex items-center justify-between text-xs text-slate-400">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      disabled={!currentUser}
                      onClick={() => handleReact(post)}
                      className="inline-flex items-center gap-1.5 hover:text-rose-300 disabled:opacity-40 tabular-nums"
                    >
                      <Heart className="w-4 h-4" />
                      {post.likesCount}
                    </button>
                    <button
                      type="button"
                      onClick={() => loadComments(post.id)}
                      className="inline-flex items-center gap-1.5 hover:text-cyan-300 tabular-nums"
                    >
                      <MessageCircle className="w-4 h-4" />
                      {post.commentsCount} Comments
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleSavePost(post.id)}
                      className={`inline-flex items-center gap-1 ${
                        isSaved ? 'text-amber-300' : 'hover:text-amber-300'
                      }`}
                    >
                      <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(window.location.href);
                        setFeedNotice('Museum link copied to clipboard.');
                      }}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      <Share2 className="w-4 h-4" />
                      Share
                    </button>
                  </div>
                </div>

                {comments && (
                  <div className="pt-3 border-t border-slate-800/60 space-y-3">
                    {comments.map((c) => (
                      <div key={c.id} className="text-xs bg-[#050816] rounded-lg p-3 space-y-1">
                        <span className="font-semibold text-cyan-300">{c.authorName}</span>
                        <p className="text-slate-200">{c.text}</p>
                      </div>
                    ))}
                    {currentUser && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={commentDrafts[post.id] || ''}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                          }
                          placeholder="Write a respectful comment..."
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[#050816] border border-slate-800 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => submitComment(post)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold"
                        >
                          Reply
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
