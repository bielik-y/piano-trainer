import type { CoverKind, PieceCover } from '@piano/contracts';
import { useId, type JSX } from 'react';

import styles from './cover.module.css';
import grainUrl from './grain.png';
import { COVER_PALETTES, COVER_PAPER, type CoverPalette } from './palette';

type Props = {
  cover: PieceCover;
  size: number;
  /** Скругление углов, px. */
  radius?: number;
  /** С ошибками — обложка обесцвечена. */
  gray?: boolean;
  /** false — без анимации (миниатюры в выборе обложки). */
  motion?: boolean;
  className?: string;
};

/**
 * Обложка произведения «Мягкого звука» — перенос `V1Cover` с холста 1:1: чёткие круги, дуги и клинья
 * с тонким светлым краем, туман из размытых пятен на кремовой бумаге, поверх — зерно. Шесть сюжетов
 * и десять цветов палитры (`palette.ts`). Туман дрейфует, линза в круге поворачивается, формы чуть
 * поднимаются; при motion = false или «Уменьшении движения» — статично.
 *
 * Отличия от макета: id фильтров, клипов и градиентов уникальны для каждой обложки (`useId`), а зерно —
 * PNG-тайл поверх SVG вместо feTurbulence, который дорого считать в каждой обложке списка.
 */
export function Cover({ cover, size, radius = 28, gray = false, motion = true, className }: Props) {
  const prefix = `cv${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const c = COVER_PALETTES[cover.tint] ?? COVER_PALETTES.cobalt;
  const Scene = SCENES[cover.kind] ?? SCENES.still;
  const scene: SceneProps = {
    c,
    id: (name) => `${prefix}-${name}`,
    url: (name) => `url(#${prefix}-${name})`,
    a: (name) => (motion ? styles[name] : undefined),
  };

  return (
    <div
      className={[styles.root, gray ? styles.gray : null, className].filter(Boolean).join(' ')}
      style={{ width: size, height: size, borderRadius: radius }}
      role="img"
      aria-label="Обложка произведения"
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <Scene {...scene} />
      </svg>
      <div
        className={styles.grain}
        style={{ backgroundImage: `url(${grainUrl})` }}
        aria-hidden="true"
      />
    </div>
  );
}

type Anim = 'd1' | 'd2' | 'tn' | 'rs';

type SceneProps = {
  c: CoverPalette;
  /** id элемента в `<defs>` с префиксом этой обложки. */
  id: (name: string) => string;
  /** Ссылка `url(#…)` на него же. */
  url: (name: string) => string;
  /** Класс анимации; без движения — никакого. */
  a: (name: Anim) => string | undefined;
};

// ───────────── общие детали ─────────────

/** Размытие с запасом области, чтобы края пятен не обрезались. */
function Blur({ id, std }: { id: string; std: number }) {
  return (
    <filter id={id} x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation={std} />
    </filter>
  );
}

function Lin({
  id,
  x1,
  y1,
  x2,
  y2,
  stops,
}: {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stops: [number, string][];
}) {
  return (
    <linearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
      {stops.map(([offset, color]) => (
        <stop key={offset} offset={offset} stopColor={color} />
      ))}
    </linearGradient>
  );
}

/** Тонкий светлый край круга. */
function Rim({ cx, cy, r, o, w }: { cx: number; cy: number; r: number; o: number; w: number }) {
  return (
    <circle cx={cx} cy={cy} r={r} fill="none" stroke="#fff" strokeOpacity={o} strokeWidth={w} />
  );
}

/**
 * Дымка вместо feTurbulence макета. Серый шум макета был полупрозрачным (альфа ≈ .5, яркость ≈ .73),
 * поэтому, кроме зерна, он равномерно осветлял обложку. Это осветление даёт плоский серый #BBB
 * в overlay с непрозрачностью «.72 или .68 из макета × .5», а сам разброс — PNG-зерно поверх.
 */
function Haze({ grain }: { grain: number }) {
  return (
    <rect
      width={100}
      height={100}
      fill="#BBBBBB"
      opacity={grain * 0.5}
      style={{ mixBlendMode: 'overlay' }}
    />
  );
}

// ───────────── сюжеты: координаты в квадрате 100×100, как на холсте ─────────────

