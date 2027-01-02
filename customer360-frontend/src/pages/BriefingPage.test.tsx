import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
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
  crosswalk_status: 'APPROVED',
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

function EvidenceRouteEcho() {
  const location = useLocation();
  return <div data-testid="evidence-route">{`${location.pathname}${location.search}`}</div>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/accounts/acc-1/briefing']}>
      <Routes>
        <Route
          path="/accounts/:accountId/briefing"
          element={<BriefingPage token="tok" account={ACCOUNT} />}
        />
        <Route path="/accounts/:accountId/evidence" element={<EvidenceRouteEcho />} />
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
    // Phần thiếu dữ liệu hiển thị placeholder "gap" do backend trả về.
    expect(screen.getAllByText(/Chưa có dữ liệu cho mục này\./).length).toBeGreaterThan(0);

    // Citation metadata comes from the backend payload (source_name + type + page + validation).
    await waitFor(() => {
      expect(screen.getByText(/ABC_Vietnam_overview\.pdf/)).toBeInTheDocument();
    });
    expect(screen.getByText(/Trang 3/)).toBeInTheDocument();
    screen.getAllByRole('button', { name: /Xem ngu/ })[0].click();
    const sourceDialog = await screen.findByRole('dialog');
    expect(sourceDialog).toHaveTextContent('sha256-demo-pdf-hash');
    expect(sourceDialog).toHaveTextContent('crosswalk-demo-id');
    // Trạng thái Crosswalk lấy từ API Citation, hiển thị ngay trong panel nguồn.
    expect(sourceDialog).toHaveTextContent('Trạng thái Crosswalk');
    expect(sourceDialog).toHaveTextContent('Crosswalk đã duyệt');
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

  it('navigates from a valid citation to the matching account evidence URL preserving scope', async () => {
    vi.spyOn(apiClient, 'generateBriefing').mockResolvedValue({
      briefing_id: 'b-1',
      status: 'COMPLETED',
      message: 'ok',
    });
    vi.spyOn(apiClient, 'getBriefing').mockResolvedValue(COMPLETED_BRIEFING);
    vi.spyOn(apiClient, 'getCitations').mockResolvedValue({
      briefing_id: 'b-1',
      citations: [PDF_CITATION],
    });

    renderPage();

    const openBtn = await screen.findByRole('button', { name: 'Xem nguồn trích dẫn [1]' });
    fireEvent.click(openBtn);

    const dialog = await screen.findByRole('dialog', { name: 'Nguồn bằng chứng' });
    expect(within(dialog).getByText('ABC_Vietnam_overview.pdf')).toBeInTheDocument();
    expect(within(dialog).getByText('Trang 3')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở bằng chứng' }));

    const routeEcho = await screen.findByTestId('evidence-route');
    expect(routeEcho.textContent).toBe(
      '/accounts/acc-1/evidence?type=PDF&source_id=pdf-text-001&source_page=3',
    );
  });

  it('does not offer direct evidence open for INVALID citations', async () => {
    const invalidCitation: ApiCitation = {
      ...PDF_CITATION,
      validation_status: 'INVALID',
    };
    vi.spyOn(apiClient, 'generateBriefing').mockResolvedValue({
      briefing_id: 'b-1',
      status: 'COMPLETED',
      message: 'ok',
    });
    vi.spyOn(apiClient, 'getBriefing').mockResolvedValue(COMPLETED_BRIEFING);
    vi.spyOn(apiClient, 'getCitations').mockResolvedValue({
      briefing_id: 'b-1',
      citations: [invalidCitation],
    });

    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Xem nguồn trích dẫn [1]' }));

    const dialog = await screen.findByRole('dialog', { name: 'Nguồn bằng chứng' });
    expect(within(dialog).getByText('Trích dẫn không hợp lệ')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Mở bằng chứng' })).not.toBeInTheDocument();
  });

  it('shows an unknown crosswalk status when the API omits it for a PDF source', async () => {
    const noCrosswalk: ApiCitation = {
      ...PDF_CITATION,
      file_hash: null,
      crosswalk_id: null,
      crosswalk_status: null,
    };
    vi.spyOn(apiClient, 'generateBriefing').mockResolvedValue({
      briefing_id: 'b-1',
      status: 'COMPLETED',
      message: 'ok',
    });
    vi.spyOn(apiClient, 'getBriefing').mockResolvedValue(COMPLETED_BRIEFING);
    vi.spyOn(apiClient, 'getCitations').mockResolvedValue({
      briefing_id: 'b-1',
      citations: [noCrosswalk],
    });

    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Xem nguồn trích dẫn [1]' }));

    const dialog = await screen.findByRole('dialog', { name: 'Nguồn bằng chứng' });
    const crosswalkLabel = within(dialog).getByText('Trạng thái Crosswalk');
    expect(crosswalkLabel.closest('div')).toHaveTextContent('Không xác định');
  });

  it('does not show a crosswalk status row for COMMERCIAL citations', async () => {
    vi.spyOn(apiClient, 'generateBriefing').mockResolvedValue({
      briefing_id: 'b-1',
      status: 'COMPLETED',
      message: 'ok',
    });
    vi.spyOn(apiClient, 'getBriefing').mockResolvedValue(COMPLETED_BRIEFING);
    vi.spyOn(apiClient, 'getCitations').mockResolvedValue({
      briefing_id: 'b-1',
      citations: [COMMERCIAL_CITATION],
    });

    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Xem nguồn trích dẫn [2]' }));

    const dialog = await screen.findByRole('dialog', { name: 'Nguồn bằng chứng' });
    expect(within(dialog).queryByText('Trạng thái Crosswalk')).not.toBeInTheDocument();
  });
});
