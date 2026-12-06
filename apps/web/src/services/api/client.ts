import { ApiError, type ApiErrorCode, DeviceRegistration } from '@piano/contracts';

import { storage } from '../storage';
import { apiBaseUrl } from './config';

/** Схема контракта: zod-схема из @piano/contracts или что угодно с parse. */
type Schema<T> = { parse(value: unknown): T };

/** Токен анонимного устройства. Тот же ключ, что у прежней веб-версии на Expo: библиотека сохраняется. */
export const TOKEN_KEY = 'device-token';

/** Ошибка запроса к API: code из контракта, network — сервер недоступен, unknown — непонятный ответ. */
export class RequestError extends Error {
  constructor(
    readonly code: ApiErrorCode | 'network' | 'unknown',
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = 'RequestError';
  }
}

/**
 * Ответы, которые даёт не API, а прокси перед ним (dev-сервер Vite, serve-web), когда API не запущен:
 * для приложения это то же, что нет связи.
 */
const GATEWAY_STATUSES = new Set([502, 503, 504]);

let tokenPromise: Promise<string> | null = null;

/** Для тестов: забыть токен, полученный в этом запуске. */
export function resetDeviceToken(): void {
  tokenPromise = null;
}

async function register(): Promise<string> {
  const res = await rawFetch('/devices', { method: 'POST' });
  if (!res.ok) throw await toError(res);
  const { token } = DeviceRegistration.parse(await res.json());
  storage.set(TOKEN_KEY, token);
  return token;
}

/** Токен устройства: из localStorage или новая анонимная регистрация. Один на запуск. */
function deviceToken(): Promise<string> {
  tokenPromise ??= (async () => storage.get(TOKEN_KEY) ?? register())();
  tokenPromise.catch(() => {
    tokenPromise = null; // следующая попытка начнёт заново
  });
  return tokenPromise;
}

async function rawFetch(path: string, init: RequestInit): Promise<Response> {
  const url = apiBaseUrl() + path;
  try {
    return await fetch(url, init);
  } catch (e) {
    if (import.meta.env.DEV) console.warn(`[api] ${init.method ?? 'GET'} ${url}: ${String(e)}`);
    throw new RequestError('network', 'Нет связи с сервером');
  }
}

async function toError(res: Response): Promise<RequestError> {
  try {
    const body = ApiError.parse(await res.json());
    return new RequestError(body.code, body.message, res.status);
  } catch {
    if (GATEWAY_STATUSES.has(res.status)) {
      return new RequestError('network', 'Нет связи с сервером', res.status);
    }
    return new RequestError('unknown', `Ошибка сервера (${res.status})`, res.status);
  }
}

async function authorized(path: string, init: RequestInit): Promise<Response> {
  const send = async (token: string) =>
    rawFetch(path, {
      ...init,
      headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` },
    });
  let res = await send(await deviceToken());
  if (res.status === 401) {
    // Токен не узнали (база сервера сброшена) — регистрируемся заново, один раз.
    storage.remove(TOKEN_KEY);
    tokenPromise = null;
    res = await send(await deviceToken());
  }
  if (!res.ok) throw await toError(res);
  return res;
}

function jsonInit(method: string, body: unknown): RequestInit {
  return body === undefined
    ? { method }
    : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

/** Запрос с JSON-ответом, проверенным схемой контракта. */
export async function apiJson<T>(
  schema: Schema<T>,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await authorized(path, jsonInit(init.method ?? 'GET', init.body));
  return schema.parse(await res.json());
}

/** GET с текстовым ответом (например, MusicXML партитуры). */
export async function apiText(path: string): Promise<string> {
  const res = await authorized(path, { method: 'GET' });
  return res.text();
}

/** Запрос без тела ответа (204) или с ответом, который не нужен. */
export async function apiSend(path: string, init: { method: string; body?: unknown }): Promise<void> {
  await authorized(path, jsonInit(init.method, init.body));
}

/** multipart/form-data: Content-Type с boundary ставит сам браузер. */
export async function apiForm<T>(schema: Schema<T>, path: string, form: FormData): Promise<T> {
  const res = await authorized(path, { method: 'POST', body: form });
  return schema.parse(await res.json());
}
