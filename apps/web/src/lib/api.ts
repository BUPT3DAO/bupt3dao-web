import type {
  AdminEntry,
  AdminUser,
  Article,
  ArticlePayload,
  ArticleSummary,
  CampusBoard,
  CampusCard,
  CampusLetter,
  CampusMailbox,
  Challenge,
  Comment,
  CommentPage,
  CommunityEvent,
  CommunityEventPayload,
  GameConfig,
  InboxFeed,
  InboxItem,
  LotteryAdmin,
  LotteryCampaign,
  LotteryCampaignPayload,
  LotteryDraw,
  LotteryPrizePayload,
  LotteryRecord,
  Member,
  MemberDetails,
  MoveDirection,
  NotificationFeed,
  NotificationSummary,
  PageResult,
  Post,
  PostPayload,
  PostSummary,
  ProfilePayload,
  SiteConfig,
  TokenResponse,
  UserProfile,
  UserPublic,
} from '@/types';

export const TOKEN_STORAGE_KEY = 'bupt3dao.token';
let sessionToken: string | null = null;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    sessionToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    return sessionToken;
  } catch {
    // 浏览器禁用站点存储时仍允许当前标签页使用刚刚取得的登录态。
    return sessionToken;
  }
}

export function setToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  sessionToken = token;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // 内存态只在当前标签页有效；存储可用时仍按原行为跨刷新保留。
  }
}

/** 消息被读掉之后立刻同步侧边栏角标，不必等下一次路由变化 */
export const UNREAD_EVENT = 'bupt3dao:unread';

export function emitUnread(unread: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<number>(UNREAD_EVENT, { detail: unread }));
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: unknown };
    if (typeof data.detail === 'string') return data.detail;
    // 参数校验失败时 detail 是数组，这里不展开，给一句通用提示
    return '请求参数不合法';
  } catch {
    return '请求失败，请稍后重试';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`/api${path}`, { ...init, headers });
  if (!response.ok) {
    throw new ApiError(await readError(response), response.status);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

async function download(path: string): Promise<Blob> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`/api${path}`, { headers, cache: 'no-store' });
  if (!response.ok) throw new ApiError(await readError(response), response.status);
  return response.blob();
}

