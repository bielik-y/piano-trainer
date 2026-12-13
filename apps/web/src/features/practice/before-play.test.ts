import { describe, expect, it } from 'vitest';

import type { PieceHint } from '@/features/progress/status';

import { beforeText, nextHands } from './before-play';

const hint = (over: Partial<PieceHint>): PieceHint => ({
  kind: 'learning',
  tone: 'neutral',
  title: null,
  text: 'Сыграйте каждый такт 3 раза подряд без ошибок — он станет зелёным.',
  measures: [],
  primary: 'learn',
  ...over,
});

describe('«Перед игрой»: текст', () => {
  it('разучиваю — подсказка и откуда начнём', () => {
    expect(beforeText(hint({}), { label: '12', first: false, fromSaved: true })).toBe(
      'Сыграйте каждый такт 3 раза подряд без ошибок — он станет зелёным. Начнём с такта 12: там вы остановились.',
    );
    expect(beforeText(hint({}), { label: '1', first: true, fromSaved: false })).toMatch(/Начнём с первого такта\.$/);
  });

  it('проверка с первого такта — короче, без «осталась»', () => {
    const check = hint({ kind: 'check_today', text: 'Осталась проверка: сыграйте пьесу целиком с первого такта, можно не больше 3 ошибок.' });
    expect(beforeText(check, { label: '1', first: true, fromSaved: false })).toBe('Сыграйте пьесу целиком с первого такта, можно не больше 3 ошибок.');
  });

  it('провал прогона — какие такты повторить', () => {
    const failed = hint({ kind: 'check_failed', title: 'Проверка: 3 ошибки, нужно не больше 2', measures: ['2', '4'] });
    expect(beforeText(failed, { label: '5', first: false, fromSaved: true })).toBe(
      'Проверка: 3 ошибки, нужно не больше 2. Повторите такты 2, 4, а проверку — завтра. Начнём с такта 5: там вы остановились.',
    );
  });

  it('руки по кругу: обе → правая → левая → обе', () => {
    expect([nextHands('RL'), nextHands('R'), nextHands('L')]).toEqual(['R', 'L', 'RL']);
  });
});
