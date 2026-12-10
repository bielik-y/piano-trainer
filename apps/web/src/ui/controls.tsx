import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router';

import s from './controls.module.css';
import { cx } from './cx';
import { ChevronDownIcon, SearchIcon } from './icons';

type ButtonBase = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> & { className?: string };

/* --- Кнопка --- */

type ButtonProps = ButtonBase & {
  /** pri — синяя, главное действие; sec — молочная приподнятая; red — удаление и отказ. */
  tone?: 'pri' | 'sec' | 'red';
  /** lg — 54 (шторки), md — 44 (рядом с полем), sm — 40 (в карточке). */
  size?: 'lg' | 'md' | 'sm';
  /** Не растягиваться на всю ширину ряда. */
  hug?: boolean;
  /** Ссылка внутри приложения вместо кнопки. */
  to?: string;
  icon?: ReactNode;
};

export function Button({ tone = 'pri', size = 'lg', hug, to, icon, children, className, ...rest }: ButtonProps) {
  const cls = cx(s.button, s[tone], size !== 'lg' && s[size], hug && s.hug, className);
  if (to) {
    return (
      <Link to={to} className={cls}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} {...rest}>
      {icon}
      {children}
    </button>
  );
}

/* --- Круглая кнопка --- */

type RoundProps = ButtonBase & {
  /** Подпись для экранного диктора: у круглых кнопок только иконка. */
  label: string;
  size?: 32 | 44 | 50 | 52;
  /** Без подложки: «⋯» в строке библиотеки. */
  ghost?: boolean;
  to?: string;
  children: ReactNode;
};

export function RoundButton({ label, size = 44, ghost, to, children, className, ...rest }: RoundProps) {
  const cls = cx(s.round, size !== 44 && s[`r${size}`], ghost && s.ghost, className);
  if (to) {
    return (
      <Link to={to} className={cls} aria-label={label}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} aria-label={label} {...rest}>
      {children}
    </button>
  );
}

/** «Дальше» и «+»: синяя сфера 64. */
export function NextButton({ label, children, className, ...rest }: ButtonBase & { label: string; children: ReactNode }) {
  return (
    <button type="button" className={cx(s.next, className)} aria-label={label} {...rest}>
      {children}
    </button>
  );
}

/* --- Чипы --- */

export function Chip({ selected, children, className, ...rest }: ButtonBase & { selected: boolean }) {
  return (
    <button type="button" className={cx(s.chip, className)} aria-pressed={selected} {...rest}>
      {children}
    </button>
  );
}

export function ChipGroup({ label, scroll, children }: { label: string; scroll?: boolean; children: ReactNode }) {
  return (
    <div className={cx(s.chips, scroll && s.chipsScroll)} role="group" aria-label={label}>
      {children}
    </div>
  );
}

/* --- Сегменты --- */

type SegmentedProps<T extends string | number> = {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

export function Segmented<T extends string | number>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div className={s.seg} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* --- Переключатель --- */

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" className={s.switch} aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}>
      <i />
    </button>
  );
}

/** Строка-карточка с подписью и переключателем: «Название произведения». */
export function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={s.toggleRow}>
      <span>{label}</span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

/* --- Поиск --- */

export function SearchField({
  value,
  onChange,
  placeholder = 'Название или автор',
  label = 'Поиск по библиотеке',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <label className={s.search}>
      <SearchIcon size={18} />
      <input type="search" value={value} placeholder={placeholder} aria-label={label} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/* --- «Перейти к такту» --- */

type GoToProps = {
  placeholder: string;
  /** Номер такта из поля; ответ — null (ушли) или текст ошибки. */
  onSubmit: (text: string) => string | null;
  /** Подсказка под полем, пока нет ошибки («Сейчас: такт 5»). */
  hint?: string;
};

export function GoToField({ placeholder, onSubmit, hint }: GoToProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const hintId = useId();
  const submit = () => {
    const result = onSubmit(text);
    setError(result);
    if (result === null) setText('');
  };
  return (
    <div>
      <form
        className={s.goto}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          inputMode="numeric"
          enterKeyHint="go"
          placeholder={placeholder}
          value={text}
          aria-label="Номер такта"
          aria-invalid={error !== null}
          aria-describedby={hintId}
          onChange={(e) => {
            setText(e.target.value.replace(/\D/g, ''));
            setError(null);
          }}
        />
        <button type="submit" className={s.go}>
          Перейти
        </button>
      </form>
      <div id={hintId} className={cx(s.hint, error !== null && s.hintError)} aria-live="polite">
        {error ?? hint}
      </div>
    </div>
  );
}

/* --- Поле ввода --- */

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  autoFocus,
  onEnter,
  type = 'text',
  autoComplete,
  invalid,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
  onEnter?: () => void;
  /** email — клавиатура с @ и подсказка сохранённых адресов. */
  type?: 'text' | 'email';
  autoComplete?: string;
  /** Красная обводка: значение не подходит. */
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className={s.field}>
      <span className={s.fieldLabel}>{label}</span>
      <input
        className={s.input}
        type={type}
        inputMode={type === 'email' ? 'email' : undefined}
        autoCapitalize={type === 'email' ? 'none' : undefined}
        autoCorrect={type === 'email' ? 'off' : undefined}
        spellCheck={type === 'email' ? false : undefined}
        autoComplete={autoComplete}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) onEnter();
        }}
      />
    </label>
  );
}

/* --- Раскрывашка --- */

export function Disclosure({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div>
      <button type="button" className={s.disclosure} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="caps">{title}</span>
        <ChevronDownIcon size={16} />
      </button>
      {open ? <div id={id}>{children}</div> : null}
    </div>
  );
}

/** Подсказка мелким текстом под контролом. */
export function Hint({ error, children }: { error?: boolean; children: ReactNode }) {
  return <div className={cx(s.hint, error && s.hintError)}>{children}</div>;
}
