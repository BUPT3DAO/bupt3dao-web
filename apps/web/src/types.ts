export interface UserBrief {
  address: string;
  nickname: string;
  avatar_url: string | null;
  /** 个人主页顶部的背景图 */
  banner_url: string | null;
  /** 入学年份，4 位，例如 2023 */
  cohort: string;
  /** 学院 */
  school: string;
  /** 专业 */
  major: string;
  /** 学校，非北邮可填 */
  university: string;
}

export interface ProfileLink {
  label: string;
  url: string;
}

export interface UserPublic extends UserBrief {
  bio: string;
  created_at: string;
  is_admin: boolean;
  links: ProfileLink[];
}

export interface UserProfile extends UserPublic {
  post_count: number;
}

export interface ProfilePayload {
  nickname?: string;
  bio?: string;
  cohort?: string;
  school?: string;
  major?: string;
  university?: string;
  links?: ProfileLink[];
}

export interface ArticleSummary {
  id: number;
  title: string;
  excerpt: string;
  is_pinned: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  author: UserBrief;
}

export interface Article {
  id: number;
  title: string;
  content: string;
  is_pinned: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  author: UserBrief;
}

export interface ArticlePayload {
  title: string;
  content: string;
}

export type EventState = 'draft' | 'upcoming' | 'ongoing' | 'ended' | 'cancelled';
export type EventPublicationStatus = 'draft' | 'published' | 'cancelled';

export interface CommunityEvent {
  id: number;
  title: string;
  summary: string;
  content: string;
  organizer: string;
  location: string;
  starts_at: string | null;
  ends_at: string | null;
  registration_url: string | null;
  registration_deadline: string | null;
  materials: string;
  publication_status: EventPublicationStatus;
  cancellation_reason: string;
  event_state: EventState;
  registration_open: boolean;
  followed: boolean;
  reminder_preference: 'none' | '1h' | '24h_1h' | null;
  followers_notified?: number;
  created_at: string;
  updated_at: string;
}

export interface CommunityEventPayload {
  title: string;
  summary: string;
  content: string;
  organizer: string;
  location: string;
  starts_at: string | null;
  ends_at: string | null;
  registration_url: string | null;
  registration_deadline: string | null;
  materials: string;
}

export type MoveDirection = 'up' | 'down';

/** 帖子列表项：不含正文，正文只在详情页取 */
export interface PostSummary {
  id: number;
  title: string;
  topic: string;
  excerpt: string;
  created_at: string;
  comment_count: number;
  author: UserBrief;
}

export interface Post extends PostSummary {
  content: string;
}

export interface PostPayload {
  title: string;
  topic: string;
  content: string;
}

/** 帖子评论，最多三级：一级评论 → 回复 → 回复的回复 */
export interface Comment {
  id: number;
  content: string;
  depth: number;
  created_at: string;
  author: UserBrief;
  replies: Comment[];
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserPublic;
}

export interface Challenge {
  nonce: string;
  message: string;
}

/** 站内消息：谁回复了你的帖子或评论，点击后跳转到对应帖子 */
export interface NotificationItem {
  id: number;
  kind: 'post_comment' | 'comment_reply';
  is_read: boolean;
  created_at: string;
  post_id: number;
  post_title: string;
  comment_id: number;
  /** 回复内容的纯文本摘要 */
  excerpt: string;
  actor: UserBrief;
}

export interface NotificationFeed extends PageResult<NotificationItem> {
  /** 未读数随列表一起返回，侧边栏角标不必再单独请求 */
  unread: number;
}

export interface NotificationSummary {
  unread: number;
}

export interface InboxItem {
  source: 'community' | 'event';
  id: number;
  kind: string;
  is_read: boolean;
  created_at: string;
  title: string;
  message: string;
  href: string;
  is_stale: boolean;
}

export interface InboxFeed extends PageResult<InboxItem> {
  unread: number;
}

export interface MemberDetails {
  title: string;
  cohort: string;
  introduction: string;
  sort_order: number;
}

export interface Member extends MemberDetails {
  user: UserPublic;
}

export interface AdminUser extends UserPublic {
  is_banned: boolean;
  ban_reason: string;
  post_count: number;
  featured: Member | null;
}

/** 管理后台里的管理员条目，可能是已注册用户，也可能只是一个地址 */
export interface AdminEntry {
  address: string;
  nickname: string;
  avatar_url: string | null;
  banner_url: string | null;
  cohort: string;
  school: string;
  major: string;
  university: string;
  registered: boolean;
  from_config: boolean;
  added_at: string | null;
}

/** 站点级公开配置：首页的社区群二维码与公告 */
export interface SiteConfig {
  group_qrcode_url: string | null;
  /** 首页首屏顶部的公告，Markdown 文本；空字符串表示没有公告 */
  announcement: string;
}

export interface PageResult<T> {
  items: T[];
  total: number;
}

export interface CommentPage extends PageResult<Comment> {
  has_more: boolean;
}
export type CampusMember = Pick<UserBrief, 'address' | 'nickname' | 'avatar_url'>;
export interface CampusCard extends CampusMember {
  main_level: number;
  library_level: number;
  badges: number;
  contributed: string;
  block_number: number;
  published_at: string;
  rank: number;
  stamped: boolean;
}
export interface CampusBoard extends PageResult<CampusCard> {
  mine: CampusCard | null;
  week: string;
}
export interface CampusLetter {
  sender: CampusMember;
  landmark: import('@/lib/campus-scene').LandmarkId;
  sent_at: string;
  can_visit: boolean;
}
export interface CampusMailbox extends PageResult<CampusLetter> {
  sent_this_week: number;
  week: string;
}

export interface GameConfig {
  enabled: boolean;
  chain_id: number;
  contract_address: `0x${string}` | null;
  rpc_url: string;
  explorer_url: string | null;
  faucet_url: string | null;
}

export interface LotteryPrize {
  id: number;
  name: string;
  weight: number;
  /** 百分比 */
  chance: number;
}

export interface LotteryCampaign {
  id: number;
  title: string;
  description: string;
  is_open: boolean;
  updated_at: string;
  prizes: LotteryPrize[];
}

export interface LotteryCampaignPayload {
  title: string;
  description: string;
  is_open: boolean;
}

export interface LotteryPrizePayload {
  name: string;
  weight: number;
}

export interface LotteryDraw {
  id: number;
  prize_id: number | null;
  prize_name: string;
  delivered: boolean;
  created_at: string;
}

export interface LotteryAdmin {
  campaign: LotteryCampaign | null;
  participants: number;
  total_draws: number;
}

export interface LotteryRecord extends LotteryDraw {
  user: UserBrief;
}
