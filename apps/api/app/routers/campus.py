"""Member-only campus visits. Publishing is explicit, visits never submit transactions."""

from dataclasses import asdict
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.campus_chain import read_buildings
from app.config import settings
from app.db import get_db
from app.models import CampusCard, CampusPostmark, User, UserModeration, utcnow
from app.security import get_current_user

router = APIRouter(prefix="/game", tags=["game"])
ACTIVE = ~User.moderation.has(UserModeration.is_banned.is_(True))
Landmark = Literal["main", "library", "plaza", "sculpture", "lab"]


def scope(response: Response, _user: User = Depends(get_current_user)) -> str:
    response.headers["Cache-Control"] = "private, no-store"
    if not settings.game_enabled:
        raise HTTPException(404, "校园暂未开放")
    return f"{settings.game_chain_id}:{settings.game_contract_address.lower()}"


def monday(now: datetime) -> str:
    day = now.astimezone(timezone(timedelta(hours=8))).date()
    return (day - timedelta(days=day.weekday())).isoformat()


def aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


class Member(BaseModel):
    address: str
    nickname: str
    avatar_url: str | None


class Card(Member):
    main_level: int
    library_level: int
    badges: int
    contributed: str
    block_number: int
    published_at: datetime
    rank: int
    stamped: bool


class Board(BaseModel):
    items: list[Card]
    total: int
    mine: Card | None
    week: str


class Stamp(BaseModel):
    landmark: Landmark


class Letter(Stamp):
    sender: Member
    sent_at: datetime
    can_visit: bool


class Mailbox(BaseModel):
    items: list[Letter]
    total: int
    sent_this_week: int
    week: str


def _insert(db: Session, model):
    return (sqlite_insert if db.get_bind().dialect.name == "sqlite" else postgres_insert)(model)


def _ranked(campus: str, viewer: User, week: str):
    stamped = (
        select(CampusPostmark.sender_id)
        .where(
            CampusPostmark.campus == campus,
            CampusPostmark.recipient_id == CampusCard.user_id,
            CampusPostmark.sender_id == viewer.id,
            CampusPostmark.week == week,
        )
        .exists()
    )
    return (
        select(
            CampusCard.user_id,
            User.address,
            User.nickname,
            User.avatar_url,
            CampusCard.main_level,
            CampusCard.library_level,
            CampusCard.badges,
            CampusCard.contributed,
            CampusCard.block_number,
            CampusCard.published_at,
            func.rank().over(order_by=CampusCard.contributed.desc()).label("rank"),
            stamped.label("stamped"),
        )
        .select_from(CampusCard)
        .join(User, User.id == CampusCard.user_id)
        .where(CampusCard.campus == campus, ACTIVE)
        .subquery()
    )


def _card(row) -> Card:
    data = dict(row)
    data["contributed"] = str(int(data["contributed"]))
    data["published_at"] = aware(data["published_at"])
    return Card.model_validate(data)


