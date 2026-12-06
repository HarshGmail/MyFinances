import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createMMKV, deleteMMKV, existsMMKV, type MMKV } from 'react-native-mmkv';
import { getRandomValues } from 'react-native-quick-crypto';

export const SESSION_USER_KEY = 'myfinances.session.user';

const LEGACY_PLAINTEXT_STORE_ID = 'myfinances-app';
const ENCRYPTED_STORE_ID = 'myfinances-app-encrypted';
const EPHEMERAL_STORE_ID = 'myfinances-app-ephemeral';
const ENCRYPTION_KEY_ENTRY = 'myfinances.storage.encryption-key';
const ENCRYPTION_TYPE = 'AES-256';
const ENCRYPTION_KEY_LENGTH = 32;
const KEY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const SIX_BIT_MASK = 0b111111;
const KEY_ENTRY_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

type KeyLookup =
  | { status: 'found'; key: string }
  | { status: 'missing' }
  | { status: 'unreadable' };

function generateEncryptionKey(): string {
  const bytes = new Uint8Array(ENCRYPTION_KEY_LENGTH);
  getRandomValues(bytes);
  return Array.from(bytes, (byte) => KEY_ALPHABET[byte & SIX_BIT_MASK]).join('');
}

function lookUpEncryptionKey(): KeyLookup {
  try {
    const key = SecureStore.getItem(ENCRYPTION_KEY_ENTRY, KEY_ENTRY_OPTIONS);
    return key ? { status: 'found', key } : { status: 'missing' };
  } catch {
    return { status: 'unreadable' };
  }
}

function saveEncryptionKey(key: string): boolean {
  try {
    SecureStore.setItem(ENCRYPTION_KEY_ENTRY, key, KEY_ENTRY_OPTIONS);
    return true;
  } catch {
    return false;
  }
}

function openEncryptedStore(id: string, encryptionKey: string): MMKV {
  return createMMKV({ id, encryptionKey, encryptionType: ENCRYPTION_TYPE });
}

function deleteStoreIfPresent(id: string): void {
  if (existsMMKV(id)) deleteMMKV(id);
}

function openEphemeralStore(): MMKV {
  deleteStoreIfPresent(EPHEMERAL_STORE_ID);
  return openEncryptedStore(EPHEMERAL_STORE_ID, generateEncryptionKey());
}

function moveSessionUserAndWipeLegacyStore(target: MMKV): void {
  if (!existsMMKV(LEGACY_PLAINTEXT_STORE_ID)) return;
  const legacy = createMMKV({ id: LEGACY_PLAINTEXT_STORE_ID });
  const sessionUser = legacy.getString(SESSION_USER_KEY);
  if (sessionUser && !target.contains(SESSION_USER_KEY)) target.set(SESSION_USER_KEY, sessionUser);
  legacy.clearAll();
  deleteMMKV(LEGACY_PLAINTEXT_STORE_ID);
}

function openPersistentEncryptedStore(): MMKV | null {
  const lookup = lookUpEncryptionKey();
  if (lookup.status === 'found') return openEncryptedStore(ENCRYPTED_STORE_ID, lookup.key);
  if (lookup.status === 'unreadable') return null;

  const encryptionKey = generateEncryptionKey();
  if (!saveEncryptionKey(encryptionKey)) return null;
  deleteStoreIfPresent(ENCRYPTED_STORE_ID);
  return openEncryptedStore(ENCRYPTED_STORE_ID, encryptionKey);
}

function openAppStorage(): MMKV {
  if (Platform.OS === 'web') return createMMKV({ id: ENCRYPTED_STORE_ID });
  const storage = openPersistentEncryptedStore();
  if (!storage) return openEphemeralStore();
  moveSessionUserAndWipeLegacyStore(storage);
  return storage;
}

export const appStorage = openAppStorage();

export const asyncAppStorage = {
  getItem: async (key: string) => appStorage.getString(key) ?? null,
  setItem: async (key: string, value: string) => appStorage.set(key, value),
  removeItem: async (key: string) => {
    appStorage.remove(key);
  },
};
