import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AccountEvidencePage } from './AccountEvidencePage';
import { apiClient, ApiError } from '../services/apiClient';
import type { ApiAccount, EvidenceListResponse } from '../types/api';

const ACCOUNT: ApiAccount = {
  id: '20000000-0000-4000-8000-000000000001',
  legal_name: 'ABC Vietnam Ltd',
  tax_code: '0123456789',
  industry: 'Manufacturing',
  status: 'ACTIVE',
  match_status: 'SINGLE',
};

const EVIDENCE_RESPONSE: EvidenceListResponse = {
  account_id: ACCOUNT.id,
  items: [
    {
      evidence_id: '30000000-0000-4000-8000-000000000001',
      evidence_type: 'PDF',
      account_id: ACCOUNT.id,
      file_name: 'quotation.pdf',
      file_hash: 'hash-pdf-abc-001',
      source_id: 'hash-pdf-abc-001',
      page_number: 3,
      extracted_text: 'Extracted and screened page text for ABC Vietnam.',
      source_date: null,
      refresh_at: '2026-12-08T09:00:00Z',
      is_usable: true,
      lineage: {
        evidence_id: '30000000-0000-4000-8000-000000000001',
        source_system: null,
        source_record_id: null,
        file_name: 'quotation.pdf',
        file_hash: 'hash-pdf-abc-001',
        page_number: 3,
      },
    },
    {
      evidence_id: '30000000-0000-4000-8000-000000000002',
      evidence_type: 'COMMERCIAL',
      account_id: ACCOUNT.id,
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
  ],
  pagination: {
    limit: 50,
    offset: 0,
    total: 2,
    has_more: false,
  },
};

function renderPage(accountId = ACCOUNT.id, account: ApiAccount | undefined = ACCOUNT) {
  return render(
    <MemoryRouter initialEntries={[`/accounts/${accountId}/evidence`]}>
      <Routes>
        <Route
          path="/accounts/:accountId/evidence"
          element={<AccountEvidencePage token="bearer-tok-123" account={account} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('UX 11 AccountEvidencePage (KAN-34)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calls GET /api/v1/accounts/{account_id}/evidence with Bearer token and renders PDF + Commercial items + lineage drawer', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(EVIDENCE_RESPONSE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'quotation.pdf' })).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(String(calledUrl)).toContain(`/api/v1/accounts/${ACCOUNT.id}/evidence`);
    expect(String(calledUrl)).toContain('evidence_type=ALL');
    expect(String(calledUrl)).toContain('limit=50');
    expect(String(calledUrl)).toContain('offset=0');
    expect((calledInit?.headers as Record<string, string>)?.Authorization).toBe('Bearer bearer-tok-123');

    // PDF details
    expect(screen.getByText('Extracted and screened page text for ABC Vietnam.')).toBeInTheDocument();
    expect(screen.getAllByText(/Trang 3/i).length).toBeGreaterThan(0);
    expect(screen.getByText('hash-pdf-abc-001')).toBeInTheDocument();

    // Commercial details
    expect(screen.getAllByText(/125\.000\.000 VND/i).length).toBeGreaterThan(0);
    expect(screen.getByText('ERP-ORDER-123')).toBeInTheDocument();
    expect(screen.getAllByText('CONFIRMED').length).toBeGreaterThan(0);

    // Lineage drawer opens on click
    await user.click(screen.getByRole('button', { name: /Truy vết & toàn văn/i }));
    expect(screen.getByRole('dialog', { name: /Thông tin truy vết nguồn \(Lineage\)/i })).toBeInTheDocument();
  });

  it('applies KAN-34 filters and paginates with limit/offset', async () => {
    const user = userEvent.setup();
    const page1: EvidenceListResponse = {
      ...EVIDENCE_RESPONSE,
      items: [EVIDENCE_RESPONSE.items[1]],
      pagination: { limit: 10, offset: 0, total: 12, has_more: true },
    };
    const page2: EvidenceListResponse = {
      ...EVIDENCE_RESPONSE,
      items: [EVIDENCE_RESPONSE.items[1]],
      pagination: { limit: 10, offset: 10, total: 12, has_more: false },
    };

    const spy = vi
      .spyOn(apiClient, 'getAccountEvidence')
      .mockResolvedValueOnce(EVIDENCE_RESPONSE)
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce(page2);

    renderPage();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'quotation.pdf' })).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText(/Loại Evidence/i), 'COMMERCIAL');
    await user.selectOptions(screen.getByLabelText(/Loại bản ghi/i), 'ORDER');
    await user.selectOptions(screen.getByLabelText(/Tiền tệ/i), 'VND');
    await user.type(screen.getByLabelText(/Hệ thống nguồn/i), 'ERP');
    await user.selectOptions(screen.getByLabelText(/Số dòng \/ trang/i), '10');
    await user.click(screen.getByRole('button', { name: /Áp dụng bộ lọc/i }));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith('bearer-tok-123', ACCOUNT.id, {
        evidence_type: 'COMMERCIAL',
        record_type: 'ORDER',
        currency: 'VND',
        source_system: 'ERP',
        status: undefined,
        limit: 10,
        offset: 0,
      });
    });

    await user.click(screen.getByRole('button', { name: /Trang sau/i }));
    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith('bearer-tok-123', ACCOUNT.id, expect.objectContaining({
        limit: 10,
        offset: 10,
      }));
    });
  });

  it('shows empty state and retries on error', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'getAccountEvidence')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({
        account_id: ACCOUNT.id,
        items: [],
        pagination: { limit: 50, offset: 0, total: 0, has_more: false },
      });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/Network error/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Thử lại/i }));
    await waitFor(() => {
      expect(screen.getByText(/Tài khoản này chưa có dữ liệu PDF text hoặc commercial records/i)).toBeInTheDocument();
    });
  });

  it.each([
    [401, /Phiên đăng nhập không hợp lệ \(401\)/i],
    [403, /Không có quyền truy cập \(403\)/i],
    [404, /Không tìm thấy tài khoản \(404\)/i],
  ])('renders HTTP %i error state properly', async (statusCode, expectedTitle) => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockRejectedValue(
      new ApiError(`Error ${statusCode}`, statusCode),
    );

    renderPage(ACCOUNT.id, undefined);

    await waitFor(() => {
      expect(screen.getByText(expectedTitle)).toBeInTheDocument();
    });
  });
});
