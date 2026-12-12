import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { LoginCodeSent, Session } from '@piano/contracts';
import { ApiException } from '../common/api-exception.js';
import { uuidv7 } from '../common/uuid.js';
import type { DeviceRecord } from '../devices/device-repository.js';
import { DevicesService } from '../devices/devices.service.js';
import { AuthRepository, type UserRecord } from './auth-repository.js';
import { Mailer } from './mailer.js';

/** Сколько действует код. */
export const CODE_TTL_SECONDS = 10 * 60;
/** Через сколько это же устройство может запросить новый код на ту же почту. */
export const RESEND_AFTER_SECONDS = 60;
/** Сколько кодов на одну почту за час со всех устройств — защита ящика от бомбардировки. */
export const MAX_CODES_PER_HOUR = 5;
/** Сколько неверных вводов выдерживает один код. */
export const MAX_ATTEMPTS = 5;

const HOUR_MS = 60 * 60 * 1000;

const hashCode = (id: string, code: string) =>
  createHash('sha256').update(`${id}:${code}`).digest();

/** Что сделать после входа: например, отдать пользователю пьесы устройства и стартовую библиотеку. */
export type SignedInHook = (event: {
  userId: string;
  deviceId: string;
  isNewUser: boolean;
}) => Promise<void>;

/**
 * Вход по почте без пароля: код из 6 цифр приходит письмом, его вводят на том же устройстве.
 * Устройство остаётся анонимным токеном, вход привязывает его к пользователю (devices.user_id).
 */
@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);
  private readonly signedInHooks: SignedInHook[] = [];

  constructor(
    // Токены указаны явно: Vitest не генерирует метаданные типов для DI.
    @Inject(AuthRepository) private readonly repo: AuthRepository,
    @Inject(DevicesService) private readonly devices: DevicesService,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {}

  /**
   * Подписка на вход. Нужна модулям, от которых auth не зависит (pieces): прямой вызов дал бы
   * циклическую зависимость модулей.
   */
  onSignedIn(hook: SignedInHook): void {
    this.signedInHooks.push(hook);
  }

  session(device: DeviceRecord): Session {
    const user = device.userId ? this.repo.findUser(device.userId) : null;
    return { user: user ? toAuthUser(user) : null };
  }

  async requestCode(device: DeviceRecord, email: string): Promise<LoginCodeSent> {
    const now = Date.now();
    const last = this.repo.lastCode(device.id, email);
    if (last) {
      const wait = RESEND_AFTER_SECONDS - Math.floor((now - Date.parse(last.createdAt)) / 1000);
      // Запрос повторили в ту же минуту (перезагрузили страницу на шаге с кодом): прежний код
      // ещё действует — нового письма нет, приложение просто переходит к вводу кода.
      if (wait > 0 && !last.usedAt && last.attempts < MAX_ATTEMPTS) {
        const expiresIn = Math.floor((Date.parse(last.expiresAt) - now) / 1000);
        return { expiresInSeconds: Math.max(1, expiresIn), resendAfterSeconds: wait };
      }
      if (wait > 0) {
        throw new ApiException(
          HttpStatus.TOO_MANY_REQUESTS,
          'too_many_requests',
          `Код уже отправлен. Новый можно запросить через ${wait} с`,
        );
      }
    }
    if (this.repo.countCodesSince(email, new Date(now - HOUR_MS).toISOString()) >= MAX_CODES_PER_HOUR) {
      throw new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        'too_many_requests',
        'Слишком много кодов на эту почту. Попробуйте через час',
      );
    }

    const id = uuidv7();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    this.repo.insertCode({
      id,
      deviceId: device.id,
      email,
      codeHash: hashCode(id, code).toString('hex'),
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + CODE_TTL_SECONDS * 1000).toISOString(),
    });
    try {
      await this.mailer.send({
        to: email,
        subject: `${code} — код входа в Piano Trainer`,
        text:
          `Ваш код для входа в Piano Trainer: ${code}\n\n` +
          `Код действует ${CODE_TTL_SECONDS / 60} минут. Если вы не входили в приложение, ` +
          'просто удалите это письмо.',
      });
    } catch (e) {
      this.repo.deleteCode(id);
      this.log.error(`письмо с кодом на ${email}: ${e instanceof Error ? e.message : String(e)}`);
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'mail_failed',
        'Не удалось отправить письмо. Попробуйте позже',
      );
    }
    return { expiresInSeconds: CODE_TTL_SECONDS, resendAfterSeconds: RESEND_AFTER_SECONDS };
  }

  async verify(device: DeviceRecord, email: string, code: string): Promise<Session> {
    const active = this.repo.activeCode(device.id, email);
    if (!active || Date.parse(active.expiresAt) <= Date.now() || active.attempts >= MAX_ATTEMPTS) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'code_expired',
        active && active.attempts >= MAX_ATTEMPTS
          ? 'Попытки закончились. Запросите новый код'
          : 'Код устарел. Запросите новый',
      );
    }
    if (!timingSafeEqual(hashCode(active.id, code), Buffer.from(active.codeHash, 'hex'))) {
      this.repo.addAttempt(active.id);
      const left = MAX_ATTEMPTS - active.attempts - 1;
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'invalid_code',
        left > 0
          ? `Неверный код. Осталось попыток: ${left}`
          : 'Неверный код. Попытки закончились — запросите новый',
      );
    }

    this.repo.markUsed(active.id, new Date().toISOString());
    return this.signIn(device, email);
  }

  /**
   * Вход по одной почте, без кода (решение 2026-12-11): пока приложением пользуются только свои.
   * Кто знает почту, тот и войдёт — вернуть код из письма до того, как дать приложение другим.
   */
  login(device: DeviceRecord, email: string): Promise<Session> {
    return this.signIn(device, email);
  }

  /** Привязать устройство к пользователю с этой почтой (нет такого — создать). */
  private async signIn(device: DeviceRecord, email: string): Promise<Session> {
    const at = new Date().toISOString();
    let user = this.repo.findUserByEmail(email);
    const isNewUser = !user;
    if (!user) {
      user = { id: uuidv7(), email, createdAt: at };
      this.repo.insertUser(user);
    }
    this.devices.setUser(device.id, user.id);
    for (const hook of this.signedInHooks) {
      await hook({ userId: user.id, deviceId: device.id, isNewUser });
    }
    this.log.log(`${device.id}: вход ${user.id}${isNewUser ? ' (новый пользователь)' : ''}`);
    return { user: toAuthUser(user) };
  }

  /** Выход: устройство снова анонимное, данные пользователя остаются на сервере. */
  logout(device: DeviceRecord): void {
    this.devices.setUser(device.id, null);
  }
}

const toAuthUser = (user: UserRecord) => ({ id: user.id, email: user.email });
