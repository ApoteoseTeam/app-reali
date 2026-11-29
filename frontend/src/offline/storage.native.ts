import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import type { OfflineEntry } from './periods';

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
  opening ??= open().catch(error => {
    opening = undefined;
    throw error;
  });
  return opening;
}

export const offlineStore = {
  available: true,
  async read<T>(key: string): Promise<T | undefined> {
    const row = await (await database()).getFirstAsync<{ payload: string }>('SELECT payload FROM offline WHERE key = ?', key);
    return row ? JSON.parse(row.payload) as T : undefined;
  },
  async entries(prefix: string): Promise<OfflineEntry[]> {
    return (await database()).getAllAsync<OfflineEntry>(
      'SELECT substr(key, length(?) + 1) AS key, written FROM offline WHERE substr(key, 1, length(?)) = ? ORDER BY written DESC, key DESC',
      prefix, prefix, prefix,
    );
  },
  async records<T>(prefix: string): Promise<T[]> {
    const rows = await (await database()).getAllAsync<{ payload: string }>(
      'SELECT payload FROM offline WHERE substr(key, 1, length(?)) = ?', prefix, prefix,
    );
    return rows.map(row => JSON.parse(row.payload) as T);
  },
  async write(key: string, value: unknown, prefix?: string) {
    const db = await database();
    await db.runAsync('INSERT OR REPLACE INTO offline (key, payload, written) VALUES (?, ?, ?)', key, JSON.stringify(value), Date.now());
    if (prefix) {
      // Reserve the newest copy of each query in the current school within the same cache limit.
      await db.runAsync(`
        WITH school_data AS (
          SELECT key, written, substr(key, length(?) + 1) AS query
          FROM offline WHERE substr(key, 1, length(?)) = ?
        ), ranked AS (
          SELECT key, row_number() OVER (
            PARTITION BY CASE WHEN query LIKE 'history/%'
              THEN substr(query, length('history/YYYY-MM-DD/YYYY-MM-DD/') + 1)
              ELSE substr(query, 1, instr(query, '/') - 1) END
            ORDER BY written DESC, key DESC
          ) AS position FROM school_data
        )
        DELETE FROM offline WHERE key LIKE 'data:%' AND key NOT IN (
          SELECT key FROM offline WHERE key LIKE 'data:%'
          ORDER BY (key IN (SELECT key FROM ranked WHERE position = 1)) DESC, written DESC, key DESC
          LIMIT 120
        )
      `, prefix, prefix, prefix);
    }
  },
  async remove(key: string) { await (await database()).runAsync('DELETE FROM offline WHERE key = ?', key); },
  async clear() {
    await (await database()).runAsync(
      "DELETE FROM offline WHERE key NOT LIKE 'meal-queue:%' OR json_extract(payload, '$.confirmed') IS NOT NULL",
    );
  },
};
