/**
 * Pure Web Crypto API implementation of Web Push VAPID (RFC 8292 ES256 JWT)
 * and aes128gcm payload encryption (RFC 8291 / RFC 8188).
 *
 * Strictly isomorphic for Cloudflare Workers and Node 24+:
 * ZERO `web-push`, ZERO `node:crypto`, ZERO `Buffer`.
 */

const textEncoder = new TextEncoder();

// Valid P-256 keypair used ONLY as a non-production dev/test fallback when env vars are unset.
const DEV_FALLBACK_VAPID_PUBLIC_KEY =
  "BOgcPfPOyioyIsZsjdG1KwKUIpViMuE4pzYXGATMdGRssu_24NBc1YMUwNi31V7JxzlmJOAnlYuB38nGsi-DcqI";
const DEV_FALLBACK_VAPID_PRIVATE_KEY =
  "uM7PmU89PPDtFwOIvfGoPG7SDqNhvfQHv5RUuyjRQLM";
const DEV_FALLBACK_VAPID_SUBJECT = "mailto:ops@chittat.hk";

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface VapidAuthHeaderInput {
  endpoint: string;
  subject: string;
  publicKeyBase64Url: string;
  privateKeyBase64Url: string;
  ttlSeconds?: number;
  nowSeconds?: number;
}

export interface VapidAuthHeaderResult {
  authorization: string;
  jwt: string;
  cryptoKey: string;
}

export interface EncryptWebPushPayloadInput {
  payload: string | Record<string, unknown>;
  p256dhBase64Url: string;
  authBase64Url: string;
}

export interface WebPushSubscriptionTarget {
  endpoint: string;
  p256dhKey: string;
  authKey: string;
}

export interface DeliverWebPushInput {
  subscription: WebPushSubscriptionTarget;
  payload: string | Record<string, unknown>;
  vapid?: VapidConfig;
  ttlSeconds?: number;
  fetchImpl?: typeof globalThis.fetch;
}

export interface DeliverWebPushResult {
  ok: boolean;
  status: number;
  expired: boolean;
}

function readEnvVar(key: string): string {
  const envObj =
    typeof process !== "undefined" && process.env
      ? process.env
      : (undefined as Record<string, string | undefined> | undefined);
  const value = envObj?.[key];
  return typeof value === "string" ? value.trim() : "";
}

export function getVapidConfig(): VapidConfig {
  const publicKey = readEnvVar("VAPID_PUBLIC_KEY");
  const privateKey = readEnvVar("VAPID_PRIVATE_KEY");
  const subject = readEnvVar("VAPID_SUBJECT") || DEV_FALLBACK_VAPID_SUBJECT;

  if (publicKey && privateKey) {
    return { publicKey, privateKey, subject };
  }

  const nodeEnv = readEnvVar("NODE_ENV");
  if (nodeEnv === "production" && !readEnvVar("ALLOW_DEV_VAPID_FALLBACK")) {
    throw new Error("Production VAPID configuration requires both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY");
  }

  return {
    publicKey: DEV_FALLBACK_VAPID_PUBLIC_KEY,
    privateKey: DEV_FALLBACK_VAPID_PRIVATE_KEY,
    subject,
  };
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(input: string): Uint8Array {
  const trimmed = input.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) {
    throw new Error("Invalid Base64URL string");
  }
  const padded = trimmed.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (trimmed.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.length;
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function encodeBase64UrlJson(value: Record<string, unknown>): string {
  return bytesToBase64Url(textEncoder.encode(JSON.stringify(value)));
}

function buildVapidPrivateJwk(publicKeyBase64Url: string, privateKeyBase64Url: string): JsonWebKey {
  const pubBytes = base64UrlToBytes(publicKeyBase64Url);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error("VAPID public key must be a 65-byte uncompressed P-256 point");
  }
  const privBytes = base64UrlToBytes(privateKeyBase64Url);
  if (privBytes.length !== 32) {
    throw new Error("VAPID private key must be a 32-byte P-256 scalar");
  }
  return {
    kty: "EC",
    crv: "P-256",
    x: bytesToBase64Url(pubBytes.subarray(1, 33)),
    y: bytesToBase64Url(pubBytes.subarray(33, 65)),
    d: bytesToBase64Url(privBytes),
    ext: true,
  };
}

export async function buildVapidAuthHeader(
  input: VapidAuthHeaderInput,
): Promise<VapidAuthHeaderResult> {
  const subtle = globalThis.crypto.subtle;
  const origin = new URL(input.endpoint).origin;
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttlSeconds = Math.min(Math.max(60, input.ttlSeconds ?? 12 * 3600), 24 * 3600);

  const headerSegment = encodeBase64UrlJson({ typ: "JWT", alg: "ES256" });
  const payloadSegment = encodeBase64UrlJson({
    aud: origin,
    exp: Math.floor(nowSeconds + ttlSeconds),
    sub: input.subject,
  });
  const signingInput = `${headerSegment}.${payloadSegment}`;

  const jwk = buildVapidPrivateJwk(input.publicKeyBase64Url, input.privateKeyBase64Url);
  const signingKey = await subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );

  // Web Crypto ECDSA returns raw 64-byte IEEE P1363 (r || s), matching JWS ES256 directly.
  const signatureBuffer = await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    toArrayBuffer(textEncoder.encode(signingInput)),
  );
  const signatureSegment = bytesToBase64Url(new Uint8Array(signatureBuffer));
  const jwt = `${signingInput}.${signatureSegment}`;

  return {
    authorization: `vapid t=${jwt}, k=${input.publicKeyBase64Url}`,
    jwt,
    cryptoKey: `p256ecdsa=${input.publicKeyBase64Url}`,
  };
}

