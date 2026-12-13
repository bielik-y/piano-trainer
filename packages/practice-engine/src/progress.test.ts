import { describe, expect, it } from 'vitest';

import type { Attempt, MeasureResult } from './attempt.ts';
import {
  advanceProgress,
  checkErrorLimit,
  checkRun,
  measureStatuses,
  nextHint,
  pieceProgress,
  progressDetails,
  scoredMeasureIndices,
  WAIT_MASTERY,
  type MeasureProgress,
} from './progress.ts';

/** Пьеса из четырёх тактов 0–3. */
const SCORED = [0, 1, 2, 3];

let seq = 0;
const pad2 = (v: number) => String(v).padStart(2, '0');
/**
 * Попытка: по умолчанию засчитанная, вся пьеса чисто; время растёт с каждым вызовом. day задан — попытка в
 * этот день ('2026-12-DD'). Не задан — время 1 декабря, а локальная дата у каждой попытки своя: правило
 * «чисто за два разных дня» не мешает тестам остальных правил (его проверяют тесты с явным day).
 */
function att(over: Partial<Attempt> & { day?: number; bad?: Record<number, number>; incomplete?: number[] } = {}): Attempt {
  const { day: dayGiven, bad = {}, incomplete = [], ...rest } = over;
  const day = dayGiven ?? 1;
  seq++;
  const dd = String(day).padStart(2, '0');
  const measures: MeasureResult[] = (rest.measures ?? SCORED.map((index) => ({ index, complete: true, errors: 0 }))).map((m) => ({
    ...m,
    errors: bad[m.index] ?? m.errors,
    complete: incomplete.includes(m.index) ? false : m.complete,
  }));
  return {
    id: `a${String(seq).padStart(4, '0')}`,
    pieceId: 'p1',
    mode: 'wait',
    hands: 'RL',
    free: false,
    startMeasure: measures[0]?.index ?? 0,
    endMeasure: measures.at(-1)?.index ?? 0,
    reachedEnd: true,
    dayFirst: false,
    errors: measures.reduce((s, m) => s + m.errors, 0),
    missed: 0,
    noteAccuracy: 1,
    durationMs: 60_000,
    localDate: dayGiven === undefined ? `2026-11-x${seq}` : `2026-12-${dd}`,
    createdAt: `2026-12-${dd}T10:${pad2(Math.floor(seq / 60))}:${pad2(seq % 60)}.000Z`,
    ...rest,
    measures,
  };
}

/** Такты from…to включительно, все целиком и чисто. */
const part = (from: number, to: number): MeasureResult[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ index: from + i, complete: true, errors: 0 }));

const byIndex = (list: MeasureProgress[]) => Object.fromEntries(list.map((m) => [m.index, [m.status, m.cleanInRow]]));

