const DB_NAME = 'reishi-vault';
const STORE_NAME = 'keys';
const PAYLOAD_PREFIX = 'vault1:';
const IV_BYTES = 12;
const ITERATIONS = 250000;

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is not available'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
    });
  }
  return dbPromise;
}

function runStore(mode, action) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error || (request && request.error));
    transaction.onabort = () => reject(transaction.error || new Error('Vault storage was aborted'));
  }));
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export { bytesToBase64, base64ToBytes };

export function isVaultPayload(value) {
  return typeof value === 'string' && value.startsWith(PAYLOAD_PREFIX);
}

export async function getVaultKey(room) {
  const key = await runStore('readonly', (store) => store.get(room));
  return key || null;
}

export async function removeVaultKey(room) {
  await runStore('readwrite', (store) => store.delete(room));
}

export async function deriveVaultKey(room, passphrase) {
  const subtle = crypto.subtle;
  const encoder = new TextEncoder();
  const salt = await subtle.digest('SHA-256', encoder.encode(`reishi-vault:${room}`));
  const material = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function saveVaultKey(room, key) {
  await runStore('readwrite', (store) => store.put(key, room));
}

export async function encryptText(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return `${PAYLOAD_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipher))}`;
}

export async function decryptText(key, payload) {
  if (!isVaultPayload(payload)) throw new Error('Not a vault message');
  const [ivPart, cipherPart] = payload.slice(PAYLOAD_PREFIX.length).split(':');
  if (!ivPart || !cipherPart) throw new Error('Vault message is malformed');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(ivPart) },
    key,
    base64ToBytes(cipherPart),
  );
  return new TextDecoder().decode(plain);
}

export async function encryptBytes(key, buffer) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, buffer));
  const output = new Uint8Array(iv.length + cipher.length);
  output.set(iv, 0);
  output.set(cipher, iv.length);
  return output;
}

export async function decryptBytes(key, bytes) {
  if (bytes.length < IV_BYTES + 1) throw new Error('Vault attachment is malformed');
  const iv = bytes.subarray(0, IV_BYTES);
  const cipher = bytes.subarray(IV_BYTES);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
}
