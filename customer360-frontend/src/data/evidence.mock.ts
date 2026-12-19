import type { AccountEvidenceItem, AccountEvidenceQuery, EvidenceListResponse } from '../types/api';

const MOCK_ITEMS: AccountEvidenceItem[] = [
  {
    evidence_id: '30000000-0000-4000-8000-000000000001',
    evidence_type: 'PDF',
    account_id: '20000000-0000-4000-8000-000000000001',
    file_name: 'quotation_overview.pdf',
    file_hash: 'demo-sha256-hash-0001',
    source_id: 'demo-sha256-hash-0001',
    page_number: 3,
    extracted_text: 'Báo giá thiết bị sản xuất và điều khoản bảo trì định kỳ (dữ liệu mẫu phát triển KAN-34).',
    source_date: null,
    refresh_at: '2026-12-08T09:00:00Z',
    is_usable: true,
    lineage: {
      evidence_id: '30000000-0000-4000-8000-000000000001',
      source_system: null,
      source_record_id: null,
      file_name: 'quotation_overview.pdf',
      file_hash: 'demo-sha256-hash-0001',
      page_number: 3,
    },
  },
  {
    evidence_id: '30000000-0000-4000-8000-000000000002',
    evidence_type: 'COMMERCIAL',
    account_id: '20000000-0000-4000-8000-000000000001',
    source_id: 'ERP-ORDER-123',
    source_system: 'ERP',
    source_record_id: 'ERP-ORDER-123',
    record_type: 'ORDER',
    status: 'CONFIRMED',
    currency: 'VND',
    amount: '125000000.00',
    record_date: '2026-12-01',
    refresh_at: '2026-12-08T08:30:00Z',
    lineage: {
      evidence_id: '30000000-0000-4000-8000-000000000002',
      source_system: 'ERP',
      source_record_id: 'ERP-ORDER-123',
      file_name: null,
      file_hash: null,
      page_number: null,
    },
  },
];

/**
 * Mock phát triển theo đúng schema KAN-34 (chỉ kích hoạt khi DEV và VITE_USE_MOCK_EVIDENCE=true).
 */
export function buildMockAccountEvidenceResponse(
  accountId: string,
  params: AccountEvidenceQuery,
): EvidenceListResponse {
  const evidenceType = params.evidence_type ?? 'ALL';
  const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
  const offset = Math.max(params.offset ?? 0, 0);

  const filtered = MOCK_ITEMS.map((item) => ({
    ...item,
    account_id: accountId,
  })).filter((item) => {
    if (evidenceType !== 'ALL' && item.evidence_type !== evidenceType) return false;
    if (item.evidence_type === 'PDF') return true;
    if (params.source_system && item.source_system !== params.source_system.trim()) return false;
    if (params.record_type && item.record_type !== params.record_type) return false;
    if (params.status && item.status !== params.status.trim()) return false;
    if (params.currency && item.currency !== params.currency) return false;
    return true;
  });

  const paged = filtered.slice(offset, offset + limit);
  return {
    account_id: accountId,
    items: paged,
    pagination: {
      limit,
      offset,
      total: filtered.length,
      has_more: offset + limit < filtered.length,
    },
  };
}
