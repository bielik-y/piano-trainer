import { CoverKind, CoverTint } from '@piano/contracts';

/**
 * Палитра обложек (холст, «Обложки — палитра», `V1Cover`): у каждого оттенка своя глубокая шкала
 * от самого тёмного `x` до почти белого `w`, `mist` — холодная подложка «Тишины». Сюжеты
 * перекрашиваются по ролям, поэтому тёмные пятна держат одинаковый контраст с кремовой бумагой
 * в любом цвете. Значения совпадают с `apps/mobile/src/theme/covers.ts`.
 */
export type CoverPalette = {
  x: string;
  d2: string;
  /** Основной («глубокий») цвет — им же закрашен кружок в выборе цвета. */
  d: string;
  m: string;
  s: string;
  l: string;
  w: string;
  mist: string;
};

/** Кремовая бумага под сюжетом. */
export const COVER_PAPER = '#EEEAE3';

/** Сюжеты и цвета в порядке контракта (от него зависит `coverFromHue`). */
export const COVER_KINDS: readonly CoverKind[] = CoverKind.options;
export const COVER_TINTS: readonly CoverTint[] = CoverTint.options;

export const COVER_PALETTES: Record<CoverTint, CoverPalette> = {
  cobalt: {
    x: '#143CBC',
    d2: '#1A46D2',
    d: '#1F4FD8',
    m: '#3864E4',
    s: '#93ABEC',
    l: '#C7D4F3',
    w: '#E9EEFA',
    mist: '#DFE1E9',
  },
  deep: {
    x: '#14265A',
    d2: '#1A3170',
    d: '#213C85',
    m: '#34539E',
    s: '#8C9ECB',
    l: '#C5CEE6',
    w: '#E8ECF5',
    mist: '#DDDFE6',
  },
  sky: {
    x: '#174AA0',
    d2: '#1D57B2',
    d: '#2463C2',
    m: '#4482DA',
    s: '#98BBEE',
    l: '#C9DCF6',
    w: '#EAF2FC',
    mist: '#DCE3EC',
  },
  periwinkle: {
    x: '#3040AE',
    d2: '#3B4DC2',
    d: '#4558CC',
    m: '#6274D9',
    s: '#A6B2EC',
    l: '#D0D7F5',
    w: '#ECEFFB',
    mist: '#E0E1EB',
  },
  lavender: {
    x: '#4A30A0',
    d2: '#5A3DB6',
    d: '#6447BF',
    m: '#7F63CF',
    s: '#B5A4E2',
    l: '#D9CFF0',
    w: '#F0EBF9',
    mist: '#E4E0EA',
  },
  rose: {
    x: '#6A2E46',
    d2: '#7F3B55',
    d: '#8E4560',
    m: '#AA6680',
    s: '#D6ADB7',
    l: '#EAD5DA',
    w: '#F6EDEF',
    mist: '#E9E0E1',
  },
  terracotta: {
    x: '#7E3118',
    d2: '#933D22',
    d: '#A2472A',
    m: '#BE6645',
    s: '#E0A98F',
    l: '#F0D2C3',
    w: '#F8ECE5',
    mist: '#EBE0DA',
  },
  gold: {
    x: '#5E460A',
    d2: '#725510',
    d: '#7E5E12',
    m: '#A07C26',
    s: '#D5BC78',
    l: '#EADDB8',
    w: '#F6F0DE',
    mist: '#E8E3D6',
  },
  pine: {
    x: '#18302A',
    d2: '#203D36',
    d: '#294B43',
    m: '#3F665B',
    s: '#8FAEA2',
    l: '#C8D9D1',
    w: '#E9F1ED',
    mist: '#DEE3DF',
  },
  sage: {
    x: '#2A4A3C',
    d2: '#355A49',
    d: '#426B59',
    m: '#5D8A75',
    s: '#A4C3B3',
    l: '#D1E2D8',
    w: '#EEF5F1',
    mist: '#E0E5E1',
  },
};

export const COVER_TINT_NAMES: Record<CoverTint, string> = {
  cobalt: 'Кобальт',
  deep: 'Глубокий синий',
  sky: 'Небесный',
  periwinkle: 'Барвинок',
  lavender: 'Лаванда',
  rose: 'Пыльная роза',
  terracotta: 'Терракота',
  gold: 'Золото',
  pine: 'Хвоя',
  sage: 'Шалфей',
};

export const COVER_KIND_NAMES: Record<CoverKind, string> = {
  still: 'Сфера',
  morning: 'Утро',
  quiet: 'Тишина',
  horizon: 'Горизонт',
  falling: 'Закат',
  softer: 'Мягче',
};
