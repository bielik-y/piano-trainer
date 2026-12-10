import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '@/app/router';
import { resetDeviceToken, TOKEN_KEY } from '@/services/api/client';
import { ToastProvider } from '@/ui/toast';

import { TEST_SESSION } from './test-session';

type Call = { method: string; path: string; body: unknown };

/** Сервер: сессии нет, код 123456 верный. */
function mockApi() {
  const calls: Call[] = [];
  let user: (typeof TEST_SESSION)['user'] = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      const path = new URL(url).pathname;
      const body = init.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
      calls.push({ method, path, body });
      const json = (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
      if (path === '/v1/auth/session') return json({ user });
      if (path === '/v1/auth/code') return json({ expiresInSeconds: 600, resendAfterSeconds: 60 });
      if (path === '/v1/auth/verify') {
        if ((body as { code: string }).code !== '123456') {
          return json({ code: 'invalid_code', message: 'Неверный код. Осталось попыток: 4' }, 400);
        }
        user = TEST_SESSION.user;
        return json({ user });
      }
      if (path === '/v1/auth/logout') {
        user = null;
        return new Response(null, { status: 204 });
      }
      if (path === '/v1/pieces') return json({ items: [], nextCursor: null, serverTime: '2026-12-10T00:00:00.000Z' });
      if (path === '/v1/omr/jobs') return json({ items: [] });
      return json({ code: 'not_found', message: path }, 404);
    }),
  );
  return calls;
}

function renderApp(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(TOKEN_KEY, 'pt_test');
  resetDeviceToken();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('вход по почте', () => {
  it('без входа — экран входа; почта, неверный и верный код — библиотека', async () => {
    const calls = mockApi();
    renderApp();
    expect(await screen.findByRole('heading', { name: /Вход/ })).toBeTruthy();
    expect(document.title).toBe('Вход · Piano Trainer');

    const email = screen.getByLabelText('Почта');
    fireEvent.change(email, { target: { value: 'piano' } });
    fireEvent.click(screen.getByRole('button', { name: 'Получить код' }));
    expect(await screen.findByText('Проверьте адрес почты')).toBeTruthy();
    expect(calls.some((c) => c.path === '/v1/auth/code')).toBe(false);

    fireEvent.change(email, { target: { value: ' Me@Test.ru ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Получить код' }));
    expect(await screen.findByRole('heading', { name: /Код из письма/ })).toBeTruthy();
    expect(calls.find((c) => c.path === '/v1/auth/code')?.body).toEqual({ email: 'me@test.ru' });
    expect(screen.getByText('me@test.ru')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Новый код — через 1:00|Новый код — через 0:59/ })).toBeTruthy();

    const code = screen.getByLabelText('Код');
    fireEvent.change(code, { target: { value: '111111' } });
    expect(await screen.findByText('Неверный код. Осталось попыток: 4')).toBeTruthy();

    // Код из подсказки клавиатуры — с пробелами; лишнее отбрасывается, вход сразу.
    fireEvent.change(code, { target: { value: '123 456' } });
    expect(await screen.findByRole('heading', { name: /Библиотека/ })).toBeTruthy();
  });

  it('«Изменить почту» возвращает к первому шагу с той же почтой', async () => {
    mockApi();
    renderApp();
    fireEvent.change(await screen.findByLabelText('Почта'), { target: { value: 'me@test.ru' } });
    fireEvent.click(screen.getByRole('button', { name: 'Получить код' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Изменить почту' }));
    expect((screen.getByLabelText('Почта') as HTMLInputElement).value).toBe('me@test.ru');
  });

  it('профиль: почта и «Выйти» — снова экран входа', async () => {
    const calls = mockApi();
    renderApp();
    fireEvent.change(await screen.findByLabelText('Почта'), { target: { value: 'me@test.ru' } });
    fireEvent.click(screen.getByRole('button', { name: 'Получить код' }));
    fireEvent.change(await screen.findByLabelText('Код'), { target: { value: '123456' } });
    await screen.findByRole('heading', { name: /Библиотека/ });

    fireEvent.click(screen.getByRole('link', { name: /Профиль/ }));
    expect(await screen.findByText('me@test.ru')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
    expect(await screen.findByRole('heading', { name: /Вход/ })).toBeTruthy();
    await waitFor(() => expect(calls.some((c) => c.path === '/v1/auth/logout')).toBe(true));
  });

  it('сервер недоступен и сессии нет — «Нет связи» с «Повторить»', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    renderApp();
    expect(await screen.findByRole('heading', { name: /Нет связи с сервером/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeTruthy();
  });
});
