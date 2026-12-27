import { loadConfig } from "@/config.ts";

/**
 * Port of lib/telegramLinkCode.ts using Web Crypto. Codes minted by the
 * Next app verify here as long as TELEGRAM_LINK_SECRET matches. The same
 * secret signs inline-keyboard callback_data (see callbackData.ts).
 *
 * Format: `<base64url(payload)>.<base64url(HMAC-SHA256(payload))>` where
 * payload is either:
 *   - place: `{"place_id":"...","exp":<unix-seconds>}`
 *   - user:  `{"kind":"user","user_id":"...","exp":<unix-seconds>}`
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let keyPromise: Promise<CryptoKey> | undefined;

function getKey(): Promise<CryptoKey> {
  if (!keyPromise) {
    const secret = loadConfig().TELEGRAM_LINK_SECRET;
    keyPromise = crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  }
  return keyPromise;
}

type Bytes = Uint8Array<ArrayBuffer>;

function copyBytes(src: ArrayBuffer | Uint8Array): Bytes {
  // Always return a Uint8Array whose backing buffer is a fresh ArrayBuffer
  // (not SharedArrayBuffer). Web Crypto wants `BufferSource` which in
  // strict TS narrows to ArrayBuffer-backed views only.
  const buf = src instanceof ArrayBuffer ? src : src.buffer;
  const len = src instanceof ArrayBuffer ? src.byteLength : src.byteLength;
  const out = new Uint8Array(new ArrayBuffer(len));
  out.set(
    new Uint8Array(buf, src instanceof ArrayBuffer ? 0 : src.byteOffset, len),
  );
  return out;
}

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromB64url(s: string): Bytes {
  let padded = s.replace(/-/g, "+").replace(/_/g, "/");
  while (padded.length % 4) padded += "=";
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function signPayload(obj: object): Promise<string> {
  const payload = copyBytes(encoder.encode(JSON.stringify(obj)));
  const sig = copyBytes(
    await crypto.subtle.sign("HMAC", await getKey(), payload),
  );
  return `${b64url(payload)}.${b64url(sig)}`;
}

async function verifySignedPayload(
  code: string,
): Promise<{ ok: true; payload: unknown } | { ok: false; error: string }> {
  const [p64, s64] = code.split(".");
  if (!p64 || !s64) return { ok: false, error: "Malformed code" };

  let payload: Bytes;
  let sig: Bytes;
  try {
    payload = fromB64url(p64);
    sig = fromB64url(s64);
  } catch {
    return { ok: false, error: "Malformed code" };
  }

  const expected = copyBytes(
    await crypto.subtle.sign("HMAC", await getKey(), payload),
  );
  if (!timingSafeEqual(sig, expected)) {
    return { ok: false, error: "Bad signature" };
  }

  try {
    return { ok: true, payload: JSON.parse(decoder.decode(payload)) };
  } catch {
    return { ok: false, error: "Invalid payload" };
  }
}

export async function createLinkCode(
  placeId: string,
  ttlSeconds: number = 15 * 60,
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return await signPayload({ place_id: placeId, exp });
}

export async function createUserLinkCode(
  userId: string,
  ttlSeconds: number = 15 * 60,
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return await signPayload({ kind: "user", user_id: userId, exp });
}

export type LinkVerifyResult =
  | { ok: true; place_id: string }
  | { ok: false; error: string };

export type UserLinkVerifyResult =
  | { ok: true; user_id: string }
  | { ok: false; error: string };

export async function verifyLinkCode(code: string): Promise<LinkVerifyResult> {
  const verified = await verifySignedPayload(code);
  if (!verified.ok) return verified;

  if (typeof verified.payload !== "object" || verified.payload === null) {
    return { ok: false, error: "Invalid payload" };
  }
  const parsed = verified.payload as {
    kind?: unknown;
    place_id?: unknown;
    exp?: unknown;
  };
  if (parsed.kind === "user") {
    return { ok: false, error: "Invalid payload" };
  }
  const placeId = typeof parsed.place_id === "string" ? parsed.place_id : null;
  const exp = typeof parsed.exp === "number" ? parsed.exp : null;
  if (!placeId || !exp) return { ok: false, error: "Invalid payload" };
  if (exp < Math.floor(Date.now() / 1000)) {
    return { ok: false, error: "Code expired" };
  }
  return { ok: true, place_id: placeId };
}

export async function verifyUserLinkCode(
  code: string,
): Promise<UserLinkVerifyResult> {
  const verified = await verifySignedPayload(code);
  if (!verified.ok) return verified;

  if (typeof verified.payload !== "object" || verified.payload === null) {
    return { ok: false, error: "Invalid payload" };
  }
  const parsed = verified.payload as {
    kind?: unknown;
    user_id?: unknown;
    exp?: unknown;
  };
  if (parsed.kind !== "user") {
    return { ok: false, error: "Invalid payload" };
  }
  const userId = typeof parsed.user_id === "string" ? parsed.user_id : null;
  const exp = typeof parsed.exp === "number" ? parsed.exp : null;
  if (!userId || !exp) return { ok: false, error: "Invalid payload" };
  if (exp < Math.floor(Date.now() / 1000)) {
    return { ok: false, error: "Code expired" };
  }
  return { ok: true, user_id: userId };
}
