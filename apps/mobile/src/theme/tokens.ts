/**
 * Тема «Мягкий звук» (docs/REDESIGN.md, холст «Piano Trainer», страница «Вариант 1 — Мягкий звук»):
 * тёплый молочный фон, мягкие «вдавленные» поверхности без обводок, один акцент — ультрамарин.
 */
export const colors = {
  bg: '#F3F0EA',
  /** Панели, строки, кнопки — чуть светлее фона. */
  surface: '#F8F6F2',
  ink: '#141414',
  /** Вторичный текст, 7,6:1 на фоне. */
  ink2: '#4F4B45',
  /** Капс-подписи и неактивное, 4,9:1 на фоне. */
  ink3: '#6B665F',
  /** Единственный акцент: главное действие, выбранное, прогресс. */
  blue: '#1E4FD8',
  blueSoft: '#3D6BEA',
  blueInk: '#163DA8',
  blueTint: 'rgba(30,79,216,0.1)',
  /** Только ошибки распознавания. */
  red: '#C8283B',
  redInk: '#A61E30',
  redDeep: '#8E1A29',
  redTint: 'rgba(200,40,59,0.1)',
  /** Только успех: «Ошибок распознавания нет». */
  green: '#23955A',
  greenInk: '#17663B',
  greenTint: 'rgba(36,150,92,0.11)',
  /** Тёплая тень и линии — никогда не холодные и не чёрные. */
  shadow: '#A59884',
  hairline: 'rgba(60,50,35,0.10)',
  disabled: 'rgba(60,50,35,0.35)',
} as const;

export const radius = {
  panel: 26,
  card: 26,
  row: 18,
  tile: 16,
  art: 12,
  sheet: 32,
  pill: 999,
} as const;

/** Поля экрана — 16, сетка — 4. */
export const space = {
  gutter: 16,
} as const;

export const fonts = {
  regular: 'Onest_400Regular',
  medium: 'Onest_500Medium',
  semibold: 'Onest_600SemiBold',
  bold: 'Onest_700Bold',
  extrabold: 'Onest_800ExtraBold',
} as const;

/** Подпись-капс с широким трекингом (+20…30 %), как «T R A C K S» в референсе. */
export const caps = (size = 11, tracking = 0.26) =>
  ({
    fontFamily: fonts.semibold,
    fontSize: size,
    letterSpacing: Math.round(size * tracking * 10) / 10,
    textTransform: 'uppercase',
  }) as const;

export const type = {
  screenTitle: { fontFamily: fonts.extrabold, fontSize: 40, lineHeight: 42, letterSpacing: -1.6 },
  pageTitle: { fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 26, letterSpacing: -0.55 },
  section: { fontFamily: fonts.extrabold, fontSize: 18, letterSpacing: -0.3 },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 20, letterSpacing: -0.16 },
  body: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  secondary: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  small: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
  eyebrow: caps(11),
} as const;

/**
 * Мягкие тени: светлая сверху слева и тёплая снизу справа. boxShadow (RN ≥ 0.76, новая архитектура)
 * держит несколько теней и inset — так поверхность «приподнята» или «вдавлена» без обводки.
 */
export const shadows = {
  /** Панель, шторка, таб-бар. */
  raised: { boxShadow: '6px 8px 18px rgba(165,152,132,0.30), -6px -6px 14px rgba(255,255,255,0.9)' },
  /** Строка списка, кнопка, чип. */
  raisedSmall: { boxShadow: '3px 4px 10px rgba(165,152,132,0.26), -3px -3px 8px rgba(255,255,255,0.9)' },
  /** Поле поиска, сегменты, поле ввода. */
  inset: {
    boxShadow:
      'inset 3px 3px 7px rgba(165,152,132,0.28), inset -3px -3px 7px rgba(255,255,255,0.9)',
  },
  /** Синяя кнопка главного действия. */
  blue: { boxShadow: '0px 10px 22px rgba(30,79,216,0.34)' },
  /** Синий круг «+» и «Дальше». */
  blueRound: { boxShadow: '0px 10px 22px rgba(30,79,216,0.38), -4px -4px 10px rgba(255,255,255,0.9)' },
  /** Шторка снизу. */
  sheet: { boxShadow: '0px -14px 40px rgba(120,105,85,0.22)' },
  /** Совместимость со старыми экранами. */
  card: { boxShadow: '3px 4px 10px rgba(165,152,132,0.26), -3px -3px 8px rgba(255,255,255,0.9)' },
  dock: { boxShadow: '6px 8px 18px rgba(165,152,132,0.30), -6px -6px 14px rgba(255,255,255,0.9)' },
  ink: { boxShadow: '0px 10px 22px rgba(30,79,216,0.34)' },
} as const;

/** Основная кривая движения: быстрый старт, мягкая посадка. */
export const EASE_POINTS = [0.2, 0.9, 0.2, 1] as const;
