import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  Piece,
  type CreatePieceFromOmr,
  type PieceList,
  type PieceProgress,
  type PieceProgressDetails,
  type UpdatePiece,
} from '@piano/contracts';
import { AttemptsService } from '../attempts/attempts.service.js';
import { ApiException, notFound } from '../common/api-exception.js';
import { uuidv7 } from '../common/uuid.js';
import type { RequestUser } from '../devices/device.guard.js';
import { OmrService } from '../omr/omr.service.js';
import { FileStorage, PIECE_FILES } from '../storage/file-storage.js';
import { PieceRepository, type PieceQuery, type PieceRecord } from './piece-repository.js';

const SCORE_PATH = 'score.musicxml';
const UNTITLED = 'Без названия';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ListParams {
  q?: string;
  updatedSince?: string;
  cursor?: string;
  limit: number;
}

@Injectable()
export class PiecesService {
  private readonly log = new Logger(PiecesService.name);

  constructor(
    // Токены указаны явно: Vitest не генерирует метаданные типов для DI.
    @Inject(PieceRepository) private readonly pieces: PieceRepository,
    @Inject(PIECE_FILES) private readonly files: FileStorage,
    @Inject(OmrService) private readonly omr: OmrService,
    @Inject(AttemptsService) private readonly attempts: AttemptsService,
  ) {}

  /**
   * «Добавить в библиотеку» из результата распознавания. MusicXML копируется к пьесе: задачи
   * удаляются через OMR_RETENTION_DAYS, а пьеса остаётся. Повторный вызов для той же задачи
   * возвращает уже созданную пьесу (удалённую — восстанавливает), created = false.
   */
  async createFromOmr(
    { userId, deviceId }: RequestUser,
    body: CreatePieceFromOmr,
  ): Promise<{ piece: Piece; created: boolean }> {
    const existing = this.existingForJob(userId, body.jobId);
    if (existing) return { piece: existing, created: false };

    const { report, hue, musicXml } = await this.omr.result(deviceId, body.jobId);
    const id = uuidv7();
    await this.files.write(id, SCORE_PATH, musicXml);
    const record = this.pieces.insert({
      id,
      deviceId,
      userId,
      title: body.title ?? (report.title?.trim() || UNTITLED),
      composer:
        body.composer === undefined ? report.composer?.trim() || null : body.composer || null,
      sourceKind: 'omr',
      omrJobId: body.jobId,
      scorePath: SCORE_PATH,
      measureCount: report.measureCount,
      unscoredMeasures: report.suspiciousMeasures.map((m) => m.index),
      suspiciousMeasures: report.suspiciousMeasures,
      timeSignature: report.timeSignature,
      timeSignatureSource: report.timeSignatureSource,
      timeSignatureChanges: report.timeSignatureChanges,
      hue,
      keyFifths: report.keyFifths,
      tempoText: report.tempoText,
      tempoBpm: report.tempoBpm,
      createdAt: new Date().toISOString(),
    });
    if (!record) {
      // Параллельный запрос успел создать пьесу из этой задачи первым.
      await this.files.remove(id);
      const winner = this.existingForJob(userId, body.jobId);
      if (!winner) throw new Error(`пьеса из задачи ${body.jobId} пропала`);
      return { piece: winner, created: false };
    }
    // Карточка «Оцифровка» на экране библиотеки сменяется пьесой.
    this.omr.dismiss(deviceId, body.jobId);
    this.log.log(`${id}: добавлена из задачи ${body.jobId}`);
    return { piece: this.withProgress(record), created: true };
  }

  get(userId: string, id: string): Piece {
    return this.withProgress(this.live(userId, id));
  }

  /** Статусы всех тактов: карта тактов, лента, «2 из 3». */
  progress(userId: string, id: string): PieceProgressDetails {
    return this.attempts.details(userId, this.live(userId, id));
  }

  list(userId: string, params: ListParams): PieceList {
    const serverTime = new Date().toISOString();
    const query: PieceQuery = {
      userId,
      q: params.q?.trim() || undefined,
      updatedSince: params.updatedSince,
      after: params.cursor === undefined ? undefined : decodeCursor(params.cursor),
      limit: params.limit + 1,
    };
    const records = this.pieces.list(query);
    const page = records.slice(0, params.limit);
    const last = page.at(-1);
    const progress = this.attempts.progressFor(userId, page);
    return {
      items: page.map((r) => toPiece(r, progress.get(r.id)!)),
      nextCursor: records.length > params.limit && last ? encodeCursor(last) : null,
      serverTime,
    };
  }

