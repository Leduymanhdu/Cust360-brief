import { Request, Response, NextFunction } from 'express';
import { verifyToken, extractBearerToken } from '../utils/jwt.js';
import { JwtPayload, UserRole } from '../types/index.js';

// Extend Express Request with the authenticated user payload
declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

/**
 * Middleware: verify JWT token from Authorization header.
 * Attaches decoded payload to req.user on success.
 * Returns 401 if token is missing or invalid, 403 if expired.
 */
export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);

  if (!token) {
    res.status(401).json({
      success: false,
      error: 'MISSING_TOKEN',
      message: 'Yêu cầu token xác thực. Vui lòng đăng nhập.',
    });
    return;
  }

  try {
    const payload = verifyToken(token);
    req.user = payload;
    next();
  } catch (err: unknown) {
    const isExpired =
      err instanceof Error && err.name === 'TokenExpiredError';

    res.status(isExpired ? 403 : 401).json({
      success: false,
      error: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      message: isExpired
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : 'Token không hợp lệ hoặc đã bị giả mạo.',
    });
  }
}

/**
 * Middleware factory: restrict access to specific roles.
 * Must be used after `authenticate`.
 */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: 'UNAUTHENTICATED',
        message: 'Chưa xác thực người dùng.',
      });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: 'INSUFFICIENT_ROLE',
        message: `Vai trò '${req.user.role}' không có quyền thực hiện thao tác này. Yêu cầu: ${roles.join(' | ')}.`,
      });
      return;
    }

    next();
  };
}
