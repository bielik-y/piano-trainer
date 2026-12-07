import { readMeasures, type PracticeScore } from '@piano/score-core';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import friendInMe from '../../score-core/fixtures/friend-in-me.musicxml?raw';
import readingBasic from '../../score-core/fixtures/reading-basic.musicxml?raw';
import waitCases from '../../score-core/fixtures/wait-cases.musicxml?raw';
import { PRACTICE_LOAD_OPTIONS, readPracticeIndex } from './practice-score';
import { prepareMusicXml, renderRange } from './render';

let toolkit: VerovioToolkit;
beforeAll(async () => {
  toolkit = new VerovioToolkit(await createVerovioModule());
}, 60_000);

function load(xml: string): PracticeScore {
  toolkit.setOptions(PRACTICE_LOAD_OPTIONS);
  expect(toolkit.loadData(prepareMusicXml(xml))).toBeTruthy();
  return readPracticeIndex(toolkit, readMeasures(xml)).score;
}

describe('readPracticeIndex (Verovio 6.3)', () => {
  it('wait-cases: лига, форшлаг, аккорд, унисон, нотоносцы и высоты', () => {
    const score = load(waitCases);
    expect(score.notes).toHaveLength(15);
    expect(score.tempoBpm).toBe(120);

    const at = (q: number) => score.notes.filter((n) => Math.abs(n.onsetQ - q) < 1e-6);
    // Такт 1, первая доля: до³ (LH) и аккорд до⁵ + ми⁵ (RH).
    expect(at(0).map((n) => [n.midi, n.staff, n.measureIndex])).toEqual([
      [48, 2, 0],
      [72, 1, 0],
      [76, 1, 0],
    ]);
    // Такт 2: ми⁵ — продолжение лиги, а не новая нота.
    const tied = at(4).find((n) => n.midi === 76)!;
    expect(tied).toMatchObject({ tieContinuation: true, measureIndex: 1, staff: 1 });
    expect(at(2).find((n) => n.midi === 76)!.tieContinuation).toBe(false);
    // Форшлаг фа♯⁵ — своё время чуть раньше соль⁵, помечен как форшлаг.
    const grace = score.notes.filter((n) => n.grace);
    expect(grace.map((n) => n.midi)).toEqual([78]);
    expect(grace[0]!.onsetQ).toBeGreaterThan(5.9);
    expect(grace[0]!.onsetQ).toBeLessThan(6);
    // Третья доля такта 2: соль³ в двух голосах (унисон) и соль⁵.
    expect(at(6).map((n) => n.midi)).toEqual([55, 55, 79]);
    // Фа♯⁵ в такте 3: диез от ключа есть в высоте, ступень — фа.
    const fis = at(8).find((n) => n.staff === 1)!;
    expect(fis).toMatchObject({ midi: 78, diatonic: 5 * 7 + 3, measureIndex: 2 });
    expect(score.measures.map((m) => m.fifths)).toEqual([1, 1, 1]);
  });

  it('id тактов по порядку, как MeasureInfo.index', () => {
    toolkit.setOptions(PRACTICE_LOAD_OPTIONS);
    toolkit.loadData(prepareMusicXml(waitCases));
    const { measureIds } = readPracticeIndex(toolkit, readMeasures(waitCases));
    expect(measureIds).toHaveLength(3);
    const svg = renderRange(toolkit, { fromMeasure: 1, toMeasure: 1, widthPx: 800 });
    expect(svg).toContain('id="' + measureIds[1] + '"');
    expect(svg).not.toContain('id="' + measureIds[0] + '"');
  });

  it('id нот совпадают с нарисованными', () => {
    const score = load(waitCases);
    const svg = renderRange(toolkit, { fromMeasure: 0, toMeasure: 2, widthPx: 1600 });
    for (const note of score.notes) expect(svg).toContain(`id="${note.id}"`);
  });

  it('friend-in-me и reading-basic: все ноты с высотой, тактом из списка и неубывающим временем', () => {
    for (const xml of [friendInMe, readingBasic]) {
      const score = load(xml);
      expect(score.notes.length).toBeGreaterThan(40);
      expect(score.notes.every((n) => n.midi >= 21 && n.midi <= 108)).toBe(true);
      expect(score.notes.every((n) => n.measureIndex >= 0 && n.measureIndex < score.measures.length)).toBe(true);
      expect(score.notes.every((n, i, a) => i === 0 || a[i - 1]!.onsetQ <= n.onsetQ)).toBe(true);
      expect(score.notes.every((n) => Number.isFinite(n.diatonic))).toBe(true);
    }
  });
});
