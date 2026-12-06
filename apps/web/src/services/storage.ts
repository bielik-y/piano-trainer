/**
 * localStorage, который не падает: в приватном режиме и во встроенных браузерах хранилище бывает
 * недоступно или переполнено. Тогда значение живёт только до перезагрузки страницы.
 */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // см. описание выше
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // см. описание выше
    }
  },
};
