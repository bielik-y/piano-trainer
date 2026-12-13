import type { Attempt } from '@piano/contracts';
import { progressDetails, scoredMeasureIndices } from '@piano/practice-engine';
import { describe, expect, it } from 'vitest';

import { formatTime, listMeasures, summarize } from './summary';

const SCORED = scoredMeasureIndices(4);
const numberOf = (i: number) => String(i + 1);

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
    noteAccuracy: 0.96,
    durationMs: 42_000,
    // У каждой попытки свой день: правило «чисто за два дня» не мешает остальным проверкам.
    localDate: `2026-11-x${seq}`,
    createdAt: `2026-12-13T10:00:${String(seq).padStart(2, '0')}.000Z`,
    ...rest,
  };
}

describe('итог попытки', () => {
  it('цифры и плитки: красные — с ошибками, число — нажатия', () => {
    const s = summarize(att({ bad: { 1: 2 } }), progressDetails([], SCORED), numberOf);
    expect(s).toMatchObject({ caption: 'Итог попытки · такты 1–4', title: 'Почти без ошибок', accuracy: '96%', errors: 2, time: '0:42', status: 'learning', free: false });
    expect(s.tiles.map((t) => [t.label, t.kind, t.errors])).toEqual([
      ['1', 'ok', 0],
      ['2', 'bad', 2],
      ['3', 'ok', 0],
      ['4', 'ok', 0],
    ]);
    expect(s.hint).toBe('Ошиблись в такте 2 — он снова «разучиваю».');
  });

  it('третий чистый раз: такты выучены, все — «осталась проверка»', () => {
    const before = progressDetails([att(), att()], SCORED);
    expect(summarize(att(), before, numberOf).hint).toBe('Все такты выучены! Осталась проверка — завтра первым делом сыграйте пьесу целиком.');
    const partly = progressDetails([att(), att({ bad: { 3: 1 } })], SCORED);
    expect(summarize(att(), partly, numberOf).hint).toBe('Выучены такты 1, 2 и 3.');
  });

  it('3 из 3 за один день — такты ждут чистого раза в другой день', () => {
    const sameDay = { localDate: '2026-12-13' };
    const before = progressDetails([att(sameDay), att(sameDay)], SCORED);
    const s = summarize(att(sameDay), before, numberOf);
    expect(s.status).toBe('learning');
    expect(s.hint).toBe('Такты 1, 2, 3 и 4 — 3 из 3 за сегодня: сыграйте их чисто ещё раз в другой день, и они станут выученными.');
    // назавтра чистый раз — выучены
    const yesterday = progressDetails([att(sameDay), att(sameDay), att(sameDay)], SCORED);
    const next = summarize(att({ localDate: '2026-12-14' }), yesterday, numberOf);
    expect(next.hint).toBe('Все такты выучены! Осталась проверка — завтра первым делом сыграйте пьесу целиком.');
  });

  it('первый чистый раз — «на шаг ближе»', () => {
    expect(summarize(att(), progressDetails([], SCORED), numberOf).hint).toBe('Чистых тактов: 4 — каждый на шаг ближе к «3 из 3».');
  });

  it('проверочный прогон: пройден — «Знаю ноты», провал — сколько ошибок и какие такты', () => {
    const learned = progressDetails([att(), att(), att()], SCORED);
    const pass = summarize(att({ dayFirst: true, localDate: '2026-12-14', bad: { 2: 1 } }), learned, numberOf);
    expect(pass).toMatchObject({ title: 'Проверка пройдена', status: 'known', check: { passed: true, limit: 2 } });
    expect(pass.hint).toBe('Пьеса — «Знаю ноты». 1 ошибка, можно было не больше 2.');

    const fail = summarize(att({ dayFirst: true, bad: { 0: 2, 3: 1 } }), learned, numberOf);
    expect(fail).toMatchObject({ title: 'Проверка не пройдена', status: 'learning' });
    expect(fail.hint).toBe('Проверка: 3 ошибки, нужно не больше 2. Повторите такты 1 и 4, а проверку — завтра.');
  });

  it('одной рукой и после перехода — «Без зачёта», статус не меняется', () => {
    const one = summarize(att({ hands: 'R' }), progressDetails([], SCORED), numberOf);
    expect(one).toMatchObject({ free: true, status: 'not_started', title: 'Без ошибок' });
    expect(one.hint).toBe('Игра одной рукой — тренировка: статусы тактов не меняются.');
    expect(summarize(att({ free: true }), null, numberOf).hint).toBe('После перехода к такту игра — тренировка: статусы тактов не меняются.');
  });

  it('без статусов с сервера — итог без тега и без проверки', () => {
    const s = summarize(att({ dayFirst: true }), null, numberOf);
    expect(s).toMatchObject({ status: null, check: null, title: 'Без ошибок' });
  });

  it('один такт в подписи и списки тактов', () => {
    expect(summarize(att({ startMeasure: 2, endMeasure: 2 }), null, numberOf).caption).toBe('Итог попытки · такт 3');
    expect(listMeasures(['5'])).toBe('5');
    expect(listMeasures(['5', '9', '12'])).toBe('5, 9 и 12');
    expect(formatTime(61_400)).toBe('1:01');
  });
});
