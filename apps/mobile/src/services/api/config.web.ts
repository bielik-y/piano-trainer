/**
 * Адрес API в вебе. EXPO_PUBLIC_API_URL — явно; иначе тот же адрес, что и у страницы:
 * dev-сервер Expo пересылает /v1/… на API (apps/mobile/metro.config.js). Второй порт и CORS
 * не нужны — телефон в MIDIWeb видит только один адрес компьютера.
 */
export function apiBaseUrl(): string {
  const explicit = process.env.EXPO_PUBLIC_API_URL;
  if (explicit) return explicit.replace(/\/+$/, '');
  return `${window.location.origin}/v1`;
}

if (__DEV__) console.log(`[api] base ${apiBaseUrl()}`);
