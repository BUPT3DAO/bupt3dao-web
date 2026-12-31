import { useCallback, useEffect, useState } from 'react';
import type { LandmarkId } from '@/lib/campus-scene';

const DAY = 86_400_000;

function beijingMonday() {
  const day = new Date(Date.now() + 8 * 3_600_000);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function useCampusWeek() {
  const [week, setWeek] = useState(beijingMonday);
  useEffect(() => {
    const sync = () => setWeek(beijingMonday());
    const timer = window.setInterval(sync, 30_000);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return week;
}

interface Progress {
  week: string;
  baseline?: string;
  visited: LandmarkId[];
  together: boolean;
}

function readProgress(key: string, week: string): Progress {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    if (
      value?.week === week &&
      Array.isArray(value.visited) &&
      (value.baseline === undefined ||
        (typeof value.baseline === 'string' &&
          /^\d{1,78}$/.test(value.baseline))) &&
      typeof value.together === 'boolean'
    ) {
      return value;
    }
  } catch {
    /* The booklet can also stay in memory. */
  }
  return { week, visited: [], together: false };
}

// A souvenir only. Neither the leaderboard nor the contract reads this data.
export function useStampBook(
  scope: string,
  week: string,
  contributed: bigint | undefined,
  sent: boolean,
) {
  const key = 'bupt3dao.campus.book:' + scope;
  const [progress, setProgress] = useState(() => readProgress(key, week));
  const [temporary, setTemporary] = useState(false);
  const rotation = Math.floor(Date.parse(week) / (7 * DAY)) % 4;
  const route: LandmarkId[] = ['library', 'sculpture', 'main', 'lab'];
  const stops = [route[rotation], route[(rotation + 1) % 4]];
  useEffect(() => {
    setProgress((prev) => {
      const current = prev.week === week ? prev : readProgress(key, week);
      const baseline = current.baseline ?? contributed?.toString();
      const together =
        current.together ||
        sent ||
        (baseline !== undefined &&
          contributed !== undefined &&
          contributed >= BigInt(baseline) + 10n);
      return together === current.together && baseline === current.baseline
        ? current
        : { ...current, baseline, together };
    });
  }, [week, key, contributed, sent]);

  useEffect(() => {
    if (progress.week !== week) return;
    try {
      localStorage.setItem(key, JSON.stringify(progress));
    } catch {
      setTemporary(true);
    }
  }, [key, week, progress]);
  const explore = useCallback(
    (id: LandmarkId) => {
      setProgress((prev) =>
        prev.week !== week || prev.visited.includes(id)
          ? prev
          : { ...prev, visited: [...prev.visited, id] },
      );
    },
    [week],
  );
  const collected = stops.map(
    (id) => progress.week === week && progress.visited.includes(id),
  );
  collected.push(progress.week === week && progress.together);
  return {
    week,
    stops,
    collected,
    count: collected.filter(Boolean).length,
    explore,
    temporary,
  };
}

export type StampBook = ReturnType<typeof useStampBook>;
