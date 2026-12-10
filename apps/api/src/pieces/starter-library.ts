import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { SuspiciousMeasure, TimeSignatureChange, TimeSignatureSource } from '@piano/contracts';
import { z } from 'zod';
import { uuidv7 } from '../common/uuid.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { AuthService } from '../auth/auth.service.js';
import { FileStorage, PIECE_FILES } from '../storage/file-storage.js';
import { PieceRepository } from './piece-repository.js';

const SCORE_PATH = 'score.musicxml';
const MANIFEST = 'starter.json';

/** Пьеса стартовой библиотеки: файл MusicXML в папке и то, что о нём известно заранее. */
const StarterPiece = z.object({
  file: z.string().min(1),
  title: z.string().min(1),
  composer: z.string().nullable().default(null),
  measureCount: z.number().int().nonnegative(),
  suspiciousMeasures: z.array(SuspiciousMeasure).default([]),
  timeSignature: z.string().nullable().default(null),
  timeSignatureSource: TimeSignatureSource.nullable().default(null),
  timeSignatureChanges: z.array(TimeSignatureChange).default([]),
  keyFifths: z.number().int().nullable().default(null),
  tempoText: z.string().nullable().default(null),
  tempoBpm: z.number().nullable().default(null),
  hue: z.number().int().min(0).max(359),
});

export const StarterManifest = z.object({ pieces: z.array(StarterPiece) });
export type StarterManifest = z.infer<typeof StarterManifest>;

/**
 * Стартовая библиотека: новый пользователь при первом входе получает одни и те же пьесы, чтобы
 * приложение не открывалось с пустым списком. Пьесы берутся из STARTER_DIR (config.starterDir):
 * starter.json + файлы MusicXML. Папки нет — новые пользователи начинают с пустой библиотеки.
 *
 * Там же — переход пьес, созданных на устройстве до входа (до появления входа по почте пьесы
 * принадлежали устройству): при входе на этом устройстве они становятся пьесами пользователя.
 */
@Injectable()
export class StarterLibrary implements OnModuleInit {
  private readonly log = new Logger(StarterLibrary.name);

  constructor(
    // Токены указаны явно: Vitest не генерирует метаданные типов для DI.
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PieceRepository) private readonly pieces: PieceRepository,
    @Inject(PIECE_FILES) private readonly files: FileStorage,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  onModuleInit(): void {
    this.auth.onSignedIn(async ({ userId, deviceId, isNewUser }) => {
      const adopted = this.pieces.adoptDevicePieces(deviceId, userId, new Date().toISOString());
      if (adopted) this.log.log(`${userId}: пьес с устройства ${deviceId}: ${adopted}`);
      if (isNewUser && !this.pieces.userHasPieces(userId)) await this.seed(userId, deviceId);
    });
  }

  /** Манифест читается при каждом новом пользователе: его можно поменять, не перезапуская API. */
  private manifest(): StarterManifest | null {
    const path = join(this.config.starterDir, MANIFEST);
    if (!existsSync(path)) return null;
    try {
      return StarterManifest.parse(JSON.parse(readFileSync(path, 'utf8')));
    } catch (e) {
      this.log.error(`${path}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  /** Кладёт стартовые пьесы в библиотеку пользователя. Ошибка одной пьесы не мешает остальным. */
  async seed(userId: string, deviceId: string): Promise<number> {
    const manifest = this.manifest();
    if (!manifest) return 0;
    let added = 0;
    for (const piece of manifest.pieces) {
      const source = join(this.config.starterDir, piece.file);
      if (!existsSync(source)) {
        this.log.warn(`стартовая пьеса «${piece.title}»: нет файла ${source}`);
        continue;
      }
      const id = uuidv7();
      try {
        await this.files.write(id, SCORE_PATH, createReadStream(source));
        this.pieces.insert({
          id,
          deviceId,
          userId,
          title: piece.title,
          composer: piece.composer,
          sourceKind: 'musicxml',
          omrJobId: null,
          scorePath: SCORE_PATH,
          measureCount: piece.measureCount,
          unscoredMeasures: piece.suspiciousMeasures.map((m) => m.index),
          suspiciousMeasures: piece.suspiciousMeasures,
          timeSignature: piece.timeSignature,
          timeSignatureSource: piece.timeSignatureSource,
          timeSignatureChanges: piece.timeSignatureChanges,
          hue: piece.hue,
          keyFifths: piece.keyFifths,
          tempoText: piece.tempoText,
          tempoBpm: piece.tempoBpm,
          createdAt: new Date().toISOString(),
        });
        added++;
      } catch (e) {
        await this.files.remove(id).catch(() => {});
        this.log.error(`стартовая пьеса «${piece.title}»: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (added) this.log.log(`${userId}: стартовая библиотека, пьес: ${added}`);
    return added;
  }
}
