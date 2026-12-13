import type { Attempt, MeasureProgress, Piece, PieceProgress } from '@piano/contracts';
import { pieceProgress, progressDetails, scoredMeasureIndices } from '@piano/practice-engine';
import { describe, expect, it } from 'vitest';

import { libraryLine, measureCaption, pieceHint, playedToday, progressNow, statusTag } from './status';

const SCORED = scoredMeasureIndices(4);
const empty = pieceProgress([], SCORED);
const PIECE = { id: 'p', progress: empty } as Piece;

let seq = 0;
function att(over: Partial<Attempt> & { bad?: Record<number, number> } = {}): Attempt {
  const { bad = {}, ...rest } = over;
  seq++;
  const measures = SCORED.map((index) => ({ index, complete: true, errors: bad[index] ?? 0 }));
  return {
    id: `01900000-0000-7000-8000-${String(seq).padStart(12, '0')}`,
    pieceId: 'p',
    mode: 'wait',
    hands: 'RL',
    free: false,
    startMeasure: 0,
    endMeasure: 3,
    reachedEnd: true,
    dayFirst: false,
    measures,
    errors: measures.reduce((n, m) => n + m.errors, 0),
    missed: 0,
    noteAccuracy: 1,
    durationMs: 1000,
    // У каждой попытки свой день: правило «чисто за два дня» не мешает остальным проверкам.
    localDate: `2026-11-x${seq}`,
    createdAt: `2026-12-13T10:00:${String(seq).padStart(2, '0')}.000Z`,
    ...rest,
  };
}

const progressOf = (log: Attempt[]): PieceProgress => pieceProgress(log, SCORED);

describe('библиотека: тег и строка под автором', () => {
  it('не начата — без тега и без строки', () => {
    expect(statusTag(empty)).toBeNull();
    expect(libraryLine(empty)).toBeNull();
  });

  it('разучиваю — «N из M», все выучены — «Нужна проверка»', () => {
    const p = progressOf([att({ bad: { 0: 1 } }), att(), att()]);
    expect(statusTag(p)).toBe('learn');
    expect(libraryLine(p)).toBe('3 из 4');
    expect(libraryLine(progressOf([att(), att(), att()]))).toBe('Нужна проверка');
  });

  it('знаю ноты — зелёный тег, строки нет', () => {
    const p = progressOf([att(), att(), att(), att({ dayFirst: true, localDate: '2026-12-14', createdAt: '2026-12-14T09:00:00.000Z' })]);
    expect(statusTag(p)).toBe('known');
    expect(libraryLine(p)).toBeNull();
  });
});

describe('прогресс с неотправленными попытками', () => {
  it('без статусов тактов: первая засчитанная попытка из очереди — уже «Разучиваю»', () => {
    expect(progressNow(PIECE, [att()]).status).toBe('learning');
    expect(progressNow(PIECE, [att({ hands: 'R' })]).status).toBe('not_started');
    expect(progressNow(PIECE, [att({ hands: 'R' })]).lastPlayedAt).not.toBeNull();
    expect(progressNow(PIECE, [att({ pieceId: 'другая' })])).toBe(empty);
  });

  it('со статусами тактов — точный счёт', () => {
    const details = progressDetails([att(), att()], SCORED);
    expect(progressNow(PIECE, [att()], details)).toMatchObject({ knownMeasures: 4, allKnown: true });
  });
});

describe('шторка: подсказка и главная кнопка', () => {
  it('не начата и разучиваю — «Учить»', () => {
    expect(pieceHint(empty, false, 2)).toMatchObject({ kind: 'not_started', primary: 'learn', text: 'Откройте «Учить» и сыграйте пьесу двумя руками.' });
    expect(pieceHint(progressOf([att()]), false, 2)).toMatchObject({ kind: 'learning', tone: 'neutral', primary: 'learn' });
  });

  it('все выучены: сегодня не играли — «Начать проверку», играли — «завтра»', () => {
    const p = progressOf([att(), att(), att()]);
    expect(pieceHint(p, false, 3)).toMatchObject({
      kind: 'check_today',
      tone: 'go',
      primary: 'check',
      text: 'Осталась проверка: сыграйте пьесу целиком с первого такта, можно не больше 3 ошибок.',
    });
    expect(pieceHint(p, false, 21).text).toContain('не больше 21 ошибки');
    expect(pieceHint(p, true, 3)).toMatchObject({ kind: 'check_tomorrow', primary: 'learn' });
  });

  it('провал прогона — красная подсказка с тактами', () => {
    const p = progressOf([att(), att(), att(), att({ dayFirst: true, bad: { 1: 2, 3: 1 } })]);
    expect(pieceHint(p, true, 2)).toMatchObject({
      kind: 'check_failed',
      tone: 'fail',
      title: 'Проверка: 3 ошибки, нужно не больше 2',
      measures: ['2', '4'],
      primary: 'learn',
    });
  });

  it('знаю ноты — с датой прогона', () => {
    const p = progressOf([att(), att(), att(), att({ dayFirst: true, localDate: '2026-12-11' })]);
    expect(pieceHint(p, true, 2)).toMatchObject({ kind: 'known', tone: 'ok', title: 'Знаю ноты · с 11 декабря' });
  });
});

describe('мелочи', () => {
  it('играли сегодня — по дню на устройстве или по lastPlayedAt в локальной дате', () => {
    expect(playedToday(empty, '2026-12-13', '2026-12-13')).toBe(true);
    expect(playedToday(empty, '2026-12-12', '2026-12-13')).toBe(false);
    const p = { ...empty, lastPlayedAt: new Date(2026, 11, 13, 8).toISOString() };
    expect(playedToday(p, null, '2026-12-13')).toBe(true);
    expect(playedToday(p, null, '2026-12-14')).toBe(false);
  });

  it('подпись плитки такта', () => {
    const m = (index: number, status: MeasureProgress['status'], cleanInRow: number, cleanDays = 1) => ({ index, status, cleanInRow, cleanDays, lastCleanDay: null });
    expect(measureCaption(m(21, 'learning', 2))).toBe('Такт 22 · 2 из 3 чистых раз, нужен ещё один');
    expect(measureCaption(m(0, 'learning', 0, 0))).toBe('Такт 1 · 0 из 3 чистых раз, нужно ещё 3');
    expect(measureCaption(m(2, 'learning', 3))).toBe('Такт 3 · 3 из 3, но за один день — сыграйте его чисто ещё раз в другой день');
    expect(measureCaption(m(4, 'known', 3, 2))).toBe('Такт 5 · выучен: 3 из 3 чистых раз, не за один день');
    expect(measureCaption(m(4, 'not_started', 0, 0))).toBe('Такт 5 · ещё не сыгран целиком двумя руками');
  });
});
