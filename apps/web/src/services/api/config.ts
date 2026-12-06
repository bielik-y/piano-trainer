/**
 * Адрес API. VITE_API_URL — явно; иначе тот же адрес, что и у страницы: dev-сервер Vite и
 * `pnpm serve:web` пересылают /v1/… на API. Телефон в MIDIWeb видит один адрес компьютера,
 * второй порт и CORS не нужны.
 */
export function apiBaseUrl(): string {
  const explicit = import.meta.env.VITE_API_URL;
  if (explicit) return explicit.replace(/\/+$/, '');
  return `${window.location.origin}/v1`;
}
