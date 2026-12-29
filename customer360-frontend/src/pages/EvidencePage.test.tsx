import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import EvidencePage from './EvidencePage';
import { apiClient, ApiError } from '../services/apiClient';
import type { ApiEvidenceItem, EvidenceListResponse } from '../types/api';

const PDF_ITEM: ApiEvidenceItem = {
  id: 'ev-pdf-1',
  source_type: 'PDF',
  source_name: 'abc-vietnam-overview.pdf',
  source_id: 'hash-approved',
  page_number: 3,
  source_date: null,
  excerpt: 'ABC Vietnam Ltd manufacturing facility overview for 2026.',
  crosswalk_status: 'APPROVED',
};

const ORDER_ITEM: ApiEvidenceItem = {
  id: 'ev-ord-1',
  source_type: 'COMMERCIAL',
  source_name: 'Order Management System',
  source_id: 'ORD-1',
  page_number: null,
  source_date: '2026-02-01',
  excerpt: 'ORDER · CONFIRMED · 1,000,000,000.00 VND',
  record_type: 'ORDER',
  status: 'CONFIRMED',
  currency: 'VND',
  total_amount: '1000000000.00',
};

const INELIGIBLE_PDF_ITEM: ApiEvidenceItem = {
  id: 'ev-pdf-2',
  source_type: 'PDF',
  source_name: 'abc-vietnam-pending.pdf',
  source_id: 'hash-pending',
  page_number: 1,
  source_date: null,
  excerpt: 'Pending crosswalk review must stay hidden.',
  crosswalk_status: null,
};

function response(overrides: Partial<EvidenceListResponse> = {}): EvidenceListResponse {
  return {
    account_id: 'acc-1',
    items: [PDF_ITEM, ORDER_ITEM],
    total: 2,
    page: 1,
    page_size: 20,
    has_more: false,
    ...overrides,
  };
}

