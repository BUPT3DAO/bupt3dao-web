from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.config import settings
from app.db import Base

MAX_PROFILE_LINKS = 5
# 评论只允许「评论 → 回复 → 回复的回复」三级
MAX_COMMENT_DEPTH = 3
# 站点配置是单行表，固定用这个主键
SITE_CONFIG_ID = 1


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (Index("ix_users_created_at_id", "created_at", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    # 钱包地址是唯一身份，统一小写存储
    address: Mapped[str] = mapped_column(String(42), unique=True, index=True)
    nickname: Mapped[str] = mapped_column(String(32), default="")
    bio: Mapped[str] = mapped_column(Text, default="")
    avatar_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # 个人主页顶部的背景图
    banner_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    posts: Mapped[list["Post"]] = relationship(
        back_populates="author", cascade="all, delete-orphan"
    )
    moderation: Mapped["UserModeration | None"] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    featured: Mapped["FeaturedMember | None"] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    # 资料行与管理员标记几乎每次展示用户都要用到，直接联表取出，避免逐个懒加载
    detail: Mapped["ProfileDetail | None"] = relationship(
        back_populates="user", cascade="all, delete-orphan", lazy="joined"
    )
    articles: Mapped[list["Article"]] = relationship(
        back_populates="author", cascade="all, delete-orphan"
    )
    # 后台添加的管理员，按地址关联；服务器配置里的白名单不落在表里
    admin_entry: Mapped["AdminUser | None"] = relationship(
        primaryjoin="foreign(AdminUser.address) == User.address",
        viewonly=True,
        uselist=False,
        lazy="joined",
    )

    @property
    def is_admin(self) -> bool:
        return self.address.lower() in settings.admin_addresses or self.admin_entry is not None

    @property
    def is_banned(self) -> bool:
        return bool(self.moderation and self.moderation.is_banned)

    # 以下属性把扩展资料摊平到用户对象上，公开主页与 /auth/me 可以直接复用同一套模型
    @property
    def cohort(self) -> str:
        return self.detail.cohort if self.detail else ""

    @property
    def school(self) -> str:
        return self.detail.school if self.detail else ""

    @property
    def major(self) -> str:
        return self.detail.major if self.detail else ""

    @property
    def university(self) -> str:
        return self.detail.university if self.detail else ""

    @property
    def links(self) -> list[dict[str, str]]:
        return list(self.detail.links) if self.detail and self.detail.links else []


class Post(Base):
    __tablename__ = "posts"
    __table_args__ = (
        Index("ix_posts_topic_created_at_id", "topic", "created_at", "id"),
        Index("ix_posts_author_created_at_id", "author_id", "created_at", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(140), default="")
    # 板块名，空串表示未选择；用于论坛列表分页筛选
    topic: Mapped[str] = mapped_column(String(20), default="")
    content: Mapped[str] = mapped_column(Text)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, index=True
    )

    author: Mapped[User] = relationship(back_populates="posts")
    comments: Mapped[list["Comment"]] = relationship(
        back_populates="post", cascade="all, delete-orphan"
    )


class Comment(Base):
    """帖子评论，最多三级：一级评论、二级回复、三级回复。"""

    __tablename__ = "comments"
    __table_args__ = (
        Index("ix_comments_post_parent_created_id", "post_id", "parent_id", "created_at", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # 回复的目标；为空表示这是帖子上的一级评论
    parent_id: Mapped[int | None] = mapped_column(
        ForeignKey("comments.id", ondelete="CASCADE"), nullable=True, index=True
    )
    depth: Mapped[int] = mapped_column(default=1)
    content: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, index=True
    )

    post: Mapped[Post] = relationship(back_populates="comments")
    author: Mapped[User] = relationship()
    # 删掉一级评论时，其下的回复一并删除
    replies: Mapped[list["Comment"]] = relationship(
        back_populates="parent", cascade="all, delete-orphan"
    )
    parent: Mapped["Comment | None"] = relationship(back_populates="replies", remote_side=[id])


class AdminUser(Base):
    """后台添加的管理员。与服务器配置的 ADMIN_ADDRESSES 取并集。"""

    __tablename__ = "admin_users"

    address: Mapped[str] = mapped_column(String(42), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LoginNonce(Base):
    """跨 API 实例共享的一次性登录挑战。"""

    __tablename__ = "login_nonces"

    address: Mapped[str] = mapped_column(String(42), primary_key=True)
    nonce: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


# 新能力使用独立表，既有 SQLite 用户和帖子表无需破坏性迁移。
class UserModeration(Base):
    __tablename__ = "user_moderation"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    is_banned: Mapped[bool] = mapped_column(Boolean, default=False)
    reason: Mapped[str] = mapped_column(String(300), default="")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )
    user: Mapped[User] = relationship(back_populates="moderation")


class FeaturedMember(Base):
    __tablename__ = "featured_members"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    title: Mapped[str] = mapped_column(String(80))
    cohort: Mapped[str] = mapped_column(String(40), default="")
    introduction: Mapped[str] = mapped_column(Text, default="")
    sort_order: Mapped[int] = mapped_column(default=0)
    user: Mapped[User] = relationship(back_populates="featured")


class ProfileDetail(Base):
    """入学年份、学院、专业、学校与个人链接。独立成表，存量 users 表无需破坏性迁移。"""

    __tablename__ = "profile_details"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    # 入学年份，四位年份，例如 2023
    cohort: Mapped[str] = mapped_column(String(4), default="")
    # 学院
    school: Mapped[str] = mapped_column(String(80), default="")
    # 专业
    major: Mapped[str] = mapped_column(String(80), default="")
    # 非北邮成员填写的学校，留空默认按北京邮电大学展示
    university: Mapped[str] = mapped_column(String(80), default="")
    links: Mapped[list[dict[str, str]]] = mapped_column(JSON, default=list)
    user: Mapped[User] = relationship(back_populates="detail")


class Article(Base):
    """Markdown 文章。置顶文章按 sort_order 排序，未置顶按发布时间倒序。"""

    __tablename__ = "articles"
    __table_args__ = (
        Index(
            "ix_articles_pinned_order_created_id",
            "is_pinned",
            "sort_order",
            "created_at",
            "id",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(140))
    content: Mapped[str] = mapped_column(Text)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    sort_order: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    author: Mapped[User] = relationship(back_populates="articles")


class Event(Base):
    """仅社区登录用户可见的活动及其会后资料。"""

    __tablename__ = "events"
    __table_args__ = (Index("ix_events_status_start_id", "publication_status", "starts_at", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(140), default="")
    summary: Mapped[str] = mapped_column(String(300), default="")
    content: Mapped[str] = mapped_column(Text, default="")
    organizer: Mapped[str] = mapped_column(String(120), default="")
    location: Mapped[str] = mapped_column(String(200), default="")
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    registration_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    registration_deadline: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    materials: Mapped[str] = mapped_column(Text, default="")
    publication_status: Mapped[str] = mapped_column(String(20), default="draft")
    cancellation_reason: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class EventFollow(Base):
    """成员关注的活动与开场提醒偏好。取消关注保留行以支持重新关注。"""

    __tablename__ = "event_follows"
    __table_args__ = (
        UniqueConstraint("user_id", "event_id", name="uq_event_follows_user_event"),
        Index("ix_event_follows_active_event", "event_id", "is_active"),
        Index("ix_event_follows_user_active", "user_id", "is_active"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    reminder_preference: Mapped[str] = mapped_column(String(20), default="1h")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class EventNotification(Base):
    """活动变更和开始提醒；event_start_snapshot 用于改期后区分旧提醒。"""

    __tablename__ = "event_notifications"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "event_id",
            "kind",
            "event_start_snapshot",
            "reminder_offset",
            name="uq_event_notification_reminder",
        ),
        Index("ix_event_notifications_user_created", "user_id", "created_at", "id"),
        Index("ix_event_notifications_user_read", "user_id", "is_read"),
        Index("ix_event_notifications_event", "event_id", "kind"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(30))
    message: Mapped[str] = mapped_column(String(500), default="")
    changed_fields: Mapped[list[str]] = mapped_column(JSON, default=list)
    event_start_snapshot: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reminder_offset: Mapped[int | None] = mapped_column(nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    is_stale: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class EventChange(Base):
    """活动已发布后的变更版本，作为通知记录与审计依据。"""

    __tablename__ = "event_changes"
    __table_args__ = (Index("ix_event_changes_event_created", "event_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(30))
    changed_fields: Mapped[list[str]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SiteConfig(Base):
    """站点级配置，全站只有 SITE_CONFIG_ID 这一行。

    目前承载首页的社区群二维码与公告；换成通用 KV 会失去字段类型与校验，
    因此这里按需要显式加列。
    """

    __tablename__ = "site_config"

    id: Mapped[int] = mapped_column(primary_key=True, default=SITE_CONFIG_ID)
    # 首页「加入社区群」展示的二维码，为空表示首页不展示该区块
    group_qrcode_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # 首页首屏顶部的公告，内容按 Markdown 渲染，为空表示不展示公告
    announcement: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class Notification(Base):
    """有人回复了你的帖子或评论时留下的站内消息。

    user_id 是收件人，actor_id 是触发消息的人。应用会在 SQLite 连接上启用外键约束；
    帖子和评论被删除时，路由仍显式清理消息行，保持 SQLite 与 PostgreSQL 行为一致。
    """

    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_user_created_id", "user_id", "created_at", "id"),
        Index("ix_notifications_user_is_read", "user_id", "is_read"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), index=True)
    comment_id: Mapped[int] = mapped_column(
        ForeignKey("comments.id", ondelete="CASCADE"), index=True
    )
    # post_comment：评论了你的帖子；comment_reply：回复了你的评论
    kind: Mapped[str] = mapped_column(String(20))
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, index=True
    )

    # 指向 users 的外键有两个，必须显式指明用哪一个
    actor: Mapped[User] = relationship(foreign_keys=[actor_id])
    post: Mapped[Post] = relationship()
    comment: Mapped[Comment] = relationship()


class CampusCard(Base):
    """自愿开放的校园名片。只保存已核验的展示字段。"""

    __tablename__ = "campus_cards"
    __table_args__ = (Index("ix_campus_board", "campus", "contributed", "user_id"),)

    campus: Mapped[str] = mapped_column(String(80), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    main_level: Mapped[int]
    library_level: Mapped[int]
    badges: Mapped[int]
    # Left-padded uint256 so ordering stays exact in both SQLite and PostgreSQL.
    contributed: Mapped[str] = mapped_column(String(78))
    block_number: Mapped[int] = mapped_column(BigInteger)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CampusPostmark(Base):
    """一对成员每周最多一枚来访邮戳。撤回名片不会清空历史收件。"""

    __tablename__ = "campus_postmarks"
    __table_args__ = (
        Index("ix_campus_mail", "campus", "recipient_id", "sent_at"),
        Index("ix_campus_sent", "campus", "sender_id", "week"),
    )

    campus: Mapped[str] = mapped_column(String(80), primary_key=True)
    recipient_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    sender_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    week: Mapped[str] = mapped_column(String(10), primary_key=True)
    landmark: Mapped[str] = mapped_column(String(16))
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LotteryCampaign(Base):
    """一轮抽奖。前台和后台只操作最新的一轮，旧轮次保留抽奖记录。"""

    __tablename__ = "lottery_campaigns"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(80), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    is_open: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    prizes: Mapped[list["LotteryPrize"]] = relationship(
        back_populates="campaign",
        cascade="all, delete-orphan",
        order_by="(LotteryPrize.sort_order, LotteryPrize.id)",
    )


class LotteryPrize(Base):
    """转盘上的一个选项，按 weight 相对权重抽取，不限数量。"""

    __tablename__ = "lottery_prizes"
    __table_args__ = (Index("ix_lottery_prizes_campaign", "campaign_id", "sort_order"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    campaign_id: Mapped[int] = mapped_column(ForeignKey("lottery_campaigns.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(60))
    weight: Mapped[int] = mapped_column(default=1)
    sort_order: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    campaign: Mapped[LotteryCampaign] = relationship(back_populates="prizes")


class LotteryDraw(Base):
    """每次抽奖一行，不限次数。"""

    __tablename__ = "lottery_draws"
    __table_args__ = (Index("ix_lottery_draws_campaign_created", "campaign_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    campaign_id: Mapped[int] = mapped_column(ForeignKey("lottery_campaigns.id", ondelete="CASCADE"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # 选项被删除后，记录仍按抽中时的名字展示
    prize_id: Mapped[int | None] = mapped_column(
        ForeignKey("lottery_prizes.id", ondelete="SET NULL"), nullable=True
    )
    prize_name: Mapped[str] = mapped_column(String(60))
    delivered: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship()
