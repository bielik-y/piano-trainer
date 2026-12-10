import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { routes } from '@/app/router';
import { signedIn } from '@/features/auth/test-session';
import { instrument, resetInstrumentForTests, virtualInput } from '@/services/midi/instrument';
import { ToastProvider } from '@/ui/toast';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={signedIn(new QueryClient())}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return router;
}

const nextFrame = () => new Promise((r) => setTimeout(r, 30));

beforeEach(async () => {
  await instrument.disconnect();
  resetInstrumentForTests();
});

describe('инструмент', () => {
  it('без Web MIDI: подсказка про MIDIWeb, экранная клавиатура в разработке подключается и играет', async () => {
    renderAt('/instrument');
    expect(await screen.findByText(/нет Web MIDI/)).toBeTruthy();
    expect(screen.getByText('Не подключено')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Подключить: Экранная клавиатура' }));
    expect(await screen.findByText('Подключено · экран')).toBeTruthy();
    // Список устройств прячется, клавиатура и педаль нажимаются на экране.
    expect(screen.queryByText('Устройства')).toBeNull();
    act(() => virtualInput!.press(60, 90));
    await nextFrame();
    expect(screen.getByText('До 4 · C4')).toBeTruthy();
    expect(instrument.getState().keyboard.pressed.get(60)).toBe(90);
    fireEvent.click(screen.getByRole('button', { name: /Педаль/ }));
    await waitFor(() => expect(screen.getByText('Нажата')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Отключить' }));
    await waitFor(() => expect(screen.getByText('Не подключено')).toBeTruthy());
    expect(instrument.getState().keyboard.pressed.size).toBe(0);
  });

  it('профиль: строка инструмента со статусом ведёт на «Инструмент», статистика — «Скоро»', async () => {
    const router = renderAt('/profile');
    expect(await screen.findByText('Статистика')).toBeTruthy();
    expect(screen.getByText('Скоро')).toBeTruthy();
    expect(screen.getByText('Не подключено')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Инструмент/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/instrument'));
  });
});
