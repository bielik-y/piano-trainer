/**
 * contracts: zod-схемы API, общие для apps/api и apps/mobile.
 * См. docs/ARCHITECTURE.md §7–8. Те же данные воркер описывает pydantic-моделями
 * (services/omr-worker/src/omr_worker/models.py) — при изменении правь оба места.
 */
import { z } from 'zod';

// --- Задача распознавания ---

export const OmrSourceKind = z.enum(['pdf', 'images']).meta({
  description: 'pdf — один PDF; images — 1–10 фото одной композиции по порядку страниц',
});
export type OmrSourceKind = z.infer<typeof OmrSourceKind>;

export const OmrJobStatus = z.enum(['queued', 'processing', 'done', 'failed', 'cancelled']).meta({
  description: 'queued → processing → done | failed | cancelled',
});
export type OmrJobStatus = z.infer<typeof OmrJobStatus>;

export const OMR_TERMINAL_STATUSES: readonly OmrJobStatus[] = ['done', 'failed', 'cancelled'];

/** Размер, который пользователь выбрал при загрузке; auto — определить по нотам. */
export const TimeSignatureChoice = z.enum(['auto', '2/4', '3/4', '4/4', '6/8', '12/8']);
export type TimeSignatureChoice = z.infer<typeof TimeSignatureChoice>;

/** Параметры распознавания: multipart-поля `POST /v1/omr/jobs` рядом с файлами. */
export const OmrJobOptions = z
  .object({
    /**
     * Не auto — размер ставится на всю пьесу вместо найденного движком, такты проверяются по
     * нему, смены размера посреди пьесы не ищутся. В отчёте timeSignatureSource = user.
     */
    timeSignature: TimeSignatureChoice.default('auto'),
  })
  .meta({ id: 'OmrJobOptions' });
export type OmrJobOptions = z.infer<typeof OmrJobOptions>;

export const OmrStage = z.enum(['preprocessing', 'recognizing', 'merging', 'validating']);
export type OmrStage = z.infer<typeof OmrStage>;

export const OmrProgress = z.object({
  stage: OmrStage,
  /** Страница, которая сейчас распознаётся (с 1). */
  page: z.number().int().positive().nullable(),
  pageCount: z.number().int().nonnegative(),
  percent: z.number().int().min(0).max(100),
  /** Оценка оставшегося времени; null — неизвестно. */
  etaSeconds: z.number().int().nonnegative().nullable(),
});
export type OmrProgress = z.infer<typeof OmrProgress>;

export const OmrPage = z.object({
  index: z.number().int().positive(),
  status: z.enum(['pending', 'processing', 'done', 'failed']),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  measureCount: z.number().int().nonnegative().nullable(),
  seconds: z.number().nullable(),
  error: z.string().nullable(),
});
export type OmrPage = z.infer<typeof OmrPage>;

export const MeasureIssueReason = z.enum([
  'missing_on_staff',
  'empty',
  'no_time_signature',
  'overflow',
  'duration_mismatch',
]);
export type MeasureIssueReason = z.infer<typeof MeasureIssueReason>;

export const SuspiciousMeasure = z.object({
  /** Индекс такта в партитуре, с 0. */
  index: z.number().int().nonnegative(),
  /** Номер такта в MusicXML. */
  number: z.string(),
  page: z.number().int().positive(),
  reasons: z.array(MeasureIssueReason),
  /** missing_on_staff: нотоносец без такта, с 1 (2 — обычно левая рука). */
  staff: z.number().int().positive().nullable().default(null),
  /**
   * В четвертях. overflow — где кончается последнее событие; duration_mismatch — длина неверного
   * голоса. «В такте 11 восьмых вместо 12» в 12/8: length 5.5, expectedLength 6.
   */
  length: z.number().nonnegative().nullable().default(null),
  /** Длина такта по размеру, в четвертях. */
  expectedLength: z.number().positive().nullable().default(null),
});
export type SuspiciousMeasure = z.infer<typeof SuspiciousMeasure>;

