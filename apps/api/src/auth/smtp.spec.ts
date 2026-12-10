import { createServer, type Server } from 'node:net';
import { parseSmtpUrl, sendSmtp } from './smtp.js';

/** Поддельный SMTP-сервер: отвечает по сценарию и записывает, что пришло. */
function fakeServer(opts: { authReply?: string } = {}) {
  const received: string[] = [];
  let data = '';
  const server: Server = createServer((socket) => {
    socket.setEncoding('utf8');
    let inData = false;
    let buffer = '';
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            socket.write('250 2.0.0 OK queued\r\n');
          } else {
            data += `${line}\r\n`;
          }
          continue;
        }
        received.push(line);
        if (line.startsWith('EHLO')) socket.write('250-fake\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 1000\r\n');
        else if (line.startsWith('AUTH')) socket.write(opts.authReply ?? '235 2.7.0 Accepted\r\n');
        else if (line.startsWith('MAIL') || line.startsWith('RCPT')) socket.write('250 OK\r\n');
        else if (line === 'DATA') {
          inData = true;
          socket.write('354 Go ahead\r\n');
        } else if (line === 'QUIT') socket.end('221 Bye\r\n');
      }
    });
  });
  return {
    received,
    data: () => data,
    listen: () =>
      new Promise<number>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve((server.address() as { port: number }).port));
      }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('SMTP', () => {
  it('разбирает SMTP_URL: логин с %40, порт по умолчанию', () => {
    expect(parseSmtpUrl('smtps://you%40gmail.com:abcd%20efgh@smtp.gmail.com')).toEqual({
      secure: true,
      host: 'smtp.gmail.com',
      port: 465,
      user: 'you@gmail.com',
      pass: 'abcd efgh',
    });
    expect(parseSmtpUrl('smtp://localhost:2525')).toMatchObject({ secure: false, port: 2525, user: '' });
    expect(() => parseSmtpUrl('https://smtp.gmail.com')).toThrow(/smtps:\/\//);
  });

  it('вход AUTH PLAIN и письмо: тема и текст в UTF-8', async () => {
    const server = fakeServer();
    const port = await server.listen();
    try {
      await sendSmtp(parseSmtpUrl(`smtp://you%40gmail.com:secret@127.0.0.1:${port}`), {
        from: 'Piano Trainer <you@gmail.com>',
        to: 'me@mail.ru',
        subject: '123456 — код входа',
        text: 'Ваш код: 123456',
      });
    } finally {
      await server.close();
    }
    const auth = server.received.find((l) => l.startsWith('AUTH PLAIN '))!;
    expect(Buffer.from(auth.slice('AUTH PLAIN '.length), 'base64').toString()).toBe('\0you@gmail.com\0secret');
    expect(server.received).toContain('MAIL FROM:<you@gmail.com>');
    expect(server.received).toContain('RCPT TO:<me@mail.ru>');
    expect(server.received.at(-1)).toBe('QUIT');

    const [headers, body] = server.data().split('\r\n\r\n');
    expect(headers).toContain('From: "Piano Trainer" <you@gmail.com>');
    expect(headers).toContain('To: me@mail.ru');
    const subject = /Subject: =\?UTF-8\?B\?(.+)\?=/.exec(headers!)![1]!;
    expect(Buffer.from(subject, 'base64').toString()).toBe('123456 — код входа');
    expect(Buffer.from(body!.replace(/\r\n/g, ''), 'base64').toString()).toBe('Ваш код: 123456');
  });

  it('отказ сервера — ошибка с его ответом, пароль в ней не виден', async () => {
    const server = fakeServer({ authReply: '535 5.7.8 Username and Password not accepted\r\n' });
    const port = await server.listen();
    try {
      const send = sendSmtp(parseSmtpUrl(`smtp://you:secret@127.0.0.1:${port}`), {
        from: 'you@gmail.com',
        to: 'me@mail.ru',
        subject: 'код',
        text: 'код',
      });
      await expect(send).rejects.toThrow('SMTP: AUTH → 535 5.7.8 Username and Password not accepted');
    } finally {
      await server.close();
    }
  });
});
