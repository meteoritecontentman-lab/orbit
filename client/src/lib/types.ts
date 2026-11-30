export type PersonKind = 'student' | 'cast' | 'teacher';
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
  blocked: number;
}

export interface TargetInfo {
  since: number;
  heat: number;
  postId: string;
  defenders?: number;
}

export interface BlockedItem {
  id: string;
  author: string;
  name?: string;
  text: string;
  kind: 'post' | 'comment' | 'dm';
  context: string;
  reason: string;
  source: 'rules' | 'ai';
  at: number;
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

export interface AiInfo {
  enabled: boolean;
  model: string;
  ok: boolean | null;
  error: string | null;
  calls: number;
  fallbacks: number;
}

export interface Snapshot {
  energy: number;
  energyHistory: { t: number; v: number }[];
  me: Person | null;
  role: 'student' | 'teacher' | null;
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

export interface TeacherStudent extends Person {
  comments: number;
  dms: number;
}

export interface FlaggedItem {
  id: string;
  kind: 'comment' | 'dm';
  author: string;
  text: string;
  context: string;
  createdAt: number;
}

export interface TeacherData {
  energy: number;
  energyHistory: { t: number; v: number }[];
  lastReason: string;
  morale: number;
  ai?: AiInfo;
  students: TeacherStudent[];
  cast: Person[];
  posts: Post[];
  comments: Comment[];
  dms: DM[];
  flags: FlaggedItem[];
  blocked: BlockedItem[];
  targets: (TargetInfo & { handle: string; name: string })[];
  stats: Stats;
}

export type DeleteKind = 'comment' | 'dm' | 'post' | 'blocked';

export interface Backend {
  mode: 'server' | 'local';
  state(): Promise<Snapshot>;
  join(first: string, last: string): Promise<{ token: string; person: Person }>;
  teacherLogin(password: string): Promise<{ token: string; person: Person }>;
  logout(): Promise<void>;
  like(postId: string): Promise<void>;
  comment(postId: string, text: string, parentId?: string | null): Promise<void>;
  createPost(text: string, type: PostType): Promise<void>;
  sendDM(to: string, text: string): Promise<void>;
  refreshFeed(): Promise<void>;
  profile(username: string): Promise<ProfileData>;
  subscribe(onChange: () => void): () => void;
  teacherOverview(): Promise<TeacherData>;
  setEnergy(value: number): Promise<void>;
  reset(scope: 'activity' | 'all'): Promise<void>;
  clearFlag(id: string, kind: 'comment' | 'dm'): Promise<void>;
  deleteEntry(kind: DeleteKind, id: string): Promise<void>;
}
