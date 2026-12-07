import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Bell,
  Compass,
  FileArchive,
  FileText,
  FolderHeart,
  History,
  Home,
  Image as ImageIcon,
  Landmark,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Music,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  firebaseInitError,
  googleProvider,
  makePairId,
  testConnection,
} from './lib/firebase';
import { MUSEUM_ASSETS } from './lib/assets';
import { verifyLoginSessionMode } from './lib/api';
import { t } from './lib/i18n';
import {
  AppSection,
  CommunityPost,
  Friendship,
  LanguageCode,
  MemoryCategory,
  MemoryItem,
  MemorySection,
  MuseumCategory,
  NotificationItem,
  ThemeCode,
  UserPrivateSettings,
  UserProfile,
} from './types/museum';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MuseumScene2D } from './components/MuseumScene2D';
import { ArchiveExplorer } from './components/ArchiveExplorer';
import { UploadArtifactModal } from './components/UploadArtifactModal';
import { FriendsView, PublicFeedView } from './components/FriendsAndCommunity';
import { PrivateChat } from './components/PrivateChat';
import {
  AdminDashboard,
  ProfileView,
  SettingsView,
} from './components/ProfileSettingsAdmin';
import { LoginModeModal } from './components/LoginModeModal';
import { ProtectedMedia } from './components/ProtectedMedia';
import { UserProfileModal } from './components/UserProfileModal';

const MuseumScene3D = lazy(() =>
  import('./components/MuseumScene3D').then((m) => ({ default: m.MuseumScene3D })),
);

function toMillis(ts: unknown): number {
  if (!ts || typeof ts !== 'object') return 0;
  const maybe = ts as { toMillis?: () => number; seconds?: number };
  if (typeof maybe.toMillis === 'function') return maybe.toMillis();
  if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  return 0;
}

