import { useState } from 'react';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { BADGES, type CampusPlayer } from '@/lib/campus';
import { LANDMARKS, type LandmarkId } from '@/lib/campus-scene';
import { displayName, shortAddress } from '@/lib/format';
import type { CampusMember } from '@/types';
import type { PostOffice, Section } from './use-post-office';
import type { StampBook } from './use-stamp-book';

const tabs = [
  ['home', 'grid', '我的邮园'],
  ['board', 'globe', '串门共建榜'],
  ['week', 'book', '本周集邮'],
  ['mail', 'send', '来访信箱'],
] as const;

export function CampusNavigation({
  office,
  locked,
  count,
  onChange,
}: {
  office: PostOffice;
  locked: boolean;
  count: number;
  onChange: (tab: Section) => void;
}) {
  return (
    <nav className="post-nav" aria-label="邮园玩法">
      {tabs.map(([tab, icon, title]) => (
        <button
          type="button"
          key={tab}
          aria-pressed={office.page.tab === tab}
          disabled={locked || !!office.writing}
          onClick={() => onChange(tab)}
        >
          <Icon name={icon} size={17} />
          <span>{title}</span>
          {tab === 'week' && <small>{count}/3</small>}
        </button>
      ))}
    </nav>
  );
}

const titleOf = (id: LandmarkId) => LANDMARKS.find((l) => l.id === id)!.title;
const date = (iso: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));

function Stamp({ id, done = true }: { id: LandmarkId; done?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-site={id}
      className={'post-stamp' + (done ? ' is-inked' : '')}
    >
      <span
        style={{ backgroundImage: 'url(/campus/v2/' + id + '-low.webp)' }}
      />
      {done && (
        <i>
          <Icon name="check" size={16} />
        </i>
      )}
    </span>
  );
}

function Pager({ office, total }: { office: PostOffice; total: number }) {
  const { offset } = office.page;
  if (total <= 8 && !offset) return null;
  return (
    <div className="post-line post-pager">
      <button
        className="text-link"
        disabled={!offset}
        onClick={() => office.turn(Math.max(0, offset - 8))}
      >
        ← 上一页
      </button>
      <span>
        {offset / 8 + 1} / {Math.max(1, Math.ceil(total / 8))}
      </span>
      <button
        className="text-link"
        disabled={offset + 8 >= total}
        onClick={() => office.turn(offset + 8)}
      >
        下一页 →
      </button>
    </div>
  );
}

function Sender({ member, sub }: { member: CampusMember; sub: string }) {
  return (
    <div className="post-sender">
      <Avatar {...member} src={member.avatar_url} size={36} />
      <div>
        <strong title={member.address}>{displayName(member)}</strong>
        <small>{sub}</small>
      </div>
    </div>
  );
}

interface Props {
  office: PostOffice;
  user: CampusMember;
  readOnly: boolean;
  selected: LandmarkId;
  player?: CampusPlayer;
  book: StampBook;
  focus: (id: LandmarkId) => void;
  home: (id?: LandmarkId) => void;
}

function MyCard({ office, readOnly, player, home }: Props) {
  const mine = office.board?.mine;
  const [copy, setCopy] = useState('');
  const [confirm, setConfirm] = useState(false);
  async function invite() {
    if (!mine) return;
    const link = window.location.origin + '/game/campus#visit/' + mine.address;
    try {
      await navigator.clipboard.writeText(link);
      setCopy('已复制，登录社区后即可串门。');
    } catch {
      setCopy(link);
    }
  }
  return (
    <section className="post-ticket">
      <div className="post-line">
        <strong>
          {mine ? '我的名片 · 第 ' + mine.rank + ' 名' : '开放我的邮园'}
        </strong>
        <Icon name={mine ? 'check' : 'send'} />
      </div>
      {mine ? (
        <>
          <p>
            累计 {mine.contributed} 点 · {date(mine.published_at)} 更新
          </p>
          {player &&
            (player.contributed.toString() !== mine.contributed ||
              player.mainLevel !== mine.main_level ||
              player.libraryLevel !== mine.library_level ||
              player.badges !== mine.badges) && (
              <p>建设进度有变化，更新后好友就能看到。</p>
            )}
          {confirm && !readOnly ? (
            <>
              <p>收回后将退出榜单，其他成员无法再串门，已送达的邮戳会保留。</p>
              <div className="post-actions">
                <button
                  className="post-primary"
                  disabled={!!office.writing || office.loading}
                  onClick={() => void office.act('withdraw')}
                >
                  确认收回
                </button>
                <button
                  disabled={!!office.writing}
                  onClick={() => setConfirm(false)}
                >
                  取消
                </button>
              </div>
            </>
          ) : (
            <div className="post-actions">
              {!readOnly && (
                <button
                  className="post-primary"
                  disabled={!!office.writing || office.loading}
                  onClick={() => void office.act('publish')}
                >
                  更新名片
                </button>
              )}
              <button onClick={() => void invite()}>复制邀请链接</button>
              {!readOnly && (
                <button
                  disabled={!!office.writing}
                  onClick={() => setConfirm(true)}
                >
                  收回
                </button>
              )}
            </div>
          )}
          {copy && <p role="status">{copy}</p>}
        </>
      ) : (
        <>
          <p>
            发布后，社区成员能看到你的昵称、头像、地址、建筑等级、成就与贡献，并来访留戳。你随时可以收回名片。
          </p>
          {readOnly ? (
            <p>请在电脑上发布名片。</p>
          ) : player?.joined ? (
            <button
              className="post-primary"
              disabled={!!office.writing || office.loading}
              onClick={() => void office.act('publish')}
            >
              发布名片并上榜
            </button>
          ) : (
            <button onClick={() => home('sculpture')}>回到通行证 →</button>
          )}
        </>
      )}
    </section>
  );
}

