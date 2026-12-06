import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Ban,
  CheckCheck,
  Download,
  FileUp,
  Flag,
  Search,
  Send,
  Smile,
  User as UserIcon,
} from 'lucide-react';
import { db, handleFirestoreError, makePairId, OperationType } from '../lib/firebase';
import {
  downloadProtectedFile,
  sanitizeSafeUrl,
  uploadMuseumFile,
} from '../lib/api';
import { ProtectedMedia } from './ProtectedMedia';
import { ChatMessage, ChatThread, UserProfile } from '../types/museum';

interface PrivateChatProps {
  currentUser: UserProfile;
  users: UserProfile[];
  initialPartner: UserProfile | null;
  onlineUids: Set<string>;
  typingUids: Set<string>;
  blockedUids: string[];
  authToken: string | null;
  adminSessionToken?: string | null;
  wsConnected?: boolean;
  onSendTyping: (recipientId: string, isTyping: boolean) => void;
  onSendChatEvent?: (payload: {
    chatId: string;
    messageId?: string;
    recipientId: string;
    text: string;
    attachmentName?: string;
  }) => void;
  onSendNotifyEvent?: (payload: {
    recipientId: string;
    eventType: 'friend_request' | 'friend_accept' | 'message' | 'comment' | 'reaction' | 'upload';
    title: string;
    body: string;
    targetSection: string;
  }) => void;
  onLookupUserById?: (uid: string) => Promise<UserProfile | null>;
  onViewProfile?: (user: UserProfile) => void;
  onBlockUser: (uid: string) => void;
}

