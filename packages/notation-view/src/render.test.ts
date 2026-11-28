import { readMeasures } from '@piano/score-core';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import { beforeAll, describe, expect, it } from 'vitest';
import friendInMe from '../../score-core/fixtures/friend-in-me.musicxml?raw';
import readingBasic from '../../score-core/fixtures/reading-basic.musicxml?raw';
import {
  applyLayout,
  applyMeasureLayout,
  hideMetronome,
  hidePartNames,
  normalizeStaves,
  prepareMusicXml,
  renderMeasures,
  renderRange,
  systemCount,
} from './render';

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

  it('нижний нотоносец рисуется, даже если <staves> объявлен не в первом такте', () => {
    toolkit.loadData(friendInMe);
    expect(count(renderRange(toolkit, { fromMeasure: 0, toMeasure: 1, widthPx: 732 }), 'staff')).toBe(2);
    toolkit.loadData(prepareMusicXml(friendInMe));
    expect(count(renderRange(toolkit, { fromMeasure: 0, toMeasure: 1, widthPx: 732 }), 'staff')).toBe(4);
    // такт 10 (индекс 9), где левая рука есть в исходных данных
    expect(count(renderRange(toolkit, { fromMeasure: 9, toMeasure: 9, widthPx: 732 }), 'staff')).toBe(2);
  }, 30_000);

  it('normalizeStaves не трогает корректные и одностановые файлы', () => {
    expect(normalizeStaves(readingBasic)).toBe(readingBasic);
    const single = '<score-partwise><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes></measure></part></score-partwise>';
    expect(normalizeStaves(single)).toBe(single);
    const fixed = normalizeStaves(friendInMe);
    expect(fixed.indexOf('<staves>')).toBeLessThan(fixed.indexOf('<measure number="2"'));
    expect(normalizeStaves(fixed)).toBe(fixed);
  });

  it('другая ширина — другой viewBox', () => {
    toolkit.loadData(readingBasic);
    const svg = renderRange(toolkit, { fromMeasure: 1, toMeasure: 1, widthPx: 400 });
    expect(svg).toContain('viewBox="0 0 400 ');
  });
});

describe('hideMetronome', () => {
  it('убирает метроном, но оставляет словесный темп и другие указания', () => {
    const xml =
      '<measure number="1">' +
      '<direction placement="above"><direction-type><words>Allegro</words></direction-type>' +
      '<direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type></direction>' +
      '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type><sound tempo="120"/></direction>' +
      '<direction><direction-type><dynamics><p/></dynamics></direction-type></direction>' +
      '</measure>';
    const out = hideMetronome(xml);
    expect(out).not.toContain('<metronome');
    expect(out).toContain('<words>Allegro</words>');
    expect(out).toContain('<dynamics><p/></dynamics>');
    expect(out.match(/<direction[\s>]/g)).toHaveLength(2);
  });
});

describe('раскладка для замеров', () => {
  it('вся пьеса одной строкой; обычная раскладка снова режет по ширине', () => {
    toolkit.loadData(prepareMusicXml(friendInMe));
    applyMeasureLayout(toolkit, 40);
    const all = readMeasures(friendInMe).length;
    expect(systemCount(renderMeasures(toolkit, 0, all - 1).svg)).toBe(1);

    applyLayout(toolkit, { widthPx: 300, scale: 50 });
    expect(systemCount(renderMeasures(toolkit, 0, all - 1).svg)).toBeGreaterThan(1);
  }, 60_000);

  it('узкие поля сверху и снизу делают страницу ниже', () => {
    toolkit.loadData(prepareMusicXml(readingBasic));
    const height = (compactVertical: boolean) => {
      applyLayout(toolkit, { widthPx: 640, scale: 50, compactVertical });
      const svg = renderMeasures(toolkit, 0, 0).svg;
      return Number(/viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(svg)![1]);
    };
    expect(height(true)).toBeLessThan(height(false));
  }, 30_000);
});
