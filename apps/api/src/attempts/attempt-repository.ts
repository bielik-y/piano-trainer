import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { Hands, MeasureResult, type Attempt } from '@piano/contracts';

/**
 * Журнал попыток, append-only. Локально — app.sqlite, на сервере — Postgres.
 * Класс — и интерфейс, и токен DI.
 */
export abstract class AttemptRepository {
  /**
   * Сохраняет попытки пользователя; id, которые уже есть, не трогает. Возвращает id из `attempts`,
   * которые теперь лежат у этого пользователя (новые и сохранённые раньше).
   */
  abstract insertMany(userId: string, attempts: readonly Attempt[], receivedAt: string): Set<string>;
  /** Попытки пользователя по пьесам, в порядке createdAt, id. Пьеса без попыток — пустой список. */
  abstract listByPieces(userId: string, pieceIds: readonly string[]): Map<string, Attempt[]>;
}

const Row = z.object({
  id: z.string(),
  piece_id: z.string(),
  mode: z.literal('wait'),
  hands: Hands,
  free: z.number(),
  start_measure: z.number(),
  end_measure: z.number(),
  reached_end: z.number(),
  day_first: z.number(),
  measures: z.string(),
  errors: z.number(),
  missed: z.number(),
  note_accuracy: z.number(),
  duration_ms: z.number(),
  local_date: z.string(),
  created_at: z.string(),
});

function toAttempt(raw: unknown): Attempt {
  const row = Row.parse(raw);
  return {
    id: row.id,
    pieceId: row.piece_id,
    mode: row.mode,
    hands: row.hands,
    free: row.free === 1,
    startMeasure: row.start_measure,
    endMeasure: row.end_measure,
    reachedEnd: row.reached_end === 1,
    dayFirst: row.day_first === 1,
    measures: z.array(MeasureResult).parse(JSON.parse(row.measures)),
    errors: row.errors,
    missed: row.missed,
    noteAccuracy: row.note_accuracy,
    durationMs: row.duration_ms,
    localDate: row.local_date,
    createdAt: row.created_at,
  };
}

/** SQLite ограничивает число параметров запроса: длинные списки id режем на части. */
const CHUNK = 500;
const chunks = <T>(list: readonly T[]) =>
  Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));
const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ');

export class SqliteAttemptRepository extends AttemptRepository {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    super();
    this.db = db;
  }

  insertMany(userId: string, attempts: readonly Attempt[], receivedAt: string): Set<string> {
    const insert = this.db.prepare(
      `INSERT INTO attempts (id, user_id, piece_id, mode, hands, free, start_measure, end_measure,
         reached_end, day_first, measures, errors, missed, note_accuracy, duration_ms, local_date,
         created_at, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO NOTHING`,
    );
    this.db.exec('BEGIN');
    try {
      for (const a of attempts) {
        insert.run(
          a.id,
          userId,
          a.pieceId,
          a.mode,
          a.hands,
          a.free ? 1 : 0,
          a.startMeasure,
          a.endMeasure,
          a.reachedEnd ? 1 : 0,
          a.dayFirst ? 1 : 0,
          JSON.stringify(a.measures),
          a.errors,
          a.missed,
          a.noteAccuracy,
          a.durationMs,
          a.localDate,
          a.createdAt,
          receivedAt,
        );
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    const saved = new Set<string>();
    for (const part of chunks(attempts.map((a) => a.id))) {
      const rows = this.db
        .prepare(`SELECT id FROM attempts WHERE user_id = ? AND id IN (${marks(part.length)})`)
        .all(userId, ...part) as { id: string }[];
      for (const row of rows) saved.add(row.id);
    }
    return saved;
  }

  listByPieces(userId: string, pieceIds: readonly string[]): Map<string, Attempt[]> {
    const result = new Map<string, Attempt[]>(pieceIds.map((id) => [id, []]));
    for (const part of chunks([...new Set(pieceIds)])) {
      const rows = this.db
        .prepare(
          `SELECT * FROM attempts WHERE user_id = ? AND piece_id IN (${marks(part.length)})
           ORDER BY created_at, id`,
        )
        .all(userId, ...part);
      for (const raw of rows) {
        const attempt = toAttempt(raw);
        result.get(attempt.pieceId)!.push(attempt);
      }
    }
    return result;
  }
}
