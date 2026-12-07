/**
 * Подсветка режима практики в бандле нот (docs/DESIGN.md §14, docs/PRACTICE_WAIT_PLAN.md §4):
 * курсор-колонка через систему на текущей доле, цвета нот, вспышка добранной доли, дрожание и призрак
 * при ошибке. Только рисует по сообщениям practice*; решения принимает practice-engine на стороне экрана.
 *
 * Состояние живёт здесь, а не в DOM: страницы рисуются заново и берутся из кэша, поэтому после каждой
 * вставки SVG вызывается refresh() — он находит ноты по id и расставляет всё заново.
 */
import type { PracticeGhost } from './protocol';

/** Сколько держится зелёный у добранной доли, прежде чем погаснуть (само угасание — 0,6 с в CSS). */
export const HIT_HOLD_MS = 400;
/** Сколько длится ошибка: красный, дрожание, призрак. */
export const MISS_MS = 520;
/** Сколько тает зелёная вспышка на месте добранной доли. */
export const FLASH_MS = 700;
/** Тап считается тапом по ноте, если до её середины по горизонтали не больше этого. */
export const TAP_NOTE_PX = 22;

const CSS = `
html.practice .pg, html.practice .line { position: relative; }
html.practice #score svg { position: relative; z-index: 1; }
html.practice #score g.note { transition: fill .6s ease, color .6s ease; }
html.practice #score g.note.pc-cur { fill: #1E4FD8; color: #1E4FD8; transition: fill .15s ease, color .15s ease; }
html.practice #score g.note.pc-ok { fill: #23955A; color: #23955A; transition: none; }
html.practice #score g.note.pc-bad {
  fill: #C8283B; color: #C8283B; transition: none;
  animation: pc-shake-svg .38s cubic-bezier(.36,.07,.19,.97);
}
.pc-band {
  position: absolute; left: 0; top: 0; z-index: 0; pointer-events: none;
  transition: transform .2s cubic-bezier(.2,.9,.2,1), width .2s cubic-bezier(.2,.9,.2,1), height .2s cubic-bezier(.2,.9,.2,1);
}
.pc-band.pc-jump { transition: none; }
.pc-band > i { display: block; width: 100%; height: 100%; border-radius: 999px; background: rgba(30,79,216,.09); transition: background-color .15s ease; }
.pc-band.pc-bad > i { background: rgba(200,40,59,.13); transition: none; animation: pc-shake-px .38s cubic-bezier(.36,.07,.19,.97); }
.pc-flash {
  position: absolute; z-index: 0; pointer-events: none; border-radius: 999px;
  background: rgba(35,149,90,.16); animation: pc-fade ${FLASH_MS}ms ease-out forwards;
}
.pc-ghost { fill: #C8283B; animation: pc-ghost ${MISS_MS}ms ease forwards; pointer-events: none; }
@keyframes pc-shake-svg {
  0%, 100% { transform: translateX(0); }
  18% { transform: translateX(calc(var(--pc-px, 1px) * -4.5)); }
  38% { transform: translateX(calc(var(--pc-px, 1px) * 4)); }
  58% { transform: translateX(calc(var(--pc-px, 1px) * -3)); }
  78% { transform: translateX(calc(var(--pc-px, 1px) * 1.5)); }
}
@keyframes pc-shake-px {
  0%, 100% { transform: translateX(0); }
  18% { transform: translateX(-4.5px); }
  38% { transform: translateX(4px); }
  58% { transform: translateX(-3px); }
  78% { transform: translateX(1.5px); }
}
@keyframes pc-fade { from { opacity: 1; } to { opacity: 0; } }
@keyframes pc-ghost { 0%, 60% { opacity: .5; } 100% { opacity: 0; } }
html.pc-reset #score g.note { transition: none !important; }
html.pc-reduce .pc-band, html.pc-reduce .pc-band > i, html.pc-reduce .pc-flash, html.pc-reduce .pc-ghost,
html.pc-reduce #score g.note { transition: none !important; animation: none !important; }
html.pc-reduce .pc-ghost { opacity: .5; }
@media (prefers-reduced-motion: reduce) {
  .pc-band, .pc-band > i, .pc-flash, .pc-ghost, html.practice #score g.note { transition: none !important; animation: none !important; }
  .pc-ghost { opacity: .5; }
}
`;

