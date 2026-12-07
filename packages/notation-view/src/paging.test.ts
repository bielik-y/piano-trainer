import { readMeasures, type MeasureInfo } from '@piano/score-core';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  deviceOrientation,
  headerFor,
  needsRotation,
  pageCount,
  pageForMeasure,
  pageRange,
  repage,
  resolveMeasureInput,
  scaleFor,
} from './paging';

const fixture = (name: string) =>
  readFileSync(new URL(`../../score-core/fixtures/${name}.musicxml`, import.meta.url), 'utf8');

/** reading-basic: затакт «0», потом 1–10; 4/4 → 3/4 с такта «6». */
const basic = readMeasures(fixture('reading-basic'));

const make = (numbers: string[]): MeasureInfo[] =>
  numbers.map((number, index) => ({
    index,
    number,
    timeSig: { beats: 4, beatType: 4 },
    fifths: 0,
    startQ: index * 4,
    durationQ: 4,
  }));

describe('pageCount / pageRange', () => {
  it('считает страницы с учётом короткой последней', () => {
    expect(pageCount(11, 1)).toBe(11);
    expect(pageCount(11, 2)).toBe(6);
    expect(pageCount(10, 2)).toBe(5);
    expect(pageCount(1, 2)).toBe(1);
    expect(pageCount(0, 2)).toBe(0);
  });

  it('отдаёт такты страницы, последняя страница при нечётном числе тактов — один такт', () => {
    expect(pageRange(0, 11, 2)).toEqual({ first: 0, last: 1 });
    expect(pageRange(4, 11, 2)).toEqual({ first: 8, last: 9 });
    expect(pageRange(5, 11, 2)).toEqual({ first: 10, last: 10 });
    expect(pageRange(3, 11, 1)).toEqual({ first: 3, last: 3 });
  });

  it('зажимает страницу вне диапазона', () => {
    expect(pageRange(-3, 11, 2)).toEqual({ first: 0, last: 1 });
    expect(pageRange(99, 11, 2)).toEqual({ first: 10, last: 10 });
  });

  it('у пьесы из одного такта одна страница', () => {
    expect(pageRange(0, 1, 2)).toEqual({ first: 0, last: 0 });
  });

  it('у пустой пьесы страницу не построить', () => {
    expect(() => pageRange(0, 0, 2)).toThrow();
  });
});

describe('pageForMeasure', () => {
  it('находит страницу по такту', () => {
    expect(pageForMeasure(0, 11, 2)).toBe(0);
    expect(pageForMeasure(1, 11, 2)).toBe(0);
    expect(pageForMeasure(2, 11, 2)).toBe(1);
    expect(pageForMeasure(10, 11, 2)).toBe(5);
    expect(pageForMeasure(7, 11, 1)).toBe(7);
  });

  it('зажимает такт вне пьесы', () => {
    expect(pageForMeasure(-1, 11, 2)).toBe(0);
    expect(pageForMeasure(500, 11, 2)).toBe(5);
    expect(pageForMeasure(3, 0, 2)).toBe(0);
  });
});

describe('repage', () => {
  it('сохраняет первый видимый такт при смене 1 ↔ 2 на любой странице', () => {
    for (const from of [1, 2] as const) {
      const to = from === 1 ? 2 : 1;
      for (let page = 0; page < pageCount(11, from); page++) {
        const first = pageRange(page, 11, from).first;
        const next = repage(page, from, to, 11);
        const range = pageRange(next, 11, to);
        // Новая страница содержит прежний первый такт, а при 2 → 1 начинается с него.
        expect(range.first <= first && first <= range.last).toBe(true);
        if (to === 1) expect(range.first).toBe(first);
      }
    }
  });

  it('при 1 → 2 нечётный такт попадает во вторую половину пары', () => {
    expect(repage(3, 1, 2, 11)).toBe(1); // такт с индексом 3 → страница с тактами 2–3
  });
});

