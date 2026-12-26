import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
      evidence_id: '40000000-0000-4000-8000-000000000001',
      evidence_type: 'PDF',
      account_id: ACCOUNT.id,
      file_name: 'approved_contract.pdf',
      file_hash: 'abcdef1234567890',
      source_id: 'abcdef1234567890',
      page_number: 2,
      extracted_text: 'Điều khoản bảo trì định kỳ cho ABC Vietnam.',
      source_date: null,
      refresh_at: '2026-12-10T09:00:00Z',
      is_usable: true,
      crosswalk_status: 'APPROVED',
      lineage: {
        evidence_id: '40000000-0000-4000-8000-000000000001',
        source_system: null,
        source_record_id: null,
        file_name: 'approved_contract.pdf',
        file_hash: 'abcdef1234567890',
        page_number: 2,
        crosswalk_id: '30000000-0000-4000-8000-000000000001',
        crosswalk_status: 'APPROVED',
      },
    },
    {
      evidence_id: '50000000-0000-4000-8000-000000000001',
      evidence_type: 'COMMERCIAL',
      account_id: ACCOUNT.id,
      source_id: 'ORD-001',
      source_system: 'ERP',
      source_record_id: 'ORD-001',
      record_type: 'ORDER',
      status: 'CONFIRMED',
      currency: 'VND',
      amount: '150000000.00',
      record_date: '2026-12-01',
      refresh_at: '2026-12-10T08:30:00Z',
      lineage: {
        evidence_id: '50000000-0000-4000-8000-000000000001',
        source_system: 'ERP',
        source_record_id: 'ORD-001',
        file_name: null,
        file_hash: null,
        page_number: null,
      },
    },
  ],
  pagination: {
    limit: 20,
    offset: 0,
    total: 2,
    has_more: false,
  },
};

function renderPage(initialEntry = `/accounts/${ACCOUNT.id}/evidence`) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/accounts/:accountId/evidence"
          element={<AccountEvidencePage token="tok" account={ACCOUNT} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AccountEvidencePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders approved PDF and commercial evidence with usable and approval statuses', async () => {
    const spy = vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(EVIDENCE_RESPONSE);

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('approved_contract.pdf')).toBeInTheDocument();
    });
    expect(screen.getByText(/Trang 2/)).toBeInTheDocument();
    expect(screen.getByText('Usable')).toBeInTheDocument();
    expect(screen.getByText('APPROVED')).toBeInTheDocument();
    expect(screen.getByText('ERP')).toBeInTheDocument();
    expect(screen.getByText(/ORD-001/)).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('tok', ACCOUNT.id, expect.objectContaining({ limit: 20, offset: 0 }));

    // Open detail drawer for PDF item
    fireEvent.click(screen.getAllByRole('button', { name: 'Xem' })[0]);
    expect(screen.getByText('Chi tiết bằng chứng')).toBeInTheDocument();
    expect(screen.getByText('30000000-0000-4000-8000-000000000001')).toBeInTheDocument();
  });

  it('shows empty state when account has no evidence', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue({
      account_id: ACCOUNT.id,
      items: [],
      pagination: { limit: 20, offset: 0, total: 0, has_more: false },
    });

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Tài khoản chưa có bằng chứng phù hợp với bộ lọc hiện tại\./i),
      ).toBeInTheDocument();
    });
    expect(screen.getByText('0 bản ghi')).toBeInTheDocument();
  });

  it('shows 403 permission error when account is outside caller scope', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockRejectedValue(
      new ApiError('You do not have access to this account.', 403),
    );

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Bạn không có quyền truy cập bằng chứng của tài khoản này \(HTTP 403\)\./i),
      ).toBeInTheDocument();
    });
  });

  it('paginates with limit and offset when moving to next page', async () => {
    const spy = vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue({
      ...EVIDENCE_RESPONSE,
      pagination: { limit: 2, offset: 0, total: 5, has_more: true },
    });

    renderPage(`/accounts/${ACCOUNT.id}/evidence?limit=2&offset=0`);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Trang sau' })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));

    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith(
        'tok',
        ACCOUNT.id,
        expect.objectContaining({ limit: 2, offset: 2 }),
      );
    });
  });
});
