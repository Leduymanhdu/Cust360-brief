import jwt from 'jsonwebtoken';
import { JwtPayload, UserRole } from '../types/index.js';

const JWT_SECRET = process.env.JWT_SECRET ?? 'fallback-secret-change-in-prod';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '8h';

/**
 * Sign and return a JWT token for an authenticated user.
 */
export function signToken(payload: {
  userId: string;
  email: string;
  role: UserRole;
}): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN } as jwt.SignOptions);
}

/**
 * Verify a JWT token and return its decoded payload.
 * Throws if expired or invalid.
 */
export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

/**
 * Extract the Bearer token from an Authorization header value.
 */
export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim();
}
