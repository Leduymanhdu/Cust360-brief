import prisma from '../lib/prisma.js';
import { verifyPassword } from '../utils/security.js';
import { signToken } from '../utils/jwt.js';
import { AuthUser, LoginResponse, UserRole } from '../types/index.js';

/**
 * Authenticate a user against the database.
 * - Looks up by email or username (email used as username in this system).
 * - Verifies bcrypt password hash.
 * - Returns a signed JWT on success.
 */
export async function loginUser(
  usernameOrEmail: string,
  password: string
): Promise<LoginResponse> {
  const identifier = usernameOrEmail.trim().toLowerCase();

  // Query user from database
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier }],
      isActive: true,
    },
  });

  if (!user) {
    return {
      success: false,
      message: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hoá.',
    };
  }

  // Check account lock
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return {
      success: false,
      message: `Tài khoản bị khoá tạm thời đến ${user.lockedUntil.toLocaleString('vi-VN')}. Vui lòng thử lại sau.`,
    };
  }

  // Verify password
  const isMatch = await verifyPassword(password, user.passwordHash);

  if (!isMatch) {
    // Increment failed login attempts
    const attempts = user.failedLoginAttempts + 1;
    const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil: lockUntil,
      },
    });

    return {
      success: false,
      message:
        attempts >= 5
          ? 'Tài khoản đã bị khoá 15 phút do đăng nhập sai quá nhiều lần.'
          : `Mật khẩu không chính xác. Còn ${5 - attempts} lần thử.`,
    };
  }

  // Reset failed attempts on success
  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  });

  const authUser: AuthUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role as UserRole,
    isActive: user.isActive,
  };

  const token = signToken({
    userId: user.id,
    email: user.email,
    role: user.role as UserRole,
  });

  return {
    success: true,
    message: 'Đăng nhập thành công.',
    token,
    user: authUser,
  };
}