const EMOJIS = ['😊', '🌸', '✨', '🏛️', '❤️', '🙏', '📸', '🌙'];

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  try {
    const maybe = ts as { toDate?: () => Date; seconds?: number };
    const date =
      typeof maybe.toDate === 'function'
        ? maybe.toDate()
        : typeof maybe.seconds === 'number'
        ? new Date(maybe.seconds * 1000)
        : null;
    if (!date) return 'Just now';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const PrivateChat: React.FC<PrivateChatProps> = ({
  currentUser,
  users,
  initialPartner,
  onlineUids,
  typingUids,
  blockedUids,
  authToken,
  adminSessionToken,
  wsConnected = false,
  onSendTyping,
  onSendChatEvent,
  onSendNotifyEvent,
  onLookupUserById,
  onViewProfile,
  onBlockUser,
}) => {
  const [partnerSearch, setPartnerSearch] = useState('');
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [selectedPartner, setSelectedPartner] = useState<UserProfile | null>(initialPartner);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const typingTimerRef = useRef<number | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Real-time subscription to user's recent chat threads
  useEffect(() => {
    const tQuery = query(
      collection(db, 'chats'),
      where('participants', 'array-contains', currentUser.uid),
      limit(50),
    );
    const unsub = onSnapshot(
      tQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatThread, 'id'>),
        }));
        setThreads(list);
      },
      () => {
        // Keep graceful fallback to partner directory
      },
    );
    return () => unsub();
  }, [currentUser.uid]);

  const threadByPartner = useMemo(() => {
    const map = new Map<string, ChatThread>();
    for (const th of threads) {
      const other = th.participants.find((uid) => uid !== currentUser.uid);
      if (other) map.set(other, th);
    }
    return map;
  }, [threads, currentUser.uid]);

  const availablePartners = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    const list = users.filter((u) => {
      if (u.uid === currentUser.uid || blockedUids.includes(u.uid)) return false;
      if (!q) return true;
      const hay = `${u.uid} ${u.displayName} ${u.username} ${u.villageName || ''}`.toLowerCase();
      return hay.includes(q);
    });

    // Sort: partners with active threads or online status first
    return [...list].sort((a, b) => {
      const thA = threadByPartner.get(a.uid) ? 1 : 0;
      const thB = threadByPartner.get(b.uid) ? 1 : 0;
      if (thA !== thB) return thB - thA;
      const onA = onlineUids.has(a.uid) ? 1 : 0;
      const onB = onlineUids.has(b.uid) ? 1 : 0;
      return onB - onA;
    });
  }, [users, currentUser.uid, blockedUids, partnerSearch, threadByPartner, onlineUids]);

  // Direct lookup when searching by exact User ID
  useEffect(() => {
    const term = partnerSearch.trim();
    if (!onLookupUserById || term.length < 12 || !/^[a-zA-Z0-9_-]+$/.test(term)) return;
    if (users.some((u) => u.uid.toLowerCase() === term.toLowerCase())) return;
    const timer = window.setTimeout(() => {
      onLookupUserById(term).catch(() => undefined);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [partnerSearch, users, onLookupUserById]);

  useEffect(() => {
    if (initialPartner) {
      setSelectedPartner(initialPartner);
    } else if (!selectedPartner && availablePartners.length > 0) {
      setSelectedPartner(availablePartners[0]);
    }
  }, [initialPartner, availablePartners, selectedPartner]);

  const chatId = selectedPartner ? makePairId(currentUser.uid, selectedPartner.uid) : null;

  // Ensure chat thread document exists BEFORE subscribing to messages subcollection
  useEffect(() => {
    if (!chatId || !selectedPartner) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    let unsub: (() => void) | null = null;

    const initAndSubscribe = async () => {
      const known = threads.some((t) => t.id === chatId);
      if (!known) {
        try {
          await setDoc(doc(db, 'chats', chatId), {
            participants: [currentUser.uid, selectedPartner.uid].sort(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Thread may already exist from partner's side; safe to proceed to subscription
        }
      }

      if (cancelled) return;

      const msgQuery = query(
        collection(db, 'chats', chatId, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(80),
      );
      unsub = onSnapshot(
        msgQuery,
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatMessage, 'id'>),
          }));
          setMessages(list);

          const unread = list.filter((m) => m.recipientId === currentUser.uid && !m.isRead);
          if (unread.length > 0) {
            const batch = writeBatch(db);
            unread.forEach((m) => {
              batch.update(doc(db, 'chats', chatId, 'messages', m.id), { isRead: true });
            });
            batch.commit().catch(() => undefined);
          }
        },
        (err) => {
          console.warn('Chat listener notice:', err);
          setNotice('Unable to sync messages for this thread right now.');
        },
      );
    };

    initAndSubscribe();

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [chatId, currentUser.uid, selectedPartner, threads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const visibleMessages = useMemo(() => {
    if (!searchQuery.trim()) return messages;
    const q = searchQuery.toLowerCase();
    return messages.filter(
      (m) => m.text.toLowerCase().includes(q) || (m.attachmentName || '').toLowerCase().includes(q),
    );
  }, [messages, searchQuery]);

  const handleTypingChange = (val: string) => {
    setDraft(val);
    if (!selectedPartner) return;
    onSendTyping(selectedPartner.uid, val.length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      onSendTyping(selectedPartner.uid, false);
    }, 1800);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatId || !selectedPartner) return;
    if (!draft.trim() && !attachment) return;

    setSending(true);
    setNotice('');
    try {
      let attachmentUrl = '';
      let attachmentName = '';
      let attachmentMime = '';

      if (attachment) {
        const up = await uploadMuseumFile(attachment, 'friends', 'chat', [selectedPartner.uid]);
        attachmentUrl = up.fileUrl;
        attachmentName = up.fileName;
        attachmentMime = up.mimeType;
      }

      // Ensure thread doc exists before sending
      if (!threads.some((t) => t.id === chatId)) {
        try {
          await setDoc(doc(db, 'chats', chatId), {
            participants: [currentUser.uid, selectedPartner.uid].sort(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Exists
        }
      }

      const cleanText = draft.trim().slice(0, 2000);
      const payload: Record<string, unknown> = {
        senderId: currentUser.uid,
        recipientId: selectedPartner.uid,
        text: cleanText,
        isRead: false,
        createdAt: serverTimestamp(),
      };
      if (attachmentUrl) payload.attachmentUrl = attachmentUrl;
      if (attachmentName) payload.attachmentName = attachmentName;
      if (attachmentMime) payload.attachmentMime = attachmentMime;

      const msgRef = await addDoc(collection(db, 'chats', chatId, 'messages'), payload);
      await updateDoc(doc(db, 'chats', chatId), {
        lastMessage: (cleanText || attachmentName || 'Attachment').slice(0, 500),
        lastSenderId: currentUser.uid,
        updatedAt: serverTimestamp(),
      });

      const previewBody = (cleanText || `Sent ${attachmentName}`).slice(0, 120);
      await addDoc(collection(db, 'notifications'), {
        recipientId: selectedPartner.uid,
        actorId: currentUser.uid,
        actorName: currentUser.displayName || 'Museum Member',
        type: 'message',
        title: `New message from ${currentUser.displayName || 'Member'}`,
        body: previewBody,
        targetSection: 'messages',
        isRead: false,
        createdAt: serverTimestamp(),
      });

      onSendChatEvent?.({
        chatId,
        messageId: msgRef.id,
        recipientId: selectedPartner.uid,
        text: cleanText,
        attachmentName,
      });
      onSendNotifyEvent?.({
        recipientId: selectedPartner.uid,
        eventType: 'message',
        title: `New message from ${currentUser.displayName || 'Member'}`,
        body: previewBody,
        targetSection: 'messages',
      });

      onSendTyping(selectedPartner.uid, false);
      setDraft('');
      setAttachment(null);
      setShowEmoji(false);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const reportPartner = async () => {
    if (!selectedPartner) return;
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: currentUser.uid,
        targetType: 'user',
        targetId: selectedPartner.uid,
        reason: 'Private chat conduct report',
        details: `Reported from private chat with ${selectedPartner.displayName}`,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNotice('Report sent to moderation team.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[580px]">
      {/* Left Conversations & User Search List */}
      <aside className="lg:col-span-4 rounded-2xl bg-[#090f24] border border-slate-800/80 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-cyan-300">Direct Text Chat</p>
            <h2 className="font-display text-2xl font-semibold text-white">Real-Time Messages</h2>
            <p className="text-[11px] text-slate-400">
              Text &amp; permitted file sharing only (no voice or video calls).
            </p>
          </div>
          <span
            className={`text-[10px] px-2 py-0.5 rounded border shrink-0 ${
              wsConnected
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {wsConnected ? 'Live' : 'Syncing'}
          </span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={partnerSearch}
            onChange={(e) => setPartnerSearch(e.target.value)}
            placeholder="Find member by name, @user, or User ID..."
            className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#050816] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>

        <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
          {availablePartners.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No matching members found yet. Try another name or exact User ID.
            </p>
          ) : (
            availablePartners.map((u) => {
              const isSelected = selectedPartner?.uid === u.uid;
              const isOnline = onlineUids.has(u.uid);
              const th = threadByPartner.get(u.uid);
              return (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => setSelectedPartner(u)}
                  className={`w-full p-3 rounded-xl flex items-center gap-3 text-left transition-colors ${
                    isSelected
                      ? 'bg-cyan-500/15 border border-cyan-500/40'
                      : 'hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <img
                    src={
                      sanitizeSafeUrl(u.avatarUrl) ||
                      '/src/assets/images/memory_vault_relic_1796595980088.jpg'
                    }
                    alt={u.displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-slate-700 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white truncate">{u.displayName}</p>
                      {isOnline && <span className="text-[11px] text-emerald-300 shrink-0">Online</span>}
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {th?.lastMessage ? th.lastMessage : `@${u.username}`}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Active Thread */}
      <section className="lg:col-span-8 rounded-2xl bg-[#090f24] border border-slate-800/80 flex flex-col overflow-hidden">
        {selectedPartner ? (
          <>
            <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={
                    sanitizeSafeUrl(selectedPartner.avatarUrl) ||
                    '/src/assets/images/memory_vault_relic_1796595980088.jpg'
                  }
                  alt={selectedPartner.displayName}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-slate-700"
                />
                <div>
                  <button
                    type="button"
                    onClick={() => onViewProfile?.(selectedPartner)}
                    className="text-sm font-semibold text-white hover:text-cyan-300 text-left"
                  >
                    {selectedPartner.displayName}
                  </button>
                  <p className="text-[11px] text-slate-400">
                    {typingUids.has(selectedPartner.uid)
                      ? 'Typing...'
                      : onlineUids.has(selectedPartner.uid)
                      ? 'Online now'
                      : 'Offline'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {onViewProfile && (
                  <button
                    type="button"
                    onClick={() => onViewProfile(selectedPartner)}
                    title="View Member Profile"
                    className="p-2 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/5"
                  >
                    <UserIcon className="w-4 h-4" />
                  </button>
                )}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search messages..."
                    className="pl-8 pr-3 py-1.5 rounded-lg bg-[#050816] border border-slate-800 text-xs text-white w-36 sm:w-44"
                  />
                </div>
                <button
                  type="button"
                  onClick={reportPartner}
                  title="Report user"
                  className="p-2 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-white/5"
                >
                  <Flag className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onBlockUser(selectedPartner.uid)}
                  title="Block user"
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/5"
                >
                  <Ban className="w-4 h-4" />
                </button>
              </div>
            </div>

            {notice && (
              <div className="px-4 py-2 bg-amber-950/40 text-xs text-amber-200 flex justify-between">
                <span>{notice}</span>
                <button type="button" onClick={() => setNotice('')}>Dismiss</button>
              </div>
            )}

            <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[400px]">
              {visibleMessages.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-12">
                  Begin a real-time private conversation with {selectedPartner.displayName}.
                </p>
              ) : (
                visibleMessages.map((m) => {
                  const mine = m.senderId === currentUser.uid;
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-xl px-4 py-2.5 space-y-1.5 text-sm ${
                          mine
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-[#111936] text-slate-100 border border-slate-800'
                        }`}
                      >
                        {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                        {m.attachmentUrl && (
                          <div className="pt-1">
                            {m.attachmentMime?.startsWith('image/') ? (
                              <ProtectedMedia
                                kind="image"
                                url={m.attachmentUrl}
                                alt={m.attachmentName || 'Shared image'}
                                visibility="friends"
                                authToken={authToken}
                                adminSessionToken={adminSessionToken}
                                className="max-h-48 rounded-lg"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  downloadProtectedFile(
                                    m.attachmentUrl!,
                                    m.attachmentName || 'file',
                                    'friends',
                                    adminSessionToken,
                                  )
                                }
                                className={`inline-flex items-center gap-1.5 text-xs underline ${
                                  mine ? 'text-slate-900' : 'text-cyan-300'
                                }`}
                              >
                                <Download className="w-3.5 h-3.5" />
                                {m.attachmentName || 'Download file'}
                              </button>
                            )}
                          </div>
                        )}
                        <div
                          className={`flex items-center justify-end gap-1.5 text-[10px] ${
                            mine ? 'text-slate-800' : 'text-slate-400'
                          }`}
                        >
                          <span>{formatTimestamp(m.createdAt)}</span>
                          <span>·</span>
                          <span>{mine ? (m.isRead ? 'Read' : 'Sent') : 'Received'}</span>
                          {mine && <CheckCheck className={`w-3 h-3 ${m.isRead ? 'opacity-100' : 'opacity-40'}`} />}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={handleSend} className="p-4 border-t border-slate-800 space-y-2">
              {showEmoji && (
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setDraft((d) => d + em)}
                      className="px-2 py-1 rounded-md bg-[#050816] hover:bg-slate-800 text-base"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              {attachment && (
                <div className="flex items-center justify-between text-xs text-cyan-300 bg-[#050816] px-3 py-1.5 rounded-lg">
                  <span>Attached: {attachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="text-slate-400 hover:text-white"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEmoji((v) => !v)}
                  aria-label="Emoji picker"
                  className="p-2 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-white/5"
                >
                  <Smile className="w-4 h-4" />
                </button>
                <label className="p-2 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/5 cursor-pointer">
                  <FileUp className="w-4 h-4" />
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.doc,.docx,.apk"
                    onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                    className="sr-only"
                  />
                </label>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => handleTypingChange(e.target.value)}
                  placeholder="Write a real-time message..."
                  className="flex-1 px-3.5 py-2 rounded-lg bg-[#050816] border border-slate-800 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-400">
            Select or search a member on the left to begin a real-time conversation.
          </div>
        )}
      </section>
    </div>
  );
};
