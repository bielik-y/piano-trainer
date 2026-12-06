import { coverFromHue as contractCoverFromHue, type PieceCover } from '@piano/contracts';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  Cover,
  COVER_KINDS,
  COVER_PALETTES,
  COVER_TINTS,
  coverFromHue,
  randomCover,
} from './index';

afterEach(cleanup);

describe('Cover', () => {
  it.each(COVER_KINDS)('рисует сюжет %s', (kind) => {
    const { getByRole, container } = render(<Cover cover={{ kind, tint: 'rose' }} size={120} />);
    const root = getByRole('img', { name: 'Обложка произведения' });
    expect(root.style.width).toBe('120px');
    expect(root.style.borderRadius).toBe('28px');
    expect(container.querySelector('svg')).not.toBeNull();
    // Цвет сюжета взят из палитры выбранного оттенка.
    const fills = [...container.querySelectorAll('[fill], [stop-color]')].map(
      (el) => el.getAttribute('fill') ?? el.getAttribute('stop-color'),
    );
    const rose = Object.values(COVER_PALETTES.rose);
    expect(fills.some((f) => f !== null && rose.includes(f))).toBe(true);
  });

  it('у двух обложек на странице нет общих id, и ссылки url(#…) ведут на свои', () => {
    const { container } = render(
      <>
        <Cover cover={{ kind: 'still', tint: 'cobalt' }} size={80} />
        <Cover cover={{ kind: 'still', tint: 'cobalt' }} size={80} />
      </>,
    );
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);

    for (const svg of container.querySelectorAll('svg')) {
      const own = new Set([...svg.querySelectorAll('[id]')].map((el) => el.id));
      const refs = [...svg.querySelectorAll('*')].flatMap((el) =>
        ['fill', 'filter', 'clip-path']
          .map((name) => el.getAttribute(name)?.match(/^url\(#(.+)\)$/)?.[1])
          .filter((ref): ref is string => ref !== undefined),
      );
      expect(refs.length).toBeGreaterThan(0);
      for (const ref of refs) expect(own.has(ref)).toBe(true);
    }
  });

  it('с движением у групп есть классы анимации, при motion=false — нет', () => {
    const animated = render(<Cover cover={{ kind: 'still', tint: 'cobalt' }} size={80} />);
    expect(animated.container.querySelectorAll('svg g[class]').length).toBeGreaterThan(0);
    cleanup();

    for (const kind of COVER_KINDS) {
      const still = render(<Cover cover={{ kind, tint: 'cobalt' }} size={80} motion={false} />);
      expect(still.container.querySelectorAll('svg [class]').length).toBe(0);
      cleanup();
    }
  });

  it('gray и className добавляются к корню', () => {
    const { getByRole } = render(
      <Cover
        cover={{ kind: 'quiet', tint: 'sage' }}
        size={60}
        radius={12}
        gray
        className="extra"
      />,
    );
    const root = getByRole('img');
    expect(root.classList.contains('extra')).toBe(true);
    expect(root.classList.length).toBe(3);
    expect(root.style.borderRadius).toBe('12px');
  });
});

describe('randomCover', () => {
  it('никогда не возвращает текущую обложку', () => {
    const except: PieceCover = { kind: 'horizon', tint: 'gold' };
    for (let i = 0; i < 200; i++) {
      const next = randomCover(except);
      expect(next.kind === except.kind && next.tint === except.tint).toBe(false);
      expect(COVER_KINDS).toContain(next.kind);
      expect(COVER_TINTS).toContain(next.tint);
    }
  });

  it('без except выдаёт допустимую пару', () => {
    const next = randomCover();
    expect(COVER_KINDS).toContain(next.kind);
    expect(COVER_TINTS).toContain(next.tint);
  });
});

describe('coverFromHue', () => {
  it('совпадает с функцией контракта, которой пользуются API и RN', () => {
    for (const hue of [0, 7, 59, 60, 133, 215, 299, 300, 359, -1, 360, 721.4]) {
      expect(coverFromHue(hue)).toEqual(contractCoverFromHue(hue));
    }
  });

  it('сюжет — по шестидесяткам, цвет — hue % 10', () => {
    expect(coverFromHue(0)).toEqual({ kind: 'still', tint: 'cobalt' });
    expect(coverFromHue(61)).toEqual({ kind: 'morning', tint: 'deep' });
    expect(coverFromHue(216)).toEqual({ kind: 'horizon', tint: 'terracotta' });
    expect(coverFromHue(359)).toEqual({ kind: 'softer', tint: 'sage' });
  });
});
