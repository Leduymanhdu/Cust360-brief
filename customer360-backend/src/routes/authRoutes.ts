import { Router, Request, Response } from 'express';
import { loginUser } from '../services/authService.js';
import { validateLoginInput } from '../utils/security.js';
import { recordAuditLog } from '../utils/audit.js';
import { LoginRequest } from '../types/index.js';

const router = Router();

/**
 * POST /api/auth/login
 * Authenticate user against database, return JWT token.
 */
router.post('/login', async (req: Request, res: Response): Promise<void> => {
  const body = req.body as Partial<LoginRequest>;
  const { username_or_email, password } = body;

  // Input validation
  const { valid, error } = validateLoginInput(username_or_email, password);
  if (!valid) {
    res.status(400).json({
      success: false,
      error: 'VALIDATION_ERROR',
      message: error,
    });
    return;
  }

  const ipAddress =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0] ??
    req.socket.remoteAddress ??
    '127.0.0.1';

  const result = await loginUser(username_or_email!, password!);

  if (!result.success) {
    await recordAuditLog({
      action: 'USER_LOGIN_FAILED',
      resourceType: 'USER',
      ipAddress,
      metadata: { email: username_or_email, reason: result.message },
    });

    res.status(401).json({
      success: false,
      error: 'AUTH_FAILED',
      message: result.message,
    });
    return;
  }

  await recordAuditLog({
    userId: result.user!.id,
    action: 'USER_LOGIN_SUCCESS',
    resourceType: 'USER',
    resourceId: result.user!.id,
    ipAddress,
    metadata: { role: result.user!.role, email: result.user!.email },
  });

  res.status(200).json({
    success: true,
    message: result.message,
    token: result.token,
    user: result.user,
  });
});

/**
 * POST /api/auth/logout
 * Client-side logout — audit log only (JWT is stateless).
 */
router.post('/logout', async (req: Request, res: Response): Promise<void> => {
  const userId = req.body?.userId as string | undefined;

  await recordAuditLog({
    userId: userId ?? null,
    action: 'USER_LOGOUT',
    resourceType: 'USER',
    resourceId: userId,
    ipAddress:
      (req.headers['x-forwarded-for'] as string)?.split(',')[0] ??
      req.socket.remoteAddress ??
      '127.0.0.1',
  });

  res.status(200).json({ success: true, message: 'Đã đăng xuất.' });
});

export default router;
