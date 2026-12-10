import { Logger } from '@nestjs/common';
import { parseSmtpUrl, sendSmtp, type SmtpTarget } from './smtp.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Отправка писем. Класс — и интерфейс, и токен DI. */
export abstract class Mailer {
  abstract send(mail: Mail): Promise<void>;
}

/** Письма через SMTP (SMTP_URL), например Gmail с паролем приложения. */
export class SmtpMailer extends Mailer {
  private readonly target: SmtpTarget;

  constructor(
    url: string,
    private readonly from: string,
  ) {
    super();
    this.target = parseSmtpUrl(url);
  }

  send(mail: Mail): Promise<void> {
    return sendSmtp(this.target, { from: this.from, ...mail });
  }
}

/**
 * Без SMTP: письмо пишется в лог API, чтобы войти в разработке. Последние письма хранятся
 * в памяти — их читают тесты.
 */
export class LogMailer extends Mailer {
  private readonly log = new Logger('Mailer');
  readonly outbox: Mail[] = [];

  send(mail: Mail): Promise<void> {
    this.outbox.push(mail);
    if (this.outbox.length > 50) this.outbox.shift();
    this.log.warn(`SMTP_URL не задан, письмо не отправлено. ${mail.to}: ${mail.subject}`);
    return Promise.resolve();
  }
}
