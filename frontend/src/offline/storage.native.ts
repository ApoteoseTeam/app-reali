import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

const keyName = 'reali.offline.key.v1';
const keyOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let opening: Promise<SQLiteDatabase> | undefined;

async function open() {
  let key = await SecureStore.getItemAsync(keyName, keyOptions);
  if (!key) {
    key = Array.from(await getRandomBytesAsync(32), value => value.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync(keyName, key, keyOptions);
  }
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('Chave local inválida.');
  const db = await openDatabaseAsync('reali-offline.db');
  try {
    if (!await db.getFirstAsync('PRAGMA cipher_version')) throw new Error('SQLCipher indisponível nesta build.');
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    await db.execAsync('CREATE TABLE IF NOT EXISTS offline (key TEXT PRIMARY KEY, payload TEXT NOT NULL, written INTEGER NOT NULL)');
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

function database() {
  opening ??= open();
  return opening;
}

export const offlineStore = {
  available: true,
  async read<T>(key: string): Promise<T | undefined> {
    const row = await (await database()).getFirstAsync<{ payload: string }>('SELECT payload FROM offline WHERE key = ?', key);
    return row ? JSON.parse(row.payload) as T : undefined;
  },
  async write(key: string, value: unknown) {
    const db = await database();
    await db.runAsync('INSERT OR REPLACE INTO offline (key, payload, written) VALUES (?, ?, ?)', key, JSON.stringify(value), Date.now());
    if (key.startsWith('data:')) {
      await db.runAsync("DELETE FROM offline WHERE key LIKE 'data:%' AND key NOT IN (SELECT key FROM offline WHERE key LIKE 'data:%' ORDER BY written DESC, key DESC LIMIT 120)");
    }
  },
  async remove(key: string) { await (await database()).runAsync('DELETE FROM offline WHERE key = ?', key); },
  async clear() { await (await database()).runAsync('DELETE FROM offline'); },
};
