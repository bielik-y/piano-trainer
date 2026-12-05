import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { ErrorScreen } from './error-screen';
import { PlaceholderScreen } from './placeholder-screen';

function Boom(): never {
  throw new Error('сломалось при отрисовке');
}

describe('каркас приложения', () => {
  it('ошибка отрисовки — экран «Что-то пошло не так» с выходом на главную, а не страница React Router', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const router = createMemoryRouter([{ errorElement: <ErrorScreen />, children: [{ path: '/', element: <Boom /> }] }]);
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('heading', { name: /Что-то пошло не так/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'На главную' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Обновить' })).toBeTruthy();
    expect(document.title).toBe('Ошибка · Piano Trainer');
    vi.restoreAllMocks();
  });

  it('заглушка вне вкладок — с «Назад» и заголовком вкладки', () => {
    const router = createMemoryRouter([{ path: '/', element: <PlaceholderScreen title="Практика" text="Режим ожидания." phase="Фаза 4" back="/" /> }]);
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('button', { name: 'Назад' })).toBeTruthy();
    expect(screen.getByText('Фаза 4')).toBeTruthy();
    expect(document.title).toBe('Практика · Piano Trainer');
  });
});
