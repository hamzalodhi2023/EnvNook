/**
 * EnvNook cryptography.
 *
 * Only standard primitives:
 *  - AES-256-GCM (Web Crypto)
 *  - Argon2id (hash-wasm, WASM build of the reference implementation)
 *  - HKDF-SHA-256 (Web Crypto)
 *
 * This module never talks to the network. It holds no global key state.
 * See SECURITY.md sections 2 and 3.
 */

const VERSION = 1;

export interface KdfParams {
  alg: 'argon2id';
  m: number; // KiB
  t: number; // iterations
  p: number; // parallelism
  v: number; // scheme version
}

export const KDF_PARAMS: KdfParams = { alg: 'argon2id', m: 65536, t: 3, p: 1, v: VERSION };

export interface WrappedKey {
  ct: string; // base64
  iv: string; // base64
  alg: 'AES-256-GCM';
  v: number;
}

export interface SealedValue {
  ct: string;
  iv: string;
  alg: 'AES-256-GCM';
  v: number;
}

/* ------------------------------------------------------------------ */
/* encoding                                                            */
/* ------------------------------------------------------------------ */

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function zeroize(bytes: Uint8Array | undefined): void {
  if (!bytes) return;
  bytes.fill(0);
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

/* ------------------------------------------------------------------ */
/* AES-256-GCM                                                         */
/* ------------------------------------------------------------------ */

async function importAesKey(raw: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  if (raw.length !== 32) throw new Error('Encryption key must be 32 bytes.');
  return crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, usages);
}

function aadBuffer(aad: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(aad);
}

export async function seal(key: Uint8Array, plaintext: string, aad: string): Promise<SealedValue> {
  const iv = randomBytes(12);
  const cryptoKey = await importAesKey(key, ['encrypt']);
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aadBuffer(aad), tagLength: 128 },
    cryptoKey,
    new TextEncoder().encode(plaintext) as BufferSource,
  );
  return { ct: toBase64(new Uint8Array(ct)), iv: toBase64(iv), alg: 'AES-256-GCM', v: VERSION };
}

export async function open(key: Uint8Array, sealed: SealedValue, aad: string): Promise<string> {
  const cryptoKey = await importAesKey(key, ['decrypt']);
  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(sealed.iv) as BufferSource,
        additionalData: aadBuffer(aad),
        tagLength: 128,
      },
      cryptoKey,
      fromBase64(sealed.ct) as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('Decryption failed. The passphrase is wrong or the data was changed.');
  }
}

async function wrapRaw(dek: Uint8Array, kek: Uint8Array, aad: string): Promise<WrappedKey> {
  const sealed = await seal(kek, toBase64(dek), aad);
  return { ct: sealed.ct, iv: sealed.iv, alg: 'AES-256-GCM', v: VERSION };
}

async function unwrapRaw(wrapped: WrappedKey, kek: Uint8Array, aad: string): Promise<Uint8Array> {
  const value = await open(kek, wrapped, aad);
  const dek = fromBase64(value);
  if (dek.length !== 32) throw new Error('Wrapped key has an invalid length.');
  return dek;
}

/* ------------------------------------------------------------------ */
/* key derivation                                                      */
/* ------------------------------------------------------------------ */

export async function deriveKek(passphrase: string, salt: Uint8Array, params: KdfParams = KDF_PARAMS): Promise<Uint8Array> {
  if (passphrase.length < 12) throw new Error('The passphrase must have at least 12 characters.');
  const { argon2id } = await import('hash-wasm');
  const hash = await argon2id({
    password: passphrase,
    salt,
    parallelism: params.p,
    iterations: params.t,
    memorySize: params.m,
    hashLength: 32,
    outputType: 'binary',
  });
  return new Uint8Array(hash);
}

export async function deriveRecoveryKek(recoveryRaw: Uint8Array, salt: Uint8Array): Promise<Uint8Array> {
  if (recoveryRaw.length !== 32) throw new Error('Recovery key must be 32 bytes.');
  const base = await crypto.subtle.importKey('raw', recoveryRaw as BufferSource, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: salt as BufferSource,
      info: new TextEncoder().encode('envnook:recovery:v1') as BufferSource,
    },
    base,
    256,
  );
  return new Uint8Array(bits);
}

/* ------------------------------------------------------------------ */
/* AAD helpers (bind ciphertext to owner, row and version)             */
/* ------------------------------------------------------------------ */

export function wrapAad(userId: string, purpose: 'vault' | 'recovery' | 'dek'): string {
  return `envnook:wrap:v${VERSION}:${userId}:${purpose}`;
}

export function vaultAad(userId: string): string {
  return `envnook:vault:v${VERSION}|${userId}`;
}

export function environmentAad(userId: string, environmentId: string, version: number): string {
  return `envnook:env:v${VERSION}|${userId}|${environmentId}|${version}`;
}

export function variableAad(userId: string, environmentId: string, name: string, valueVersion: number): string {
  return `envnook:var:v${VERSION}|${userId}|${environmentId}|${name.toUpperCase()}|${valueVersion}`;
}

/* ------------------------------------------------------------------ */
/* vault keys                                                          */
/* ------------------------------------------------------------------ */

