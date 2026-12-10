import { randomUUID } from 'node:crypto';
import { connect as netConnect, type Socket } from 'node:net';
import { hostname } from 'node:os';
import { connect as tlsConnect } from 'node:tls';

/**
 * Минимальный SMTP-клиент для писем с кодом входа: одно текстовое письмо одному получателю.
 * Своё, а не nodemailer: больше ничего не нужно, а зависимость — лишний код в API.
 *
 * - `smtps://user:pass@host:465` — TLS с первого байта (Gmail, Яндекс, Mail.ru); так и надо.
 * - `smtp://host:port` — без шифрования, только для локального сервера и тестов.
 * STARTTLS (порт 587) не поддерживается.
 */

export interface SmtpTarget {
  secure: boolean;
  host: string;
  port: number;
  user: string;
  pass: string;
}

export interface SmtpMessage {
  /** «Piano Trainer <you@gmail.com>» или просто адрес. */
  from: string;
  to: string;
  subject: string;
  text: string;
}

const TIMEOUT_MS = 15_000;

export function parseSmtpUrl(url: string): SmtpTarget {
  const u = new URL(url);
  if (u.protocol !== 'smtps:' && u.protocol !== 'smtp:') {
    throw new Error('SMTP_URL: нужна схема smtps:// (или smtp:// для локального сервера)');
  }
  const secure = u.protocol === 'smtps:';
  return {
    secure,
    host: u.hostname,
    port: Number(u.port || (secure ? 465 : 25)),
    user: decodeURIComponent(u.username),
    pass: decodeURIComponent(u.password),
  };
}

/** Отправляет письмо; ошибка — исключение с ответом сервера. */
export async function sendSmtp(target: SmtpTarget, message: SmtpMessage): Promise<void> {
  const socket: Socket = target.secure
    ? tlsConnect({ host: target.host, port: target.port, servername: target.host })
    : netConnect({ host: target.host, port: target.port });
  socket.setTimeout(TIMEOUT_MS, () => socket.destroy(new Error('SMTP: сервер не отвечает')));
  const replies = new ReplyReader(socket);
  const command = async (line: string | null, expected: number[]) => {
    if (line !== null) socket.write(`${line}\r\n`);
    const reply = await replies.next();
    if (!expected.includes(reply.code)) {
      const shown = line?.startsWith('AUTH') ? 'AUTH' : (line ?? 'приветствие');
      throw new Error(`SMTP: ${shown} → ${reply.code} ${reply.text}`);
    }
  };

  try {
    const from = parseAddress(message.from);
    await command(null, [220]);
    await command(`EHLO ${hostname() || 'localhost'}`, [250]);
    if (target.user) {
      const plain = Buffer.from(`\0${target.user}\0${target.pass}`).toString('base64');
      await command(`AUTH PLAIN ${plain}`, [235]);
    }
    await command(`MAIL FROM:<${from.address}>`, [250]);
    await command(`RCPT TO:<${message.to}>`, [250, 251]);
    await command('DATA', [354]);
    await command(`${buildMessage(message, from)}\r\n.`, [250]);
    await command('QUIT', [221]).catch(() => {});
  } finally {
    socket.destroy();
  }
}

interface Reply {
  code: number;
  text: string;
}

/** Ответы сервера: строки «250-…» продолжают ответ, «250 …» — его последняя строка. */
class ReplyReader {
  private buffer = '';
  private lines: string[] = [];
  private readonly ready: Reply[] = [];
  private waiting: { resolve: (r: Reply) => void; reject: (e: Error) => void } | null = null;
  private failure: Error | null = null;

  constructor(socket: Socket) {
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => this.onData(chunk));
    socket.on('error', (e) => this.fail(e));
    socket.on('close', () => this.fail(new Error('SMTP: сервер закрыл соединение')));
  }

  next(): Promise<Reply> {
    const reply = this.ready.shift();
    if (reply) return Promise.resolve(reply);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      this.waiting = { resolve, reject };
    });
  }

  private onData(chunk: string) {
    this.buffer += chunk;
    let end: number;
    while ((end = this.buffer.indexOf('\r\n')) >= 0) {
      const line = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 2);
      this.lines.push(line);
      if (line[3] === '-') continue;
      const reply = { code: Number(line.slice(0, 3)), text: this.lines.map((l) => l.slice(4)).join(' ') };
      this.lines = [];
      if (this.waiting) {
        this.waiting.resolve(reply);
        this.waiting = null;
      } else {
        this.ready.push(reply);
      }
    }
  }

  private fail(error: Error) {
    this.failure ??= error;
    this.waiting?.reject(this.failure);
    this.waiting = null;
  }
}

function parseAddress(value: string): { name: string | null; address: string } {
  const match = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(value);
  if (match) return { name: match[1]!.replace(/^"|"$/g, '') || null, address: match[2]! };
  const address = value.trim();
  if (!/^[^<>\s]+@[^<>\s]+$/.test(address)) throw new Error(`MAIL_FROM: не похоже на адрес — ${value}`);
  return { name: null, address };
}

/** Заголовок не ASCII — в кодировке RFC 2047 (base64). */
const encodeWord = (text: string) =>
  /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text).toString('base64')}?=`;

/** Текст письма: UTF-8 в base64 — строк, начинающихся с точки, в нём не бывает. */
function buildMessage(message: SmtpMessage, from: { name: string | null; address: string }): string {
  const domain = from.address.split('@')[1] ?? 'localhost';
  const fromHeader = from.name
    ? `${/^[\x20-\x7e]*$/.test(from.name) ? `"${from.name.replace(/"/g, '')}"` : encodeWord(from.name)} <${from.address}>`
    : from.address;
  const body = Buffer.from(message.text).toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();
  return [
    `From: ${fromHeader}`,
    `To: ${message.to}`,
    `Subject: ${encodeWord(message.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}
