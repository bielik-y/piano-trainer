import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Orientation, PerScreen } from '@piano/notation-view/paging';

/** Настройки экрана «Ноты». Общие для всех пьес (docs/NOTES_SCREEN_PLAN.md §5). */
export type NotesSettings = {
  /** Тактов на экране: 1 или 2 (1,5 появится позже). */
  perScreen: PerScreen;
  /** Горизонтально — страницы со стрелками, вертикально — лента строк «как PDF». */
  orientation: Orientation;
  /** Показывать название пьесы в шапке. */
  showTitle: boolean;
};

export const DEFAULT_SETTINGS: NotesSettings = { perScreen: 2, orientation: 'horizontal', showTitle: true };

const STORAGE_KEY = 'notes-settings';

/** Читает сохранённое значение; всё непонятное (битый JSON, чужие значения) заменяет значениями по умолчанию. */
export function parseSettings(raw: string | null): NotesSettings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return DEFAULT_SETTINGS;
    const { perScreen, orientation, showTitle } = value as Record<string, unknown>;
    return {
      perScreen: perScreen === 1 || perScreen === 2 ? perScreen : DEFAULT_SETTINGS.perScreen,
      orientation: orientation === 'horizontal' || orientation === 'vertical' ? orientation : DEFAULT_SETTINGS.orientation,
      showTitle: typeof showTitle === 'boolean' ? showTitle : DEFAULT_SETTINGS.showTitle,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * Настройки экрана: читаются из AsyncStorage при входе, пишутся при каждом изменении.
 * Пока значения не прочитаны, loaded = false — ноты в это время не рисуем, чтобы не рисовать дважды.
 */
export function useNotesSettings() {
  const [settings, setSettings] = useState<NotesSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  // Изменение до окончания чтения не должно затираться прочитанным значением.
  const touched = useRef(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (cancelled) return;
        if (!touched.current) setSettings(parseSettings(raw));
      })
      .catch(() => {
        // Без хранилища работаем со значениями по умолчанию.
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const latest = useRef(settings);
  latest.current = settings;

  const update = useCallback((patch: Partial<NotesSettings>) => {
    touched.current = true;
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setSettings(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {
      // Не сохранилось — настройка действует до выхода с экрана.
    });
  }, []);

  return { settings, loaded, update };
}
