import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import BriefingPage from './BriefingPage';
import { apiClient, ApiError } from '../services/apiClient';
import type { ApiAccount, ApiBriefing, ApiCitation } from '../types/api';

const ACCOUNT: ApiAccount = {
  id: 'acc-1',
  legal_name: 'ABC Vietnam Ltd',
  tax_code: '0123456789',
  industry: 'Manufacturing',
  status: 'ACTIVE',
  match_status: 'SINGLE',
};

const COMPLETED_BRIEFING: ApiBriefing = {
  briefing_id: 'b-1',
  account_id: 'acc-1',
  site_id: null,
  status: 'COMPLETED',
  is_stale: false,
  sections: {
    account_and_site: { content: 'ABC Vietnam Ltd vận hành nhà máy tại Hà Nội.', citations: [1] },
    contacts_and_roles: { content: '', citations: [] },
    recent_interactions: { content: '', citations: [] },
    commercial_facts: { content: 'Tổng đơn hàng đang xử lý: 1,000,000,000 VND.', citations: [2] },
    service_issues: { content: '', citations: [] },
    suggested_questions_and_gaps: { content: '', citations: [] },
  },
  validation_status: 'PASSED',
  created_at: '2026-01-01T00:00:00Z',
  completed_at: '2026-01-01T00:01:00Z',
};

const PDF_CITATION: ApiCitation = {
  citation_number: 1,
  claim_text: 'ABC Vietnam Ltd là tài khoản sản xuất đang hoạt động.',
  source_type: 'PDF',
  source_id: 'pdf-text-001',
  source_name: 'ABC_Vietnam_overview.pdf',
  page_number: 3,
  source_excerpt: 'ABC Vietnam Ltd - manufacturing facility overview.',
  validation_status: 'VALID',
  file_hash: 'sha256-demo-pdf-hash',
  crosswalk_id: 'crosswalk-demo-id',
};

const COMMERCIAL_CITATION: ApiCitation = {
  citation_number: 2,
  claim_text: 'Tài khoản có 1,000,000,000 VND đơn hàng đang xử lý.',
  source_type: 'COMMERCIAL',
  source_id: 'commercial-record-002',
  source_name: 'Order Management System',
  page_number: null,
  source_excerpt: 'ORDER / CONFIRMED / VND / 1,000,000,000',
  validation_status: 'VALID',
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/accounts/acc-1/briefing']}>
      <Routes>
        <Route
          path="/accounts/:accountId/briefing"
          element={<BriefingPage token="tok" account={ACCOUNT} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('BriefingPage flows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders all six sections and citations for an account with PDF sources', async () => {
    vi.spyOn(apiClient, 'generateBriefing').mockResolvedValue({
      briefing_id: 'b-1',
      status: 'COMPLETED',
      message: 'ok',
    });
    vi.spyOn(apiClient, 'getBriefing').mockResolvedValue(COMPLETED_BRIEFING);
    vi.spyOn(apiClient, 'getCitations').mockResolvedValue({
      briefing_id: 'b-1',
      citations: [PDF_CITATION, COMMERCIAL_CITATION],
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Tổng quan tài khoản & địa điểm/i })).toBeInTheDocument();
    });

    // Six backend-driven sections.
    expect(screen.getByRole('heading', { name: /Liên hệ & vai trò/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Tương tác gần đây/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Thông tin thương mại/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Vấn đề dịch vụ/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Câu hỏi đề xuất & dữ liệu còn thiếu/i })).toBeInTheDocument();

    // Citation metadata comes from the backend payload (source_name + type + page + validation).
    await waitFor(() => {
      expect(screen.getByText(/ABC_Vietnam_overview\.pdf/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Trang 3/)).toBeInTheDocument();
    screen.getAllByRole('button', { name: /Xem ngu/ })[0].click();
    const sourceDialog = await screen.findByRole('dialog');
    expect(sourceDialog).toHaveTextContent('sha256-demo-pdf-hash');
    expect(sourceDialog).toHaveTextContent('crosswalk-demo-id');
    expect(screen.getByText(/Order Management System/)).toBeInTheDocument();
    expect(screen.getAllByText(/Tài liệu PDF/)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/Đã xác minh/).length).toBeGreaterThan(0);
  });

  it('shows an empty-citations state when the account has no citations', async () => {
    vi.spyOn(apiClient, 'generateBriefing').mockResolvedValue({
      briefing_id: 'b-1',
      status: 'COMPLETED',
      message: 'ok',
    });
    vi.spyOn(apiClient, 'getBriefing').mockResolvedValue(COMPLETED_BRIEFING);
    vi.spyOn(apiClient, 'getCitations').mockResolvedValue({ briefing_id: 'b-1', citations: [] });

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Briefing chưa có trích dẫn nguồn kèm theo\./i),
      ).toBeInTheDocument();
    });
  });

  it('shows a 403 permission error when the user cannot access the account', async () => {
    vi.spyOn(apiClient, 'generateBriefing').mockRejectedValue(
      new ApiError('Account access denied.', 403),
    );

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Bạn không có quyền truy cập tài khoản này \(HTTP 403\)\./i),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
