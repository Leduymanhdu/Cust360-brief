import prisma from '../lib/prisma.js';

interface RecordAuditParams {
  userId?: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  ipAddress?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Record an audit log entry to the database.
 * Matches sequence diagram: 'Record generation and validation events' -> 'Save audit log'
 */
export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  const { userId, action, resourceType, resourceId, ipAddress, metadata } = params;

  try {
    await prisma.auditLog.create({
      data: {
        userId: userId ?? null,
        action,
        resourceType: resourceType ?? null,
        resourceId: resourceId ?? null,
        ipAddress: ipAddress ?? '127.0.0.1',
        metadata: metadata ?? {},
      },
    });
    console.log(
      `[AUDIT] action=${action} | resource=${resourceType}:${resourceId} | user=${userId}`
    );
  } catch (err) {
    // Audit failures must not break the main flow
    console.error('[AUDIT] Failed to write audit log:', err);
  }
}

/**
 * Retrieve the most recent audit log entries.
 */
export async function getRecentAuditLogs(limit = 20) {
  return prisma.auditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: { user: { select: { email: true, fullName: true } } },
  });
}
