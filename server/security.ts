import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { AuthTokenPayload } from './types.ts';

// Use server-side JWT_SECRET env var when configured, otherwise generate an ephemeral CSPRNG key for the runtime.
const RUNTIME_JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuffer = Buffer.from(keyHex, 'hex');
    const derivedBuffer = crypto.scryptSync(password, salt, 64);
    if (keyBuffer.length !== derivedBuffer.length) return false;
    return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
  } catch {
    return false;
  }
}

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, RUNTIME_JWT_SECRET, {
    expiresIn: '12h',
    issuer: 'AssetCore-ITAM',
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, RUNTIME_JWT_SECRET, {
    issuer: 'AssetCore-ITAM',
  });
  if (typeof decoded === 'string' || !decoded) {
    throw new Error('Invalid token payload');
  }
  return {
    accountId: Number(decoded.accountId),
    companyId: decoded.companyId === null || decoded.companyId === undefined ? null : Number(decoded.companyId),
    role: decoded.role,
    email: String(decoded.email),
    fullName: String(decoded.fullName),
  };
}