  update(userId: string, id: string, body: UpdatePiece): Piece {
    this.live(userId, id);
    const record = this.pieces.update(
      id,
      {
        title: body.title,
        composer: body.composer === undefined ? undefined : body.composer || null,
        cover: body.cover,
      },
      new Date().toISOString(),
    );
    return this.withProgress(record!);
  }

  /** Пьесу открыли: снимается тег «Новое». Повторный вызов время не меняет. */
  markOpened(userId: string, id: string): Piece {
    const record = this.live(userId, id);
    if (record.openedAt) return this.withProgress(record);
    const at = new Date().toISOString();
    return this.withProgress(this.pieces.update(id, { openedAt: at }, at)!);
  }

  /** Мягкое удаление; повторное — без ошибки. Файл партитуры остаётся. */
  remove(userId: string, id: string): void {
    const record = this.owned(userId, id);
    if (record.deletedAt) return;
    this.pieces.update(id, { deletedAt: new Date().toISOString() }, new Date().toISOString());
  }

  async score(userId: string, id: string) {
    const record = this.live(userId, id);
    const data = await this.files.read(id, record.scorePath);
    if (!data) throw notFound('Файл партитуры не найден');
    return {
      ...data,
      // Партитура пьесы пока не меняется после создания, поэтому id и размера достаточно.
      etag: `"${id}-${data.size}"`,
      contentType: 'application/vnd.recordare.musicxml+xml',
      fileName: `${id}.musicxml`,
    };
  }

  private existingForJob(userId: string, jobId: string): Piece | null {
    const existing = this.pieces.findByOmrJob(jobId);
    if (!existing || existing.userId !== userId) return null;
    if (!existing.deletedAt) return this.withProgress(existing);
    const at = new Date().toISOString();
    return this.withProgress(this.pieces.update(existing.id, { deletedAt: null }, at)!);
  }

  /** Пьеса с прогрессом по журналу попыток. */
  private withProgress(record: PieceRecord): Piece {
    return toPiece(record, this.attempts.progressFor(record.userId ?? '', [record]).get(record.id)!);
  }

  /** Пьеса пользователя, в том числе удалённая. Чужая неотличима от несуществующей: 404. */
  private owned(userId: string, id: string): PieceRecord {
    const record = UUID.test(id) ? this.pieces.get(id) : null;
    if (!record || record.userId !== userId) throw notFound('Пьеса не найдена');
    return record;
  }

  /** Неудалённая пьеса пользователя. */
  private live(userId: string, id: string): PieceRecord {
    const record = this.owned(userId, id);
    if (record.deletedAt) throw notFound('Пьеса удалена');
    return record;
  }
}

function toPiece(record: PieceRecord, progress: PieceProgress): Piece {
  return Piece.parse({
    id: record.id,
    title: record.title,
    composer: record.composer,
    sourceKind: record.sourceKind,
    omrJobId: record.omrJobId,
    measureCount: record.measureCount,
    unscoredMeasures: record.unscoredMeasures,
    suspiciousMeasures: record.suspiciousMeasures,
    timeSignature: record.timeSignature,
    timeSignatureSource: record.timeSignatureSource,
    timeSignatureChanges: record.timeSignatureChanges,
    hue: record.hue,
    cover: record.cover,
    keyFifths: record.keyFifths,
    tempoText: record.tempoText,
    tempoBpm: record.tempoBpm,
    scoreUrl: `/v1/pieces/${record.id}/score.musicxml`,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    deletedAt: record.deletedAt,
    openedAt: record.openedAt,
    lastPracticedAt: record.lastPracticedAt,
    progress,
  });
}

function encodeCursor(record: PieceRecord): string {
  return Buffer.from(JSON.stringify([record.updatedAt, record.id])).toString('base64url');
}

function decodeCursor(cursor: string): { updatedAt: string; id: string } {
  try {
    const [updatedAt, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString()) as unknown[];
    if (typeof updatedAt === 'string' && typeof id === 'string') return { updatedAt, id };
  } catch {
    // ниже — общая ошибка
  }
  throw new ApiException(
    HttpStatus.BAD_REQUEST,
    'invalid_request',
    'cursor: передайте nextCursor из прошлого ответа',
  );
}