function Board(props: Props) {
  const { office, user, home } = props;
  const board = office.board!;
  return (
    <>
      <div>
        <h2>串门共建榜</h2>
        <p>
          {office.page.q ? '找到' : '已开放'} {board.total} 座校园 ·
          按名片累计贡献排名，同分并列。
        </p>
      </div>
      <MyCard {...props} />
      <form
        className="post-search"
        onSubmit={(e) => {
          e.preventDefault();
          office.search(
            String(new FormData(e.currentTarget).get('q') || '').trim(),
          );
        }}
      >
        <input
          aria-label="搜索校园"
          placeholder="昵称或完整钱包地址"
          name="q"
          maxLength={60}
          defaultValue={office.page.q}
        />
        {office.page.q && (
          <button type="button" onClick={() => office.search('')}>
            清除
          </button>
        )}
        <button aria-label="搜索" type="submit">
          <Icon name="search" size={18} />
        </button>
      </form>
      {!board.items.length && (
        <p>
          {office.page.q
            ? '未找到开放的校园，换个关键词试试。'
            : office.page.offset
              ? '这页已没有名片。'
              : '还没有人开放校园。发布第一张名片，邀请同学来盖戳。'}
        </p>
      )}
      <ol className="campus-post-list">
        {board.items.map((card) => {
          const own = card.address.toLowerCase() === user.address.toLowerCase();
          return (
            <li key={card.address}>
              <button
                disabled={!!office.writing}
                onClick={() => (own ? home() : office.visit(card.address))}
              >
                <b className="post-rank">#{card.rank}</b>
                <Sender
                  member={card}
                  sub={
                    card.contributed +
                    ' 点 · 主楼 ' +
                    card.main_level +
                    ' 级 · 图书馆 ' +
                    card.library_level +
                    ' 级'
                  }
                />
                <span>
                  {own ? '我的' : card.stamped ? '已留戳' : '串门'}{' '}
                  <Icon name="chevron" size={14} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <Pager total={board.total} office={office} />
    </>
  );
}

function Guest({ office, readOnly, selected, home }: Props) {
  const card = office.guest!;
  return (
    <>
      <Sender
        member={card}
        sub={shortAddress(card.address) + ' · 第 ' + card.rank + ' 名'}
      />
      <div>
        <h2>累计共建 {card.contributed} 点</h2>
        <p>
          主楼 Lv.{card.main_level}　图书馆 Lv.{card.library_level}
        </p>
        <p>
          名片更新于 {date(card.published_at)} · 区块 {card.block_number}
        </p>
      </div>
      <section className="post-ticket post-visit">
        <div className="post-line">
          <Stamp id={selected} done={card.stamped} />
          <div>
            <strong>{titleOf(selected)}</strong>
            <p>
              {card.stamped
                ? '已给这座校园留戳，下周再来吧。'
                : '在地图上选一处地标，寄给园主一枚邮戳。'}
            </p>
          </div>
        </div>
        {!card.stamped &&
          (readOnly ? (
            <p>手机仅浏览，留戳请使用电脑。</p>
          ) : (
            <>
              <button
                className="post-primary"
                disabled={!!office.writing || office.loading}
                onClick={() => void office.act('stamp', selected)}
              >
                在{titleOf(selected)}留戳
              </button>
              <p>
                每座校园每周一次。园主可见你的昵称、头像、地址和所选地标，无需钱包签名。
              </p>
            </>
          ))}
      </section>
      <section className="campus-badges">
        <h3>共建成就</h3>
        <div>
          {BADGES.filter((b) => card.badges & b.bit).map((b) => (
            <span className="earned" key={b.bit} title={b.description}>
              {b.label}
            </span>
          ))}
        </div>
      </section>
      <button
        className="btn btn-ghost"
        disabled={!!office.writing}
        onClick={() => home()}
      >
        回到我的邮园
      </button>
    </>
  );
}

function Mail({ office }: Props) {
  const mail = office.mail!;
  return (
    <>
      <div>
        <h2>来访信箱</h2>
        <p>
          共收到 {mail.total} 枚邮戳 · 本周已送出 {mail.sent_this_week} 枚
        </p>
      </div>
      {!mail.items.length && (
        <div className="post-ticket">
          <Stamp id="sculpture" done={false} />
          <strong>
            {office.page.offset ? '这页已没有来信' : '还没有人来盖戳'}
          </strong>
          <p>
            在共建榜开放校园，把邀请链接发给同学。收到的来访邮戳会保存在这里。
          </p>
          <button className="post-primary" onClick={() => office.tab('board')}>
            去共建榜
          </button>
        </div>
      )}
      <ul className="campus-post-list">
        {mail.items.map((letter) => (
          <li key={letter.sender.address + letter.sent_at}>
            <button
              disabled={!letter.can_visit}
              onClick={() => office.visit(letter.sender.address)}
            >
              <Stamp id={letter.landmark} />
              <div>
                <strong title={letter.sender.address}>
                  {displayName(letter.sender)}
                </strong>
                <small>
                  {titleOf(letter.landmark)} · {date(letter.sent_at)}
                </small>
              </div>
              <span>{letter.can_visit ? '回访 →' : '未开放'}</span>
            </button>
          </li>
        ))}
      </ul>
      <Pager total={mail.total} office={office} />
    </>
  );
}

function Week({ book, focus, office, home, user, readOnly }: Props) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download() {
    setSaving(true);
    try {
      const { downloadPostcard } = await import('./postcard');
      await downloadPostcard(book.week, book.stops, user.nickname);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div>
        <h2>本周集邮</h2>
        <p>从 {book.week} 起 · 北京时间每周一换一条路线</p>
      </div>
      <section className="post-book">
        <div className="post-line">
          <b>邮园漫游</b>
          <span>0{book.count} / 03</span>
        </div>
        <div className="post-collection">
          {[...book.stops, 'plaza' as const].map((id, i) => (
            <div key={id}>
              <Stamp id={id} done={book.collected[i]} />
              <small>{i === 2 ? '同行纪念' : titleOf(id)}</small>
            </div>
          ))}
        </div>
        <button
          className="post-primary"
          disabled={book.count < 3 || saving}
          onClick={() => void download()}
        >
          {book.count < 3
            ? '集齐三枚，解锁纪念明信片'
            : saving
              ? '正在绘制…'
              : '下载本周明信片 · PNG'}
        </button>
        {failed && <p role="alert">绘制失败，请稍后重试。</p>}
      </section>
      <ol className="post-route">
        {book.stops.map((id, i) => (
          <li key={id}>
            <button onClick={() => focus(id)}>
              <b>{book.collected[i] ? '✓' : '0' + (i + 1)}</b>探访{titleOf(id)}
              <span>{book.collected[i] ? '已到访' : '去看看'} →</span>
            </button>
          </li>
        ))}
        <li>
          <b>{book.collected[2] ? '✓' : '03'}</b>和伙伴一起建设
          <p>
            去一座校园留戳，或从本周首次打开邮园起，在时光广场新增 10 点贡献。
          </p>
          {!book.collected[2] && (
            <div className="post-actions">
              <button className="text-link" onClick={() => office.tab('board')}>
                去串门 →
              </button>
              {!readOnly && (
                <button className="text-link" onClick={() => home('plaza')}>
                  去共建 →
                </button>
              )}
            </div>
          )}
        </li>
      </ol>
      <p>
        {book.temporary
          ? '浏览器未允许本地存储，离开页面后探索进度会重置。'
          : '探索与贡献起点保存在当前浏览器。'}
        留戳记录跟随账号。明信片仅供纪念。
      </p>
    </>
  );
}

export function PostPanel(props: Props) {
  const { office } = props;
  return (
    <aside className="campus-control post-panel" aria-label="邮园邮局">
      <div className="post-line">
        {office.page.visit ? (
          <button
            className="text-link"
            disabled={!!office.writing}
            onClick={() => office.visit()}
          >
            ← 返回{office.page.tab === 'mail' ? '信箱' : '共建榜'}
          </button>
        ) : (
          <span className="eyebrow">CAMPUS POST OFFICE</span>
        )}
        <button
          className="text-link"
          disabled={!!office.writing || office.loading}
          onClick={office.refresh}
        >
          刷新 ↻
        </button>
      </div>
      {(office.writing || office.notice || office.loading) && (
        <p role="status">
          {office.writing
            ? office.writing === 'publish'
              ? '正在核对链上进度…'
              : '正在处理…'
            : office.notice || '正在取件…'}
        </p>
      )}
      {office.error && <p role="alert">{office.error}</p>}
      {office.guest && <Guest {...props} />}
      {office.board && <Board {...props} />}
      {office.page.tab === 'week' && <Week {...props} />}
      {office.page.tab === 'mail' && office.mail && <Mail {...props} />}
    </aside>
  );
}
