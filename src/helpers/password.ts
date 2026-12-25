import crypto from "node:crypto";
import { promisify } from "node:util";
import { ValidationError } from "../helpers/shared.js";

const pbkdf2Async = promisify(crypto.pbkdf2);

export const PASSWORD_ITERATIONS = 600_000;
export const PASSWORD_MIN_LENGTH = 10;
const KEY_LENGTH = 32; // SHA-256 = 32 bytes

export function validatePasswordPolicy(password: string): void {
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH) {
    throw new ValidationError(
      `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`
    );
  }
}

/**
 * Genera hash PBKDF2-HMAC-SHA256 compatible 1:1 con `src/auth/password.py` del escritorio:
 * `pbkdf2:sha256:600000$<32-hex-salt>$<64-hex-derived>`
 */
export async function hashPassword(
  password: string,
  iterations = PASSWORD_ITERATIONS
): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await pbkdf2Async(
    Buffer.from(password, "utf8"),
    Buffer.from(salt, "utf8"),
    iterations,
    KEY_LENGTH,
    "sha256"
  );
  return `pbkdf2:sha256:${iterations}$${salt}$${derived.toString("hex")}`;
}

/** Verifica una contraseña en tiempo constante contra hashes modernos o heredados. */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  try {
    if (!password || !storedHash) return false;

    if (storedHash.includes(":") && !storedHash.includes("$")) {
      const [saltHex, expectedHex] = storedHash.split(":", 2);
      if (!saltHex || !expectedHex) return false;
      const salt = Buffer.from(saltHex, "hex");
      const expected = Buffer.from(expectedHex, "hex");
      const actual = await pbkdf2Async(
        Buffer.from(password, "utf8"),
        salt,
        PASSWORD_ITERATIONS,
        KEY_LENGTH,
        "sha256"
      );
      if (actual.length !== expected.length) return false;
      return crypto.timingSafeEqual(actual, expected);
    }

    const parts = storedHash.split("$");
    if (parts.length !== 3) return false;
    const [prefix, salt, expectedHex] = parts;
    const iterStr = prefix.split(":").pop() ?? "";
    const iterations = Number.parseInt(iterStr, 10);
    if (!Number.isFinite(iterations) || iterations < 1 || !salt || !expectedHex) {
      return false;
    }

    const candidate = await pbkdf2Async(
      Buffer.from(password, "utf8"),
      Buffer.from(salt, "utf8"),
      iterations,
      KEY_LENGTH,
      "sha256"
    );
    const expected = Buffer.from(expectedHex, "hex");
    if (candidate.length !== expected.length) return false;
    return crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  return { rawToken, tokenHash: hashToken(rawToken) };
}