export interface NewVaultKey {
  vaultKey: Uint8Array;
  passphraseSalt: Uint8Array;
  wrapped: WrappedKey;
}

export async function createVaultKey(passphrase: string, userId: string): Promise<NewVaultKey> {
  const vaultKey = randomBytes(32);
  const passphraseSalt = randomBytes(32);
  const kek = await deriveKek(passphrase, passphraseSalt);
  const wrapped = await wrapRaw(vaultKey, kek, wrapAad(userId, 'vault'));
  zeroize(kek);
  return { vaultKey, passphraseSalt, wrapped };
}

export async function unlockVaultKey(
  passphrase: string,
  wrapped: WrappedKey,
  saltB64: string,
  userId: string,
  params: KdfParams = KDF_PARAMS,
): Promise<Uint8Array> {
  const kek = await deriveKek(passphrase, fromBase64(saltB64), params);
  try {
    return await unwrapRaw(wrapped, kek, wrapAad(userId, 'vault'));
  } finally {
    zeroize(kek);
  }
}

/* ------------------------------------------------------------------ */
/* recovery key                                                        */
/* ------------------------------------------------------------------ */

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function encodeRecoveryKey(raw: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of raw) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)?.join('-') ?? out;
}

export function decodeRecoveryKey(formatted: string): Uint8Array {
  const cleaned = formatted.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of cleaned) {
    const index = CROCKFORD.indexOf(char);
    if (index === -1) throw new Error('Recovery key contains an invalid character.');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const out = new Uint8Array(bytes);
  if (out.length !== 32) throw new Error('Recovery key has an invalid length.');
  return out;
}

export interface NewRecoveryKey {
  raw: Uint8Array;
  formatted: string;
  salt: Uint8Array;
  wrapped: WrappedKey;
}

export async function createRecoveryKey(vaultKey: Uint8Array, userId: string): Promise<NewRecoveryKey> {
  const raw = randomBytes(32);
  const salt = randomBytes(32);
  const kek = await deriveRecoveryKek(raw, salt);
  const wrapped = await wrapRaw(vaultKey, kek, wrapAad(userId, 'recovery'));
  zeroize(kek);
  return { raw, formatted: encodeRecoveryKey(raw), salt, wrapped };
}

export async function unlockVaultKeyWithRecovery(
  formattedRecoveryKey: string,
  wrapped: WrappedKey,
  saltB64: string,
  userId: string,
): Promise<Uint8Array> {
  const raw = decodeRecoveryKey(formattedRecoveryKey);
  const kek = await deriveRecoveryKek(raw, fromBase64(saltB64));
  try {
    return await unwrapRaw(wrapped, kek, wrapAad(userId, 'recovery'));
  } finally {
    zeroize(kek);
    zeroize(raw);
  }
}

/* ------------------------------------------------------------------ */
/* per-environment data keys and payloads                              */
/* ------------------------------------------------------------------ */

export interface NewEnvKey {
  dek: Uint8Array;
  wrapped: WrappedKey;
}

export async function createEnvironmentKey(vaultKey: Uint8Array, userId: string): Promise<NewEnvKey> {
  const dek = randomBytes(32);
  const wrapped = await wrapRaw(dek, vaultKey, `${wrapAad(userId, 'dek')}`);
  return { dek, wrapped };
}

export async function unwrapEnvironmentKey(
  wrapped: WrappedKey,
  vaultKey: Uint8Array,
  userId: string,
): Promise<Uint8Array> {
  return unwrapRaw(wrapped, vaultKey, `${wrapAad(userId, 'dek')}`);
}

export interface SealedEnvironment {
  ciphertext: string;
  iv: string;
  alg: 'AES-256-GCM';
  encVersion: number;
}

export async function sealEnvironment(
  values: Record<string, string>,
  dek: Uint8Array,
  userId: string,
  environmentId: string,
  version: number,
): Promise<SealedEnvironment> {
  const payload = JSON.stringify({ v: 1, values });
  const sealed = await seal(dek, payload, environmentAad(userId, environmentId, version));
  return { ciphertext: sealed.ct, iv: sealed.iv, alg: 'AES-256-GCM', encVersion: VERSION };
}

export async function openEnvironment(
  sealed: { ciphertext: string; iv: string },
  dek: Uint8Array,
  userId: string,
  environmentId: string,
  version: number,
): Promise<Record<string, string>> {
  const plain = await open(
    dek,
    { ct: sealed.ciphertext, iv: sealed.iv, alg: 'AES-256-GCM', v: VERSION },
    environmentAad(userId, environmentId, version),
  );
  const parsed = JSON.parse(plain) as { v?: number; values?: Record<string, string> };
  if (!parsed || typeof parsed !== 'object' || !parsed.values) {
    throw new Error('Decrypted environment payload has an unexpected shape.');
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed.values)) {
    if (typeof value !== 'string') throw new Error('Decrypted environment payload has a non-text value.');
    out[key] = value;
  }
  return out;
}

export async function sealVariable(
  value: string,
  dek: Uint8Array,
  userId: string,
  environmentId: string,
  name: string,
  valueVersion: number,
): Promise<SealedValue> {
  return seal(dek, value, variableAad(userId, environmentId, name, valueVersion));
}