/** Смена размера посреди пьесы: с такта index действует timeSignature. */
export const TimeSignatureChange = z.object({
  index: z.number().int().nonnegative(),
  number: z.string(),
  timeSignature: z.string(),
});
export type TimeSignatureChange = z.infer<typeof TimeSignatureChange>;

/**
 * Откуда размер: engine — знак размера нашёл движок, inferred — вычислен по длинам тактов
 * (предположение), user — задан при загрузке (OmrJobOptions.timeSignature).
 */
export const TimeSignatureSource = z.enum(['engine', 'inferred', 'user']);
export type TimeSignatureSource = z.infer<typeof TimeSignatureSource>;

/** Отчёт воркера по распознанной партитуре (report.json без списка страниц). */
export const OmrReport = z.object({
  measureCount: z.number().int().nonnegative(),
  okMeasureCount: z.number().int().nonnegative(),
  /** Доля тактов без замечаний, 0–1. */
  okRatio: z.number().min(0).max(1),
  /** Порог: при okRatio ниже него задача завершается с low_quality. */
  minOkRatio: z.number().min(0).max(1),
  quality: z.enum(['ok', 'low']),
  staffCount: z.number().int().nonnegative(),
  timeSignature: z.string().nullable(),
  timeSignatureSource: TimeSignatureSource.nullable().default(null),
  /** Смены размера после первого такта; возврат к исходному сменой не считается. */
  timeSignatureChanges: z.array(TimeSignatureChange).default([]),
  /** Знаки при ключе: > 0 — диезы, < 0 — бемоли. */
  keyFifths: z.number().int().nullable(),
  title: z.string().nullable().default(null),
  composer: z.string().nullable().default(null),
  /** Темп словами, как напечатан: Allegro, Moderately. */
  tempoText: z.string().nullable().default(null),
  /** Темп числом; значок ноты не читается, долей считается четверть. */
  tempoBpm: z.number().int().positive().nullable().default(null),
  /** Номера тактов, исправленных повторным распознаванием отдельной строки. */
  rerecognizedMeasures: z.array(z.string()).default([]),
  suspiciousMeasures: z.array(SuspiciousMeasure),
  engine: z.object({ name: z.string(), version: z.string().nullable() }),
});
export type OmrReport = z.infer<typeof OmrReport>;

export const OmrErrorCode = z
  .enum([
    'low_quality',
    'unreadable_file',
    'too_many_pages',
    'no_music_found',
    'engine_failed',
    'timeout',
    'interrupted',
  ])
  .meta({
    description:
      'low_quality — нормальных тактов меньше порога (результат всё равно можно скачать); ' +
      'unreadable_file — файл не открылся; too_many_pages — PDF длиннее 20 страниц; ' +
      'no_music_found — нот не найдено; engine_failed — сбой движка; timeout — таймаут; ' +
      'interrupted — воркер перезапустился во время задачи',
  });
export type OmrErrorCode = z.infer<typeof OmrErrorCode>;

export const OmrSourceFile = z.object({
  name: z.string(),
  size: z.number().int().nonnegative(),
  contentType: z.string(),
});
export type OmrSourceFile = z.infer<typeof OmrSourceFile>;

/** Как исходный файл хранится в базе: плюс путь внутри папки задачи. */
export const StoredSourceFile = OmrSourceFile.extend({ path: z.string() });
export type StoredSourceFile = z.infer<typeof StoredSourceFile>;

export const OmrJob = z
  .object({
    id: z.uuid(),
    status: OmrJobStatus,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    startedAt: z.iso.datetime().nullable(),
    finishedAt: z.iso.datetime().nullable(),
    /** Растёт при каждом изменении задачи. */
    revision: z.number().int().nonnegative(),
    source: z.object({
      kind: OmrSourceKind,
      files: z.array(OmrSourceFile),
    }),
    options: OmrJobOptions,
    /** Оттенок сферы-обложки, 0–359; у пьесы из этой задачи тот же. */
    hue: z.number().int().min(0).max(359),
    /** Карточка убрана с экрана библиотеки (пьеса добавлена или ошибка просмотрена). */
    dismissedAt: z.iso.datetime().nullable(),
    progress: OmrProgress.nullable(),
    pages: z.array(OmrPage),
    /** Есть при done, а также при failed с кодом low_quality. */
    result: OmrReport.extend({
      musicXmlUrl: z.string(),
      reportUrl: z.string(),
    }).nullable(),
    error: z.object({ code: OmrErrorCode, message: z.string() }).nullable(),
    cancelRequested: z.boolean(),
  })
  .meta({ id: 'OmrJob' });