function sortByCreatedDesc<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateSettings, setPrivateSettings] = useState<UserPrivateSettings | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [sessionRoleMode, setSessionRoleMode] = useState<'pending' | 'user' | 'admin'>('pending');
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);
  const [roleVerifyBusy, setRoleVerifyBusy] = useState(false);
  const [roleVerifyError, setRoleVerifyError] = useState('');

  const isEligibleAdmin = Boolean(
    fbUser?.emailVerified && fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL,
  );

  const [section, setSectionState] = useState<AppSection>('home');
  const sectionRef = useRef<AppSection>('home');
  const [sectionHistory, setSectionHistory] = useState<AppSection[]>([]);
  const [use2D, setUse2D] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [webglSupported] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    try {
      const c = document.createElement('canvas');
      const ok = Boolean(c.getContext('webgl2') || c.getContext('webgl'));
      return ok;
    } catch {
      return false;
    }
  });

  const [publicMemories, setPublicMemories] = useState<MemoryItem[]>([]);
  const [privateMemories, setPrivateMemories] = useState<MemoryItem[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [lookedUpUsers, setLookedUpUsers] = useState<UserProfile[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [categories, setCategories] = useState<MuseumCategory[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>([]);
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadDefaultSection, setUploadDefaultSection] = useState<MemorySection>('personal');
  const [uploadDefaultCategory, setUploadDefaultCategory] = useState<MemoryCategory>('photo');
  const [chatPartner, setChatPartner] = useState<UserProfile | null>(null);
  const [inspectedProfile, setInspectedProfile] = useState<UserProfile | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authError, setAuthError] = useState(firebaseInitError || '');

  // WebSocket presence, typing & live push notifications
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());
  const [typingUids, setTypingUids] = useState<Set<string>>(new Set());
  const [wsConnected, setWsConnected] = useState(false);
  const [liveToast, setLiveToast] = useState<{
    id: string;
    title: string;
    body: string;
    targetSection?: AppSection;
  } | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const memories = useMemo(() => {
    const map = new Map<string, MemoryItem>();
    publicMemories.forEach((m) => map.set(m.id, m));
    privateMemories.forEach((m) => map.set(m.id, m));
    return sortByCreatedDesc(Array.from(map.values()));
  }, [publicMemories, privateMemories]);

  const users = useMemo(() => {
    const map = new Map<string, UserProfile>();
    directoryUsers.forEach((u) => map.set(u.uid, u));
    lookedUpUsers.forEach((u) => map.set(u.uid, u));
    if (profile) map.set(profile.uid, profile);
    return Array.from(map.values());
  }, [directoryUsers, lookedUpUsers, profile]);

  const lang: LanguageCode = profile?.language || 'en';
  const theme: ThemeCode = profile?.theme || 'obsidian';

  useEffect(() => {
    sectionRef.current = section;
  }, [section]);

  const navigateTo = useCallback((next: AppSection) => {
    const current = sectionRef.current;
    if (current === next) return;
    sectionRef.current = next;
    setSectionHistory((hist) => [...hist.slice(-19), current]);
    setSectionState(next);
    try {
      window.history.pushState({ museumSection: next }, '', `#${next}`);
    } catch {
      // Ignore history restrictions in sandboxed iframes
    }
  }, []);

  const goBack = useCallback(() => {
    setSectionHistory((hist) => {
      if (hist.length === 0) {
        sectionRef.current = 'home';
        setSectionState('home');
        return hist;
      }
      const prev = hist[hist.length - 1];
      sectionRef.current = prev;
      setSectionState(prev);
      return hist.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const target = event.state?.museumSection as AppSection | undefined;
      if (target) {
        setSectionState(target);
      } else {
        goBack();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [goBack]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  }, [theme, lang]);

  useEffect(() => {
    testConnection();
  }, []);

  // Live public feeds: everyone sees public profiles, public memories, and public posts in real time
  useEffect(() => {
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), where('privacyMode', '==', 'public'), limit(200)),
      (snap) => {
        setDirectoryUsers(
          snap.docs.map((d) => ({
            uid: d.id,
            ...(d.data() as Omit<UserProfile, 'uid'>),
          })),
        );
      },
      (err) => console.warn('Users directory sync notice:', err),
    );

    const unsubMemories = onSnapshot(
      query(collection(db, 'memories'), where('visibility', '==', 'public'), limit(100)),
      (snap) => {
        setPublicMemories(
          sortByCreatedDesc(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<MemoryItem, 'id'>),
            })),
          ),
        );
      },
      (err) => console.warn('Public memories sync notice:', err),
    );

    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(100)),
      (snap) => {
        setPosts(
          sortByCreatedDesc(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<CommunityPost, 'id'>),
            })),
          ),
        );
      },
      (err) => console.warn('Public posts sync notice:', err),
    );

    return () => {
      unsubUsers();
      unsubMemories();
      unsubPosts();
    };
  }, []);

  // Load own/friend/admin archives & categories (fault-tolerant single-query fetches)
  const refreshData = useCallback(async (activeUid?: string, activeAdmin?: boolean) => {
    try {
      const catSnap = await getDocs(query(collection(db, 'categories'), limit(40))).catch(() => null);
      if (catSnap) {
        setCategories(
          catSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MuseumCategory, 'id'>),
          })),
        );
      }

      if (!activeUid) {
        setPrivateMemories([]);
        setFavoriteIds(new Set());
        return;
      }

      const [ownRes, friendRes, favRes] = await Promise.allSettled([
        getDocs(query(collection(db, 'memories'), where('ownerId', '==', activeUid), limit(100))),
        getDocs(query(collection(db, 'friendships'), where('users', 'array-contains', activeUid), limit(100))),
        getDocs(query(collection(db, 'favorites'), where('userId', '==', activeUid), limit(100))),
      ]);

      const memMap = new Map<string, MemoryItem>();
      if (ownRes.status === 'fulfilled') {
        ownRes.value.docs.forEach((d) =>
          memMap.set(d.id, { id: d.id, ...(d.data() as Omit<MemoryItem, 'id'>) }),
        );
      }

      let acceptedPartnerIds: string[] = [];
      if (friendRes.status === 'fulfilled') {
        const fList = friendRes.value.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Friendship, 'id'>),
        }));
        setFriendships(fList);
        acceptedPartnerIds = fList
          .filter((f) => f.status === 'accepted')
          .map((f) => f.users.find((u) => u !== activeUid))
          .filter((id): id is string => Boolean(id));
      }

      for (const fid of acceptedPartnerIds.slice(0, 15)) {
        try {
          const fMemSnap = await getDocs(
            query(
              collection(db, 'memories'),
              where('ownerId', '==', fid),
              where('visibility', '==', 'friends'),
              limit(25),
            ),
          );
          fMemSnap.docs.forEach((d) =>
            memMap.set(d.id, { id: d.id, ...(d.data() as Omit<MemoryItem, 'id'>) }),
          );
        } catch {
          // Skip if friendship changed
        }
      }

      if (favRes.status === 'fulfilled') {
        setFavoriteIds(new Set(favRes.value.docs.map((d) => String(d.data().memoryId))));
      }

      if (activeAdmin) {
        try {
          const allMemSnap = await getDocs(query(collection(db, 'memories'), limit(100)));
          allMemSnap.docs.forEach((d) =>
            memMap.set(d.id, { id: d.id, ...(d.data() as Omit<MemoryItem, 'id'>) }),
          );
        } catch {
          // Ignore if admin permissions not active
        }
      }

      setPrivateMemories(sortByCreatedDesc(Array.from(memMap.values())));
    } catch (err) {
      console.warn('Archive load notice:', err);
    }
  }, []);

  // Auth listener & user bootstrap (admin mode stays disabled until chosen per login)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setSessionRoleMode('pending');
      setAdminSessionToken(null);
      setIsAdmin(false);
      setRoleVerifyError('');

      if (!user) {
        setAuthToken(null);
        setProfile(null);
        setPrivateSettings(null);
        setFriendships([]);
        setFavoriteIds(new Set());
        setNotifications([]);
        setAuthReady(true);
        refreshData();
        return;
      }

      try {
        const token = await user.getIdToken();
        setAuthToken(token);

        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
          const baseName = (user.displayName || 'Museum Curator').slice(0, 80);
          const cleanSlug =
            (user.email?.split('@')[0] || user.uid.slice(0, 8))
              .replace(/[^a-zA-Z0-9_.-]/g, '')
              .slice(0, 32) || 'curator';
          const safePhoto =
            user.photoURL && user.photoURL.startsWith('https://')
              ? user.photoURL.slice(0, 500)
              : undefined;

          const newProfile = {
            uid: user.uid,
            displayName: baseName,
            username: `${cleanSlug}_${user.uid.slice(0, 4)}`,
            bio: '',
            ...(safePhoto ? { avatarUrl: safePhoto } : {}),
            role: 'user',
            isVerified: false,
            privacyMode: 'public',
            language: 'en',
            theme: 'obsidian',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
        }

        const privRef = doc(db, 'users', user.uid, 'private', 'settings');
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            uid: user.uid,
            email: user.email || '',
            blockedUids: [],
            notifyFriends: true,
            notifyMessages: true,
            notifyComments: true,
            notifySecurity: true,
            updatedAt: serverTimestamp(),
          });
        }

        const freshProfile = (await getDoc(userRef)).data() as UserProfile | undefined;
        const freshPriv = (await getDoc(privRef)).data() as UserPrivateSettings | undefined;
        setProfile(freshProfile || null);
        setPrivateSettings(freshPriv || null);
        setAuthReady(true);
        refreshData(user.uid, false);
      } catch (err) {
        setAuthReady(true);
        setAuthError(err instanceof Error ? err.message : 'Unable to load museum profile.');
      }
    });

    return () => unsub();
  }, [refreshData]);

  // Real-time friendships & notifications listeners (strictly gated on authReady && uid)
  useEffect(() => {
    if (!authReady || !fbUser?.uid) {
      setNotifications([]);
      setFriendships([]);
      return;
    }

    const nQuery = query(
      collection(db, 'notifications'),
      where('recipientId', '==', fbUser.uid),
      limit(40),
    );
    const unsubNotif = onSnapshot(
      nQuery,
      (snap) => {
        setNotifications(
          sortByCreatedDesc(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<NotificationItem, 'id'>),
            })),
          ),
        );
      },
      (err) => console.warn('Notifications listener notice:', err),
    );

    const fQuery = query(
      collection(db, 'friendships'),
      where('users', 'array-contains', fbUser.uid),
      limit(100),
    );
    const unsubFriends = onSnapshot(
      fQuery,
      (snap) => {
        setFriendships(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Friendship, 'id'>),
          })),
        );
      },
      (err) => console.warn('Friendships listener notice:', err),
    );

    return () => {
      unsubNotif();
      unsubFriends();
    };
  }, [authReady, fbUser?.uid]);

  // WebSocket real-time connection with auto-reconnect (presence, typing, chat, live alerts)
  useEffect(() => {
    if (!authReady || !authToken) {
      setWsConnected(false);
      return;
    }

    let closedByCleanup = false;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;
    let toastTimer: number | null = null;

    const showToast = (title: string, body: string, targetSection?: AppSection) => {
      setLiveToast({ id: `${Date.now()}`, title, body, targetSection });
      if (toastTimer) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setLiveToast(null), 6000);
    };

    const connect = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        reconnectAttempt = 0;
        ws.send(JSON.stringify({ type: 'auth', token: authToken }));
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            onlineUids?: string[];
            senderId?: string;
            isTyping?: boolean;
            title?: string;
            body?: string;
            targetSection?: string;
            text?: string;
            attachmentName?: string;
          };
          if (msg.type === 'presence:list' && Array.isArray(msg.onlineUids)) {
            setOnlineUids(new Set(msg.onlineUids));
            setWsConnected(true);
          } else if (msg.type === 'chat:typing' && msg.senderId) {
            const sid = msg.senderId;
            setTypingUids((prev) => {
              const next = new Set(prev);
              if (msg.isTyping) next.add(sid);
              else next.delete(sid);
              return next;
            });
          } else if (msg.type === 'notify:event' && msg.title) {
            showToast(
              msg.title,
              msg.body || '',
              (msg.targetSection as AppSection) || 'home',
            );
          } else if (msg.type === 'chat:message' && msg.senderId) {
            showToast(
              'New Private Message',
              msg.text || (msg.attachmentName ? `Sent ${msg.attachmentName}` : 'New message'),
              'messages',
            );
          }
        } catch {
          // ignore malformed event
        }
      });

      ws.addEventListener('close', () => {
        setWsConnected(false);
        if (wsRef.current === ws) wsRef.current = null;
        if (!closedByCleanup) {
          const delay = Math.min(15000, 1500 * Math.pow(2, reconnectAttempt));
          reconnectAttempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        }
      });
    };

    connect();

    return () => {
      closedByCleanup = true;
      setWsConnected(false);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (toastTimer) window.clearTimeout(toastTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [authReady, authToken]);

  const sendTypingEvent = useCallback((recipientId: string, isTyping: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'chat:typing', recipientId, isTyping }));
    }
  }, []);

  const sendChatEvent = useCallback(
    (payload: {
      chatId: string;
      messageId?: string;
      recipientId: string;
      text: string;
      attachmentName?: string;
    }) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'chat:message', ...payload }));
      }
    },
    [],
  );

  const sendNotifyEvent = useCallback(
    (payload: {
      recipientId: string;
      eventType: 'friend_request' | 'friend_accept' | 'message' | 'comment' | 'reaction' | 'upload';
      title: string;
      body: string;
      targetSection: string;
    }) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'notify:event',
            actorName: profile?.displayName || fbUser?.displayName || 'Member',
            ...payload,
          }),
        );
      }
    },
    [profile?.displayName, fbUser?.displayName],
  );

  const handleChooseLoginMode = async (mode: 'user' | 'admin') => {
    if (!fbUser) return;
    setRoleVerifyBusy(true);
    setRoleVerifyError('');
    try {
      const result = await verifyLoginSessionMode(mode);
      if (mode === 'admin') {
        if (!result.adminSessionToken) {
          throw new Error('Server did not issue an admin session token.');
        }
        const adminDocRef = doc(db, 'admins', fbUser.uid);
        const adminDoc = await getDoc(adminDocRef);
        if (!adminDoc.exists()) {
          await setDoc(adminDocRef, {
            uid: fbUser.uid,
            email: fbUser.email || BOOTSTRAP_ADMIN_EMAIL,
            grantedAt: serverTimestamp(),
          });
        }
        await addDoc(collection(db, 'securityLogs'), {
          actorId: fbUser.uid,
          actorName: profile?.displayName || fbUser.displayName || 'Administrator',
          action: 'Admin Login session activated',
          target: fbUser.email || BOOTSTRAP_ADMIN_EMAIL,
          severity: 'info',
          createdAt: serverTimestamp(),
        }).catch(() => undefined);

        setAdminSessionToken(result.adminSessionToken);
        setIsAdmin(true);
        setSessionRoleMode('admin');
        await refreshData(fbUser.uid, true);
      } else {
        setAdminSessionToken(null);
        setIsAdmin(false);
        setSessionRoleMode('user');
        if (section === 'admin') {
          setSectionState('home');
        }
        await refreshData(fbUser.uid, false);
      }
    } catch (err) {
      setRoleVerifyError(
        err instanceof Error ? err.message : 'Unable to verify selected login mode.',
      );
    } finally {
      setRoleVerifyBusy(false);
    }
  };

  const handleSignIn = async () => {
    setAuthError('');
    setRoleVerifyError('');
    setSessionRoleMode('pending');
    setAdminSessionToken(null);
    setIsAdmin(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSessionRoleMode('pending');
    setAdminSessionToken(null);
    setIsAdmin(false);
    setRoleVerifyError('');
    setProfile(null);
    setPrivateSettings(null);
    setFriendships([]);
    setFavoriteIds(new Set());
    setNotifications([]);
    setChatPartner(null);
    setSectionHistory([]);
    setSectionState('home');
  };

  const friendUids = useMemo(() => {
    if (!profile) return [];
    return friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => f.users.find((u) => u !== profile.uid))
      .filter((id): id is string => Boolean(id));
  }, [friendships, profile]);

  const blockedUids = privateSettings?.blockedUids || [];

  const blockUser = async (targetUid: string) => {
    if (!profile || !privateSettings) return;
    const next = Array.from(new Set([...(privateSettings.blockedUids || []), targetUid])).slice(0, 50);
    await updateDoc(doc(db, 'users', profile.uid, 'private', 'settings'), {
      blockedUids: next,
      updatedAt: serverTimestamp(),
    });
    setPrivateSettings({ ...privateSettings, blockedUids: next });
  };

  const lookupUserById = useCallback(
    async (uid: string): Promise<UserProfile | null> => {
      const clean = uid.trim();
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(clean)) return null;
      const existing = users.find((u) => u.uid === clean);
      if (existing) return existing;
      try {
        const snap = await getDoc(doc(db, 'users', clean));
        if (!snap.exists()) return null;
        const found: UserProfile = {
          uid: snap.id,
          ...(snap.data() as Omit<UserProfile, 'uid'>),
        };
        setLookedUpUsers((prev) => (prev.some((p) => p.uid === found.uid) ? prev : [...prev, found]));
        return found;
      } catch {
        return null;
      }
    },
    [users],
  );

  // Auto-lookup exact User ID when typed into global search bar
  useEffect(() => {
    const term = globalSearch.trim();
    if (term.length < 12 || !/^[a-zA-Z0-9_-]+$/.test(term)) return;
    if (users.some((u) => u.uid.toLowerCase() === term.toLowerCase())) return;
    const timer = window.setTimeout(() => {
      lookupUserById(term).catch(() => undefined);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [globalSearch, users, lookupUserById]);

  const handleSendFriendRequest = useCallback(
    async (target: UserProfile) => {
      if (!profile) return;
      const pid = makePairId(profile.uid, target.uid);
      const existing = friendships.find((f) => f.id === pid);
      if (existing?.status === 'accepted') return;
      if (existing?.status === 'pending' && existing.recipientId === profile.uid) {
        await updateDoc(doc(db, 'friendships', pid), {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        const acceptBody = `${profile.displayName} accepted your friend request.`;
        await addDoc(collection(db, 'notifications'), {
          recipientId: target.uid,
          actorId: profile.uid,
          actorName: profile.displayName || 'Museum Member',
          type: 'friend_accept',
          title: 'Friend Request Accepted',
          body: acceptBody,
          targetSection: 'friends',
          isRead: false,
          createdAt: serverTimestamp(),
        });
        sendNotifyEvent({
          recipientId: target.uid,
          eventType: 'friend_accept',
          title: 'Friend Request Accepted',
          body: acceptBody,
          targetSection: 'friends',
        });
        return;
      }

      await setDoc(doc(db, 'friendships', pid), {
        users: [profile.uid, target.uid].sort(),
        requesterId: profile.uid,
        recipientId: target.uid,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const reqBody = `${profile.displayName} sent you a friend request at The Memory Museum.`;
      await addDoc(collection(db, 'notifications'), {
        recipientId: target.uid,
        actorId: profile.uid,
        actorName: profile.displayName || 'Museum Member',
        type: 'friend_request',
        title: 'New Friend Request',
        body: reqBody,
        targetSection: 'friends',
        isRead: false,
        createdAt: serverTimestamp(),
      });
      sendNotifyEvent({
        recipientId: target.uid,
        eventType: 'friend_request',
        title: 'New Friend Request',
        body: reqBody,
        targetSection: 'friends',
      });
    },
    [profile, friendships, sendNotifyEvent],
  );

  const handleAcceptFriendRequest = useCallback(
    async (target: UserProfile) => {
      if (!profile) return;
      const pid = makePairId(profile.uid, target.uid);
      await updateDoc(doc(db, 'friendships', pid), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      const body = `${profile.displayName} accepted your friend request.`;
      await addDoc(collection(db, 'notifications'), {
        recipientId: target.uid,
        actorId: profile.uid,
        actorName: profile.displayName || 'Museum Member',
        type: 'friend_accept',
        title: 'Friend Request Accepted',
        body,
        targetSection: 'friends',
        isRead: false,
        createdAt: serverTimestamp(),
      });
      sendNotifyEvent({
        recipientId: target.uid,
        eventType: 'friend_accept',
        title: 'Friend Request Accepted',
        body,
        targetSection: 'friends',
      });
      refreshData(profile.uid, isAdmin);
    },
    [profile, isAdmin, refreshData, sendNotifyEvent],
  );

  const handleRemoveFriendship = useCallback(
    async (targetUid: string) => {
      if (!profile) return;
      const pid = makePairId(profile.uid, targetUid);
      await deleteDoc(doc(db, 'friendships', pid));
      refreshData(profile.uid, isAdmin);
    },
    [profile, isAdmin, refreshData],
  );

  const openOwnerProfile = useCallback(
    async (ownerId: string, ownerName: string, ownerAvatar?: string) => {
      const found = await lookupUserById(ownerId);
      if (found) {
        setInspectedProfile(found);
        return;
      }
      setInspectedProfile({
        uid: ownerId,
        displayName: ownerName,
        username: ownerId.slice(0, 10),
        avatarUrl: ownerAvatar,
        role: 'user',
        privacyMode: 'public',
      });
    },
    [lookupUserById],
  );

  const markNotificationsRead = async () => {
    const unread = notifications.filter((n) => !n.isRead);
    for (const n of unread.slice(0, 20)) {
      updateDoc(doc(db, 'notifications', n.id), { isRead: true }).catch(() => undefined);
    }
  };

  const markOneNotificationRead = async (notifId: string) => {
    updateDoc(doc(db, 'notifications', notifId), { isRead: true }).catch(() => undefined);
  };

  const reloadUserProfile = async () => {
    if (!fbUser) return;
    const [uSnap, pSnap] = await Promise.all([
      getDoc(doc(db, 'users', fbUser.uid)),
      getDoc(doc(db, 'users', fbUser.uid, 'private', 'settings')),
    ]);
    if (uSnap.exists()) setProfile(uSnap.data() as UserProfile);
    if (pSnap.exists()) setPrivateSettings(pSnap.data() as UserPrivateSettings);
    refreshData(fbUser.uid, isAdmin);
  };

  // Global cross-museum search results (supports User ID, profile name, @username, posts, exhibits)
  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return null;
    return {
      memories: memories
        .filter((m) =>
          `${m.title} ${m.description || ''} ${m.category} ${m.location || ''} ${m.ownerName} ${m.ownerId} ${m.fileName || ''}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 6),
      users: users
        .filter((u) =>
          `${u.uid} ${u.displayName} ${u.username} ${u.villageName || ''} ${u.bio || ''}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 8),
      posts: posts
        .filter((p) => `${p.content} ${p.authorName} ${p.authorId}`.toLowerCase().includes(q))
        .slice(0, 5),
    };
  }, [globalSearch, memories, users, posts]);

  const memoryOfTheDay = useMemo(() => {
    return memories.find((m) => m.isMemoryOfTheDay) || memories[0] || null;
  }, [memories]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const openUploadFor = (sec: MemorySection, cat: MemoryCategory = 'photo') => {
    setUploadDefaultSection(sec);
    setUploadDefaultCategory(cat);
    setUploadOpen(true);
  };

  const activeUploadWing: MemorySection =
    section === 'history' || section === 'village' || section === 'incidents'
      ? section
      : 'personal';

  const recordView = (id: string) => {
    setRecentlyViewedIds((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 8));
  };

  const incomingRequestsCount = useMemo(() => {
    if (!profile) return 0;
    return friendships.filter(
      (f) => f.status === 'pending' && f.recipientId === profile.uid,
    ).length;
  }, [friendships, profile]);

  const allNavItems: { id: AppSection; label: string; icon: React.ReactNode; badge?: number; requiresAuth?: boolean; adminOnly?: boolean }[] = [
    { id: 'home', label: t(lang, 'navHome'), icon: <Home className="w-3.5 h-3.5" /> },
    { id: 'my-museum', label: t(lang, 'navPersonal'), icon: <FolderHeart className="w-3.5 h-3.5" /> },
    { id: 'history', label: t(lang, 'navHistory'), icon: <History className="w-3.5 h-3.5" /> },
    { id: 'village', label: t(lang, 'navVillage'), icon: <Landmark className="w-3.5 h-3.5" /> },
    { id: 'friends', label: t(lang, 'navFriends'), icon: <Users className="w-3.5 h-3.5" />, badge: incomingRequestsCount },
    { id: 'incidents', label: t(lang, 'navIncidents'), icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'feed', label: t(lang, 'navFeed'), icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'messages', label: t(lang, 'navMessages'), icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: 'profile', label: t(lang, 'navProfile'), icon: <UserIcon className="w-3.5 h-3.5" />, requiresAuth: true },
    { id: 'settings', label: t(lang, 'navSettings'), icon: <Settings className="w-3.5 h-3.5" />, requiresAuth: true },
    { id: 'admin', label: t(lang, 'navAdmin'), icon: <Shield className="w-3.5 h-3.5" />, adminOnly: true },
  ];

  const topLinks: { id: AppSection; label: string }[] = [
    { id: 'home', label: t(lang, 'navHome') },
    { id: 'my-museum', label: t(lang, 'navPersonal') },
    { id: 'history', label: t(lang, 'navHistory') },
    { id: 'village', label: t(lang, 'navVillage') },
    { id: 'friends', label: t(lang, 'navFriends') },
    { id: 'messages', label: t(lang, 'navMessages') },
    { id: 'feed', label: t(lang, 'navFeed') },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--museum-bg)] text-slate-100">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#050816]/95">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-cyan-300 transition-colors"
          >
            {t(lang, 'brand')}
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300">
            {topLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => navigateTo(link.id)}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                  section === link.id
                    ? 'text-cyan-300 border-b border-cyan-400'
                    : 'hover:text-white'
                }`}
              >
                {link.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {profile ? (
              <button
                type="button"
                onClick={() => openUploadFor('personal')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {t(lang, 'uploadArtifact')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                {t(lang, 'signIn')}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle museum wings menu"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-800 bg-[#090f24] px-4 py-3 grid grid-cols-2 gap-2">
            {allNavItems
              .filter((item) => (!item.requiresAuth || profile) && (!item.adminOnly || isAdmin))
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateTo(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium ${
                    section === item.id
                      ? 'bg-cyan-500 text-slate-950 font-semibold'
                      : 'text-slate-300 bg-[#050816]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold tabular-nums">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              ))}
          </div>
        )}
      </header>

      {/* Workspace Navigation & Global Search Strip */}
      <div className="border-b border-slate-800/60 bg-[#070c1f]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0">
            {allNavItems
              .filter((item) => (!item.requiresAuth || profile) && (!item.adminOnly || isAdmin))
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    section === item.id
                      ? 'bg-slate-800 text-cyan-300'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {item.icon}
                  {item.label}
                  {item.badge && item.badge > 0 ? (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold tabular-nums">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              ))}
          </div>

          <div className="flex items-center gap-2 relative flex-1 lg:max-w-md">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t(lang, 'searchPlaceholder')}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#050816] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {profile && isEligibleAdmin && sessionRoleMode !== 'pending' && (
              <button
                type="button"
                onClick={() => {
                  setRoleVerifyError('');
                  setSessionRoleMode('pending');
                }}
                title="Switch between User Login and Admin Login"
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isAdmin
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                    : 'bg-[#050816] border-slate-700 text-cyan-300 hover:border-cyan-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {isAdmin ? 'Admin Mode' : 'User Mode'}
              </button>
            )}

            {profile && (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowNotifications((v) => !v)}
                    aria-label="Notifications"
                    className="relative p-2 rounded-lg bg-[#050816] border border-slate-800 text-slate-300 hover:text-cyan-300"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {showNotifications && (
                    <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-[#0b1128] border border-slate-700 p-3 z-50 space-y-2 shadow-xl">
                      <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-2">
                        <span className="font-semibold text-white">
                          Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
                        </span>
                        <div className="flex items-center gap-3">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={markNotificationsRead}
                              className="text-cyan-300 hover:text-cyan-200"
                            >
                              Mark all read
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setShowNotifications(false)}
                            className="text-slate-400 hover:text-white"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                      <div className="max-h-72 overflow-y-auto space-y-1.5">
                        {notifications.length === 0 ? (
                          <p className="text-xs text-slate-400 py-5 text-center">
                            No notifications yet. Friend requests, chat messages, comments, and reactions appear here live.
                          </p>
                        ) : (
                          notifications.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                if (!n.isRead) markOneNotificationRead(n.id);
                                if (n.targetSection) navigateTo(n.targetSection);
                                setShowNotifications(false);
                              }}
                              className={`w-full text-left p-2.5 rounded-lg text-xs space-y-0.5 transition-colors ${
                                n.isRead
                                  ? 'bg-[#050816] hover:bg-slate-800/80'
                                  : 'bg-cyan-950/40 border border-cyan-500/30 hover:bg-cyan-950/60'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-medium text-cyan-300">{n.title}</p>
                                {!n.isRead && (
                                  <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                                )}
                              </div>
                              {n.body && <p className="text-slate-300 line-clamp-2">{n.body}</p>}
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-2 rounded-lg bg-[#050816] border border-slate-800 text-slate-300 hover:text-rose-300 hover:border-rose-500/40"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Global Search Results Dropdown */}
        {searchResults && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-4">
            <div className="rounded-xl bg-[#0b1128] border border-cyan-500/30 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-cyan-300 font-medium">
                  Cross-Museum Search Results for &ldquo;{globalSearch}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  className="text-slate-400 hover:text-white"
                >
                  Clear
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-slate-400 mb-1.5">Exhibits &amp; Files ({searchResults.memories.length})</p>
                  {searchResults.memories.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        navigateTo(m.section === 'personal' ? 'my-museum' : m.section);
                        setGlobalSearch('');
                      }}
                      className="block w-full text-left py-1 text-white hover:text-cyan-300 truncate"
                    >
                      {m.title} · {m.category}
                    </button>
                  ))}
                </div>
                <div>
                  <p className="text-slate-400 mb-1.5">Members ({searchResults.users.length})</p>
                  {searchResults.users.map((u) => (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => {
                        setInspectedProfile(u);
                        setGlobalSearch('');
                      }}
                      className="block w-full text-left py-1 text-white hover:text-cyan-300 truncate"
                    >
                      {u.displayName} (@{u.username}) · {u.uid.slice(0, 8)}...
                    </button>
                  ))}
                </div>
                <div>
                  <p className="text-slate-400 mb-1.5">Community Posts ({searchResults.posts.length})</p>
                  {searchResults.posts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        navigateTo('feed');
                        setGlobalSearch('');
                      }}
                      className="block w-full text-left py-1 text-white hover:text-cyan-300 truncate"
                    >
                      {p.authorName}: {p.content}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {authError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/30 text-xs text-rose-200">
            {authError}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-10">
        {section !== 'home' && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#090f24] border border-slate-800/80">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs font-semibold text-white hover:border-cyan-400 hover:text-cyan-300 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t(lang, 'back')}
              </button>
              {sectionHistory.length > 0 && sectionHistory[sectionHistory.length - 1] !== 'home' && (
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                >
                  <Home className="w-3.5 h-3.5" />
                  {t(lang, 'backToAtrium')}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openUploadFor(activeUploadWing, 'photo')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Upload Picture
              </button>
              <button
                type="button"
                onClick={() => openUploadFor(activeUploadWing, 'video')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#050816] border border-slate-700 text-xs font-medium text-slate-200 hover:border-cyan-400 transition-colors"
              >
                <Video className="w-3.5 h-3.5 text-violet-300" />
                Upload Video
              </button>
              <button
                type="button"
                onClick={() => openUploadFor(activeUploadWing, 'pdf')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#050816] border border-slate-700 text-xs font-medium text-slate-200 hover:border-cyan-400 transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-amber-300" />
                Upload File / APK
              </button>
            </div>
          </div>
        )}

        {section === 'home' && (
          <>
            {use2D || !webglSupported ? (
              <MuseumScene2D
                lang={lang}
                webglSupported={webglSupported}
                onSelectSection={navigateTo}
                onSwitchTo3D={() => setUse2D(false)}
              />
            ) : (
              <ErrorBoundary
                fallback={
                  <MuseumScene2D
                    lang={lang}
                    webglSupported={false}
                    onSelectSection={navigateTo}
                  />
                }
              >
                <Suspense
                  fallback={
                    <MuseumScene2D
                      lang={lang}
                      webglSupported={webglSupported}
                      onSelectSection={navigateTo}
                    />
                  }
                >
                  <MuseumScene3D
                    lang={lang}
                    onSelectSection={navigateTo}
                    onFallbackTo2D={() => setUse2D(true)}
                  />
                </Suspense>
              </ErrorBoundary>
            )}

            {/* Always-Visible Upload Studio Strip */}
            <section className="rounded-2xl bg-[#090f24] border border-slate-800/80 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-[0.18em] text-cyan-300 font-medium">
                  Preserve &amp; Upload Studio
                </p>
                <h2 className="font-display text-2xl font-semibold text-white">
                  Upload Pictures, Videos, Documents &amp; Files
                </h2>
                <p className="text-xs text-slate-400">
                  Choose a media type to store directly in My Museum, History, Village, or Public Archives.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openUploadFor('personal', 'photo')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Upload Picture
                </button>
                <button
                  type="button"
                  onClick={() => openUploadFor('personal', 'video')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs font-medium text-white hover:border-cyan-400 transition-colors"
                >
                  <Video className="w-3.5 h-3.5 text-violet-300" />
                  Upload Video
                </button>
                <button
                  type="button"
                  onClick={() => openUploadFor('personal', 'pdf')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs font-medium text-white hover:border-cyan-400 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-300" />
                  Upload PDF / Doc
                </button>
                <button
                  type="button"
                  onClick={() => openUploadFor('personal', 'apk')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs font-medium text-white hover:border-cyan-400 transition-colors"
                >
                  <FileArchive className="w-3.5 h-3.5 text-amber-300" />
                  Upload APK
                </button>
                <button
                  type="button"
                  onClick={() => openUploadFor('personal', 'audio')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs font-medium text-white hover:border-cyan-400 transition-colors"
                >
                  <Music className="w-3.5 h-3.5 text-emerald-300" />
                  Upload Audio
                </button>
              </div>
            </section>

            {/* Memory of the Day + Curatorial Highlights */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 rounded-2xl bg-[#090f24] border border-slate-800/80 p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <p className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.18em] text-amber-300 font-medium">
                    <Sparkles className="w-3.5 h-3.5" />
                    {t(lang, 'memoryOfTheDay')}
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white text-balance">
                    {memoryOfTheDay
                      ? memoryOfTheDay.title
                      : 'Preserve Your Family Chronicles, Village Heritage & Digital Works'}
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                    {memoryOfTheDay?.description ||
                      'Every photograph, letter, village landmark, audio recording, and Android APK build deserves a permanent, dignified gallery. Sign in to curate your private vault or contribute to public history.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigateTo(memoryOfTheDay ? (memoryOfTheDay.section === 'personal' ? 'my-museum' : memoryOfTheDay.section) : 'history')}
                    className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold hover:bg-amber-300 transition-colors"
                  >
                    Explore Exhibit
                  </button>
                  <button
                    type="button"
                    onClick={() => openUploadFor('personal', 'photo')}
                    className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-white hover:bg-white/5 transition-colors"
                  >
                    Add Your Memory
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-slate-800/80 bg-[#090f24] min-h-[260px]">
                <ProtectedMedia
                  kind="image"
                  url={
                    memoryOfTheDay?.mimeType?.startsWith('image/')
                      ? memoryOfTheDay.fileUrl
                      : undefined
                  }
                  alt={memoryOfTheDay?.title || 'Memory Vault Relic'}
                  visibility={memoryOfTheDay?.visibility || 'public'}
                  authToken={authToken}
                  adminSessionToken={adminSessionToken}
                  className="w-full h-full object-cover lg:h-full"
                  fallback={
                    <img
                      src={MUSEUM_ASSETS.vaultRelic}
                      alt={memoryOfTheDay?.title || 'Memory Vault Relic'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover lg:h-full"
                    />
                  }
                />
              </div>
            </section>

            {/* Latest Uploads Showcase */}
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-cyan-300">Freshly Archived</p>
                  <h2 className="font-display text-3xl font-semibold text-white">
                    {t(lang, 'latestUploads')}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('history')}
                  className="text-xs text-cyan-300 hover:underline"
                >
                  Browse All Wings →
                </button>
              </div>

              {memories.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#090f24] border border-slate-800 text-sm text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <span>
                    No public exhibits have been uploaded yet. Upload the first photo, video, document, or APK memory!
                  </span>
                  <button
                    type="button"
                    onClick={() => openUploadFor('history', 'photo')}
                    className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold shrink-0"
                  >
                    Preserve First Exhibit
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {memories.slice(0, 6).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => navigateTo(m.section === 'personal' ? 'my-museum' : m.section)}
                      className="text-left p-5 rounded-xl bg-[#090f24] border border-slate-800/80 hover:border-cyan-500/40 transition-colors space-y-2"
                    >
                      <p className="text-xs text-slate-400">
                        {m.section} · {m.category} · {m.eraOrDate || 'Archive'}
                      </p>
                      <h3 className="font-display text-2xl font-semibold text-white line-clamp-1">
                        {m.title}
                      </h3>
                      <p className="text-xs text-slate-300 line-clamp-2">
                        {m.description || `Preserved by ${m.ownerName}`}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {section === 'my-museum' && (
          <ArchiveExplorer
            section="personal"
            title="My Personal Museum & Digital Vault"
            subtitle="Organize your photographs, videos, PDFs, documents, APK builds, audio recordings, and private vault treasures."
            bannerImage={MUSEUM_ASSETS.vaultRelic}
            memories={memories}
            favoriteIds={favoriteIds}
            recentlyViewedIds={recentlyViewedIds}
            currentUser={profile}
            authToken={authToken}
            adminSessionToken={adminSessionToken}
            friendUids={friendUids}
            isAdmin={isAdmin}
            onOpenUpload={openUploadFor}
            onBack={goBack}
            onRecordView={recordView}
            onViewOwner={openOwnerProfile}
            onRefresh={() => refreshData(fbUser?.uid, isAdmin)}
          />
        )}

        {section === 'history' && (
          <ArchiveExplorer
            section="history"
            title="History Museum & Timelines"
            subtitle="Historical photographs, verified events, archival manuscripts, local heritage, and documented citations."
            bannerImage={MUSEUM_ASSETS.historyArchive}
            memories={memories}
            favoriteIds={favoriteIds}
            recentlyViewedIds={recentlyViewedIds}
            currentUser={profile}
            authToken={authToken}
            adminSessionToken={adminSessionToken}
            friendUids={friendUids}
            isAdmin={isAdmin}
            onOpenUpload={openUploadFor}
            onBack={goBack}
            onRecordView={recordView}
            onViewOwner={openOwnerProfile}
            onRefresh={() => refreshData(fbUser?.uid, isAdmin)}
          />
        )}

        {section === 'village' && (
          <ArchiveExplorer
            section="village"
            title="My Village Heritage Pavilion"
            subtitle="Preserve village streets, ancestral landscapes, folk culture, elders' voices, and cherished community traditions."
            bannerImage={MUSEUM_ASSETS.villageHeritage}
            memories={memories}
            favoriteIds={favoriteIds}
            recentlyViewedIds={recentlyViewedIds}
            currentUser={profile}
            authToken={authToken}
            adminSessionToken={adminSessionToken}
            friendUids={friendUids}
            isAdmin={isAdmin}
            onOpenUpload={openUploadFor}
            onBack={goBack}
            onRecordView={recordView}
            onViewOwner={openOwnerProfile}
            onRefresh={() => refreshData(fbUser?.uid, isAdmin)}
          />
        )}

        {section === 'incidents' && (
          <ArchiveExplorer
            section="incidents"
            title="Accidents & Incidents Public-Interest Archive"
            subtitle="Dignified public-interest records, dates, locations, news references, and safety awareness with clear verification labels."
            bannerImage={MUSEUM_ASSETS.communityObservatory}
            memories={memories}
            favoriteIds={favoriteIds}
            recentlyViewedIds={recentlyViewedIds}
            currentUser={profile}
            authToken={authToken}
            adminSessionToken={adminSessionToken}
            friendUids={friendUids}
            isAdmin={isAdmin}
            onOpenUpload={openUploadFor}
            onBack={goBack}
            onRecordView={recordView}
            onViewOwner={openOwnerProfile}
            onRefresh={() => refreshData(fbUser?.uid, isAdmin)}
          />
        )}

        {section === 'friends' && (
          <FriendsView
            currentUser={profile}
            users={users}
            friendships={friendships}
            onlineUids={onlineUids}
            blockedUids={blockedUids}
            onSendFriendRequest={handleSendFriendRequest}
            onAcceptFriendRequest={handleAcceptFriendRequest}
            onRemoveFriendship={handleRemoveFriendship}
            onViewProfile={(u) => setInspectedProfile(u)}
            onLookupUserById={lookupUserById}
            onStartChat={(partner) => {
              setChatPartner(partner);
              navigateTo('messages');
            }}
            onSignIn={handleSignIn}
          />
        )}

        {section === 'feed' && (
          <PublicFeedView
            currentUser={profile}
            users={users}
            posts={posts}
            blockedUids={blockedUids}
            savedPostIds={savedPostIds}
            isAdmin={isAdmin}
            onSignIn={handleSignIn}
            onToggleSavePost={(postId) =>
              setSavedPostIds((prev) => {
                const next = new Set(prev);
                if (next.has(postId)) next.delete(postId);
                else next.add(postId);
                return next;
              })
            }
            onBlockUser={blockUser}
            onViewProfile={(u) => setInspectedProfile(u)}
            onSendNotifyEvent={sendNotifyEvent}
            onRefresh={() => refreshData(fbUser?.uid, isAdmin)}
          />
        )}

        {section === 'messages' && (
          profile ? (
            <PrivateChat
              currentUser={profile}
              users={users}
              initialPartner={chatPartner}
              onlineUids={onlineUids}
              typingUids={typingUids}
              blockedUids={blockedUids}
              authToken={authToken}
              adminSessionToken={adminSessionToken}
              wsConnected={wsConnected}
              onSendTyping={sendTypingEvent}
              onSendChatEvent={sendChatEvent}
              onSendNotifyEvent={sendNotifyEvent}
              onLookupUserById={lookupUserById}
              onViewProfile={(u) => setInspectedProfile(u)}
              onBlockUser={blockUser}
            />
          ) : (
            <div className="p-10 rounded-2xl bg-[#090f24] border border-slate-800 text-center space-y-4">
              <p className="text-sm text-slate-300">{t(lang, 'signInRequired')}</p>
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold"
              >
                {t(lang, 'signIn')}
              </button>
            </div>
          )
        )}

        {section === 'profile' && profile && (
          <ProfileView
            profile={profile}
            memories={memories}
            friendCount={friendUids.length}
            onEditProfile={() => navigateTo('settings')}
            onRefresh={reloadUserProfile}
          />
        )}

        {section === 'settings' && profile && (
          <SettingsView
            profile={profile}
            privateSettings={privateSettings}
            users={users}
            onRefresh={reloadUserProfile}
            onSignOut={handleSignOut}
          />
        )}

        {section === 'admin' && profile && isAdmin && adminSessionToken && (
          <AdminDashboard
            currentUser={profile}
            adminSessionToken={adminSessionToken}
            users={users}
            memories={memories}
            categories={categories}
            onRefresh={() => refreshData(fbUser?.uid, isAdmin)}
          />
        )}
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-slate-800/70 bg-[#050816] py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>
            {t(lang, 'brand')} · {t(lang, 'tagline')}
          </p>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => navigateTo('history')} className="hover:text-white">
              History
            </button>
            <button type="button" onClick={() => navigateTo('village')} className="hover:text-white">
              Village
            </button>
            <button type="button" onClick={() => navigateTo('incidents')} className="hover:text-white">
              Incidents
            </button>
            <button type="button" onClick={() => setUse2D((v) => !v)} className="hover:text-cyan-300">
              {use2D ? 'Enable 3D View' : 'Use 2D View'}
            </button>
          </div>
        </div>
      </footer>

      <UploadArtifactModal
        open={uploadOpen}
        defaultSection={uploadDefaultSection}
        defaultCategory={uploadDefaultCategory}
        profile={profile}
        friendUids={friendUids}
        onSignIn={handleSignIn}
        onClose={() => setUploadOpen(false)}
        onSuccess={() => refreshData(fbUser?.uid, isAdmin)}
      />

      <LoginModeModal
        open={Boolean(authReady && fbUser && isEligibleAdmin && sessionRoleMode === 'pending')}
        email={fbUser?.email || BOOTSTRAP_ADMIN_EMAIL}
        displayName={profile?.displayName || fbUser?.displayName || 'Abdul'}
        verifying={roleVerifyBusy}
        error={roleVerifyError}
        onSelectUser={() => handleChooseLoginMode('user')}
        onSelectAdmin={() => handleChooseLoginMode('admin')}
        onSignOut={handleSignOut}
      />

      <UserProfileModal
        user={inspectedProfile}
        currentUser={profile}
        friendship={
          inspectedProfile && profile
            ? friendships.find(
                (f) => f.id === makePairId(profile.uid, inspectedProfile.uid),
              )
            : undefined
        }
        memories={memories}
        posts={posts}
        isOnline={Boolean(inspectedProfile && onlineUids.has(inspectedProfile.uid))}
        authToken={authToken}
        adminSessionToken={adminSessionToken}
        onClose={() => setInspectedProfile(null)}
        onSendFriendRequest={handleSendFriendRequest}
        onAcceptFriendRequest={handleAcceptFriendRequest}
        onRemoveFriendship={handleRemoveFriendship}
        onStartChat={(partner) => {
          setChatPartner(partner);
          navigateTo('messages');
        }}
        onBlockUser={blockUser}
      />

      {liveToast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl bg-[#0b1128] border border-cyan-400/50 p-4 shadow-2xl space-y-1.5">
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (liveToast.targetSection) navigateTo(liveToast.targetSection);
                setLiveToast(null);
              }}
              className="text-left space-y-1"
            >
              <p className="text-xs font-semibold text-cyan-300">{liveToast.title}</p>
              {liveToast.body && <p className="text-xs text-slate-200 line-clamp-2">{liveToast.body}</p>}
            </button>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
