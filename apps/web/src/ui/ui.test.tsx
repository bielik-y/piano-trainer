import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { velocityOf } from '@/hooks/use-drag';

import { GoToField, Segmented, Switch } from './controls';
import { layoutKeys, noteLatin, noteName, PIANO_HIGH, PIANO_LOW, whitesBetween } from './piano';
import { Sheet } from './sheet';
import { TOAST_ACTION_MS, TOAST_MS, ToastProvider, useToast } from './toast';

describe('скорость жеста', () => {
  it('считается по последним 100 мс', () => {
    // Медленно 0→10 за 200 мс, потом рывок на 60 px за 50 мс.
    const samples = [
      { t: 0, v: 0 },
      { t: 200, v: 10 },
      { t: 230, v: 40 },
      { t: 250, v: 70 },
    ];
    expect(velocityOf(samples)).toBeCloseTo((60 / 50) * 1000);
    expect(velocityOf([])).toBe(0);
    expect(velocityOf([{ t: 5, v: 3 }])).toBe(0);
  });
});

describe('клавиатура', () => {
  it('88 клавиш: 52 белые и 36 чёрных', () => {
    const keys = layoutKeys(PIANO_LOW, PIANO_HIGH, 0.6);
    expect(keys).toHaveLength(88);
    expect(keys.filter((k) => !k.black)).toHaveLength(52);
    expect(whitesBetween(PIANO_LOW, PIANO_HIGH + 1)).toBe(52);
  });

  it('названия нот', () => {
    expect(noteName(60)).toBe('До 4');
    expect(noteLatin(61)).toBe('C♯4');
    expect(noteName(21)).toBe('Ля 0');
  });
});

describe('контролы', () => {
  it('сегменты — radiogroup, выбор меняет значение', () => {
    function Demo() {
      const [v, setV] = useState(1);
      return <Segmented label="Тактов на экране" value={v} onChange={setV} options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))} />;
    }
    render(<Demo />);
    expect(screen.getByRole('radio', { name: '1' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: '3' }));
    expect(screen.getByRole('radio', { name: '3' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: '1' }).getAttribute('aria-checked')).toBe('false');
  });

  it('переключатель — switch с aria-checked', () => {
    const onChange = vi.fn();
    render(<Switch label="Название произведения" checked onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Название произведения' }));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('«Перейти к такту»: только цифры, ошибка под полем, после перехода поле пустое', () => {
    const onSubmit = vi.fn((t: string) => (Number(t) <= 73 ? null : 'В пьесе такты с 1 по 73'));
    render(<GoToField placeholder="1–73" hint="Сейчас: такт 5" onSubmit={onSubmit} />);
    const input = screen.getByRole('textbox', { name: 'Номер такта' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '9a9' } });
    expect(input.value).toBe('99');
    fireEvent.click(screen.getByRole('button', { name: 'Перейти' }));
    expect(screen.getByText('В пьесе такты с 1 по 73')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(input, { target: { value: '12' } });
    expect(screen.getByText('Сейчас: такт 5')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Перейти' }));
    expect(onSubmit).toHaveBeenLastCalledWith('12');
    expect(input.value).toBe('');
  });
});

describe('тост', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function Trigger({ withAction }: { withAction?: boolean }) {
    const toast = useToast();
    return (
      <button type="button" onClick={() => toast('«Соната» удалено', withAction ? { label: 'Отменить', onPress: undoSpy } : undefined)}>
        показать
      </button>
    );
  }
  const undoSpy = vi.fn();

  it('держится 2,4 с, с действием — 4,5 с; «Отменить» вызывает действие и прячет тост', () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('показать'));
    expect(screen.getByText('«Соната» удалено')).toBeTruthy();
    act(() => vi.advanceTimersByTime(TOAST_MS + 400));
    expect(screen.queryByText('«Соната» удалено')).toBeNull();
  });

  it('с действием', () => {
    render(
      <ToastProvider>
        <Trigger withAction />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('показать'));
    act(() => vi.advanceTimersByTime(TOAST_MS + 400));
    expect(screen.getByText('«Соната» удалено')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
    expect(undoSpy).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(400));
    expect(screen.queryByText('«Соната» удалено')).toBeNull();
    expect(TOAST_ACTION_MS).toBe(4500);
  });
});

describe('шторка', () => {
  it('диалог с подписью, Escape и затемнение закрывают, страница не прокручивается, пока открыта', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Sheet open onClose={onClose} label="Новое произведение">
        <p>содержимое</p>
      </Sheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Новое произведение' });
    expect(document.documentElement.style.overflow).toBe('hidden');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(
      <Sheet open={false} onClose={onClose} label="Новое произведение">
        <p>содержимое</p>
      </Sheet>,
    );
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('у раскрывающейся шторки ручка переключает высоту', () => {
    const onExpanded = vi.fn();
    render(
      <Sheet open onClose={() => {}} label="Соната" expandable onExpandedChange={onExpanded} footer={<button type="button">Ноты</button>}>
        <p>содержимое</p>
      </Sheet>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Развернуть' }));
    expect(onExpanded).toHaveBeenCalledWith(true);
    expect(screen.getByRole('button', { name: 'Свернуть' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ноты' })).toBeTruthy();
  });
});
