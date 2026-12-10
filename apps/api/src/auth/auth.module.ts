import { Module } from '@nestjs/common';
import type { DatabaseSync } from 'node:sqlite';
import { loadMailConfig, MAIL_CONFIG, type MailConfig } from '../config.js';
import { APP_DB } from '../database/database.module.js';
import { DevicesModule } from '../devices/devices.module.js';
import { AuthController } from './auth.controller.js';
import { AuthRepository, SqliteAuthRepository } from './auth-repository.js';
import { AuthService } from './auth.service.js';
import { LogMailer, Mailer, SmtpMailer } from './mailer.js';

// Вход по почте: пользователи и коды — в app.sqlite, письма — через SMTP (или в лог).
@Module({
  imports: [DevicesModule],
  controllers: [AuthController],
  providers: [
    { provide: MAIL_CONFIG, useFactory: () => loadMailConfig() },
    {
      provide: Mailer,
      inject: [MAIL_CONFIG],
      useFactory: (config: MailConfig) =>
        config.smtpUrl ? new SmtpMailer(config.smtpUrl, config.from) : new LogMailer(),
    },
    {
      provide: AuthRepository,
      inject: [APP_DB],
      useFactory: (db: DatabaseSync) => new SqliteAuthRepository(db),
    },
    AuthService,
  ],
  exports: [AuthService],
})
export class AuthModule {}
