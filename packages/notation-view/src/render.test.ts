import { readMeasures } from '@piano/score-core';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import friendInMe from '../../score-core/fixtures/friend-in-me.musicxml?raw';
import readingBasic from '../../score-core/fixtures/reading-basic.musicxml?raw';
import { hidePartNames, renderRange } from './render';

let toolkit: VerovioToolkit;
beforeAll(async () => {
  toolkit = new VerovioToolkit(await createVerovioModule());
}, 60_000);

const count = (svg: string, cls: string) => svg.match(new RegExp(`class="${cls}"`, 'g'))?.length ?? 0;

describe('renderRange (Verovio 6.3)', () => {
  it('число тактов readMeasures совпадает с Verovio', () => {
    for (const xml of [readingBasic, friendInMe]) {
      expect(toolkit.loadData(xml)).toBeTruthy();
      toolkit.setOptions({ breaks: 'none', header: 'none', footer: 'none', scale: 50 });
      toolkit.select({ measureRange: '1-end' });
      toolkit.redoLayout();
      expect(count(toolkit.renderToSVG(1), 'measure')).toBe(readMeasures(xml).length);
    }
  }, 60_000);

  it('рисует ровно выбранные такты на заданную ширину, обе руки', () => {
    toolkit.loadData(readingBasic);
    for (const [from, to, n] of [
      [0, 0, 1],
      [1, 2, 2],
      [9, 10, 2],
    ] as const) {
      const svg = renderRange(toolkit, { fromMeasure: from, toMeasure: to, widthPx: 732 });
      expect(count(svg, 'measure')).toBe(n);
      expect(count(svg, 'staff')).toBe(n * 2);
      expect(svg).toContain('viewBox="0 0 732 ');
    }
  }, 30_000);

  it('подпись партии скрывается', () => {
    toolkit.loadData(readingBasic);
    expect(renderRange(toolkit, { fromMeasure: 1, toMeasure: 1, widthPx: 732 })).toContain('class="label"');
    toolkit.loadData(hidePartNames(readingBasic));
    expect(renderRange(toolkit, { fromMeasure: 1, toMeasure: 1, widthPx: 732 })).not.toContain('class="label"');
    expect(hidePartNames(hidePartNames(readingBasic))).toBe(hidePartNames(readingBasic));
  });

  it('другая ширина — другой viewBox', () => {
    toolkit.loadData(readingBasic);
    const svg = renderRange(toolkit, { fromMeasure: 1, toMeasure: 1, widthPx: 400 });
    expect(svg).toContain('viewBox="0 0 400 ');
  });
});