export type OmrJob = z.infer<typeof OmrJob>;

export const OmrJobList = z.object({ items: z.array(OmrJob) }).meta({ id: 'OmrJobList' });
export type OmrJobList = z.infer<typeof OmrJobList>;

/** Типы событий SSE `GET /v1/omr/jobs/:id/events`; в data — OmrJob целиком. */
export const OmrJobEventType = z.enum(['progress', 'done', 'failed', 'cancelled']);
export type OmrJobEventType = z.infer<typeof OmrJobEventType>;

// --- Ошибки запроса ---

export const ApiErrorCode = z.enum([
  'no_files',
  'unsupported_file_type',
  'mixed_sources',
  'too_many_files',
  'file_too_large',
  'not_found',
  'result_not_ready',
  'already_finished',
  'bad_request',
  'unauthorized',
  'invalid_option',
  'invalid_request',
  'not_finished',
  'login_required',
  'invalid_code',
  'code_expired',
  'too_many_requests',
  'mail_failed',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

export const ApiError = z
  .object({ code: ApiErrorCode, message: z.string() })
  .meta({ id: 'ApiError' });
export type ApiError = z.infer<typeof ApiError>;

export const OMR_LIMITS = {
  maxImages: 10,
  maxFileBytes: 25 * 1024 * 1024,
  maxPdfPages: 20,
} as const;

// --- Разучивание: попытки и прогресс ---
// Те же типы — в practice-engine (attempt.ts, progress.ts): статусы считает он, и на клиенте, и
// на сервере. При изменении правь оба места.

export const Hands = z.enum(['R', 'L', 'RL']).meta({ description: 'R — правая рука, L — левая, RL — обе' });
export type Hands = z.infer<typeof Hands>;

/** Такт в попытке. */
export const MeasureResult = z.object({
  /** Индекс такта, с 0. */
  index: z.number().int().nonnegative(),
  /** Все ноты такта взяты в этой попытке. */
  complete: z.boolean(),
  /** Неверные нажатия, пока курсор стоял в такте. */
  errors: z.number().int().nonnegative(),
});
export type MeasureResult = z.infer<typeof MeasureResult>;

/** Попытка разучивания (ARCHITECTURE §5.3): от «Играть»/«Заново» до конца пьесы, «Назад» или «Заново». */
export const Attempt = z
  .object({
    /** UUIDv7 с устройства: повтор отправки той же попытки — не дубль. */
    id: z.uuid(),
    pieceId: z.uuid(),
    mode: z.literal('wait'),
    hands: Hands,
    /** Был переход к такту: попытка «без зачёта», статусы не двигает. */
    free: z.boolean(),
    startMeasure: z.number().int().nonnegative(),
    endMeasure: z.number().int().nonnegative(),
    /** Дошли до последнего такта пьесы. */
    reachedEnd: z.boolean(),
    /** Первая попытка этой пьесы за локальный день — решает клиент; сервер доверяет флагу. */
    dayFirst: z.boolean(),
    /** Такты, где что-то сыграно, по возрастанию индекса. */
    measures: z.array(MeasureResult).max(5000),
    errors: z.number().int().nonnegative(),
    missed: z.number().int().nonnegative(),
    noteAccuracy: z.number().min(0).max(1),
    durationMs: z.number().int().nonnegative(),
    /** YYYY-MM-DD по часам устройства. */
    localDate: z.iso.date(),
    /** Время устройства в UTC (`toISOString()`): по нему упорядочен журнал. */
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Attempt' });
export type Attempt = z.infer<typeof Attempt>;

export const ATTEMPTS_BATCH_MAX = 50;

/** Тело `POST /v1/attempts`: очередь неотправленных попыток с устройства. */
export const SaveAttempts = z
  .object({ attempts: z.array(Attempt).min(1).max(ATTEMPTS_BATCH_MAX) })
  .meta({ id: 'SaveAttempts' });
export type SaveAttempts = z.infer<typeof SaveAttempts>;

/** Ответ `POST /v1/attempts`: оба списка можно убрать из очереди. */
export const SavedAttempts = z
  .object({
    /** Сохранены сейчас или были сохранены раньше. */
    saved: z.array(z.uuid()),
    /**
     * Не сохранятся никогда: piece_not_found — пьесы нет или она чужая; duplicate_id — такой id уже
     * занят попыткой другого пользователя.
     */
    rejected: z.array(z.object({ id: z.uuid(), code: z.enum(['piece_not_found', 'duplicate_id']) })),
  })
  .meta({ id: 'SavedAttempts' });
export type SavedAttempts = z.infer<typeof SavedAttempts>;

export const MeasureStatus = z.enum(['not_started', 'learning', 'known']).meta({
  description:
    'not_started — не сыгран целиком; learning — разучивается; known — «знаю ноты»: последние 3 раза чистые, и не за один день',
});
export type MeasureStatus = z.infer<typeof MeasureStatus>;

export const PieceStatus = z.enum(['not_started', 'learning', 'known']).meta({
  description: 'not_started — нет засчитанных попыток; learning — «Разучиваю»; known — «Знаю ноты» (пройден прогон)',
});
export type PieceStatus = z.infer<typeof PieceStatus>;

export const MeasureProgress = z.object({
  index: z.number().int().nonnegative(),
  status: MeasureStatus,
  /** Сколько последних раз подряд такт сыгран чисто, 0–3: «2 из 3». */
  cleanInRow: z.number().int().nonnegative(),
  /** На сколько разных дней пришлись эти чистые разы, 0–2: «знаю ноты» — от двух (решение 2026-12-13). */
  cleanDays: z.number().int().nonnegative(),
  /** Локальная дата последнего чистого раза из серии; null — серии нет. */
  lastCleanDay: z.iso.date().nullable(),
});
export type MeasureProgress = z.infer<typeof MeasureProgress>;

/** Проверочный прогон. */
export const CheckResult = z.object({
  /** createdAt попытки. */
  at: z.iso.datetime(),
  errors: z.number().int().nonnegative(),
  /** Сколько ошибок можно: max(2, ⌈тактов / 16⌉). */
  limit: z.number().int().nonnegative(),
  passed: z.boolean(),
  /** Такты с ошибками. */
  badMeasures: z.array(z.number().int().nonnegative()),
});
export type CheckResult = z.infer<typeof CheckResult>;

export const PieceProgress = z
  .object({
    status: PieceStatus,
    /** «52» из «52 из 73». */
    knownMeasures: z.number().int().nonnegative(),
    /** «73» из «52 из 73». */
    scoredMeasures: z.number().int().nonnegative(),
    /** Все такты «знаю ноты», а пьеса ещё нет: «Нужна проверка». */
    allKnown: z.boolean(),
    /** Последняя попытка любого вида: «сегодня уже играли». */
    lastPlayedAt: z.iso.datetime().nullable(),
    /** Последняя засчитанная попытка. */
    lastCountedAt: z.iso.datetime().nullable(),
    /** Последний проверочный прогон. */
    lastCheck: CheckResult.nullable(),
    /** Локальная дата прогона, после которого пьеса — «Знаю ноты». */
    knownSince: z.iso.date().nullable(),
  })
  .meta({ id: 'PieceProgress' });
export type PieceProgress = z.infer<typeof PieceProgress>;

/** Ответ `GET /v1/pieces/:id/progress`: статусы всех тактов — карта тактов и лента. */
export const PieceProgressDetails = z
  .object({ piece: PieceProgress, measures: z.array(MeasureProgress) })
  .meta({ id: 'PieceProgressDetails' });
export type PieceProgressDetails = z.infer<typeof PieceProgressDetails>;

// --- Библиотека ---

/** Сюжет обложки «Мягкого звука» (холст, «Обложки — палитра»): Сфера, Утро, Тишина, Горизонт, Закат, Мягче. */
export const CoverKind = z.enum(['still', 'morning', 'quiet', 'horizon', 'falling', 'softer']);
export type CoverKind = z.infer<typeof CoverKind>;

/** Цвет обложки — один из 10 оттенков палитры. */
export const CoverTint = z.enum([
  'cobalt',
  'deep',
  'sky',
  'periwinkle',
  'lavender',
  'rose',
  'terracotta',
  'gold',
  'pine',
  'sage',
]);
export type CoverTint = z.infer<typeof CoverTint>;

export const PieceCover = z
  .object({ kind: CoverKind, tint: CoverTint })
  .meta({ id: 'PieceCover', description: 'Обложка произведения: сюжет и цвет' });
export type PieceCover = z.infer<typeof PieceCover>;

/**
 * Обложка по умолчанию из случайного оттенка `hue` (0–359), заданного при загрузке: сюжет — по
 * шестидесяткам (как было до выбора обложки), цвет — `hue % 10`. Все 60 пар равновероятны.
 */
export function coverFromHue(hue: number): PieceCover {
  const h = ((Math.round(hue) % 360) + 360) % 360;
  return {
    kind: CoverKind.options[Math.floor(h / 60) % CoverKind.options.length]!,
    tint: CoverTint.options[h % CoverTint.options.length]!,
  };
}

export const PieceSourceKind = z.enum(['musicxml', 'mxl', 'omr']).meta({
  description: 'musicxml/mxl — файл загружен как есть; omr — распознан из PDF или фото',
});
export type PieceSourceKind = z.infer<typeof PieceSourceKind>;

/**
 * Пьеса в библиотеке (ARCHITECTURE §5.2). Источник правды — сервер; приложение держит кэш и
 * подтягивает изменения через `GET /v1/pieces?updatedSince=…`.
 */
export const Piece = z
  .object({
    id: z.uuid(),
    title: z.string(),
    composer: z.string().nullable(),
    sourceKind: PieceSourceKind,
    /** Задача распознавания, из которой создана пьеса. */
    omrJobId: z.uuid().nullable(),
    measureCount: z.number().int().nonnegative(),
    /** Индексы тактов (с 0), которые не оцениваются при игре: подозрительные после OMR. */
    unscoredMeasures: z.array(z.number().int().nonnegative()),
    /** Ошибки распознавания по тактам — список на странице произведения. */
    suspiciousMeasures: z.array(SuspiciousMeasure),
    timeSignature: z.string().nullable(),
    timeSignatureSource: TimeSignatureSource.nullable(),
    timeSignatureChanges: z.array(TimeSignatureChange),
    /** Оттенок сферы-обложки, 0–359: постоянный, тот же, что у задачи распознавания. */
    hue: z.number().int().min(0).max(359),
    /** Обложка: при создании — `coverFromHue(hue)`, дальше пользователь может выбрать свою. */
    cover: PieceCover,
    keyFifths: z.number().int().nullable(),
    tempoText: z.string().nullable(),
    tempoBpm: z.number().int().positive().nullable(),
    /** MusicXML партитуры. */
    scoreUrl: z.string(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    /** Не null — пьеса удалена; такие приходят только в списке с updatedSince. */
    deletedAt: z.iso.datetime().nullable(),
    /** Первое открытие; null — у карточки тег «Новое». */
    openedAt: z.iso.datetime().nullable(),
    /** Последняя попытка любого вида (createdAt попытки). */
    lastPracticedAt: z.iso.datetime().nullable(),
    /** Разучивание: статус, «N из M», последний прогон. */
    progress: PieceProgress,
  })
  .meta({ id: 'Piece' });
export type Piece = z.infer<typeof Piece>;

export const PieceList = z
  .object({
    /** По возрастанию updatedAt. */
    items: z.array(Piece),
    /** Передайте в cursor, чтобы получить следующую страницу; null — это последняя. */
    nextCursor: z.string().nullable(),
    /** Время сервера на момент запроса: следующий updatedSince для синхронизации кэша. */
    serverTime: z.iso.datetime(),
  })
  .meta({ id: 'PieceList' });
export type PieceList = z.infer<typeof PieceList>;

const PieceTitle = z.string().trim().min(1).max(200);
/** Пустая строка — автора нет. */
const PieceComposer = z.string().trim().max(200).nullable();

/** Тело `POST /v1/pieces/from-omr`: «Добавить в библиотеку» на экране результата. */
export const CreatePieceFromOmr = z
  .object({
    jobId: z.uuid(),
    /** По умолчанию — название, распознанное с первой страницы, или «Без названия». */
    title: PieceTitle.optional(),
    /** По умолчанию — распознанный автор. */
    composer: PieceComposer.optional(),
  })
  .meta({ id: 'CreatePieceFromOmr' });
export type CreatePieceFromOmr = z.infer<typeof CreatePieceFromOmr>;

/** Тело `PATCH /v1/pieces/:id`: меняются только переданные поля. */
export const UpdatePiece = z
  .object({
    title: PieceTitle.optional(),
    composer: PieceComposer.optional(),
    cover: PieceCover.optional(),
  })
  .refine((v) => v.title !== undefined || v.composer !== undefined || v.cover !== undefined, {
    message: 'Передайте title, composer или cover',
  })
  .meta({ id: 'UpdatePiece' });
export type UpdatePiece = z.infer<typeof UpdatePiece>;

// --- Устройство ---

/**
 * Ответ `POST /v1/devices`: анонимное устройство. Токен показывается один раз; дальше он идёт
 * в каждом запросе как `Authorization: Bearer <token>`. Задачи распознавания принадлежат
 * устройству, пьесы — пользователю, который вошёл на устройстве по почте.
 */
export const DeviceRegistration = z
  .object({
    deviceId: z.uuid(),
    token: z.string(),
  })
  .meta({ id: 'DeviceRegistration' });
export type DeviceRegistration = z.infer<typeof DeviceRegistration>;

// --- Вход по почте ---

/** Почта: без пробелов по краям, в нижнем регистре — так она и хранится. */
export const Email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Проверьте адрес почты' }).max(254));

/**
 * Тело `POST /v1/auth/login`: вход по одной почте, без кода (решение 2026-12-11, пока приложением
 * пользуются только свои). Код из письма (`/auth/code`, `/auth/verify`) вернётся позже.
 */
export const LoginByEmail = z.object({ email: Email }).meta({ id: 'LoginByEmail' });
export type LoginByEmail = z.infer<typeof LoginByEmail>;

/** Тело `POST /v1/auth/code`: прислать одноразовый код на почту. */
export const RequestLoginCode = z.object({ email: Email }).meta({ id: 'RequestLoginCode' });
export type RequestLoginCode = z.infer<typeof RequestLoginCode>;

/** Ответ `POST /v1/auth/code`: код отправлен. */
export const LoginCodeSent = z
  .object({
    /** Сколько секунд код действует. */
    expiresInSeconds: z.number().int().positive(),
    /** Через сколько секунд можно запросить код ещё раз. */
    resendAfterSeconds: z.number().int().nonnegative(),
  })
  .meta({ id: 'LoginCodeSent' });
export type LoginCodeSent = z.infer<typeof LoginCodeSent>;

export const LOGIN_CODE_LENGTH = 6;

/** Тело `POST /v1/auth/verify`: код из письма. */
export const VerifyLoginCode = z
  .object({
    email: Email,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, { message: 'Код — 6 цифр из письма' }),
  })
  .meta({ id: 'VerifyLoginCode' });
export type VerifyLoginCode = z.infer<typeof VerifyLoginCode>;

export const AuthUser = z
  .object({
    id: z.uuid(),
    email: z.string(),
  })
  .meta({ id: 'AuthUser' });
export type AuthUser = z.infer<typeof AuthUser>;

/**
 * Ответ `GET /v1/auth/session` и `POST /v1/auth/verify`: кто вошёл на этом устройстве.
 * user = null — вход не выполнен, библиотека недоступна (403 login_required).
 */
export const Session = z.object({ user: AuthUser.nullable() }).meta({ id: 'Session' });
export type Session = z.infer<typeof Session>;

// --- Health ---

export const HealthResponse = z.object({
  status: z.literal('ok'),
  version: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
