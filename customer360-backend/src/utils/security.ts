import bcrypt from 'bcrypt';

const SALT_ROUNDS = 12;

/**
 * Hash a plain-text password using bcrypt.
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, SALT_ROUNDS);
}

/**
 * Verify a plain-text password against a stored bcrypt hash.
 */
export async function verifyPassword(
  plainPassword: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plainPassword, hash);
}

/**
 * Validate login input on the backend side.
 */
export function validateLoginInput(
  usernameOrEmail: string | undefined,
  password: string | undefined
): { valid: boolean; error?: string } {
  if (!usernameOrEmail || !usernameOrEmail.trim()) {
    return { valid: false, error: 'Tên tài khoản hoặc email không được để trống.' };
  }
  if (!password || !password.trim()) {
    return { valid: false, error: 'Mật khẩu không được để trống.' };
  }
  if (usernameOrEmail.trim().length < 3) {
    return { valid: false, error: 'Tên tài khoản hoặc email phải có ít nhất 3 ký tự.' };
  }
  return { valid: true };
}

/**
 * Sanitize a search query string.
 */
export function sanitizeSearchQuery(query: string | undefined): string {
  if (!query) return '';
  return query.trim().replace(/[<>"']/g, '');
}
