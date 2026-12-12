import { Inject, Injectable } from '@nestjs/common';
import type { Attempt, PieceProgress, PieceProgressDetails, SavedAttempts } from '@piano/contracts';
import {
  measureStatuses,
  pieceProgress,
  scoredMeasureIndices,
  WAIT_MASTERY,
  type Attempt as EngineAttempt,
} from '@piano/practice-engine';
import { PieceRepository, type PieceRecord } from '../pieces/piece-repository.js';
import { AttemptRepository } from './attempt-repository.js';

/** Попытка из контракта и попытка движка — один и тот же тип; проверка на этапе сборки. */
const asEngine = (attempts: Attempt[]): EngineAttempt[] => attempts;

/**
 * Попытки разучивания и прогресс по ним (ARCHITECTURE §5.3). Статусы не хранятся и не считаются
 * здесь: их считает practice-engine из журнала — так же, как на телефоне.
 */
@Injectable()
export class AttemptsService {
  constructor(
    // Токены указаны явно: Vitest не генерирует метаданные типов для DI.
    @Inject(AttemptRepository) private readonly attempts: AttemptRepository,
    @Inject(PieceRepository) private readonly pieces: PieceRepository,
  ) {}

  /**
   * Сохранить пачку из очереди устройства. Повтор безопасен: уже сохранённые id попадают в saved.
   * Попытки удалённой пьесы пользователя сохраняются (журнал её переживает), чужой или
   * несуществующей — в rejected, чтобы устройство не слало их вечно.
   */
  save(userId: string, attempts: readonly Attempt[]): SavedAttempts {
    const owned = new Map<string, boolean>();
    for (const id of new Set(attempts.map((a) => a.pieceId))) {
      owned.set(id, this.pieces.get(id)?.userId === userId);
    }
    const accepted = attempts.filter((a) => owned.get(a.pieceId));
    const receivedAt = new Date().toISOString();
    const saved = accepted.length ? this.attempts.insertMany(userId, accepted, receivedAt) : new Set<string>();

    // Пьесе, у которой появились попытки, — «играли» и новый updatedAt для синхронизации.
    const practiced = new Map<string, string>();
    for (const a of accepted) {
      if (!saved.has(a.id)) continue;
      const prev = practiced.get(a.pieceId);
      if (!prev || a.createdAt > prev) practiced.set(a.pieceId, a.createdAt);
    }
    for (const [pieceId, at] of practiced) this.pieces.markPracticed(pieceId, at, receivedAt);

    return {
      saved: attempts.filter((a) => saved.has(a.id)).map((a) => a.id),
      rejected: attempts
        .filter((a) => !saved.has(a.id))
        .map((a) => ({ id: a.id, code: owned.get(a.pieceId) ? 'duplicate_id' : 'piece_not_found' })),
    };
  }

  /** Сводка по каждой пьесе списка: один запрос к журналу на всю страницу. */
  progressFor(userId: string, records: readonly PieceRecord[]): Map<string, PieceProgress> {
    const byPiece = this.attempts.listByPieces(
      userId,
      records.map((r) => r.id),
    );
    return new Map(
      records.map((r) => [r.id, pieceProgress(asEngine(byPiece.get(r.id) ?? []), scored(r), WAIT_MASTERY)]),
    );
  }

  /** Статусы всех тактов пьесы и сводка. */
  details(userId: string, record: PieceRecord): PieceProgressDetails {
    const log = asEngine(this.attempts.listByPieces(userId, [record.id]).get(record.id) ?? []);
    return {
      piece: pieceProgress(log, scored(record), WAIT_MASTERY),
      measures: measureStatuses(log, scored(record), WAIT_MASTERY),
    };
  }
}

/**
 * Оцениваются все такты пьесы: «Учить» пока не пропускает unscoredMeasures (docs/LEARN_PLAN.md,
 * «Не входит»). Когда начнёт — передать record.unscoredMeasures сюда и в клиент.
 */
const scored = (record: PieceRecord) => scoredMeasureIndices(record.measureCount);