function renderPage(initialEntry = '/accounts/acc-1/evidence') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/accounts/:accountId/evidence" element={<EvidencePage token="tok" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('EvidencePage flows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls the real evidence endpoint and renders PDF text and commercial records', async () => {
    const spy = vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(response());

    renderPage();

    const table = await screen.findByRole('table');
    await waitFor(() => {
      expect(within(table).getByText('abc-vietnam-overview.pdf')).toBeInTheDocument();
    });
    expect(within(table).getByText('Order Management System')).toBeInTheDocument();
    expect(within(table).getByText('Tài liệu PDF')).toBeInTheDocument();
    expect(within(table).getByText('Dữ liệu thương mại')).toBeInTheDocument();
    expect(within(table).getByText('Trang 3')).toBeInTheDocument();
    expect(within(table).getByText('Crosswalk đã duyệt')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('tok', 'acc-1', {
      sourceType: '',
      recordType: '',
      page: 1,
      pageSize: 20,
    });
  });

  it('shows a loading state while the request is pending', async () => {
    let resolveFn: (value: EvidenceListResponse) => void = () => {};
    const pending = new Promise<EvidenceListResponse>((resolve) => {
      resolveFn = resolve;
    });
    vi.spyOn(apiClient, 'getAccountEvidence').mockReturnValue(pending);

    renderPage();

    expect(screen.getByText(/Đang tải dữ liệu/)).toBeInTheDocument();

    resolveFn(response());
    await waitFor(() => {
      expect(screen.getByText('abc-vietnam-overview.pdf')).toBeInTheDocument();
    });
  });

  it('shows the empty state when the account has no evidence', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(
      response({ items: [], total: 0, has_more: false }),
    );

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Tài khoản này chưa có bằng chứng nào phù hợp với bộ lọc\./),
      ).toBeInTheDocument();
    });
  });

  it('shows a 403 permission error when the account is outside the scope', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockRejectedValue(
      new ApiError('You do not have access to this account.', 403),
    );

    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/Bạn không có quyền truy cập tài khoản này \(HTTP 403\)\./),
      ).toBeInTheDocument();
    });
  });

  it('passes the evidence-type filter through to the API', async () => {
    const spy = vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(response());

    renderPage();
    await waitFor(() => expect(spy).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Loại bằng chứng'), { target: { value: 'PDF' } });

    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith('tok', 'acc-1', {
        sourceType: 'PDF',
        recordType: '',
        page: 1,
        pageSize: 20,
      });
    });
  });

  it('passes pagination through to the API', async () => {
    const spy = vi
      .spyOn(apiClient, 'getAccountEvidence')
      .mockResolvedValue(response({ total: 40, has_more: true }));

    renderPage();
    await waitFor(() => expect(screen.getByText('abc-vietnam-overview.pdf')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));

    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith('tok', 'acc-1', {
        sourceType: '',
        recordType: '',
        page: 2,
        pageSize: 20,
      });
    });
  });

  it('opens the PDF viewer for eligible PDF evidence', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(response());

    renderPage();
    await waitFor(() => expect(screen.getByText('abc-vietnam-overview.pdf')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Xem PDF abc-vietnam-overview\.pdf trang 3/i }));

    const dialog = await screen.findByRole('dialog', { name: 'Trình duyệt PDF' });
    expect(within(dialog).getByText(/ABC Vietnam Ltd manufacturing facility overview/)).toBeInTheDocument();
    expect(within(dialog).getByText('Trang 3')).toBeInTheDocument();
    expect(within(dialog).getByText('Crosswalk đã duyệt')).toBeInTheDocument();
    expect(within(dialog).getByText('Khả dụng')).toBeInTheDocument();
    expect(
      within(dialog).getByText(/chưa cung cấp API xem\/tải tệp PDF gốc/i),
    ).toBeInTheDocument();
  });

  it('does not expose ineligible PDF text when Crosswalk is not approved', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(
      response({ items: [INELIGIBLE_PDF_ITEM], total: 1, has_more: false }),
    );

    renderPage();

    const table = await screen.findByRole('table');
    await waitFor(() => {
      expect(within(table).getByText('abc-vietnam-pending.pdf')).toBeInTheDocument();
    });

    fireEvent.click(within(table).getByRole('button', { name: /Xem PDF abc-vietnam-pending\.pdf trang 1/i }));

    const dialog = await screen.findByRole('dialog', { name: 'Trình duyệt PDF' });
    expect(within(dialog).getByText(/Nguồn không đủ điều kiện/)).toBeInTheDocument();
    expect(
      within(table).queryByText('Pending crosswalk review must stay hidden.'),
    ).not.toBeInTheDocument();
  });

  it('auto-opens the exact PDF evidence matching source_id and source_page from citation link', async () => {
    const otherPagePdf: ApiEvidenceItem = {
      ...PDF_ITEM,
      id: 'ev-pdf-page-1',
      page_number: 1,
      excerpt: 'Cover page should not be opened when page 3 is targeted.',
    };
    vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(
      response({ items: [otherPagePdf, PDF_ITEM, ORDER_ITEM], total: 3 }),
    );

    renderPage('/accounts/acc-1/evidence?type=PDF&source_id=hash-approved&source_page=3');

    const dialog = await screen.findByRole('dialog', { name: 'Trình duyệt PDF' });
    expect(within(dialog).getByText('abc-vietnam-overview.pdf')).toBeInTheDocument();
    expect(within(dialog).getByText('Trang 3')).toBeInTheDocument();
    expect(within(dialog).getByText(/ABC Vietnam Ltd manufacturing facility overview/)).toBeInTheDocument();
    expect(within(dialog).getByText('Crosswalk đã duyệt')).toBeInTheDocument();
    expect(within(dialog).getByText('Khả dụng')).toBeInTheDocument();
    expect(
      within(dialog).getByText(/chưa cung cấp API xem\/tải tệp PDF gốc/i),
    ).toBeInTheDocument();
  });

  it('warns and does not open a wrong source when source_id is missing or inaccessible', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(response());

    renderPage('/accounts/acc-1/evidence?type=PDF&source_id=deleted-or-ineligible-id');

    await waitFor(() => {
      expect(screen.getByText('Không tìm thấy nguồn trích dẫn')).toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Không tìm thấy bằng chứng khớp với mã nguồn.*deleted-or-ineligible-id/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xem tất cả bằng chứng' }));
    await waitFor(() => {
      expect(screen.queryByText('Không tìm thấy nguồn trích dẫn')).not.toBeInTheDocument();
    });
  });

  it('supports Escape key closing the evidence drawer and keeps accessible labels', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockResolvedValue(response());

    renderPage();
    await waitFor(() => expect(screen.getByText('abc-vietnam-overview.pdf')).toBeInTheDocument());

    expect(screen.getByLabelText('Loại bằng chứng')).toBeInTheDocument();
    expect(screen.getByLabelText('Loại bản ghi thương mại')).toBeInTheDocument();

    const trigger = screen.getByRole('button', {
      name: /Xem PDF abc-vietnam-overview\.pdf trang 3/i,
    });
    trigger.focus();
    fireEvent.click(trigger);

    expect(await screen.findByRole('dialog', { name: 'Trình duyệt PDF' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows a distinct 401 unauthorized state with re-login action', async () => {
    vi.spyOn(apiClient, 'getAccountEvidence').mockRejectedValue(
      new ApiError('Authentication required.', 401),
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Phiên đăng nhập hết hạn')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Phiên đăng nhập đã hết hạn hoặc không hợp lệ \(HTTP 401\)/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đăng nhập lại' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();
  });

  it('shows a distinct network error state and allows retrying', async () => {
    const spy = vi
      .spyOn(apiClient, 'getAccountEvidence')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(response());

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Lỗi kết nối mạng')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Không thể kết nối tới máy chủ để tải bằng chứng/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    await waitFor(() => {
      expect(screen.getByText('abc-vietnam-overview.pdf')).toBeInTheDocument();
    });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('clears previous account evidence when switching accounts', async () => {
    let resolveAcc2: (value: EvidenceListResponse) => void = () => {};
    const acc2Promise = new Promise<EvidenceListResponse>((resolve) => {
      resolveAcc2 = resolve;
    });

    vi.spyOn(apiClient, 'getAccountEvidence').mockImplementation((_tok, accountId) => {
      if (accountId === 'acc-1') return Promise.resolve(response());
      return acc2Promise;
    });

    function Switcher() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate('/accounts/acc-2/evidence')}>
          Chuyển sang acc-2
        </button>
      );
    }

    render(
      <MemoryRouter initialEntries={['/accounts/acc-1/evidence']}>
        <Switcher />
        <Routes>
          <Route path="/accounts/:accountId/evidence" element={<EvidencePage token="tok" />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('abc-vietnam-overview.pdf')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang acc-2' }));

    expect(screen.queryByText('abc-vietnam-overview.pdf')).not.toBeInTheDocument();
    expect(screen.getByText(/Đang tải dữ liệu/)).toBeInTheDocument();

    resolveAcc2(
      response({
        account_id: 'acc-2',
        items: [
          {
            ...ORDER_ITEM,
            id: 'ev-acc2-1',
            source_name: 'ERP Account 2',
            source_id: 'ORD-ACC2',
          },
        ],
        total: 1,
      }),
    );

    await waitFor(() => {
      expect(screen.getByText('ERP Account 2')).toBeInTheDocument();
    });
    expect(screen.queryByText('abc-vietnam-overview.pdf')).not.toBeInTheDocument();
  });

  it('resets active filters and returns to page 1', async () => {
    const spy = vi
      .spyOn(apiClient, 'getAccountEvidence')
      .mockResolvedValue(response({ total: 40, has_more: true }));

    renderPage('/accounts/acc-1/evidence?type=COMMERCIAL&record=ORDER&page=2');

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith('tok', 'acc-1', {
        sourceType: 'COMMERCIAL',
        recordType: 'ORDER',
        page: 2,
        pageSize: 20,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại bộ lọc' }));

    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith('tok', 'acc-1', {
        sourceType: '',
        recordType: '',
        page: 1,
        pageSize: 20,
      });
    });
  });

  it('navigates between next and previous pages', async () => {
    const spy = vi
      .spyOn(apiClient, 'getAccountEvidence')
      .mockImplementation((_tok, _accId, query) =>
        Promise.resolve(
          response({
            page: query?.page ?? 1,
            total: 40,
            has_more: (query?.page ?? 1) === 1,
          }),
        ),
      );

    renderPage();
    await waitFor(() => expect(screen.getByText('abc-vietnam-overview.pdf')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith('tok', 'acc-1', {
        sourceType: '',
        recordType: '',
        page: 2,
        pageSize: 20,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trang trước' }));
    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith('tok', 'acc-1', {
        sourceType: '',
        recordType: '',
        page: 1,
        pageSize: 20,
      });
    });
  });
});
