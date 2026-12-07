// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPracticeView, HIT_HOLD_MS, installPracticeStyles, MISS_MS, type PracticeView } from './practice';

// Кусок SVG Verovio: один такт, нотоносец с пятью линиями, две ноты (у второй головка без штиля).
const PAGE = `
<div class="pg">
  <svg viewBox="0 0 640 232"><svg class="definition-scale" viewBox="0 0 13060 4720">
    <g class="page-margin" transform="translate(100, 200)">
      <g id="m1" class="measure">
        <g class="staff">
          <path d="M0 720 L6674 720"></path><path d="M0 900 L6674 900"></path><path d="M0 1080 L6674 1080"></path>
          <path d="M0 1260 L6674 1260"></path><path d="M0 1440 L6674 1440"></path>
          <g class="layer">
            <g id="n1" class="note"><g class="notehead"><use href="#E0A4" transform="translate(1496, 990) scale(0.72, 0.72)"></use></g></g>
            <g id="n2" class="note"><g class="notehead"><use href="#E0A4" transform="translate(2138, 1260) scale(0.72, 0.72)"></use></g></g>
          </g>
        </g>
      </g>
    </g>
  </svg></svg>
</div>`;

let view: PracticeView;
const note = (id: string) => document.getElementById(id)!;
const cls = (id: string) => [...note(id).classList].filter((c) => c.startsWith('pc-'));

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<div id="score">${PAGE}</div>`;
  view = createPracticeView(document, window);
  view.setOn(true);
});

afterEach(() => {
  view.setOn(false);
  vi.useRealTimers();
});

describe('createPracticeView', () => {
  it('стили ставятся один раз', () => {
    installPracticeStyles();
    installPracticeStyles();
    expect(document.querySelectorAll('#pc-styles')).toHaveLength(1);
  });

  it('курсор: ждущие синие, взятые зелёные, колонка в странице', () => {
    view.cursor(['n1', 'n2'], ['n2']);
    expect(cls('n1')).toEqual(['pc-cur']);
    expect(cls('n2')).toEqual(['pc-ok']);
    expect(document.documentElement.classList.contains('practice')).toBe(true);
    expect(document.querySelector('.pg > .pc-band')).not.toBeNull();
  });

  it('доля добрана: зелёные, вспышка, через 0,4 с подсветка снимается', () => {
    view.cursor(['n1'], []);
    view.hit(['n1']);
    view.cursor(['n2'], []);
    expect(cls('n1')).toEqual(['pc-ok']);
    expect(cls('n2')).toEqual(['pc-cur']);
    expect(document.querySelectorAll('.pc-flash')).toHaveLength(1);
    vi.advanceTimersByTime(HIT_HOLD_MS + 10);
    expect(cls('n1')).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(document.querySelectorAll('.pc-flash')).toHaveLength(0);
  });

  it('ошибка: ждущие красные (взятые остаются зелёными), колонка красная, потом всё возвращается', () => {
    view.cursor(['n1', 'n2'], ['n2']);
    view.miss(['n1']);
    expect(cls('n1')).toEqual(['pc-bad']);
    expect(cls('n2')).toEqual(['pc-ok']);
    expect(document.querySelector('.pc-band')!.classList.contains('pc-bad')).toBe(true);
    vi.advanceTimersByTime(MISS_MS + 10);
    expect(cls('n1')).toEqual(['pc-cur']);
    expect(document.querySelector('.pc-band')!.classList.contains('pc-bad')).toBe(false);
  });

  it('призрак: копия головки на steps полупромежутков выше, правее, исчезает', () => {
    view.cursor(['n1'], []);
    view.miss(['n1'], { nearId: 'n1', steps: 2 });
    const ghost = document.querySelector('.pc-ghost')!;
    expect(ghost).not.toBeNull();
    // Промежуток 180 (линии через 180), полупромежуток 90: 990 − 2 × 90 = 810; вправо на 1,45 промежутка.
    expect(ghost.getAttribute('transform')).toBe(`translate(${1496 + 180 * 1.45}, 810) scale(0.72, 0.72)`);
    expect(ghost.previousElementSibling?.id).toBe('n1');
    vi.advanceTimersByTime(MISS_MS + 10);
    expect(document.querySelector('.pc-ghost')).toBeNull();
  });

  it('новая страница из кэша: refresh ставит подсветку заново', () => {
    view.cursor(['n1'], []);
    document.getElementById('score')!.innerHTML = PAGE;
    expect(cls('n1')).toEqual([]);
    view.refresh();
    expect(cls('n1')).toEqual(['pc-cur']);
  });

  it('clear и выключение снимают всё', () => {
    view.cursor(['n1'], []);
    view.miss(['n1'], { nearId: 'n1', steps: 1 });
    view.clear();
    expect(cls('n1')).toEqual([]);
    expect(document.querySelector('.pc-ghost')).toBeNull();
    expect(document.querySelector('.pc-band')).toBeNull();
    view.cursor(['n2'], []);
    view.setOn(false);
    expect(cls('n2')).toEqual([]);
    expect(document.documentElement.classList.contains('practice')).toBe(false);
  });

  it('«Уменьшение движения»: класс на документе, стили выключают дрожание и переходы, призрак без угасания', () => {
    installPracticeStyles();
    const css = document.getElementById('pc-styles')!.textContent!;
    view.setReduceMotion(true);
    expect(document.documentElement.classList.contains('pc-reduce')).toBe(true);
    expect(css).toContain('html.pc-reduce #score g.note { transition: none !important; animation: none !important; }');
    expect(css).toMatch(/html\.pc-reduce \.pc-band, html\.pc-reduce \.pc-band > i,/);
    expect(css).toContain('html.pc-reduce .pc-ghost { opacity: .5; }');
    // Сама логика та же: ошибка красит и снимается по таймеру.
    view.cursor(['n1'], []);
    view.miss(['n1'], { nearId: 'n1', steps: 1 });
    expect(cls('n1')).toEqual(['pc-bad']);
    vi.advanceTimersByTime(MISS_MS + 10);
    expect(cls('n1')).toEqual(['pc-cur']);
    expect(document.querySelector('.pc-ghost')).toBeNull();
    view.setReduceMotion(false);
    expect(document.documentElement.classList.contains('pc-reduce')).toBe(false);
  });

  it('выключенный режим ничего не красит', () => {
    view.setOn(false);
    view.cursor(['n1'], []);
    expect(cls('n1')).toEqual([]);
  });

  it('hitTest: такт по id из MEI; без списка тактов — мимо', () => {
    expect(view.hitTest(10, 10)).toBeNull();
    view.setMeasureIds(['m0', 'm1']);
    const hit = view.hitTest(10, 10);
    expect(hit?.measureIndex).toBe(1);
  });
});
