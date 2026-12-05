import { useCallback, useRef, useState } from 'react';

import type { Density, Flip } from '@piano/notation-view/paging';

import { storage } from '@/services/storage';

/**
 * Настройки экрана «Ноты». Общие для всех пьес. Ориентации в настройках нет: вид меняется
 * при повороте телефона (docs/REDESIGN.md §2).
 */
export type NotesSettings = {
  /** Тактов на экране: 1, 2 или 3. 3 бывает только горизонтально, вертикально считается как 2. */
  perScreen: Density;
  /** Листание горизонтально: кнопки или лента. */
  flip: Flip;
  /** Показывать название пьесы в шапке. */
  showTitle: boolean;
};

export const DEFAULT_SETTINGS: NotesSettings = { perScreen: 1, flip: 'pages', showTitle: true };

const STORAGE_KEY = 'notes-settings';

/** «1,5 такта» убрали: сохранённое 1,5 становится 2, как и считалось вертикально. */
function parsePerScreen(value: unknown): Density {
  if (value === 1 || value === 2 || value === 3) return value;
  if (value === 1.5) return 2;
  return DEFAULT_SETTINGS.perScreen;
}

/** Читает сохранённое значение; всё непонятное (битый JSON, чужие значения) заменяет значениями по умолчанию. */
export function parseSettings(raw: string | null): NotesSettings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return DEFAULT_SETTINGS;
    const { perScreen, flip, showTitle } = value as Record<string, unknown>;
    return {
      perScreen: parsePerScreen(perScreen),
      flip: flip === 'pages' || flip === 'ribbon' ? flip : DEFAULT_SETTINGS.flip,
      showTitle: typeof showTitle === 'boolean' ? showTitle : DEFAULT_SETTINGS.showTitle,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Настройки экрана: читаются из localStorage сразу, пишутся при каждом изменении. */
export function useNotesSettings() {
  const [settings, setSettings] = useState<NotesSettings>(() => parseSettings(storage.get(STORAGE_KEY)));
  const latest = useRef(settings);
  latest.current = settings;

  const update = useCallback((patch: Partial<NotesSettings>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setSettings(next);
    storage.set(STORAGE_KEY, JSON.stringify(next));
  }, []);

  return { settings, update };
}
