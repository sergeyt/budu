import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createLinkCode,
  createUserLinkCode,
  createWebLoginToken,
  verifyLinkCode,
  verifyUserLinkCode,
  verifyWebLoginToken,
} from "@/lib/telegramLinkCode";

describe("telegramLinkCode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-06-01T12:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("round-trips placeId", () => {
    const code = createLinkCode("place_abc123");
    const result = verifyLinkCode(code);
    expect(result).toEqual({ ok: true, place_id: "place_abc123" });
  });

  it("returns malformed error when there is no payload separator", () => {
    expect(verifyLinkCode("nodot")).toEqual({
      ok: false,
      error: "Malformed code",
    });
  });

  it("returns malformed error when one segment is empty", () => {
    expect(verifyLinkCode("payload.")).toEqual({
      ok: false,
      error: "Malformed code",
    });
    expect(verifyLinkCode(".sig")).toEqual({
      ok: false,
      error: "Malformed code",
    });
  });

  it("rejects a tampered signature", () => {
    const code = createLinkCode("place_abc123");
    const [payload, sig] = code.split(".");
    // Flip one character in the signature.
    const flipped = sig.startsWith("A")
      ? `B${sig.slice(1)}`
      : `A${sig.slice(1)}`;
    expect(verifyLinkCode(`${payload}.${flipped}`)).toEqual({
      ok: false,
      error: "Bad signature",
    });
  });

  it("rejects a tampered payload", () => {
    const code = createLinkCode("place_abc123");
    const [payload, sig] = code.split(".");
    // Replacing payload with a different valid base64url payload should
    // fail signature verification (not be silently accepted).
    const otherPayload = createLinkCode("place_xyz999").split(".")[0];
    expect(otherPayload).not.toBe(payload);
    expect(verifyLinkCode(`${otherPayload}.${sig}`)).toEqual({
      ok: false,
      error: "Bad signature",
    });
  });

  it("rejects an expired code", () => {
    const code = createLinkCode("place_abc123", 60);
    vi.setSystemTime(new Date("2025-06-01T12:01:01.000Z"));
    expect(verifyLinkCode(code)).toEqual({
      ok: false,
      error: "Code expired",
    });
  });

  it("accepts a code that is right at the expiry boundary", () => {
    const code = createLinkCode("place_abc123", 60);
    vi.setSystemTime(new Date("2025-06-01T12:00:59.000Z"));
    expect(verifyLinkCode(code)).toEqual({
      ok: true,
      place_id: "place_abc123",
    });
  });

  it("round-trips userId for account link codes", () => {
    const code = createUserLinkCode("user_abc123");
    expect(verifyUserLinkCode(code)).toEqual({
      ok: true,
      user_id: "user_abc123",
    });
  });

  it("rejects place codes as user link codes and vice versa", () => {
    const placeCode = createLinkCode("place_abc123");
    const userCode = createUserLinkCode("user_abc123");
    expect(verifyUserLinkCode(placeCode)).toEqual({
      ok: false,
      error: "Invalid payload",
    });
    expect(verifyLinkCode(userCode)).toEqual({
      ok: false,
      error: "Invalid payload",
    });
  });

  it("rejects an expired user link code", () => {
    const code = createUserLinkCode("user_abc123", 60);
    vi.setSystemTime(new Date("2025-06-01T12:01:01.000Z"));
    expect(verifyUserLinkCode(code)).toEqual({
      ok: false,
      error: "Code expired",
    });
  });

  it("round-trips userId for web login tokens", () => {
    const token = createWebLoginToken("user_abc123");
    expect(verifyWebLoginToken(token)).toEqual({
      ok: true,
      user_id: "user_abc123",
    });
  });

  it("rejects place and user-link codes as web login tokens", () => {
    const placeCode = createLinkCode("place_abc123");
    const userCode = createUserLinkCode("user_abc123");
    const loginToken = createWebLoginToken("user_abc123");
    expect(verifyWebLoginToken(placeCode)).toEqual({
      ok: false,
      error: "Invalid payload",
    });
    expect(verifyWebLoginToken(userCode)).toEqual({
      ok: false,
      error: "Invalid payload",
    });
    expect(verifyLinkCode(loginToken)).toEqual({
      ok: false,
      error: "Invalid payload",
    });
    expect(verifyUserLinkCode(loginToken)).toEqual({
      ok: false,
      error: "Invalid payload",
    });
  });

  it("rejects an expired web login token", () => {
    const token = createWebLoginToken("user_abc123", 60);
    vi.setSystemTime(new Date("2025-06-01T12:01:01.000Z"));
    expect(verifyWebLoginToken(token)).toEqual({
      ok: false,
      error: "Code expired",
    });
  });
});