function Still({ c, id, url, a }: SceneProps) {
  return (
    <>
      <defs>
        <Blur id={id('b9')} std={9} />
        <Blur id={id('b6')} std={6} />
        <Blur id={id('b4')} std={4} />
        <clipPath id={id('c')}>
          <circle cx={63} cy={57} r={34} />
        </clipPath>
        <Lin
          id={id('g')}
          x1={0.95}
          y1={0.05}
          x2={0.2}
          y2={0.95}
          stops={[
            [0, c.d2],
            [0.42, c.d],
            [0.66, c.s],
            [0.84, '#ECE8E0'],
          ]}
        />
      </defs>
      <rect width={100} height={100} fill={COVER_PAPER} />
      <g className={a('d1')}>
        <ellipse cx={52} cy={2} rx={32} ry={26} fill={c.d} filter={url('b9')} />
        <ellipse cx={88} cy={20} rx={14} ry={22} fill={c.d} filter={url('b9')} opacity={0.9} />
      </g>
      <g className={a('d2')}>
        <ellipse cx={10} cy={84} rx={50} ry={34} fill={c.d} filter={url('b6')} />
        <ellipse cx={34} cy={104} rx={40} ry={18} fill={c.d2} filter={url('b4')} />
      </g>
      <ellipse cx={100} cy={102} rx={18} ry={16} fill={c.m} filter={url('b9')} opacity={0.75} />
      <g clipPath={url('c')}>
        <rect width={100} height={100} fill={url('g')} />
        <g className={a('tn')}>
          <ellipse
            cx={46}
            cy={74}
            rx={36}
            ry={13}
            transform="rotate(42 46 74)"
            fill={COVER_PAPER}
            filter={url('b4')}
          />
        </g>
      </g>
      <Rim cx={63} cy={57} r={34} o={0.55} w={0.35} />
      <Haze grain={0.72} />
    </>
  );
}

function Morning({ c, id, url, a }: SceneProps) {
  return (
    <>
      <defs>
        <Blur id={id('b9')} std={9} />
        <Blur id={id('b6')} std={6} />
        <Blur id={id('b2')} std={2} />
        <Lin
          id={id('bg')}
          x1={0}
          y1={0}
          x2={1}
          y2={1}
          stops={[
            [0, c.w],
            [0.35, c.s],
            [0.72, c.m],
            [1, c.d2],
          ]}
        />
        <Lin
          id={id('c')}
          x1={0.2}
          y1={0}
          x2={0.8}
          y2={1}
          stops={[
            [0, c.l],
            [0.5, '#EDEAE4'],
            [1, '#F3F0EA'],
          ]}
        />
        <clipPath id={id('cl')}>
          <circle cx={74} cy={104} r={40} />
        </clipPath>
      </defs>
      <rect width={100} height={100} fill={url('bg')} />
      <g className={a('d1')}>
        <ellipse cx={6} cy={10} rx={30} ry={26} fill="#F1EFEA" filter={url('b9')} opacity={0.9} />
      </g>
      <g className={a('d2')}>
        <ellipse cx={96} cy={30} rx={20} ry={30} fill={c.d} filter={url('b9')} opacity={0.7} />
      </g>
      <Rim cx={-14} cy={118} r={96} o={0.85} w={0.6} />
      <circle
        cx={-14}
        cy={118}
        r={96}
        fill="none"
        stroke="#fff"
        strokeOpacity={0.5}
        strokeWidth={2.5}
        filter={url('b2')}
      />
      <g className={a('rs')}>
        <g clipPath={url('cl')}>
          <rect width={100} height={110} fill={url('c')} />
          <ellipse cx={90} cy={70} rx={20} ry={10} fill={c.m} filter={url('b6')} opacity={0.7} />
        </g>
        <Rim cx={74} cy={104} r={40} o={0.6} w={0.35} />
      </g>
      <Haze grain={0.68} />
    </>
  );
}

function Quiet({ c, id, url, a }: SceneProps) {
  return (
    <>
      <defs>
        <Blur id={id('b9')} std={9} />
        <Blur id={id('b6')} std={6} />
        <Lin
          id={id('bg')}
          x1={0}
          y1={0}
          x2={1}
          y2={1}
          stops={[
            [0, '#F3F0EB'],
            [1, c.mist],
          ]}
        />
        <Lin
          id={id('c')}
          x1={1}
          y1={0}
          x2={0}
          y2={1}
          stops={[
            [0, c.l],
            [0.45, c.m],
            [1, c.d],
          ]}
        />
        <clipPath id={id('cl')}>
          <circle cx={-4} cy={106} r={82} />
        </clipPath>
      </defs>
      <rect width={100} height={100} fill={url('bg')} />
      <g className={a('d1')}>
        <ellipse cx={80} cy={14} rx={26} ry={22} fill="#FFFFFF" filter={url('b9')} opacity={0.6} />
      </g>
      <g clipPath={url('cl')}>
        <rect width={100} height={100} fill={url('c')} />
        <g className={a('d2')}>
          <ellipse cx={52} cy={40} rx={22} ry={12} fill={c.w} filter={url('b6')} opacity={0.8} />
        </g>
        <ellipse cx={8} cy={96} rx={30} ry={20} fill={c.d2} filter={url('b6')} />
      </g>
      <Rim cx={-4} cy={106} r={82} o={0.7} w={0.4} />
      <Haze grain={0.68} />
    </>
  );
}