@router.get("/cards")
def board(
    q: str = Query("", max_length=60),
    offset: int = Query(0, ge=0),
    limit: int = Query(8, ge=1, le=30),
    campus: str = Depends(scope),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Board:
    week = monday(utcnow())
    ranked = _ranked(campus, user, week)
    mine = db.execute(select(ranked).where(ranked.c.user_id == user.id)).mappings().first()
    query = select(ranked)
    term = q.strip()
    if term:
        query = query.where(
            ranked.c.nickname.contains(term, autoescape=True) | (ranked.c.address == term.lower())
        )
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(
        query.order_by(ranked.c.rank, ranked.c.user_id).offset(offset).limit(limit)
    ).mappings()
    return Board(
        items=[_card(r) for r in rows], total=total, mine=_card(mine) if mine else None, week=week
    )


@router.get("/cards/{address}")
def visit(
    address: str,
    campus: str = Depends(scope),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Card:
    ranked = _ranked(campus, user, monday(utcnow()))
    row = db.execute(select(ranked).where(ranked.c.address == address.lower())).mappings().first()
    if not row:
        raise HTTPException(404, "这座校园尚未开放或名片已收回。")
    return _card(row)


@router.put("/card", status_code=204)
def publish(
    campus: str = Depends(scope),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    owner, address = user.id, user.address
    old = db.get(CampusCard, (campus, owner))
    version = old.published_at if old else None
    if version and utcnow() - aware(version) < timedelta(seconds=15):
        raise HTTPException(429, "名片刚更新过，请间隔 15 秒再同步。")
    # Don't keep a database connection occupied while waiting on the RPC.
    db.rollback()
    buildings = read_buildings(address)
    values = {**asdict(buildings), "published_at": utcnow()}
    if version:
        # A concurrent withdrawal takes precedence over an in-flight refresh.
        statement = (
            update(CampusCard)
            .where(
                CampusCard.campus == campus,
                CampusCard.user_id == owner,
                CampusCard.published_at == version,
                CampusCard.block_number <= buildings.block_number,
            )
            .values(**values)
        )
    else:
        statement = (
            _insert(db, CampusCard)
            .values(campus=campus, user_id=owner, **values)
            .on_conflict_do_nothing()
        )
    if not db.execute(statement).rowcount:
        raise HTTPException(409, "名片或链上进度已变动，请刷新后再试。")
    db.commit()


@router.delete("/card", status_code=204)
def withdraw(
    campus: str = Depends(scope),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    db.execute(delete(CampusCard).where(CampusCard.campus == campus, CampusCard.user_id == user.id))
    db.commit()


@router.put("/cards/{address}/postmark", status_code=204)
def send_stamp(
    address: str,
    stamp: Stamp,
    campus: str = Depends(scope),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    if address.lower() == user.address:
        raise HTTPException(400, "请前往其他成员的校园留戳。")
    target = db.scalar(
        select(CampusCard.user_id)
        .join(User, User.id == CampusCard.user_id)
        .where(CampusCard.campus == campus, User.address == address.lower(), ACTIVE)
        .with_for_update()
    )
    if target is None:
        raise HTTPException(404, "这座校园尚未开放或名片已收回。")
    now = utcnow()
    db.execute(
        _insert(db, CampusPostmark)
        .values(
            campus=campus,
            sender_id=user.id,
            recipient_id=target,
            week=monday(now),
            landmark=stamp.landmark,
            sent_at=now,
        )
        .on_conflict_do_nothing()
    )
    db.commit()


@router.get("/postmarks")
def mailbox(
    offset: int = Query(0, ge=0),
    limit: int = Query(8, ge=1, le=30),
    campus: str = Depends(scope),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Mailbox:
    week = monday(utcnow())
    sent = db.scalar(
        select(func.count())
        .select_from(CampusPostmark)
        .where(
            CampusPostmark.campus == campus,
            CampusPostmark.sender_id == user.id,
            CampusPostmark.week == week,
        )
    )
    query = (
        select(
            CampusPostmark.landmark,
            CampusPostmark.sent_at,
            User.address,
            User.nickname,
            User.avatar_url,
            CampusCard.user_id,
        )
        .select_from(CampusPostmark)
        .join(User, User.id == CampusPostmark.sender_id)
        .outerjoin(
            CampusCard,
            (CampusCard.user_id == User.id) & (CampusCard.campus == campus),
        )
        .where(CampusPostmark.campus == campus, CampusPostmark.recipient_id == user.id, ACTIVE)
    )
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(
        query.order_by(CampusPostmark.sent_at.desc(), CampusPostmark.sender_id)
        .offset(offset)
        .limit(limit)
    )
    return Mailbox(
        items=[
            Letter(
                landmark=r.landmark,
                sent_at=aware(r.sent_at),
                can_visit=r.user_id is not None,
                sender=Member(address=r.address, nickname=r.nickname, avatar_url=r.avatar_url),
            )
            for r in rows
        ],
        total=total,
        sent_this_week=sent or 0,
        week=week,
    )