describe('measureStatuses', () => {
  it('нет попыток — все такты не начаты', () => {
    expect(measureStatuses([], SCORED).every((m) => m.status === 'not_started' && m.cleanInRow === 0)).toBe(true);
  });

  it('3 чистых подряд → «знаю ноты»; «1 из 3», «2 из 3» по пути', () => {
    const log = [att()];
    expect(byIndex(measureStatuses(log, SCORED))[0]).toEqual(['learning', 1]);
    log.push(att());
    expect(byIndex(measureStatuses(log, SCORED))[0]).toEqual(['learning', 2]);
    log.push(att());
    expect(byIndex(measureStatuses(log, SCORED))[0]).toEqual(['known', 3]);
    log.push(att());
    expect(byIndex(measureStatuses(log, SCORED))[0]).toEqual(['known', 3]);
  });

  it('3 чистых раза за один день — ещё не выучен; чистый раз на другой день — выучен', () => {
    const log = [att({ day: 1 }), att({ day: 1 }), att({ day: 1 }), att({ day: 1 })];
    expect(measureStatuses(log, SCORED)[0]).toEqual({ index: 0, status: 'learning', cleanInRow: 3, cleanDays: 1, lastCleanDay: '2026-12-01' });
    log.push(att({ day: 2 }));
    expect(measureStatuses(log, SCORED)[0]).toEqual({ index: 0, status: 'known', cleanInRow: 3, cleanDays: 2, lastCleanDay: '2026-12-02' });
  });

  it('дни считаются внутри серии: раз вчера и два сегодня — выучен; ошибка обнуляет и дни', () => {
    expect(byIndex(measureStatuses([att({ day: 1 }), att({ day: 2 }), att({ day: 2 })], SCORED))[0]).toEqual(['known', 3]);
    const broken = [att({ day: 1 }), att({ day: 1, bad: { 0: 1 } }), att({ day: 2 }), att({ day: 2 }), att({ day: 2 })];
    expect(measureStatuses(broken, SCORED)[0]).toMatchObject({ status: 'learning', cleanInRow: 3, cleanDays: 1 });
  });

  it('ошибка в выученном такте → снова «разучиваю», счёт с нуля', () => {
    const log = [att(), att(), att(), att({ bad: { 2: 1 } })];
    const s = byIndex(measureStatuses(log, SCORED));
    expect(s[2]).toEqual(['learning', 0]);
    expect(s[1]).toEqual(['known', 3]);
    log.push(att(), att());
    expect(byIndex(measureStatuses(log, SCORED))[2]).toEqual(['learning', 2]);
    log.push(att());
    expect(byIndex(measureStatuses(log, SCORED))[2]).toEqual(['known', 3]);
  });

  it('одна рука и «без зачёта» не считаются', () => {
    const log = [att({ hands: 'R' }), att({ hands: 'L' }), att({ free: true })];
    expect(measureStatuses(log, SCORED).every((m) => m.status === 'not_started')).toBe(true);
    // и не сбивают счёт, даже с ошибками
    const mixed = [att(), att({ hands: 'R', bad: { 0: 3 } }), att(), att({ free: true, bad: { 0: 1 } }), att()];
    expect(byIndex(measureStatuses(mixed, SCORED))[0]).toEqual(['known', 3]);
  });

  it('такт, сыгранный не целиком, не считается — ни чистым, ни грязным', () => {
    const log = [att(), att(), att({ incomplete: [1], bad: { 1: 2 } }), att()];
    const s = byIndex(measureStatuses(log, SCORED));
    expect(s[1]).toEqual(['known', 3]);
    expect(byIndex(measureStatuses([att({ incomplete: [3] })], SCORED))[3]).toEqual(['not_started', 0]);
  });

  it('счёт идёт через попытки по частям и через дни', () => {
    const log = [
      att({ day: 1, measures: part(0, 1), reachedEnd: false }),
      att({ day: 1, measures: part(1, 3) }),
      att({ day: 2, measures: part(0, 2), reachedEnd: false }),
      att({ day: 3, measures: part(0, 0), reachedEnd: false }),
    ];
    expect(byIndex(measureStatuses(log, SCORED))).toEqual({
      0: ['known', 3],
      1: ['known', 3],
      2: ['learning', 2],
      3: ['learning', 1],
    });
  });

  it('порядок журнала не важен: сортировка по createdAt', () => {
    const log = [att(), att(), att(), att({ bad: { 0: 1 } })];
    expect(byIndex(measureStatuses([...log].reverse(), SCORED))[0]).toEqual(['learning', 0]);
  });

  it('такты вне scoredMeasures не попадают в статусы', () => {
    const s = measureStatuses([att({ measures: part(0, 5) })], SCORED);
    expect(s.map((m) => m.index)).toEqual(SCORED);
  });
});

describe('checkErrorLimit', () => {
  it('max(2, ⌈тактов / 16⌉)', () => {
    expect(checkErrorLimit(4)).toBe(2);
    expect(checkErrorLimit(32)).toBe(2);
    expect(checkErrorLimit(33)).toBe(3);
    expect(checkErrorLimit(48)).toBe(3);
    expect(checkErrorLimit(73)).toBe(5);
  });

  it('пороги берутся из критерия', () => {
    expect(checkErrorLimit(48, { ...WAIT_MASTERY, checkMeasuresPerError: 8 })).toBe(6);
    expect(checkErrorLimit(4, { ...WAIT_MASTERY, checkErrorsMin: 0 })).toBe(1);
  });
});

describe('checkRun', () => {
  const allKnown = measureStatuses([att(), att(), att()], SCORED);
  const run = (over: Parameters<typeof att>[0] = {}) => att({ dayFirst: true, day: 2, ...over });

  it('все условия выполнены → прогон, пройден', () => {
    const a = run({ bad: { 1: 1, 3: 1 } });
    expect(checkRun(a, allKnown)).toEqual({ at: a.createdAt, errors: 2, limit: 2, passed: true, badMeasures: [1, 3] });
  });

  it('ошибок больше порога → прогон, не пройден', () => {
    expect(checkRun(run({ bad: { 0: 2, 2: 1 } }), allKnown)).toMatchObject({ errors: 3, limit: 2, passed: false, badMeasures: [0, 2] });
  });

  it('не все такты выучены на старте — не прогон', () => {
    const someLearning = measureStatuses([att(), att(), att(), att({ bad: { 2: 1 } })], SCORED);
    expect(checkRun(run(), someLearning)).toBeNull();
    expect(checkRun(run(), [])).toBeNull();
  });

  it('не первая попытка за день — не прогон', () => {
    expect(checkRun(run({ dayFirst: false }), allKnown)).toBeNull();
  });

  it('не с первого такта — не прогон', () => {
    expect(checkRun(run({ measures: part(1, 3) }), allKnown)).toBeNull();
  });

  it('со второй доли первого такта — не прогон: первый такт не целиком', () => {
    expect(checkRun(run({ incomplete: [0] }), allKnown)).toBeNull();
  });

  it('не до конца — не прогон', () => {
    expect(checkRun(run({ measures: part(0, 2), reachedEnd: false }), allKnown)).toBeNull();
  });

  it('одна рука или «без зачёта» — не прогон', () => {
    expect(checkRun(run({ hands: 'R' }), allKnown)).toBeNull();
    expect(checkRun(run({ free: true }), allKnown)).toBeNull();
  });

  it('первый оцениваемый такт не нулевой (затакт без нот) — старт с него считается', () => {
    const scored = [1, 2, 3];
    const known = measureStatuses([att(), att(), att()], scored);
    expect(checkRun(run({ measures: part(1, 3) }), known)).toMatchObject({ passed: true });
  });
});

