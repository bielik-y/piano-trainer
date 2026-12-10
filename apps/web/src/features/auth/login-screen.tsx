import { Email, LOGIN_CODE_LENGTH } from '@piano/contracts';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { useTitle } from '@/hooks/use-title';
import { RequestError } from '@/services/api/client';
import { storage } from '@/services/storage';
import { Button, Cover, Hint, TextField } from '@/ui';

import s from './login.module.css';
import { useRequestCode, useVerifyCode } from './queries';

/** Почта последнего входа: после выхода подставляется в поле. */
const LAST_EMAIL_KEY = 'last-login-email';

const errorText = (error: unknown) =>
  error instanceof RequestError ? error.message : 'Что-то пошло не так. Попробуйте ещё раз';

/**
 * Вход по почте без пароля (DESIGN.md §16): шаг 1 — почта, шаг 2 — код из 6 цифр из письма.
 * Код вводится в том же окне: ссылка из письма открылась бы в Safari, а не в MIDIWeb.
 */
export function LoginScreen() {
  useTitle('Вход');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);

  const onSent = (email: string, resendAfterSeconds: number) => {
    storage.set(LAST_EMAIL_KEY, email);
    setSentTo(email);
    setResendAt(Date.now() + resendAfterSeconds * 1000);
  };

  return (
    <main className={s.screen} aria-label="Вход">
      <div className={s.brand}>
        <Cover cover={{ kind: 'still', tint: 'cobalt' }} size={52} radius={16} />
        <span className="caps">Piano Trainer</span>
      </div>
      {sentTo === null ? (
        <EmailStep onSent={onSent} />
      ) : (
        <CodeStep email={sentTo} resendAt={resendAt} onSent={onSent} onChangeEmail={() => setSentTo(null)} />
      )}
    </main>
  );
}

function EmailStep({ onSent }: { onSent: (email: string, resendAfterSeconds: number) => void }) {
  const [email, setEmail] = useState(() => storage.get(LAST_EMAIL_KEY) ?? '');
  const [invalid, setInvalid] = useState<string | null>(null);
  const request = useRequestCode();

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const parsed = Email.safeParse(email);
    if (!parsed.success) {
      setInvalid(parsed.error.issues[0]?.message ?? 'Проверьте адрес почты');
      return;
    }
    setInvalid(null);
    request.mutate(parsed.data, { onSuccess: (sent) => onSent(parsed.data, sent.resendAfterSeconds) });
  };

  const error = invalid ?? (request.error ? errorText(request.error) : null);
  return (
    <>
      <Header title="Вход" />
      <p className={s.lead}>Введите почту — пришлём код из {LOGIN_CODE_LENGTH} цифр. Пароль не нужен.</p>
      <form className={s.panel} onSubmit={submit} noValidate>
        <TextField
          label="Почта"
          type="email"
          autoComplete="email"
          placeholder="name@mail.ru"
          value={email}
          invalid={invalid !== null}
          disabled={request.isPending}
          onChange={(v) => {
            setEmail(v);
            setInvalid(null);
            request.reset();
          }}
        />
        {error ? <Hint error>{error}</Hint> : null}
        <Button type="submit" className={s.submit} disabled={request.isPending || email.trim() === ''}>
          {request.isPending ? 'Отправляем…' : 'Получить код'}
        </Button>
      </form>
      <p className={s.note}>Библиотека и прогресс хранятся в аккаунте: на другом устройстве войдите с той же почтой.</p>
    </>
  );
}

function CodeStep({
  email,
  resendAt,
  onSent,
  onChangeEmail,
}: {
  email: string;
  resendAt: number;
  onSent: (email: string, resendAfterSeconds: number) => void;
  onChangeEmail: () => void;
}) {
  const [code, setCode] = useState('');
  const verify = useVerifyCode();
  const resend = useRequestCode();
  const input = useRef<HTMLInputElement>(null);
  const wait = useCountdown(resendAt);

  const submit = (value = code) => {
    if (value.length !== LOGIN_CODE_LENGTH || verify.isPending) return;
    verify.mutate(
      { email, code: value },
      {
        onError: () => {
          setCode('');
          input.current?.focus();
        },
      },
    );
  };

  const resendCode = () => {
    verify.reset();
    resend.mutate(email, {
      onSuccess: (sent) => {
        setCode('');
        onSent(email, sent.resendAfterSeconds);
        input.current?.focus();
      },
    });
  };

  const error = verify.error ?? resend.error;
  return (
    <>
      <Header title="Код из письма" />
      <p className={s.lead}>
        Отправили код на <b className={s.email}>{email}</b>.{' '}
        <button type="button" className={s.link} onClick={onChangeEmail}>
          Изменить почту
        </button>
      </p>
      <form
        className={s.panel}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        noValidate
      >
        <label className={s.codeLabel} htmlFor="login-code">
          Код
        </label>
        <input
          ref={input}
          id="login-code"
          className={s.code}
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={LOGIN_CODE_LENGTH}
          placeholder={'•'.repeat(LOGIN_CODE_LENGTH)}
          aria-invalid={verify.isError || undefined}
          // readOnly, а не disabled: фокус и клавиатура остаются, после неверного кода можно сразу вводить.
          readOnly={verify.isPending}
          autoFocus
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, LOGIN_CODE_LENGTH);
            setCode(digits);
            verify.reset();
            resend.reset();
            // Код из подсказки клавиатуры или вставленный целиком — входим сразу.
            if (digits.length === LOGIN_CODE_LENGTH) submit(digits);
          }}
        />
        {error ? <Hint error>{errorText(error)}</Hint> : null}
        <Button type="submit" className={s.submit} disabled={code.length !== LOGIN_CODE_LENGTH || verify.isPending}>
          {verify.isPending ? 'Проверяем…' : 'Войти'}
        </Button>
        <Button tone="sec" size="md" className={s.resend} disabled={wait > 0 || resend.isPending} onClick={resendCode}>
          {resend.isPending ? 'Отправляем…' : wait > 0 ? `Новый код — через ${formatWait(wait)}` : 'Отправить код ещё раз'}
        </Button>
      </form>
      <p className={s.note}>
        Письмо не пришло? Проверьте «Спам». Код действует 10 минут.
        {import.meta.env.DEV ? ' В разработке без SMTP_URL код — в логе API.' : null}
      </p>
    </>
  );
}

function Header({ title }: { title: string }) {
  return (
    <header className={s.header}>
      <h1 className={s.title}>
        {title}
        <b>.</b>
      </h1>
      <div className={s.rule} />
    </header>
  );
}

/** Сколько секунд осталось до `at`; обновляется раз в секунду. */
function useCountdown(at: number): number {
  const left = () => Math.max(0, Math.ceil((at - Date.now()) / 1000));
  const [value, setValue] = useState(left);
  useEffect(() => {
    setValue(left());
    const timer = setInterval(() => {
      const next = left();
      setValue(next);
      if (next === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- left зависит только от at
  }, [at]);
  return value;
}

const formatWait = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
