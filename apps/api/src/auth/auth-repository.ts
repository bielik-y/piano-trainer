import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';

export interface UserRecord {
  id: string;
  email: string;
  createdAt: string;
}

export interface LoginCodeRecord {
  id: string;
  deviceId: string;
  email: string;
  codeHash: string;
  attempts: number;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
}

/** Пользователи и коды входа. Локально — app.sqlite, на сервере — Postgres. Класс — и токен DI. */
export abstract class AuthRepository {
  abstract findUserByEmail(email: string): UserRecord | null;
  abstract findUser(id: string): UserRecord | null;
  abstract insertUser(user: UserRecord): void;

  abstract insertCode(code: Omit<LoginCodeRecord, 'attempts' | 'usedAt'>): void;
  /** Сколько кодов на эту почту выдано с момента `since`. */
  abstract countCodesSince(email: string, since: string): number;
  /** Последний код, который это устройство запросило на эту почту (в том числе использованный). */
  abstract lastCode(deviceId: string, email: string): LoginCodeRecord | null;
  /** Последний неиспользованный код, который это устройство запросило на эту почту. */
  abstract activeCode(deviceId: string, email: string): LoginCodeRecord | null;
  abstract addAttempt(id: string): void;
  abstract markUsed(id: string, at: string): void;
  abstract deleteCode(id: string): void;
}

const UserRow = z.object({ id: z.string(), email: z.string(), created_at: z.string() });

const toUser = (raw: unknown): UserRecord => {
  const row = UserRow.parse(raw);
  return { id: row.id, email: row.email, createdAt: row.created_at };
};

const CodeRow = z.object({
  id: z.string(),
  device_id: z.string(),
  email: z.string(),
  code_hash: z.string(),
  attempts: z.number(),
  created_at: z.string(),
  expires_at: z.string(),
  used_at: z.string().nullable(),
});

const toCode = (raw: unknown): LoginCodeRecord => {
  const row = CodeRow.parse(raw);
  return {
    id: row.id,
    deviceId: row.device_id,
    email: row.email,
    codeHash: row.code_hash,
    attempts: row.attempts,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
  };
};

export class SqliteAuthRepository extends AuthRepository {
  constructor(private readonly db: DatabaseSync) {
    super();
  }

  findUserByEmail(email: string): UserRecord | null {
    const row = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    return row ? toUser(row) : null;
  }

  findUser(id: string): UserRecord | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return row ? toUser(row) : null;
  }

  insertUser(user: UserRecord): void {
    this.db
      .prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)')
      .run(user.id, user.email, user.createdAt);
  }

  insertCode(code: Omit<LoginCodeRecord, 'attempts' | 'usedAt'>): void {
    this.db
      .prepare(
        `INSERT INTO login_codes (id, device_id, email, code_hash, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(code.id, code.deviceId, code.email, code.codeHash, code.createdAt, code.expiresAt);
  }

  countCodesSince(email: string, since: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM login_codes WHERE email = ? AND created_at >= ?')
      .get(email, since);
    return z.object({ n: z.number() }).parse(row).n;
  }

  lastCode(deviceId: string, email: string): LoginCodeRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM login_codes WHERE device_id = ? AND email = ?
         ORDER BY created_at DESC, id DESC LIMIT 1`,
      )
      .get(deviceId, email);
    return row ? toCode(row) : null;
  }

  activeCode(deviceId: string, email: string): LoginCodeRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM login_codes WHERE device_id = ? AND email = ? AND used_at IS NULL
         ORDER BY created_at DESC, id DESC LIMIT 1`,
      )
      .get(deviceId, email);
    return row ? toCode(row) : null;
  }

  addAttempt(id: string): void {
    this.db.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?').run(id);
  }

  markUsed(id: string, at: string): void {
    this.db.prepare('UPDATE login_codes SET used_at = ? WHERE id = ?').run(at, id);
  }

  deleteCode(id: string): void {
    this.db.prepare('DELETE FROM login_codes WHERE id = ?').run(id);
  }
}
