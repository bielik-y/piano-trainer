import { Email } from '@piano/contracts';
import { useState, type FormEvent } from 'react';

import { useTitle } from '@/hooks/use-title';
import { RequestError } from '@/services/api/client';
import { storage } from '@/services/storage';
import { Button, Cover, Hint, TextField } from '@/ui';

import s from './login.module.css';
import { useLogin } from './queries';

/** Почта последнего входа: после выхода подставляется в поле. */
const LAST_EMAIL_KEY = 'last-login-email';

const errorText = (error: unknown) =>
  error instanceof RequestError ? error.message : 'Что-то пошло не так. Попробуйте ещё раз';

/**
 * Вход по почте (DESIGN.md §16). Пока только шаг «Почта», без кода из письма (решение 2026-12-11):
 * приложением пользуются только свои. Шаг с кодом вернётся вместе с настройкой SMTP.
 */
export function LoginScreen() {
  useTitle('Вход');
  const [email, setEmail] = useState(() => storage.get(LAST_EMAIL_KEY) ?? '');
  const [invalid, setInvalid] = useState<string | null>(null);
  const login = useLogin();

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const parsed = Email.safeParse(email);
    if (!parsed.success) {
      setInvalid(parsed.error.issues[0]?.message ?? 'Проверьте адрес почты');
      return;
    }
    setInvalid(null);
    login.mutate(parsed.data, { onSuccess: () => storage.set(LAST_EMAIL_KEY, parsed.data) });
  };

  const error = invalid ?? (login.error ? errorText(login.error) : null);
  return (
    <main className={s.screen} aria-label="Вход">
      <div className={s.brand}>
        <Cover cover={{ kind: 'still', tint: 'cobalt' }} size={52} radius={16} />
        <span className="caps">Piano Trainer</span>
      </div>
      <header className={s.header}>
        <h1 className={s.title}>
          Вход<b>.</b>
        </h1>
        <div className={s.rule} />
      </header>
      <p className={s.lead}>Введите почту — пароль не нужен.</p>
      <form className={s.panel} onSubmit={submit} noValidate>
        <TextField
          label="Почта"
          type="email"
          autoComplete="email"
          placeholder="name@mail.ru"
          value={email}
          invalid={invalid !== null}
          disabled={login.isPending}
          onChange={(v) => {
            setEmail(v);
            setInvalid(null);
            login.reset();
          }}
        />
        {error ? <Hint error>{error}</Hint> : null}
        <Button type="submit" className={s.submit} disabled={login.isPending || email.trim() === ''}>
          {login.isPending ? 'Входим…' : 'Войти'}
        </Button>
      </form>
      <p className={s.note}>Библиотека и прогресс хранятся в аккаунте: на другом устройстве войдите с той же почтой.</p>
    </main>
  );
}
