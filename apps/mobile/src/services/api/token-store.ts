import * as SecureStore from 'expo-secure-store';

/** Токен устройства в защищённом хранилище iOS/Android. В вебе — token-store.web.ts. */
export const tokenStore = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