describe('pieceProgress', () => {
  it('нет попыток — не начата', () => {
    expect(pieceProgress([], SCORED)).toEqual({
      status: 'not_started',
      knownMeasures: 0,
      scoredMeasures: 4,
      allKnown: false,
      lastPlayedAt: null,
      lastCountedAt: null,
      lastCheck: null,
      knownSince: null,
    });
  });

  it('незасчитанные попытки статус не двигают, но lastPlayedAt обновляют', () => {
    const r = att({ hands: 'R' });
    const p = pieceProgress([r, att({ free: true, day: 1 })], SCORED);
    expect(p.status).toBe('not_started');
    expect(p.lastPlayedAt).not.toBeNull();
    expect(p.lastCountedAt).toBeNull();
  });

  it('первая засчитанная попытка → «Разучиваю», «N из M»', () => {
    const p = pieceProgress([att({ measures: part(0, 1), reachedEnd: false })], SCORED);
    expect(p).toMatchObject({ status: 'learning', knownMeasures: 0, scoredMeasures: 4, allKnown: false });
  });

  it('все такты выучены → allKnown, пьеса ещё «Разучиваю»', () => {
    const p = pieceProgress([att(), att(), att()], SCORED);
    expect(p).toMatchObject({ status: 'learning', knownMeasures: 4, allKnown: true, lastCheck: null });
  });

  it('прогон в тот же день, что и разучивание, не засчитывается (dayFirst = false)', () => {
    const p = pieceProgress([att(), att(), att(), att()], SCORED);
    expect(p).toMatchObject({ status: 'learning', allKnown: true, lastCheck: null });
  });

  it('прогон пройден → «Знаю ноты» с даты прогона', () => {
    const check = att({ day: 2, dayFirst: true, bad: { 3: 1 } });
    const p = pieceProgress([att(), att(), att(), check], SCORED);
    expect(p).toMatchObject({ status: 'known', knownSince: '2026-12-02', allKnown: false });
    expect(p.lastCheck).toMatchObject({ at: check.createdAt, passed: true, errors: 1, badMeasures: [3] });
    // такт с ошибкой прогона — снова «разучиваю» по общему правилу
    expect(p.knownMeasures).toBe(3);
  });

  it('провал прогона: такты с ошибками → «разучиваю», пьеса остаётся «Разучиваю»', () => {
    const check = att({ day: 2, dayFirst: true, bad: { 1: 2, 2: 1 } });
    const p = pieceProgress([att(), att(), att(), check], SCORED);
    expect(p).toMatchObject({ status: 'learning', knownMeasures: 2, allKnown: false, knownSince: null });
    expect(p.lastCheck).toMatchObject({ passed: false, errors: 3, limit: 2, badMeasures: [1, 2] });
  });

  it('после провала: такты заново — 3 чистых раза, но за два дня; прогон — ещё на следующий день', () => {
    const log = [
      att(), att(), att(),
      att({ day: 2, dayFirst: true, bad: { 1: 3 } }),
      att({ day: 2 }), att({ day: 2 }), att({ day: 2 }),
    ];
    // Три раза за тот же день — такт 2 ещё не выучен.
    expect(pieceProgress(log, SCORED)).toMatchObject({ status: 'learning', allKnown: false, knownMeasures: 3 });
    log.push(att({ day: 3 }));
    expect(pieceProgress(log, SCORED)).toMatchObject({ status: 'learning', allKnown: true });
    log.push(att({ day: 4, dayFirst: true }));
    expect(pieceProgress(log, SCORED)).toMatchObject({ status: 'known', knownSince: '2026-12-04' });
  });

  it('«Знаю ноты» не откатывается, даже если такты снова в «разучиваю»', () => {
    const log = [att(), att(), att(), att({ day: 2, dayFirst: true }), att({ day: 3, bad: { 0: 5, 1: 5 } })];
    const p = pieceProgress(log, SCORED);
    expect(p).toMatchObject({ status: 'known', knownSince: '2026-12-02', knownMeasures: 2, allKnown: false });
  });

  it('повторный прогон после «Знаю ноты» не меняет knownSince', () => {
    const log = [att(), att(), att(), att({ day: 2, dayFirst: true }), att({ day: 3, dayFirst: true })];
    const p = pieceProgress(log, SCORED);
    expect(p.knownSince).toBe('2026-12-02');
    expect(p.lastCheck?.at).toBe(log[4]!.createdAt);
  });

  it('первая за день попытка одной рукой — прогоном не считается, а следующая уже не первая', () => {
    const log = [att(), att(), att(), att({ day: 2, dayFirst: true, hands: 'R' }), att({ day: 2 })];
    expect(pieceProgress(log, SCORED)).toMatchObject({ status: 'learning', lastCheck: null });
  });
});

