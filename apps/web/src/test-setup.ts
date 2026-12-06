import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * В Node 25+ есть свой глобальный localStorage (без --localstorage-file он undefined). Vitest не
 * перекрывает его хранилищем happy-dom, поэтому тестам даём простое хранилище в памяти.
 */
class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();

  get length(): number {
    return this.items.size;
  }

  clear(): void {
    this.items.clear();
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }
}

Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() });

// Testing Library чистит DOM после теста сама только с глобальными хуками Vitest (globals: true).
afterEach(() => cleanup());