function Horizon({ c, id, url, a }: SceneProps) {
  return (
    <>
      <defs>
        <Blur id={id('b9')} std={9} />
        <Blur id={id('b6')} std={6} />
        <Lin
          id={id('bg')}
          x1={0}
          y1={0}
          x2={1}
          y2={1}
          stops={[
            [0, c.d],
            [1, c.x],
          ]}
        />
        <Lin
          id={id('c')}
          x1={0}
          y1={1}
          x2={1}
          y2={0}
          stops={[
            [0, c.m],
            [1, c.s],
          ]}
        />
        <Lin
          id={id('w')}
          x1={0}
          y1={1}
          x2={1}
          y2={0}
          stops={[
            [0, c.l],
            [0.5, '#F3F0EA'],
            [1, c.w],
          ]}
        />
        <Lin
          id={id('d')}
          x1={0}
          y1={1}
          x2={1}
          y2={0}
          stops={[
            [0, c.x],
            [1, c.m],
          ]}
        />
      </defs>
      <rect width={100} height={100} fill={url('bg')} />
      <g className={a('rs')}>
        <circle cx={104} cy={-6} r={64} fill={url('c')} />
        <Rim cx={104} cy={-6} r={64} o={0.5} w={0.35} />
      </g>
      <g className={a('d1')}>
        <ellipse cx={78} cy={22} rx={20} ry={14} fill="#fff" filter={url('b9')} opacity={0.45} />
      </g>
      <path d="M-5 92 C 22 68, 60 56, 106 52 L106 66 C 70 68, 36 80, 12 106 Z" fill={url('w')} />
      <path
        d="M-5 92 C 22 68, 60 56, 106 52"
        fill="none"
        stroke="#fff"
        strokeOpacity={0.7}
        strokeWidth={0.35}
      />
      <path d="M12 106 C 36 80, 70 68, 106 66 L106 106 Z" fill={url('d')} />
      <g className={a('d2')}>
        <ellipse cx={80} cy={92} rx={26} ry={10} fill={c.m} filter={url('b6')} opacity={0.6} />
      </g>
      <Haze grain={0.68} />
    </>
  );
}

function Falling({ c, id, url, a }: SceneProps) {
  return (
    <>
      <defs>
        <Blur id={id('b9')} std={9} />
        <Blur id={id('b4')} std={4} />
        <Lin
          id={id('bg')}
          x1={0}
          y1={0}
          x2={1}
          y2={1}
          stops={[
            [0, COVER_PAPER],
            [0.45, c.l],
            [0.8, c.m],
            [1, c.d2],
          ]}
        />
        <Lin
          id={id('c')}
          x1={0}
          y1={0}
          x2={1}
          y2={1}
          stops={[
            [0, c.m],
            [1, c.x],
          ]}
        />
        <clipPath id={id('cl')}>
          <circle cx={92} cy={96} r={56} />
        </clipPath>
      </defs>
      <rect width={100} height={100} fill={url('bg')} />
      <g className={a('d1')}>
        <ellipse cx={14} cy={14} rx={34} ry={28} fill="#F1EEE8" filter={url('b9')} />
      </g>
      <g clipPath={url('cl')}>
        <rect width={100} height={100} fill={url('c')} />
        <g className={a('tn')}>
          <ellipse
            cx={50}
            cy={56}
            rx={26}
            ry={9}
            transform="rotate(-30 50 56)"
            fill={c.w}
            filter={url('b4')}
            opacity={0.85}
          />
        </g>
      </g>
      <Rim cx={92} cy={96} r={56} o={0.6} w={0.35} />
      <Haze grain={0.68} />
    </>
  );
}

function Softer({ c, id, url, a }: SceneProps) {
  return (
    <>
      <defs>
        <Blur id={id('b9')} std={9} />
        <Lin
          id={id('bg')}
          x1={0}
          y1={0}
          x2={1}
          y2={1}
          stops={[
            [0, c.l],
            [1, c.m],
          ]}
        />
        <Lin
          id={id('w')}
          x1={0}
          y1={1}
          x2={1}
          y2={0}
          stops={[
            [0, c.w],
            [0.6, '#F4F1EB'],
            [1, '#ECE8E1'],
          ]}
        />
        <Lin
          id={id('d')}
          x1={1}
          y1={0}
          x2={0}
          y2={1}
          stops={[
            [0, c.m],
            [1, c.x],
          ]}
        />
      </defs>
      <rect width={100} height={100} fill={url('bg')} />
      <g className={a('d1')}>
        <ellipse cx={30} cy={30} rx={26} ry={20} fill="#FFFFFF" filter={url('b9')} opacity={0.55} />
      </g>
      <g className={a('rs')}>
        <circle cx={120} cy={-10} r={84} fill={url('w')} />
        <Rim cx={120} cy={-10} r={84} o={0.8} w={0.4} />
      </g>
      <g className={a('d2')}>
        <circle cx={-6} cy={106} r={48} fill={url('d')} />
        <Rim cx={-6} cy={106} r={48} o={0.45} w={0.35} />
      </g>
      <Haze grain={0.68} />
    </>
  );
}

const SCENES: Record<CoverKind, (props: SceneProps) => JSX.Element> = {
  still: Still,
  morning: Morning,
  quiet: Quiet,
  horizon: Horizon,
  falling: Falling,
  softer: Softer,
};
