import { Module } from '@nestjs/common';
import type { DatabaseSync } from 'node:sqlite';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { AuthModule } from '../auth/auth.module.js';
import { APP_DB } from '../database/database.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { AttemptRepository, SqliteAttemptRepository } from '../attempts/attempt-repository.js';
import { AttemptsController } from '../attempts/attempts.controller.js';
import { AttemptsService } from '../attempts/attempts.service.js';
import { OmrModule } from '../omr/omr.module.js';
import { LocalFileStorage, PIECE_FILES } from '../storage/file-storage.js';
import { PieceRepository, SqlitePieceRepository } from './piece-repository.js';
import { PiecesController } from './pieces.controller.js';
import { PiecesService } from './pieces.service.js';
import { StarterLibrary } from './starter-library.js';

// Библиотека пьес: app.sqlite + файлы на диске. На сервере — Postgres и S3.
// Попытки разучивания (src/attempts) — часть библиотеки: им нужны пьесы, а пьесам — прогресс
// из попыток; отдельный модуль дал бы циклическую зависимость.
@Module({
  imports: [DevicesModule, AuthModule, OmrModule],
  controllers: [PiecesController, AttemptsController],
  providers: [
    {
      provide: AttemptRepository,
      inject: [APP_DB],
      useFactory: (db: DatabaseSync) => new SqliteAttemptRepository(db),
    },
    AttemptsService,
    {
      provide: PieceRepository,
      inject: [APP_DB],
      useFactory: (db: DatabaseSync) => new SqlitePieceRepository(db),
    },
    {
      provide: PIECE_FILES,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new LocalFileStorage(config.libraryDir),
    },
    PiecesService,
    StarterLibrary,
  ],
})
export class PiecesModule {}
