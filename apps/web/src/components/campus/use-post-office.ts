import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, getToken } from '@/lib/api';
import type { LandmarkId } from '@/lib/campus-scene';
import type { CampusBoard, CampusCard, CampusMailbox } from '@/types';

export type Section = 'home' | 'board' | 'week' | 'mail';
type Page = { tab: Section; offset: number; q: string; visit?: string };
const home: Page = { tab: 'home', offset: 0, q: '' };
type Content = {
  board?: CampusBoard;
  guest?: CampusCard;
  mail?: CampusMailbox;
};
type Action = 'publish' | 'withdraw' | 'stamp';

async function load(page: Page, signal: AbortSignal): Promise<Content> {
  if (page.visit) return { guest: await api.campusCard(page.visit, signal) };
  if (page.tab === 'board')
    return { board: await api.campusBoard(page.q, page.offset, signal) };
  return { mail: await api.campusMail(page.offset, signal) };
}

export function usePostOffice(
  address: string,
  week: string,
  readOnly: boolean,
  invalidate: (error: unknown) => void,
) {
  const [page, setPage] = useState<Page>(home);
  const [content, setContent] = useState<Content>({});
  const [loading, setLoading] = useState(false);
  const [writing, setWriting] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sentWeek, setSentWeek] = useState('');
  const [revision, setRevision] = useState(0);
  const token = useRef(getToken());
  const write = useRef<AbortController | null>(null);
  const read = useRef<AbortController | null>(null);
  const refresh = useCallback(() => setRevision((v) => v + 1), []);
  const navigate = useCallback((next: Page) => {
    if (write.current) return;
    read.current?.abort();
    setPage(next);
    setContent({});
    setError('');
    setNotice('');
    setLoading(next.tab !== 'home');
  }, []);
  const tab = useCallback(
    (tab: Section) => navigate({ ...home, tab }),
    [navigate],
  );
  const fail = useCallback(
    (reason: unknown) => {
      if (reason instanceof ApiError && [401, 403].includes(reason.status)) {
        invalidate(reason);
        return;
      }
      setError(
        reason instanceof ApiError
          ? reason.message
          : '邮局连接中断，请刷新后再试。',
      );
      setNotice('');
      if (reason instanceof ApiError && reason.status === 404) setContent({});
    },
    [invalidate],
  );

  useEffect(() => {
    const match = /^#visit\/(0x[0-9a-f]{40})$/i.exec(window.location.hash);
    if (match && match[1].toLowerCase() !== address.toLowerCase()) {
      navigate({ ...home, tab: 'board', visit: match[1] });
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
    }
    return () => {
      write.current?.abort();
    };
  }, [address, navigate]);

  useEffect(() => {
    if (page.tab === 'home') return;
    const controller = new AbortController();
    read.current = controller;
    const current = () =>
      !controller.signal.aborted && token.current === getToken();
    setLoading(true);
    setError('');
    load(page, controller.signal)
      .then((next) => {
        if (!current()) return;
        if (next.mail?.sent_this_week) setSentWeek(next.mail.week);
        if (next.guest?.stamped) setSentWeek(week);
        setContent(next);
      })
      .catch((reason) => {
        if (!current()) return;
        setContent({});
        fail(reason);
      })
      .finally(() => {
        if (current()) setLoading(false);
      });
    return () => controller.abort();
  }, [page, revision, week, fail]);

  useEffect(() => {
    if (page.tab === 'home') return;
    const update = () => {
      if (!document.hidden && !write.current) refresh();
    };
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [page, refresh]);

  async function act(action: Action, landmark?: LandmarkId) {
    if (readOnly || write.current || loading || token.current !== getToken())
      return;
    const controller = new AbortController();
    const signal = controller.signal;
    const current = () => !signal.aborted && token.current === getToken();
    read.current?.abort();
    write.current = controller;
    setWriting(action);
    setNotice('');
    setError('');
    try {
      if (action === 'publish') await api.publishCampus(signal);
      else if (action === 'withdraw') await api.withdrawCampus(signal);
      else if (page.visit && landmark)
        await api.sendPostmark(page.visit, landmark, signal);
      else return;
      if (!current()) return;
      if (action === 'stamp') setSentWeek(week);
      setNotice(
        action === 'publish'
          ? '名片已同步，共建榜已更新。'
          : action === 'withdraw'
            ? '名片已收回，邀请链接已停用。'
            : '本周的来访邮戳已送达。',
      );
      if (action !== 'stamp') {
        setContent({});
        setPage({ ...home, tab: 'board' });
      } else refresh();
    } catch (reason) {
      if (current()) fail(reason);
    } finally {
      if (!signal.aborted) {
        setWriting(null);
        write.current = null;
      }
    }
  }

  return {
    page,
    ...content,
    loading,
    writing,
    error,
    notice,
    sent: sentWeek === week,
    act,
    refresh,
    tab,
    search: (q: string) => navigate({ ...page, q, offset: 0 }),
    turn: (offset: number) => navigate({ ...page, offset }),
    visit: (visit?: string) => navigate({ ...page, visit }),
  };
}
export type PostOffice = ReturnType<typeof usePostOffice>;
