export type AppSection =
  | 'home'
  | 'my-museum'
  | 'history'
  | 'village'
  | 'friends'
  | 'incidents'
  | 'feed'
  | 'messages'
  | 'profile'
  | 'settings'
  | 'admin';

export type LanguageCode = 'en' | 'ur';
export type ThemeCode = 'obsidian' | 'twilight' | 'gold';
export type VisibilityLevel = 'public' | 'friends' | 'private';

export type MemorySection = 'personal' | 'history' | 'village' | 'incidents';
export type MemoryCategory =
  | 'photo'
  | 'video'
  | 'pdf'
  | 'document'
  | 'apk'
  | 'audio'
  | 'project'
  | 'memory'
  | 'heritage'
  | 'incident';

export type VerificationStatus = 'verified' | 'unverified' | 'community';

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
  coverUrl?: string;
  villageName?: string;
  socialWebsite?: string;
  socialX?: string;
  socialInstagram?: string;
  role: 'user' | 'curator' | 'admin';
  isVerified?: boolean;
  privacyMode: VisibilityLevel;
  language?: LanguageCode;
  theme?: ThemeCode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateSettings {
  uid: string;
  email: string;
  blockedUids?: string[];
  notifyFriends: boolean;
  notifyMessages: boolean;
  notifyComments: boolean;
  notifySecurity: boolean;
  updatedAt?: unknown;
}

export interface MemoryItem {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerAvatar?: string;
  section: MemorySection;
  category: MemoryCategory;
  title: string;
  description?: string;
  eraOrDate?: string;
  location?: string;
  sourceCitation?: string;
  verificationStatus: VerificationStatus;
  visibility: VisibilityLevel;
  isVault: boolean;
  collectionName?: string;
  fileId?: string;
  fileUrl?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  tags?: string[];
  likesCount: number;
  isMemoryOfTheDay: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Friendship {
  id: string;
  users: string[];
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  mediaUrl?: string;
  mediaType: 'none' | 'image' | 'video' | 'file';
  fileName?: string;
  visibility: 'public' | 'friends';
  likesCount: number;
  commentsCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PostComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAt?: unknown;
}

export interface ChatThread {
  id: string;
  participants: string[];
  lastMessage?: string;
  lastSenderId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  recipientId: string;
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentMime?: string;
  isRead: boolean;
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  type: 'friend_request' | 'friend_accept' | 'message' | 'comment' | 'reaction' | 'upload' | 'security';
  title: string;
  body?: string;
  targetSection?: AppSection;
  isRead: boolean;
  createdAt?: unknown;
}

export interface ModerationReport {
  id: string;
  reporterId: string;
  targetType: 'post' | 'memory' | 'user' | 'message';
  targetId: string;
  reason: string;
  details?: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SecurityLog {
  id: string;
  actorId: string;
  actorName?: string;
  action: string;
  target?: string;
  severity: 'info' | 'warning' | 'critical';
  createdAt?: unknown;
}

export interface MuseumCategory {
  id: string;
  name: string;
  section: MemorySection;
  description?: string;
  createdBy: string;
  createdAt?: unknown;
}