export const api = {
  lotteryStatus: (signal?: AbortSignal) =>
    request<{ open: boolean }>('/lottery/status', { signal, cache: 'no-store' }),

  lottery: (signal?: AbortSignal) =>
    request<{ campaign: LotteryCampaign | null }>('/lottery', { signal, cache: 'no-store' }),

  lotteryMine: (signal?: AbortSignal) =>
    request<{ draws: LotteryDraw[] }>('/lottery/me', { signal, cache: 'no-store' }),

  drawLottery: () =>
    request<LotteryDraw>('/lottery/draw', {
      method: 'POST',
      cache: 'no-store',
    }),

  adminLottery: (signal?: AbortSignal) =>
    request<LotteryAdmin>('/admin/lottery', { signal, cache: 'no-store' }),

  saveLottery: (payload: LotteryCampaignPayload) =>
    request<LotteryAdmin>('/admin/lottery', {
      method: 'PUT',
      body: JSON.stringify(payload),
      cache: 'no-store',
    }),

  newLotteryRound: () =>
    request<LotteryAdmin>('/admin/lottery/rounds', { method: 'POST', cache: 'no-store' }),

  addLotteryPrize: (payload: LotteryPrizePayload) =>
    request<LotteryAdmin>('/admin/lottery/prizes', {
      method: 'POST',
      body: JSON.stringify(payload),
      cache: 'no-store',
    }),

  updateLotteryPrize: (id: number, payload: LotteryPrizePayload) =>
    request<LotteryAdmin>(`/admin/lottery/prizes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
      cache: 'no-store',
    }),

  deleteLotteryPrize: (id: number) =>
    request<LotteryAdmin>(`/admin/lottery/prizes/${id}`, { method: 'DELETE', cache: 'no-store' }),

  lotteryRecords: (offset = 0, signal?: AbortSignal) =>
    request<PageResult<LotteryRecord>>(`/admin/lottery/records?offset=${offset}&limit=20`, {
      signal,
      cache: 'no-store',
    }),

  markLotteryDelivered: (id: number, delivered: boolean) =>
    request<LotteryDraw>(`/admin/lottery/draws/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ delivered }),
      cache: 'no-store',
    }),

  gameStatus: (signal?: AbortSignal) =>
    request<{ enabled: boolean }>('/game/status', { signal, cache: 'no-store' }),

  members: (q = '', offset = 0, signal?: AbortSignal) =>
    request<PageResult<Member>>(
      `/members?q=${encodeURIComponent(q)}&offset=${offset}&limit=12`,
      { signal },
    ),

  adminUsers: (q = '', offset = 0, featuredOnly = false, signal?: AbortSignal) =>
    request<PageResult<AdminUser>>(
      `/admin/users?q=${encodeURIComponent(q)}&offset=${offset}&limit=12&featured_only=${featuredOnly}`,
      { signal },
    ),

  adminPosts: (q = '', offset = 0, signal?: AbortSignal) =>
    request<PageResult<PostSummary>>(
      `/admin/posts?q=${encodeURIComponent(q)}&offset=${offset}&limit=12`,
      { signal },
    ),

  listAdmins: (signal?: AbortSignal) =>
    request<PageResult<AdminEntry>>('/admin/admins', { signal }),

  addAdmin: (address: string) =>
    request<AdminEntry>('/admin/admins', {
      method: 'POST',
      body: JSON.stringify({ address }),
    }),

  removeAdmin: (address: string) =>
    request<void>(`/admin/admins/${address}`, { method: 'DELETE' }),

  banUser: (address: string, isBanned: boolean, reason = '') =>
    request<AdminUser>(`/admin/users/${address}/ban`, {
      method: 'PATCH',
      body: JSON.stringify({ is_banned: isBanned, reason }),
    }),

  featureMember: (address: string, details: MemberDetails) =>
    request<Member>(`/admin/members/${address}`, { method: 'PUT', body: JSON.stringify(details) }),

  unfeatureMember: (address: string) =>
    request<void>(`/admin/members/${address}`, { method: 'DELETE' }),

  nonce: (address: string, chainId = 1) =>
    request<Challenge>('/auth/nonce', {
      method: 'POST',
      body: JSON.stringify({ address, chain_id: chainId }),
    }),

  gameConfig: (signal?: AbortSignal) =>
    request<GameConfig>('/game/config', { signal, cache: 'no-store' }),

  campusBoard: (q: string, offset: number, signal: AbortSignal) =>
    request<CampusBoard>(`/game/cards?q=${encodeURIComponent(q)}&offset=${offset}`, {
      signal, cache: 'no-store',
    }),
  campusCard: (address: string, signal: AbortSignal) =>
    request<CampusCard>(`/game/cards/${encodeURIComponent(address)}`, { signal, cache: 'no-store' }),
  publishCampus: (signal: AbortSignal) =>
    request<void>('/game/card', { method: 'PUT', signal, cache: 'no-store' }),
  withdrawCampus: (signal: AbortSignal) =>
    request<void>('/game/card', { method: 'DELETE', signal, cache: 'no-store' }),
  campusMail: (offset: number, signal: AbortSignal) =>
    request<CampusMailbox>(`/game/postmarks?offset=${offset}`, { signal, cache: 'no-store' }),
  sendPostmark: (address: string, landmark: CampusLetter['landmark'], signal: AbortSignal) =>
    request<void>(`/game/cards/${encodeURIComponent(address)}/postmark`, {
      method: 'PUT', signal, cache: 'no-store', body: JSON.stringify({ landmark }),
    }),

  verify: (message: string, signature: string) =>
    request<TokenResponse>('/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ message, signature }),
    }),

  me: (signal?: AbortSignal) => request<UserPublic>('/auth/me', { signal }),

  listPosts: (
    options: {
      q?: string;
      topic?: string;
      offset?: number;
      limit?: number;
      signal?: AbortSignal;
    } = {},
  ) => {
    const { q = '', topic = '', offset = 0, limit = 20, signal } = options;
    const search = new URLSearchParams({
      q,
      topic,
      offset: String(offset),
      limit: String(limit),
    });
    return request<PageResult<PostSummary>>(`/posts?${search.toString()}`, { signal });
  },

  getPost: (id: number, signal?: AbortSignal) => request<Post>(`/posts/${id}`, { signal }),

  createPost: (payload: PostPayload) =>
    request<Post>('/posts', { method: 'POST', body: JSON.stringify(payload) }),

  deletePost: (id: number) => request<void>(`/posts/${id}`, { method: 'DELETE' }),

  listComments: (postId: number, offset = 0, limit = 20, signal?: AbortSignal) =>
    request<CommentPage>(`/posts/${postId}/comments?offset=${offset}&limit=${limit}`, { signal }),

  createComment: (postId: number, content: string, parentId?: number) =>
    request<Comment>(`/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify(parentId ? { content, parent_id: parentId } : { content }),
    }),

  deleteComment: (postId: number, commentId: number) =>
    request<void>(`/posts/${postId}/comments/${commentId}`, { method: 'DELETE' }),

  listNotifications: (offset = 0, limit = 20, signal?: AbortSignal) =>
    request<NotificationFeed>(`/notifications?offset=${offset}&limit=${limit}`, { signal }),

  notificationSummary: (signal?: AbortSignal) =>
    request<NotificationSummary>('/inbox/summary', { signal, cache: 'no-store' }),

  inbox: (category: 'all' | 'community' | 'event' = 'all', offset = 0, limit = 20, signal?: AbortSignal) =>
    request<InboxFeed>(`/inbox?category=${category}&offset=${offset}&limit=${limit}`, {
      signal, cache: 'no-store',
    }),

  readInboxItem: (item: Pick<InboxItem, 'source' | 'id'>) =>
    request<NotificationSummary>(`/inbox/${item.source}/${item.id}/read`, {
      method: 'POST', cache: 'no-store',
    }),

  readNotification: (id: number) =>
    request<NotificationSummary>(`/notifications/${id}/read`, { method: 'POST' }),

  getUser: (address: string, signal?: AbortSignal) =>
    request<UserProfile>(`/users/${address}`, { signal }),

  listUserPosts: (address: string, offset = 0, limit = 20, signal?: AbortSignal) =>
    request<PageResult<PostSummary>>(`/users/${address}/posts?offset=${offset}&limit=${limit}`, {
      signal,
    }),

  updateProfile: (payload: ProfilePayload) =>
    request<UserPublic>('/users/me', { method: 'PATCH', body: JSON.stringify(payload) }),

  listArticles: (offset = 0, limit = 20, signal?: AbortSignal) =>
    request<PageResult<ArticleSummary>>(`/articles?offset=${offset}&limit=${limit}`, { signal }),

  getArticle: (id: number, signal?: AbortSignal) =>
    request<Article>(`/articles/${id}`, { signal }),

  createArticle: (payload: ArticlePayload) =>
    request<Article>('/articles', { method: 'POST', body: JSON.stringify(payload) }),

  updateArticle: (id: number, payload: ArticlePayload) =>
    request<Article>(`/articles/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),

  deleteArticle: (id: number) => request<void>(`/articles/${id}`, { method: 'DELETE' }),

  adminArticles: (q = '', offset = 0, signal?: AbortSignal) =>
    request<PageResult<ArticleSummary>>(
      `/admin/articles?q=${encodeURIComponent(q)}&offset=${offset}&limit=12`,
      { signal },
    ),

  pinArticle: (id: number, isPinned: boolean) =>
    request<ArticleSummary>(`/admin/articles/${id}/pin`, {
      method: 'PATCH',
      body: JSON.stringify({ is_pinned: isPinned }),
    }),

  moveArticle: (id: number, direction: MoveDirection) =>
    request<void>(`/admin/articles/${id}/move`, {
      method: 'POST',
      body: JSON.stringify({ direction }),
    }),

  listEvents: (period: 'upcoming' | 'past' = 'upcoming', offset = 0, limit = 12, signal?: AbortSignal) =>
    request<PageResult<CommunityEvent>>(
      `/events?period=${period}&offset=${offset}&limit=${limit}`,
      { signal, cache: 'no-store' },
    ),

  myEvents: (period: 'upcoming' | 'past' | 'all' = 'upcoming', offset = 0, limit = 12, signal?: AbortSignal) =>
    request<PageResult<CommunityEvent>>(
      `/events/mine?period=${period}&offset=${offset}&limit=${limit}`,
      { signal, cache: 'no-store' },
    ),

  followEvent: (id: number, reminderPreference: 'none' | '1h' | '24h_1h') =>
    request<{ followed: boolean; reminder_preference: 'none' | '1h' | '24h_1h' }>(`/events/${id}/follow`, {
      method: 'PUT', body: JSON.stringify({ reminder_preference: reminderPreference }), cache: 'no-store',
    }),

  unfollowEvent: (id: number) =>
    request<{ followed: boolean; reminder_preference: 'none' | '1h' | '24h_1h' }>(`/events/${id}/follow`, {
      method: 'DELETE', cache: 'no-store',
    }),

  getEvent: (id: number, signal?: AbortSignal) =>
    request<CommunityEvent>(`/events/${id}`, { signal, cache: 'no-store' }),

  downloadEventCalendar: (id: number) => download(`/events/${id}/calendar.ics`),

  adminEvents: (q = '', offset = 0, signal?: AbortSignal) =>
    request<PageResult<CommunityEvent>>(
      `/admin/events?q=${encodeURIComponent(q)}&offset=${offset}&limit=12`,
      { signal, cache: 'no-store' },
    ),

  adminEvent: (id: number, signal?: AbortSignal) =>
    request<CommunityEvent>(`/admin/events/${id}`, { signal, cache: 'no-store' }),

  createEvent: (payload: CommunityEventPayload) =>
    request<CommunityEvent>('/admin/events', {
      method: 'POST',
      body: JSON.stringify(payload),
      cache: 'no-store',
    }),

  updateEvent: (id: number, payload: CommunityEventPayload) =>
    request<CommunityEvent>(`/admin/events/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
      cache: 'no-store',
    }),

  publishEvent: (id: number) =>
    request<CommunityEvent>(`/admin/events/${id}/publish`, {
      method: 'POST',
      cache: 'no-store',
    }),

  withdrawEvent: (id: number) =>
    request<CommunityEvent>(`/admin/events/${id}/withdraw`, {
      method: 'POST',
      cache: 'no-store',
    }),

  cancelEvent: (id: number, reason: string) =>
    request<CommunityEvent>(`/admin/events/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
      cache: 'no-store',
    }),

  uploadAvatar: (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<UserPublic>('/users/me/avatar', { method: 'POST', body });
  },

  uploadBanner: (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<UserPublic>('/users/me/banner', { method: 'POST', body });
  },

  /** markdown 正文里插入的图片，返回可写进 ![]() 的地址 */
  uploadImage: (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<{ url: string }>('/users/me/images', { method: 'POST', body });
  },

  siteConfig: (signal?: AbortSignal) => request<SiteConfig>('/site', { signal }),

  uploadGroupQrcode: (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<SiteConfig>('/admin/site/qrcode', { method: 'POST', body });
  },

  removeGroupQrcode: () => request<void>('/admin/site/qrcode', { method: 'DELETE' }),

  updateAnnouncement: (content: string) =>
    request<SiteConfig>('/admin/site/announcement', {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),
};
