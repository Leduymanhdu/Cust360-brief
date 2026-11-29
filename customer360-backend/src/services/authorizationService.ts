import prisma from '../lib/prisma.js';

interface PermissionCheckResult {
  allowed: boolean;
  statusCode: 200 | 403;
  reason: string;
  action: string;
}

/**
 * Authorization Service — matches the sequence diagram:
 *   Briefing Orchestrator -> Authorization Service: Recheck current permissions
 *   Authorization Service -> PostgreSQL: Verify latest permission status
 *
 * Queries `user_account_access` table in DB instead of hardcoded set.
 */
export async function recheckPermissions(
  userId: string,
  accountId: string
): Promise<PermissionCheckResult> {
  const access = await prisma.userAccountAccess.findUnique({
    where: {
      userId_accountId: { userId, accountId },
    },
  });

  if (!access) {
    return {
      allowed: false,
      statusCode: 403,
      reason:
        'Quyền truy cập tài khoản đã bị thu hồi hoặc bạn không nằm trong danh sách phân quyền (Account Scope).',
      action: 'Display access revoked',
    };
  }

  return {
    allowed: true,
    statusCode: 200,
    reason: 'Permission valid',
    action: 'Record generation and validation events',
  };
}
