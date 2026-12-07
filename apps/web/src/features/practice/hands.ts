import type { Hands } from '@piano/score-core';
import { useCallback, useState } from 'react';

import { storage } from '@/services/storage';

/** Какими руками играть в режиме игры — общий выбор для всех пьес. */
const STORAGE_KEY = 'practice-hands';

export const HANDS_OPTIONS: readonly { value: Hands; label: string }[] = [
  { value: 'R', label: 'Правая' },
  { value: 'L', label: 'Левая' },
  { value: 'RL', label: 'Обе' },
];

/** Подпись для плашки в шапке. */
export const HANDS_LABEL: Record<Hands, string> = { R: 'Правая рука', L: 'Левая рука', RL: 'Обе руки' };

export function parseHands(raw: string | null): Hands {
  return raw === 'R' || raw === 'L' || raw === 'RL' ? raw : 'RL';
}

export function usePracticeHands() {
  const [hands, setHands] = useState<Hands>(() => parseHands(storage.get(STORAGE_KEY)));
  const update = useCallback((next: Hands) => {
    setHands(next);
    storage.set(STORAGE_KEY, next);
  }, []);
  return { hands, setHands: update };
}
