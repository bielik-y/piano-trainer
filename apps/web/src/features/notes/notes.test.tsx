import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { NotationFrame, NOTATION_URL, type NotationHandle } from '@/services/notation/notation-frame';

import { ProgressScrub } from './progress-scrub';
import { DEFAULT_SETTINGS, parseSettings, useNotesSettings } from './settings';

describe('настройки нот', () => {
  it('разбор сохранённого: 1,5 такта становится 2, мусор — значения по умолчанию', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{битый')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ perScreen: 1.5, flip: 'ribbon', showTitle: false }))).toEqual({ perScreen: 2, flip: 'ribbon', showTitle: false });
    expect(parseSettings(JSON.stringify({ perScreen: 7, flip: 'x', showTitle: 'да' }))).toEqual(DEFAULT_SETTINGS);
  });

  it('читаются из localStorage сразу и пишутся при изменении', () => {
    localStorage.setItem('notes-settings', JSON.stringify({ perScreen: 3, flip: 'pages', showTitle: true }));
    const { result } = renderHook(() => useNotesSettings());
    expect(result.current.settings.perScreen).toBe(3);
    act(() => result.current.update({ flip: 'ribbon' }));
    expect(result.current.settings).toEqual({ perScreen: 3, flip: 'ribbon', showTitle: true });
    expect(JSON.parse(localStorage.getItem('notes-settings')!)).toEqual({ perScreen: 3, flip: 'ribbon', showTitle: true });
  });
});

describe('перемотка', () => {
  it('slider с текстом положения; стрелки — шаг вперёд и назад', () => {
    const onStep = vi.fn();
    render(<ProgressScrub fraction={0.25} count={20} labelFor={(i) => String(i + 1)} onSeek={() => {}} onStep={onStep} valueText="Такты 4–5 из 20" />);
    const slider = screen.getByRole('slider', { name: 'Положение в пьесе' });
    expect(slider.getAttribute('aria-valuetext')).toBe('Такты 4–5 из 20');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(onStep.mock.calls).toEqual([[1], [-1]]);
  });
});

describe('мост с бандлом нот', () => {
  it('сообщения до ready копятся и уходят по порядку; чужие сообщения не принимаются', () => {
    const ref = createRef<NotationHandle>();
    const onMessage = vi.fn();
    render(<NotationFrame ref={ref} onMessage={onMessage} onFailure={() => {}} />);
    const frame = screen.getByTitle('Ноты') as HTMLIFrameElement;
    expect(frame.getAttribute('src')).toBe(NOTATION_URL);
    const sent: unknown[] = [];
    // В happy-dom у iframe нет своего окна: подставляем окно бандла.
    const target = { postMessage: (data: string) => void sent.push(JSON.parse(data)) } as unknown as Window;
    Object.defineProperty(frame, 'contentWindow', { value: target });

    ref.current!.post({ type: 'load', musicXml: '<score/>' });
    ref.current!.post({ type: 'goToPage', page: 2 });
    expect(sent).toEqual([]);

    // Чужое окно с ready — не наш бандл.
    act(() => window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'ready', verovioVersion: 'x' }), source: window })));
    expect(sent).toEqual([]);
    expect(onMessage).not.toHaveBeenCalled();

    act(() => window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'ready', verovioVersion: '6.3' }), source: target })));
    expect(sent).toEqual([
      { type: 'load', musicXml: '<score/>' },
      { type: 'goToPage', page: 2 },
    ]);
    expect(onMessage).toHaveBeenCalledWith({ type: 'ready', verovioVersion: '6.3' });

    ref.current!.post({ type: 'autoScroll', direction: 1 });
    expect(sent).toHaveLength(3);
  });
});