async function hmacSha256(keyBytes: Uint8Array, dataBytes: Uint8Array): Promise<Uint8Array> {
  const subtle = globalThis.crypto.subtle;
  const hmacKey = await subtle.importKey(
    "raw",
    toArrayBuffer(keyBytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await subtle.sign("HMAC", hmacKey, toArrayBuffer(dataBytes));
  return new Uint8Array(signature);
}

async function hkdfExtract(salt: Uint8Array, ikm: Uint8Array): Promise<Uint8Array> {
  return hmacSha256(salt, ikm);
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  if (length <= 0 || length > 32) {
    throw new Error("HKDF expand length must be between 1 and 32 bytes");
  }
  const block = await hmacSha256(prk, concatBytes(info, new Uint8Array([0x01])));
  return block.subarray(0, length);
}

/**
 * Encrypts a Web Push payload according to RFC 8291 (aes128gcm content coding)
 * and RFC 8188 (Encrypted Content-Encoding for HTTP).
 */
export async function encryptWebPushPayload(
  input: EncryptWebPushPayloadInput,
): Promise<Uint8Array> {
  const subtle = globalThis.crypto.subtle;
  const uaPublicKeyBytes = base64UrlToBytes(input.p256dhBase64Url);
  if (uaPublicKeyBytes.length !== 65 || uaPublicKeyBytes[0] !== 0x04) {
    throw new Error("Subscriber p256dh key must be a 65-byte uncompressed P-256 public key");
  }
  const authSecretBytes = base64UrlToBytes(input.authBase64Url);
  if (authSecretBytes.length !== 16) {
    throw new Error("Subscriber auth secret must be 16 bytes");
  }

  const asKeyPair = await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const asPublicKeyBytes = new Uint8Array(await subtle.exportKey("raw", asKeyPair.publicKey));

  const uaPublicKey = await subtle.importKey(
    "raw",
    toArrayBuffer(uaPublicKeyBytes),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  const ecdhSecret = new Uint8Array(
    await subtle.deriveBits({ name: "ECDH", public: uaPublicKey }, asKeyPair.privateKey, 256),
  );

  // RFC 8291 Section 3.3: IKM derivation
  const prkKey = await hkdfExtract(authSecretBytes, ecdhSecret);
  const keyInfo = concatBytes(
    textEncoder.encode("WebPush: info\0"),
    uaPublicKeyBytes,
    asPublicKeyBytes,
  );
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  // RFC 8291 Section 3.4: CEK (16 bytes) and Nonce (12 bytes)
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);

  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, textEncoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdfExpand(prk, textEncoder.encode("Content-Encoding: nonce\0"), 12);

  // RFC 8188 Section 2: plaintext || 0x02 delimiter
  const payloadString =
    typeof input.payload === "string" ? input.payload : JSON.stringify(input.payload);
  const paddedPlaintext = concatBytes(textEncoder.encode(payloadString), new Uint8Array([0x02]));

  const aesKey = await subtle.importKey(
    "raw",
    toArrayBuffer(cek),
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const ciphertext = new Uint8Array(
    await subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(nonce) },
      aesKey,
      toArrayBuffer(paddedPlaintext),
    ),
  );

  // RFC 8188 Section 2.1 header: salt(16) || rs(4, 4096) || idlen(1, 65) || keyid(65) || ciphertext
  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);

  return concatBytes(
    salt,
    rsBytes,
    new Uint8Array([asPublicKeyBytes.length]),
    asPublicKeyBytes,
    ciphertext,
  );
}

export async function deliverWebPushMessage(
  input: DeliverWebPushInput,
): Promise<DeliverWebPushResult> {
  const vapidConfig = input.vapid ?? getVapidConfig();
  const ttlSeconds = input.ttlSeconds ?? 86400;
  const fetchImpl = input.fetchImpl ?? globalThis.fetch;

  const vapidHeader = await buildVapidAuthHeader({
    endpoint: input.subscription.endpoint,
    subject: vapidConfig.subject,
    publicKeyBase64Url: vapidConfig.publicKey,
    privateKeyBase64Url: vapidConfig.privateKey,
  });

  const encryptedBody = await encryptWebPushPayload({
    payload: input.payload,
    p256dhBase64Url: input.subscription.p256dhKey,
    authBase64Url: input.subscription.authKey,
  });

  const response = await fetchImpl(input.subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: vapidHeader.authorization,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(ttlSeconds),
    },
    body: toArrayBuffer(encryptedBody),
  });

  return {
    ok: response.ok,
    status: response.status,
    expired: response.status === 404 || response.status === 410,
  };
}
