import type { Attempt } from '@piano/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resetDeviceToken, TOKEN_KEY } from './api/client';
import { attemptQueue, isDayFirst } from './attempt-queue';
import { uuidv7 } from './uuid';

const PIECE = '01a242ba-bc49-709e-ba15-0000000000c1';

function attempt(over: Partial<Attempt> = {}): Attempt {
  return {
    id: uuidv7(),
    pieceId: PIECE,
    mode: 'wait',
    hands: 'RL',
    free: false,
    startMeasure: 0,
    endMeasure: 1,
    reachedEnd: true,
    dayFirst: false,
    measures: [{ index: 0, complete: true, errors: 0 }],
    errors: 0,
    missed: 0,
    noteAccuracy: 1,
    durationMs: 1000,
    localDate: '2026-12-13',
    createdAt: '2026-12-13T10:00:00.000Z',
    ...over,
  };
}

type Reply = (ids: string[]) => Response;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

/** Сервер: POST /v1/attempts отвечает reply; возвращает отправленные пачки. */
function mockServer(reply: Reply) {
  const batches: string[][] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit = {}) => {
      const ids = (JSON.parse(String(init.body)) as { attempts: Attempt[] }).attempts.map((a) => a.id);
      batches.push(ids);
      return reply(ids);
    }),
  );
  return batches;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(TOKEN_KEY, 'pt_test');
  resetDeviceToken();
  attemptQueue.reloadForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('очередь попыток', () => {
  it('попытка сначала в localStorage, после ответа сервера — из очереди вон', async () => {
    const a = attempt();
    attemptQueue.add('u1', a);
    expect(JSON.parse(localStorage.getItem('attempt-queue')!)).toEqual([{ userId: 'u1', attempt: a }]);
    expect(attemptQueue.pending('u1')).toEqual([a]);

    const batches = mockServer((ids) => json({ saved: ids, rejected: [] }));
    expect(await attemptQueue.flush('u1')).toBe(1);
    expect(batches).toEqual([[a.id]]);
    expect(attemptQueue.pending('u1')).toEqual([]);
    expect(localStorage.getItem('attempt-queue')).toBe('[]');
  });

  it('нет сети — очередь остаётся и уходит при следующей отправке', async () => {
    const a = attempt();
    attemptQueue.add('u1', a);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    expect(await attemptQueue.flush('u1')).toBe(0);
    expect(attemptQueue.pending('u1')).toEqual([a]);

    // Перезагрузка страницы: очередь читается из localStorage.
    attemptQueue.reloadForTests();
    mockServer((ids) => json({ saved: ids, rejected: [] }));
    expect(await attemptQueue.flush('u1')).toBe(1);
    expect(attemptQueue.pending('u1')).toEqual([]);
  });

  it('отклонённые сервером тоже убираются, остальные ждут, если сервер их не назвал', async () => {
    const [ok, gone, lost] = [attempt(), attempt(), attempt()];
    for (const a of [ok, gone, lost]) attemptQueue.add('u1', a);
    let calls = 0;
    mockServer(() => (calls++ === 0 ? json({ saved: [ok.id], rejected: [{ id: gone.id, code: 'piece_not_found' }] }) : json({ saved: [], rejected: [] })));
    expect(await attemptQueue.flush('u1')).toBe(2);
    expect(attemptQueue.pending('u1')).toEqual([lost]);
  });

  it('пачки по 50', async () => {
    for (let i = 0; i < 120; i++) attemptQueue.add('u1', attempt());
    const batches = mockServer((ids) => json({ saved: ids, rejected: [] }));
    expect(await attemptQueue.flush('u1')).toBe(120);
    expect(batches.map((b) => b.length)).toEqual([50, 50, 20]);
  });

  it('пачку, которую сервер счёл неверной (400), не шлём вечно', async () => {
    attemptQueue.add('u1', attempt());
    mockServer(() => json({ code: 'invalid_request', message: 'attempts.0.createdAt: Invalid' }, 400));
    expect(await attemptQueue.flush('u1')).toBe(1);
    expect(attemptQueue.pending('u1')).toEqual([]);
  });

  it('сервер упал (500) — очередь остаётся', async () => {
    attemptQueue.add('u1', attempt());
    mockServer(() => new Response('oops', { status: 500 }));
    expect(await attemptQueue.flush('u1')).toBe(0);
    expect(attemptQueue.pending('u1')).toHaveLength(1);
  });

  it('попытки другого пользователя не уходят и не теряются', async () => {
    const mine = attempt();
    const theirs = attempt();
    attemptQueue.add('u1', mine);
    attemptQueue.add('u2', theirs);
    const batches = mockServer((ids) => json({ saved: ids, rejected: [] }));
    await attemptQueue.flush('u1');
    expect(batches).toEqual([[mine.id]]);
    expect(attemptQueue.pending('u2')).toEqual([theirs]);
  });

  it('отправка пустой очереди не мешает следующей', async () => {
    const batches = mockServer((ids) => json({ saved: ids, rejected: [] }));
    expect(await attemptQueue.flush('u1')).toBe(0);
    attemptQueue.add('u1', attempt());
    expect(await attemptQueue.flush('u1')).toBe(1);
    expect(batches).toHaveLength(1);
  });

  it('две отправки одновременно — один запрос', async () => {
    attemptQueue.add('u1', attempt());
    const batches = mockServer((ids) => json({ saved: ids, rejected: [] }));
    await Promise.all([attemptQueue.flush('u1'), attemptQueue.flush('u1')]);
    expect(batches).toHaveLength(1);
  });

  it('испорченные записи в localStorage отбрасываются, целые остаются', () => {
    const a = attempt();
    localStorage.setItem('attempt-queue', JSON.stringify([{ userId: 'u1', attempt: a }, { userId: 'u1', attempt: { id: 'x' } }, 'мусор']));
    attemptQueue.reloadForTests();
    expect(attemptQueue.pending('u1')).toEqual([a]);
    localStorage.setItem('attempt-queue', '{не json');
    attemptQueue.reloadForTests();
    expect(attemptQueue.pending('u1')).toEqual([]);
  });
});

describe('первая попытка за день', () => {
  it('не играли ни здесь, ни на сервере — первая', () => {
    expect(isDayFirst(PIECE, null, '2026-12-13')).toBe(true);
  });

  it('на сервере сегодня уже играли (по локальной дате) — не первая', () => {
    const today = new Date(2026, 11, 13, 9, 30);
    expect(isDayFirst(PIECE, today.toISOString(), '2026-12-13')).toBe(false);
    const yesterday = new Date(2026, 11, 12, 23, 50);
    expect(isDayFirst(PIECE, yesterday.toISOString(), '2026-12-13')).toBe(true);
  });

  it('попытка этого дня в очереди (даже отправленная) — следующая уже не первая', async () => {
    attemptQueue.add('u1', attempt({ localDate: '2026-12-13' }));
    expect(isDayFirst(PIECE, null, '2026-12-13')).toBe(false);
    expect(isDayFirst(PIECE, null, '2026-12-14')).toBe(true);
    expect(isDayFirst('другая', null, '2026-12-13')).toBe(true);
  });
});
