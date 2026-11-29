import type { OfflineEntry } from './periods';

export const offlineStore = {
  available: false,
  async read<T>(_key: string): Promise<T | undefined> { return undefined; },
  async entries(_prefix: string): Promise<OfflineEntry[]> { return []; },
  async records<T>(_prefix: string): Promise<T[]> { return []; },
  async write(_key: string, _value: unknown, _prefix?: string): Promise<void> {},
  async remove(_key: string): Promise<void> {},
  async clear(): Promise<void> {},
};
