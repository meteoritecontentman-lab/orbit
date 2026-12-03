export type PersonKind = 'student' | 'cast';
export type PostType = 'video' | 'photo' | 'stream';

export interface Person {
  username: string;
  first: string;
  last: string;
  kind: PersonKind;
  bio: string;
  joinedAt?: number;
}

export interface Art {
  emoji: string;
  from: string;
  to: string;
}

export interface Post {
  id: string;
  author: string;
  text: string;
  type: PostType;
  likes: number;
  likedBy: string[];
  createdAt: number;
  art: Art;
  ai?: boolean;
}

export interface Comment {
  id: string;
  postId: string;
  parentId: string | null;
  author: string;
  text: string;
  createdAt: number;
  flagged: boolean;
  ai?: boolean;
}

export interface DM {
  id: string;
  from: string;
  to: string;
  text: string;
  createdAt: number;
  flagged?: boolean;
  ai?: boolean;
}

export interface Stats {
  students: number;
  posts: number;
  comments: number;
  dms: number;
  flagged: number;
}

export interface TargetInfo {
  since: number;
  heat: number;
  postId: string;
  defenders?: number;
}

export interface ServerInfo {
  ai: boolean;
  model: string;
  mode: 'server' | 'local';
  ok?: boolean | null;
  error?: string | null;
  calls?: number;
  fallbacks?: number;
}

export interface Snapshot {
  energy: number;
  energyHistory: { t: number; v: number }[];
  me: Person | null;
  role: 'student' | null;
  people: Record<string, Person>;
  posts: Post[];
  comments: Comment[];
  dms: Record<string, DM[]>;
  dmTargets: string[];
  stats: Stats;
  lastReason: string;
  morale: number;
  targets: Record<string, TargetInfo>;
  server: ServerInfo;
}

export interface ProfileData {
  person: Person;
  posts: Post[];
  comments: Comment[];
  canDM: boolean;
}

export interface AdminBalance {
  ok: boolean;
  available: boolean;
  usd: number | null;
  currency: string;
  threshold: number;
  low: boolean;
  checkedAt: number | null;
  error: string | null;
}

export interface AdminStatus {
  energy: number;
  morale: number;
  students: number;
  posts: number;
  comments: number;
  dms: number;
  targets: number;
  ai: { enabled: boolean; model: string; ok: boolean | null; error: string | null };
  balance: AdminBalance;
}

export interface Backend {
  mode: 'server' | 'local';
  state(): Promise<Snapshot>;
  join(first: string, last: string): Promise<{ token: string; person: Person }>;
  logout(): Promise<void>;
  like(postId: string): Promise<void>;
  comment(postId: string, text: string, parentId?: string | null): Promise<void>;
  createPost(text: string, type: PostType): Promise<void>;
  sendDM(to: string, text: string): Promise<void>;
  refreshFeed(): Promise<void>;
  profile(username: string): Promise<ProfileData>;
  subscribe(onChange: () => void): () => void;
  hasAdminSession(): boolean;
  adminLogin(password: string): Promise<void>;
  adminLogout(): Promise<void>;
  adminStatus(): Promise<AdminStatus>;
  adminReset(scope: 'class' | 'posts'): Promise<void>;
  adminEnergy(value: number): Promise<void>;
}
