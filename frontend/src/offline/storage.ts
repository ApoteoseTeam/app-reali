export const offlineStore = {
  available: false,
  async read<T>(_key: string): Promise<T | undefined> { return undefined; },
  async write(_key: string, _value: unknown): Promise<void> {},
  async remove(_key: string): Promise<void> {},
  async clear(): Promise<void> {},
};
