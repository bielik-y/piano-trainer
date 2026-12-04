/**
 * Токен устройства в вебе: expo-secure-store там нет, храним в localStorage браузера.
 * Токен анонимный и даёт доступ только к библиотеке этого устройства.
 */
export const tokenStore = {
  get: async (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: async (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Хранилище недоступно (приватный режим): токен проживёт до перезагрузки страницы.
    }
  },
  remove: async (key: string) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // см. set
    }
  },
};
