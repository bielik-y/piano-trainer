import { Session } from '@piano/contracts';

import { apiJson, apiSend } from './client';

/** GET /v1/auth/session: кто вошёл на этом устройстве (user = null — никто). */
export function fetchSession(): Promise<Session> {
  return apiJson(Session, '/auth/session');
}

/**
 * POST /v1/auth/login: войти по одной почте, без кода (решение 2026-12-11). Вход кодом из письма
 * (`/auth/code`, `/auth/verify`) сервер умеет, экран вернёт его позже.
 */
export function loginByEmail(email: string): Promise<Session> {
  return apiJson(Session, '/auth/login', { method: 'POST', body: { email } });
}

export function logout(): Promise<void> {
  return apiSend('/auth/logout', { method: 'POST' });
}