interface Timers {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

export interface PracticeView {
  setOn(on: boolean): void;
  isOn(): boolean;
  setReduceMotion(on: boolean): void;
  /** id тактов MEI по порядку: по ним тап узнаёт номер такта. */
  setMeasureIds(ids: readonly string[]): void;
  cursor(ids: readonly string[], taken: readonly string[]): void;
  hit(ids: readonly string[]): void;
  miss(ids: readonly string[], ghost?: PracticeGhost): void;
  clear(): void;
  /** Вызвать после вставки SVG (страница, строка, кусок ленты): подсветка ставится заново. */
  refresh(): void;
  /** Что под пальцем: такт и нота рядом; null — мимо нот. */
  hitTest(clientX: number, clientY: number): { measureIndex: number; noteId?: string } | null;
}

interface Rect {
  container: HTMLElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

const unionRects = (rects: DOMRect[]) => ({
  left: Math.min(...rects.map((r) => r.left)),
  right: Math.max(...rects.map((r) => r.right)),
  top: Math.min(...rects.map((r) => r.top)),
  bottom: Math.max(...rects.map((r) => r.bottom)),
});

/** Внешний <svg> страницы (у Verovio внутри него ещё svg.definition-scale) и элемент, в который он вставлен. */
function outerSvg(el: Element): SVGSVGElement | null {
  let svg = el.closest('svg');
  while (svg?.parentElement?.closest('svg')) svg = svg.parentElement.closest('svg');
  return svg;
}

/** y линий нотоносца в единицах SVG — из d="M x y L x2 y". */
function staffLineYs(staff: Element | null): number[] {
  if (!staff) return [];
  return [...staff.querySelectorAll(':scope > path')]
    .map((p) => /^M\s*[-\d.]+\s+([-\d.]+)/.exec(p.getAttribute('d') ?? '')?.[1])
    .filter((y): y is string => y !== undefined)
    .map(Number)
    .sort((a, b) => a - b);
}

export function installPracticeStyles(doc: Document = document) {
  if (doc.getElementById('pc-styles')) return;
  const style = doc.createElement('style');
  style.id = 'pc-styles';
  style.textContent = CSS;
  doc.head.appendChild(style);
}

export function createPracticeView(doc: Document = document, timers: Timers = window): PracticeView {
  let on = false;
  let cursorIds: string[] = [];
  let taken = new Set<string>();
  const ok = new Set<string>();
  let bad = new Set<string>();
  /** id, у которых сейчас может стоять наш класс: их снимаем при пересчёте. */
  const marked = new Set<string>();
  let measureIndexById = new Map<string, number>();
  let okTimer = 0;
  let badTimer = 0;
  let band: HTMLElement | null = null;
  let bandContainer: HTMLElement | null = null;
  let ghost: Element | null = null;
  let ghostTimer = 0;

  const html = doc.documentElement;
  const byId = (id: string) => doc.getElementById(id);

  function noteClass(id: string): string | null {
    if (bad.has(id) && !taken.has(id)) return 'pc-bad';
    if (taken.has(id) || ok.has(id)) return 'pc-ok';
    if (cursorIds.includes(id)) return 'pc-cur';
    return null;
  }

  /** Для дрожания: сколько единиц SVG в одном пикселе экрана (translateX у элементов SVG — в единицах SVG). */
  function setShakeUnit(el: Element) {
    const inner = el.closest('svg');
    const box = inner?.getBoundingClientRect();
    const vb = inner?.viewBox?.baseVal;
    if (!box || !vb || !box.width || !vb.width) return;
    (el as SVGElement).style.setProperty('--pc-px', `${vb.width / box.width}px`);
  }

  function restartAnimation(el: Element, cls: string) {
    el.classList.remove(cls);
    void (el as HTMLElement).getBoundingClientRect(); // перезапуск CSS-анимации
    el.classList.add(cls);
  }

  function applyNotes(shake: boolean) {
    const ids = new Set([...marked, ...cursorIds, ...ok, ...bad]);
    for (const id of ids) {
      const el = byId(id);
      if (!el) continue;
      const cls = on ? noteClass(id) : null;
      for (const c of ['pc-cur', 'pc-ok', 'pc-bad']) if (c !== cls) el.classList.remove(c);
      if (!cls) {
        marked.delete(id);
        continue;
      }
      marked.add(id);
      if (cls === 'pc-bad') {
        setShakeUnit(el);
        if (shake) restartAnimation(el, cls);
        else el.classList.add(cls);
      } else el.classList.add(cls);
    }
  }

  /** Прямоугольник колонки для нот ids: по ширине — ноты с полями, по высоте — все нотоносцы системы и ноты. */
  function columnRect(ids: readonly string[]): Rect | null {
    const notes = ids.map(byId).filter((el): el is HTMLElement => el !== null);
    const first = notes[0];
    if (!first) return null;
    const svg = outerSvg(first);
    const container = svg?.parentElement;
    if (!container) return null;
    const box = container.getBoundingClientRect();
    const n = unionRects(notes.map((el) => el.getBoundingClientRect()));
    const measure = first.closest('g.measure');
    const staves = measure ? [...measure.querySelectorAll(':scope > g.staff')] : [];
    const lines = staves.flatMap((s) => [...s.querySelectorAll(':scope > path')]).map((p) => p.getBoundingClientRect());
    const staffLines = staves[0] ? [...staves[0].querySelectorAll(':scope > path')].map((p) => p.getBoundingClientRect()) : [];
    const space =
      staffLines.length >= 2
        ? (Math.max(...staffLines.map((r) => r.top)) - Math.min(...staffLines.map((r) => r.top))) / (staffLines.length - 1)
        : 8;
    const s = lines.length ? unionRects(lines) : n;
    const top = Math.min(s.top, n.top) - space * 0.9;
    const bottom = Math.max(s.bottom, n.bottom) + space * 0.9;
    const left = n.left - space * 0.6;
    const right = n.right + space * 0.6;
    return { container, x: left - box.left, y: top - box.top, w: right - left, h: bottom - top };
  }

  function placeBand(shake: boolean) {
    const rect = on && cursorIds.length ? columnRect(cursorIds) : null;
    if (!rect) {
      band?.remove();
      bandContainer = null;
      return;
    }
    if (!band) {
      band = doc.createElement('div');
      band.className = 'pc-band';
      band.appendChild(doc.createElement('i'));
    }
    const moved = bandContainer !== rect.container || !band.isConnected;
    if (moved) {
      band.classList.add('pc-jump');
      rect.container.insertBefore(band, rect.container.firstChild);
      bandContainer = rect.container;
    }
    Object.assign(band.style, {
      width: `${rect.w}px`,
      height: `${rect.h}px`,
      transform: `translate(${rect.x}px, ${rect.y}px)`,
    });
    if (moved) {
      void band.getBoundingClientRect();
      band.classList.remove('pc-jump');
    }
    const isBad = bad.size > 0;
    if (isBad && shake) restartAnimation(band, 'pc-bad');
    else band.classList.toggle('pc-bad', isBad);
  }

  function apply(shake = false) {
    applyNotes(shake);
    placeBand(shake);
  }

  function flash(ids: readonly string[]) {
    const rect = columnRect(ids);
    if (!rect) return;
    const el = doc.createElement('div');
    el.className = 'pc-flash';
    Object.assign(el.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    rect.container.insertBefore(el, rect.container.firstChild);
    timers.setTimeout(() => el.remove(), FLASH_MS + 50);
  }

  function removeGhost() {
    timers.clearTimeout(ghostTimer);
    ghost?.remove();
    ghost = null;
  }

  /** Копия головки ожидаемой ноты, сдвинутая на steps ступеней (полупромежутков) и чуть вправо. */
  function placeGhost(g: PracticeGhost) {
    removeGhost();
    const note = byId(g.nearId);
    const head = note?.querySelector('.notehead use') ?? note?.querySelector('use');
    const transform = head?.getAttribute('transform') ?? '';
    const t = /translate\(\s*([-\d.]+)[\s,]+([-\d.]+)\s*\)(.*)$/.exec(transform);
    if (!note || !head || !t) return;
    const ys = staffLineYs(note.closest('g.staff'));
    const space = ys.length >= 2 ? (ys.at(-1)! - ys[0]!) / (ys.length - 1) : 180;
    const x = Number(t[1]) + space * 1.45;
    const y = Number(t[2]) - (g.steps * space) / 2;
    const clone = head.cloneNode(true) as Element;
    clone.setAttribute('transform', `translate(${x}, ${y})${t[3] ?? ''}`);
    clone.setAttribute('class', 'pc-ghost');
    note.parentNode?.insertBefore(clone, note.nextSibling);
    ghost = clone;
    ghostTimer = timers.setTimeout(removeGhost, MISS_MS);
  }

  function clearTimers() {
    timers.clearTimeout(okTimer);
    timers.clearTimeout(badTimer);
  }

  return {
    setOn(next) {
      on = next;
      html.classList.toggle('practice', on);
      if (!on) {
        clearTimers();
        cursorIds = [];
        taken = new Set();
        ok.clear();
        bad = new Set();
        removeGhost();
      }
      apply();
    },
    isOn: () => on,
    setReduceMotion(reduce) {
      html.classList.toggle('pc-reduce', reduce);
    },
    setMeasureIds(ids) {
      measureIndexById = new Map(ids.map((id, i) => [id, i]));
    },
    cursor(ids, takenIds) {
      cursorIds = [...ids];
      taken = new Set(takenIds);
      apply();
    },
    hit(ids) {
      timers.clearTimeout(okTimer);
      for (const id of ids) ok.add(id);
      bad = new Set();
      flash(ids);
      apply();
      okTimer = timers.setTimeout(() => {
        ok.clear();
        apply();
      }, HIT_HOLD_MS);
    },
    miss(ids, g) {
      timers.clearTimeout(badTimer);
      bad = new Set(ids);
      apply(true);
      if (g) placeGhost(g);
      badTimer = timers.setTimeout(() => {
        bad = new Set();
        apply();
      }, MISS_MS);
    },
    clear() {
      clearTimers();
      cursorIds = [];
      taken = new Set();
      ok.clear();
      bad = new Set();
      removeGhost();
      doc.querySelectorAll('.pc-flash').forEach((el) => el.remove());
      // Переход и «Заново»: подсветка снимается сразу, без угасания, а колонка не едет, а встаёт.
      html.classList.add('pc-reset');
      band?.classList.add('pc-jump');
      apply();
      timers.setTimeout(() => {
        html.classList.remove('pc-reset');
        band?.classList.remove('pc-jump');
      }, 60);
    },
    refresh() {
      if (on) apply();
    },
    hitTest(clientX, clientY) {
      const under = doc.elementFromPoint?.(clientX, clientY);
      // Только тап по самим нотам: мимо области нот (шапка отладочной страницы и т. п.) — не переход.
      if (under && !under.closest('#score')) return null;
      const containers = [...doc.querySelectorAll<HTMLElement>('#score .pg, #score .line, #score .rb-chunk')];
      const container =
        (under?.closest('#score .pg, #score .line, #score .rb-chunk') as HTMLElement | null) ??
        containers.find((c) => {
          const r = c.getBoundingClientRect();
          return clientY >= r.top && clientY <= r.bottom && clientX >= r.left && clientX <= r.right;
        }) ??
        containers[0];
      if (!container) return null;

      const measures = [...container.querySelectorAll<SVGGElement>('g.measure')];
      if (!measures.length) return null;
      const span = (m: Element) => {
        const lines = [...m.querySelectorAll(':scope > g.staff > path')].map((p) => p.getBoundingClientRect());
        const r = lines.length ? unionRects(lines) : m.getBoundingClientRect();
        return { left: r.left, right: r.right };
      };
      const distance = (m: Element) => {
        const s = span(m);
        return clientX < s.left ? s.left - clientX : clientX > s.right ? clientX - s.right : 0;
      };
      let measure = measures.reduce((best, m) => (distance(m) < distance(best) ? m : best));

      let noteId: string | undefined;
      let best = Infinity;
      for (const note of container.querySelectorAll<SVGGElement>('g.note')) {
        const r = note.getBoundingClientRect();
        const dx = Math.abs((r.left + r.right) / 2 - clientX);
        if (dx > TAP_NOTE_PX) continue;
        const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
        const score = dx + dy * 0.25;
        if (score < best) {
          best = score;
          noteId = note.id;
          measure = (note.closest('g.measure') as SVGGElement | null) ?? measure;
        }
      }
      const measureIndex = measureIndexById.get(measure.id);
      if (measureIndex === undefined) return null;
      return noteId ? { measureIndex, noteId } : { measureIndex };
    },
  };
}
