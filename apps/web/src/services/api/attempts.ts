import { SavedAttempts, type Attempt } from '@piano/contracts';

import { apiJson } from './client';

/** POST /v1/attempts: пачка из очереди (до 50). Повтор того же id безопасен. */
export function saveAttempts(attempts: readonly Attempt[]): Promise<SavedAttempts> {
  return apiJson(SavedAttempts, '/attempts', { method: 'POST', body: { attempts } });
}