describe('resolveMeasureInput', () => {
  it('находит такт по номеру из партитуры, включая затакт «0»', () => {
    expect(basic[0]?.number).toBe('0');
    expect(resolveMeasureInput('0', basic)).toEqual({ ok: true, index: 0 });
    expect(resolveMeasureInput('1', basic)).toEqual({ ok: true, index: 1 });
    expect(resolveMeasureInput(' 6 ', basic)).toEqual({ ok: true, index: 6 });
    expect(resolveMeasureInput('10', basic)).toEqual({ ok: true, index: 10 });
  });

  it('находит номера вида «12a» без учёта регистра', () => {
    const measures = make(['1', '2', '12', '12a', '13']);
    expect(resolveMeasureInput('12a', measures)).toEqual({ ok: true, index: 3 });
    expect(resolveMeasureInput('12A', measures)).toEqual({ ok: true, index: 3 });
  });

  it('несуществующий, пустой и нечисловой ввод дают подсказку с границами', () => {
    const hint = 'В пьесе такты с 0 по 10';
    expect(resolveMeasureInput('11', basic)).toEqual({ ok: false, hint });
    expect(resolveMeasureInput('', basic)).toEqual({ ok: false, hint });
    expect(resolveMeasureInput('   ', basic)).toEqual({ ok: false, hint });
    expect(resolveMeasureInput('abc', basic)).toEqual({ ok: false, hint });
    expect(resolveMeasureInput('-1', basic)).toEqual({ ok: false, hint });
  });

  it('у пьесы без тактов подсказка про отсутствие тактов', () => {
    expect(resolveMeasureInput('1', [])).toEqual({ ok: false, hint: 'В пьесе нет тактов' });
  });
});

describe('headerFor', () => {
  it('подписывает один такт и пару тактов', () => {
    expect(headerFor({ first: 1, last: 1 }, basic)?.label).toBe('Такт 1');
    expect(headerFor({ first: 0, last: 1 }, basic)?.label).toBe('Такты 0–1');
  });

  it('размер берётся у первого видимого такта и меняется на границе смены размера', () => {
    // В reading-basic размер меняется с 4/4 на 3/4 в такте «6» (индекс 6).
    expect(headerFor({ first: 4, last: 5 }, basic)?.timeSig).toEqual({ beats: 4, beatType: 4 });
    expect(headerFor({ first: 6, last: 7 }, basic)?.timeSig).toEqual({ beats: 3, beatType: 4 });
    // Страница, на которой размер меняется внутри, показывает размер первого такта.
    expect(headerFor({ first: 5, last: 6 }, basic)?.timeSig).toEqual({ beats: 4, beatType: 4 });
  });

  it('вне пьесы шапки нет', () => {
    expect(headerFor({ first: 20, last: 21 }, basic)).toBeNull();
  });
});

describe('страницы по 3 такта', () => {
  it('страницы, диапазоны и переход к такту', () => {
    expect(pageCount(10, 3)).toBe(4);
    expect(pageRange(0, 10, 3)).toEqual({ first: 0, last: 2 });
    expect(pageRange(3, 10, 3)).toEqual({ first: 9, last: 9 }); // последняя страница короче
    expect(pageForMeasure(7, 10, 3)).toBe(2);
    expect(repage(1, 3, 2, 10)).toBe(pageForMeasure(3, 10, 2));
  });

  it('шапка: диапазон тактов страницы (в учебной пьесе первый такт — затакт «0»)', () => {
    expect(headerFor({ first: 0, last: 2 }, basic)?.label).toBe('Такты 0–2');
  });
});

describe('ориентация', () => {
  it('масштаб по режиму: 1 такт крупнее всего, 2 такта мельче; вертикально 46 и 34', () => {
    expect(scaleFor('horizontal', 1, 640)).toBe(64);
    expect(scaleFor('horizontal', 2, 640)).toBe(46);
    expect(scaleFor('horizontal', 3, 640)).toBe(36);
    expect(scaleFor('horizontal', 2, 640, undefined, 'ribbon')).toBe(56);
    expect(scaleFor('vertical', 1, 358)).toBe(46);
    expect(scaleFor('vertical', 2, 358)).toBe(34);
    expect(scaleFor('vertical', 3, 358)).toBe(26);
  });

  it('масштаб не больше, чем помещается по высоте', () => {
    expect(scaleFor('horizontal', 1, 640, 300)).toBe(64);
    expect(scaleFor('horizontal', 1, 640, 230)).toBe(50);
    expect(scaleFor('horizontal', 1, 640, 60)).toBe(28);
  });

  it('ориентация устройства по размерам окна, квадрат — вертикально', () => {
    expect(deviceOrientation(844, 390)).toBe('horizontal');
    expect(deviceOrientation(390, 844)).toBe('vertical');
    expect(deviceOrientation(500, 500)).toBe('vertical');
  });

  it('плашка нужна, когда устройство держат не так, как выбрано', () => {
    expect(needsRotation('horizontal', 390, 844)).toBe(true);
    expect(needsRotation('horizontal', 844, 390)).toBe(false);
    expect(needsRotation('vertical', 844, 390)).toBe(true);
    expect(needsRotation('vertical', 390, 844)).toBe(false);
  });
});