describe('nextHint', () => {
  const progress = (log: Attempt[]) => pieceProgress(log, SCORED);

  it('не начата', () => {
    expect(nextHint(progress([]), false)).toBe('not_started');
  });

  it('разучиваю, есть невыученные такты', () => {
    expect(nextHint(progress([att()]), true)).toBe('learning');
  });

  it('все выучены: сегодня не играли → проверка сегодня, играли → завтра', () => {
    const p = progress([att(), att(), att()]);
    expect(nextHint(p, false)).toBe('check_today');
    expect(nextHint(p, true)).toBe('check_tomorrow');
  });

  it('прогон провален — до следующей засчитанной попытки', () => {
    const log = [att(), att(), att(), att({ day: 2, dayFirst: true, bad: { 1: 3 } })];
    expect(nextHint(progress(log), true)).toBe('check_failed');
    // одна рука провал не снимает
    log.push(att({ day: 2, hands: 'R' }));
    expect(nextHint(progress(log), true)).toBe('check_failed');
    log.push(att({ day: 2, measures: part(1, 1), reachedEnd: false }));
    expect(nextHint(progress(log), true)).toBe('learning');
  });

  it('знаю ноты', () => {
    expect(nextHint(progress([att(), att(), att(), att({ day: 2, dayFirst: true })]), true)).toBe('known');
  });
});

describe('scoredMeasureIndices', () => {
  it('все такты пьесы', () => {
    expect(scoredMeasureIndices(4)).toEqual([0, 1, 2, 3]);
    expect(scoredMeasureIndices(0)).toEqual([]);
  });

  it('без тактов из unscoredMeasures', () => {
    expect(scoredMeasureIndices(4, [1, 3, 9])).toEqual([0, 2]);
  });
});

describe('advanceProgress', () => {
  /** Журналы со всеми переходами: разучивание, прогоны, одна рука, провал, откат такта. */
  const logs = (): Attempt[][] => [
    [att(), att({ hands: 'R' }), att(), att({ free: true, bad: { 0: 2 } }), att()],
    [att(), att(), att(), att({ day: 2, dayFirst: true, bad: { 1: 3 } }), att({ day: 2 }), att({ day: 2 }), att({ day: 2 }), att({ day: 3, dayFirst: true })],
    [att(), att(), att(), att({ day: 2, dayFirst: true }), att({ day: 3, bad: { 0: 5 } }), att({ day: 4, dayFirst: true })],
    [att({ measures: part(0, 1), reachedEnd: false }), att({ incomplete: [2], bad: { 2: 1 } }), att({ day: 2, measures: part(2, 3) })],
    // Правило двух дней: серия за один день, подтверждение назавтра, ошибка посреди.
    [att({ day: 1 }), att({ day: 1 }), att({ day: 1 }), att({ day: 2, bad: { 3: 1 } }), att({ day: 2 }), att({ day: 3 }), att({ day: 3 })],
  ];

  it('прогресс с сервера + остаток журнала = прогресс по всему журналу, при любой точке разреза', () => {
    for (const log of logs()) {
      const whole = progressDetails(log, SCORED);
      for (let cut = 0; cut <= log.length; cut++) {
        const server = progressDetails(log.slice(0, cut), SCORED);
        expect(advanceProgress(server, log.slice(cut))).toEqual(whole);
      }
    }
  });

  it('попытки, которые уже в прогрессе с сервера, второй раз не считаются', () => {
    const log = [att(), att(), att()];
    const server = progressDetails(log, SCORED);
    expect(advanceProgress(server, log)).toBe(server);
    const next = att({ bad: { 0: 1 } });
    expect(advanceProgress(server, [log[2]!, next])).toEqual(progressDetails([...log, next], SCORED));
  });

  it('без новых попыток — тот же объект', () => {
    const d = progressDetails([att()], SCORED);
    expect(advanceProgress(d, [])).toBe(d);
  });
});

