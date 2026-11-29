import { Router, Request, Response } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { recheckPermissions } from '../services/authorizationService.js';
import { recordAuditLog, getRecentAuditLogs } from '../utils/audit.js';
import { sanitizeSearchQuery } from '../utils/security.js';
import { BriefingResult, AccountResult } from '../types/index.js';

const router = Router();

/**
 * GET /api/accounts/search
 * Search accounts by legal name, tax code, or industry.
 * Requires authentication. Results scoped to user's account access.
 */
router.get(
  '/search',
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    const query = sanitizeSearchQuery(req.query['query'] as string | undefined);
    const userId = req.user!.userId;

    // Build where clause — only accounts the user has access to
    const whereClause = query
      ? {
          userAccess: { some: { userId } },
          OR: [
            { legalName: { contains: query, mode: 'insensitive' as const } },
            { taxCode: { contains: query, mode: 'insensitive' as const } },
            { industry: { contains: query, mode: 'insensitive' as const } },
          ],
        }
      : { userAccess: { some: { userId } } };

    const accounts = await prisma.account.findMany({
      where: whereClause,
      include: {
        sites: { select: { id: true, siteName: true, address: true } },
        userAccess: { where: { userId }, select: { userId: true } },
      },
      orderBy: { legalName: 'asc' },
    });

    const data: AccountResult[] = accounts.map((acc) => ({
      id: acc.id,
      legal_name: acc.legalName,
      tax_code: acc.taxCode,
      industry: acc.industry,
      status: acc.status,
      has_permission: acc.userAccess.length > 0,
      sites: acc.sites.map((s) => ({
        id: s.id,
        site_name: s.siteName,
        address: s.address,
      })),
    }));

    res.status(200).json({
      success: true,
      query,
      total: data.length,
      data,
      message:
        data.length > 0
          ? `Tìm thấy ${data.length} tài khoản phù hợp.`
          : 'Không tìm thấy tài khoản phù hợp.',
    });
  }
);

/**
 * GET /api/accounts/:accountId/briefing
 * Sequence Diagram flow:
 *   1. Recheck permissions (Authorization Service -> PostgreSQL)
 *   2a. [Permission revoked] -> HTTP 403
 *   2b. [Permission still valid] -> HTTP 200 + Briefing + warnings
 *
 * Requires authentication. ADMIN and SALES roles allowed.
 */
router.get(
  '/:accountId/briefing',
  authenticate,
  requireRole('ADMIN', 'SALES', 'SERVICE'),
  async (req: Request, res: Response): Promise<void> => {
    const { accountId } = req.params;
    const userId = req.user!.userId;
    const ipAddress =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0] ??
      req.socket.remoteAddress ??
      '127.0.0.1';

    // Find account
    const account = await prisma.account.findUnique({
      where: { id: accountId },
      include: {
        sites: { select: { id: true, siteName: true, address: true } },
      },
    });

    if (!account) {
      res.status(404).json({
        success: false,
        error: 'NOT_FOUND',
        message: 'Không tìm thấy tài khoản với mã đã chỉ định.',
      });
      return;
    }

    // Step 1 & 2: Recheck current permissions from DB
    const permissionResult = await recheckPermissions(userId, accountId);

    // ALT BRANCH 1: Permission revoked -> HTTP 403
    if (!permissionResult.allowed) {
      await recordAuditLog({
        userId,
        action: 'BRIEFING_ACCESS_REVOKED_BLOCKED',
        resourceType: 'ACCOUNT',
        resourceId: accountId,
        ipAddress,
        metadata: {
          reason: permissionResult.reason,
          account_name: account.legalName,
        },
      });

      res.status(403).json({
        success: false,
        status: 'ACCESS_REVOKED',
        error: 'HTTP 403 - Access Revoked',
        message: permissionResult.reason,
        diagram_step: 'Display access revoked',
        account: {
          id: account.id,
          legal_name: account.legalName,
          tax_code: account.taxCode,
        },
      });
      return;
    }

    // ALT BRANCH 2: Permission still valid -> HTTP 200
    // Fetch latest briefing with citations
    const briefing = await prisma.briefing.findFirst({
      where: { accountId, briefingStatus: 'COMPLETED' },
      orderBy: { createdAt: 'desc' },
      include: {
        citations: {
          orderBy: { citationNumber: 'asc' },
          select: {
            citationNumber: true,
            claimText: true,
            sourceType: true,
            validationStatus: true,
            sourceExcerpt: true,
          },
        },
      },
    });

    await recordAuditLog({
      userId,
      action: 'BRIEFING_GENERATION_RECORDED',
      resourceType: 'ACCOUNT',
      resourceId: accountId,
      ipAddress,
      metadata: {
        account_name: account.legalName,
        validation_status: 'VALID',
        citations_saved: briefing?.citations.length ?? 0,
      },
    });

    const sections = (briefing?.sections as Record<string, unknown>) ?? {};

    const payload: BriefingResult = {
      id: briefing?.id ?? `brf-${accountId}`,
      account_id: accountId,
      legal_name: account.legalName,
      tax_code: account.taxCode,
      industry: account.industry,
      status: account.status,
      briefing_status: briefing?.briefingStatus ?? 'COMPLETED',
      freshness_status: 'Dữ liệu hợp đồng và tài chính đồng bộ trong 24 giờ qua.',
      validation_status: briefing?.validationStatus ?? 'VALID',
      sections: {
        company_overview:
          (sections['company_overview'] as string) ??
          `${account.legalName} là doanh nghiệp trong ngành ${account.industry ?? 'N/A'}.`,
        commercial_summary:
          (sections['commercial_summary'] as string) ??
          'Không có dữ liệu thương mại.',
        risk_warnings: (sections['risk_warnings'] as string[]) ?? [
          'Cảnh báo NFR: Không có hành vi tự động ghi ngược (No automatic write-back to CRM / ERP).',
        ],
      },
      citations: (briefing?.citations ?? []).map((c) => ({
        citation_number: c.citationNumber,
        claim_text: c.claimText,
        source_type: c.sourceType as 'PDF' | 'COMMERCIAL',
        validation_status: c.validationStatus,
        source_excerpt: c.sourceExcerpt,
      })),
      system_notice: 'Tuân thủ nghiêm ngặt: No automatic write-back to CRM / ERP',
    };

    res.status(200).json({
      success: true,
      status: 'PERMISSION_VALID',
      message: 'Tải bản tóm tắt hồ sơ khách hàng 360 thành công.',
      data: payload,
    });
  }
);

/**
 * GET /api/accounts/audit-logs
 * Return recent audit log entries. Admin only.
 */
router.get(
  '/audit-logs',
  authenticate,
  requireRole('ADMIN'),
  async (_req: Request, res: Response): Promise<void> => {
    const logs = await getRecentAuditLogs(50);
    res.status(200).json({
      success: true,
      total: logs.length,
      data: logs,
    });
  }
);

export default router;
