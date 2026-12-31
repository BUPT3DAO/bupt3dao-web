'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWallet } from '@/components/wallet-provider';
import { ApiError, api } from '@/lib/api';
import { explainCampusError, type EnabledGame } from '@/lib/campus-chain';
import { isBusy, isMobileVisitor, type LandmarkId } from '@/lib/campus-scene';
import { displayName } from '@/lib/format';
import { CampusNavigation, PostPanel } from './campus/post-office';
import { usePostOffice } from './campus/use-post-office';
import { useCampusWeek, useStampBook } from './campus/use-stamp-book';
import { CampusMapView } from './campus/map-view';
import { CampusControlPanel } from './campus/control-panel';
import { useCampusSession } from './campus/use-campus-session';
import type { GameConfig, UserPublic } from '@/types';

function CampusSession({
  config,
  user,
  readOnly,
  invalidate,
}: {
  config: EnabledGame;
  user: UserPublic;
  readOnly: boolean;
  invalidate: (cause: unknown) => void;
}) {
  const [selected, setSelected] = useState<LandmarkId>('sculpture');
  const [guestSelection, setGuestSelection] = useState<LandmarkId>('plaza');
  const [focusVersion, setFocusVersion] = useState(0);
  const mapWrap = useRef<HTMLDivElement>(null);
  const week = useCampusWeek();
  const office = usePostOffice(user.address, week, readOnly, invalidate);
  const isHome = office.page.tab === 'home';
  const visiting = !!office.page.visit;
  const { connect } = useWallet();
  const session = useCampusSession(
    config,
    user.address as `0x${string}`,
    readOnly || !isHome,
    invalidate,
  );
  const player = session.snapshot?.player;
  const book = useStampBook(
    [config.chain_id, config.contract_address, user.address]
      .join(':')
      .toLowerCase(),
    week,
    player?.contributed,
    office.sent,
  );
  const { explore } = book;
  const select = useCallback(
    (id: LandmarkId) => {
      if (visiting) setGuestSelection(id);
      else {
        setSelected(id);
        explore(id);
      }
      setFocusVersion((n) => n + 1);
    },
    [visiting, explore],
  );
  const home = (id?: LandmarkId) => {
    office.tab('home');
    if (id) {
      setSelected(id);
      setFocusVersion((n) => n + 1);
    }
  };
  const guest = office.guest;
  const showMap = (id: LandmarkId) => {
    select(id);
    if (window.matchMedia('(max-width: 1000px)').matches) {
      mapWrap.current?.scrollIntoView({ block: 'start' });
    }
  };
  const locked = !!session.hash || isBusy(session.phase);
  const tab = office.tab;
  useEffect(() => {
    // A saved transaction may be recovered on the same load as an invitation.
    if (locked && !isHome) tab('home');
  }, [locked, isHome, tab]);
  return (
    <div className="campus-session campus-v2">
      <div className="campus-topline">
        <span>BASE SEPOLIA · 测试网</span>
        <div>
          <span className="campus-online-dot" />
          {visiting
            ? '参观模式 · 只读'
            : readOnly
              ? '校园浏览'
              : session.wallet.address?.toLowerCase() ===
                  user.address.toLowerCase()
                ? '钱包已连接'
                : '连接钱包即可建设'}
        </div>
      </div>
      <CampusNavigation
        office={office}
        locked={locked}
        count={book.count}
        onChange={office.tab}
      />
      <div
        className="campus-dashboard"
        data-section={visiting ? 'visit' : office.page.tab}
      >
        <div className="campus-map-wrap" ref={mapWrap}>
          <div className="campus-map-refresh">
            {visiting ? (
              <>
                <span>校园名片 · 不会操作对方的钱包</span>
                <button
                  className="text-link"
                  disabled={!!office.writing}
                  onClick={() => home()}
                >
                  回到我的邮园 ↗
                </button>
              </>
            ) : (
              <>
                <span>每一分钟同步链上状态</span>
                <button
                  className="text-link"
                  disabled={session.loading}
                  onClick={session.refresh}
                >
                  刷新链上状态 ↻
                </button>
              </>
            )}
          </div>
          {visiting && !guest ? (
            <div className="post-wait" role="status">
              {office.loading ? '正在打开校园名片…' : '当前无法参观这座校园。'}
            </div>
          ) : (
            <CampusMapView
              player={
                guest
                  ? {
                      mainLevel: guest.main_level,
                      libraryLevel: guest.library_level,
                    }
                  : (player ?? null)
              }
              guestName={guest ? displayName(guest) : undefined}
              completedRounds={
                session.snapshot ? session.snapshot.world.round - 1n : 0n
              }
              selected={visiting ? guestSelection : selected}
              onSelect={select}
              focusVersion={focusVersion}
              effect={isHome ? session.effect : null}
            />
          )}
        </div>
        {isHome ? (
          <CampusControlPanel
            session={session}
            selected={selected}
            onSelect={select}
            readOnly={readOnly}
            address={user.address}
            nickname={user.nickname}
            config={config}
            connect={connect}
          />
        ) : (
          <PostPanel
            office={office}
            book={book}
            user={user}
            readOnly={readOnly}
            player={player}
            selected={visiting ? guestSelection : selected}
            home={home}
            focus={showMap}
          />
        )}
      </div>
    </div>
  );
}
export function CampusClient() {
  const { user, status, connect, logout } = useWallet();
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [readOnly, setReadOnly] = useState(true);
  const invalidate = useCallback(
    (cause: unknown) => {
      setConfig(null);
      setError(explainCampusError(cause));
      if (
        cause instanceof ApiError &&
        (cause.status === 401 || cause.status === 403)
      )
        logout();
      else if (
        cause instanceof Error &&
        /钱包已切换|登录状态已变化/.test(cause.message)
      )
        logout();
    },
    [logout],
  );
  useEffect(() => {
    const coarse = matchMedia('(pointer: coarse)');
    const sync = () =>
      setReadOnly(
        isMobileVisitor(
          window.innerWidth,
          navigator.userAgent,
          coarse.matches,
          navigator.maxTouchPoints,
        ),
      );
    sync();
    window.addEventListener('resize', sync);
    coarse.addEventListener('change', sync);
    return () => {
      window.removeEventListener('resize', sync);
      coarse.removeEventListener('change', sync);
    };
  }, []);
  useEffect(() => {
    setConfig(null);
    setError('');
    if (!user) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    api
      .gameConfig(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setConfig(next);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) invalidate(cause);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [user, invalidate]);
  return (
    <div className="campus-page campus-play">
      <div className="campus-play-heading">
        <div>
          <span className="eyebrow">YOUR ONCHAIN CAMPUS / CHAPTER 03</span>
          <h1>
            到同学的邮园串个门<span className="heading-dot">.</span>
          </h1>
          <p>建设自己的校园，沿本周路线集邮，也给朋友留一枚来访邮戳。</p>
        </div>
        <Link className="text-link" href="/game/learn">
          玩法与地图指南 →
        </Link>
      </div>
      {status === 'loading' || loading ? (
        <div className="card campus-gate" role="status">
          正在确认成员身份与游戏状态…
        </div>
      ) : error ? (
        <div className="card campus-gate" role="alert">
          <h2>暂时无法进入校园</h2>
          <p>{error}</p>
          <button
            className="btn btn-ghost"
            onClick={() => window.location.reload()}
          >
            重新检查
          </button>
          <Link href="/game#preview" className="text-link">
            查看公开校园预览
          </Link>
        </div>
      ) : !user ? (
        <div className="card campus-gate">
          <h2>{readOnly ? '在手机上探索微缩校园' : '连接钱包后进入校园'}</h2>
          <p>
            {readOnly
              ? '公开预览无需钱包。查看个人进度需要有效的社区登录态，完整建设请使用电脑浏览器。'
              : '首次登录自动创建社区账号。你的通行证、建筑和建设记录跟随钱包地址。'}
          </p>
          {!readOnly && (
            <button
              className="btn btn-primary"
              disabled={status === 'connecting'}
              onClick={() => void connect()}
            >
              {status === 'connecting' ? '等待签名…' : '连接钱包'}
            </button>
          )}
          <Link href="/game#preview" className="btn btn-ghost">
            查看公开校园预览
          </Link>
        </div>
      ) : !config?.enabled || !config.contract_address ? (
        <div className="card campus-gate">
          <h2>校园暂未开放</h2>
          <p>当前未启用游戏配置，已有链上进度仍保留。</p>
          <Link href="/game/learn" className="btn btn-ghost">
            阅读指南
          </Link>
        </div>
      ) : (
        <CampusSession
          key={`${user.address}:${config.chain_id}:${config.contract_address}`}
          config={config as EnabledGame}
          user={user}
          readOnly={readOnly}
          invalidate={invalidate}
        />
      )}
    </div>
  );
}
