import { LoginCodeSent, Session } from '@piano/contracts';

import { apiJson, apiSend } from './client';

/** GET /v1/auth/session: кто вошёл на этом устройстве (user = null — никто). */
export function fetchSession(): Promise<Session> {
  return apiJson(Session, '/auth/session');
}

/** POST /v1/auth/code: прислать код из 6 цифр на почту. */
export function requestLoginCode(email: string): Promise<LoginCodeSent> {
  return apiJson(LoginCodeSent, '/auth/code', { method: 'POST', body: { email } });
}

/** POST /v1/auth/verify: войти по коду из письма. */
export function verifyLoginCode(email: string, code: string): Promise<Session> {
  return apiJson(Session, '/auth/verify', { method: 'POST', body: { email, code } });
}

export function logout(): Promise<void> {
  return apiSend('/auth/logout', { method: 'POST' });
}
