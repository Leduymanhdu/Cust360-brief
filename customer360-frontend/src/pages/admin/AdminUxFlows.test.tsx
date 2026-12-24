import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExportPDFButton } from '../../components/briefing/ExportPDFButton';
import { ImportPage } from './ImportPage';
import { AccessManagementPage } from './AccessManagementPage';
import { AuditLogPage } from './AuditLogPage';
import { CrosswalkReviewPage } from './CrosswalkReviewPage';
import { apiClient, ApiError } from '../../services/apiClient';

describe('UX-07 through UX-11 flows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('UX-07 ExportPDFButton', () => {
    it('shows demo watermark notice and handles success download', async () => {
      const user = userEvent.setup();
      const createObjectURL = vi.fn(() => 'blob:mock-pdf');
      const revokeObjectURL = vi.fn();
      Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, writable: true });
      Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, writable: true });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      vi.spyOn(apiClient, 'exportBriefingPdf').mockResolvedValue({
        blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
        filename: 'briefing-123.pdf',
      });

      render(<ExportPDFButton briefingId="123" token="tok" />);
      expect(screen.getByText(/PDF Demo \/ Watermark/i)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Export PDF/i }));
      await waitFor(() => {
        expect(screen.getByText(/briefing-123\.pdf/i)).toBeInTheDocument();
      });
    });

    it('displays 403 permission error when export is forbidden', async () => {
      const user = userEvent.setup();
      vi.spyOn(apiClient, 'exportBriefingPdf').mockRejectedValue(
        new ApiError('Forbidden', 403),
      );

      render(<ExportPDFButton briefingId="123" token="tok" />);
      await user.click(screen.getByRole('button', { name: /Export PDF/i }));

      await waitFor(() => {
        expect(screen.getByText(/HTTP 403/i)).toBeInTheDocument();
      });
    });
  });

  describe('UX-08 ImportPage', () => {
    it('shows permission denied for non-ADMIN users', () => {
      render(<ImportPage token="tok" userRole="SALES" />);
      expect(screen.getByText(/Không có quyền truy cập \(403\)/i)).toBeInTheDocument();
    });

    it('renders gate results and security-vs-business distinction on ACCEPT', async () => {
      const user = userEvent.setup();
      vi.spyOn(apiClient, 'importFile').mockResolvedValue({
        job_id: 'job-001',
        status: 'PROCESSING',
        decision: 'ACCEPT',
        import_status: 'ACCEPTED',
        records_received: 5,
        security_results: {
          gate1: { overall_result: 'SKIP', detail: 'Gate 1 applies only to PDF files' },
          gate2: { overall_result: 'PASS' },
          gate3: { overall_result: 'CLEAN' },
        },
        rejection_reason: null,
        message: 'Import passed security validation.',
      });

      render(<ImportPage token="tok" userRole="ADMIN" />);
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const csvFile = new File(['a,b\n1,2'], 'accounts.csv', { type: 'text/csv' });
      await user.upload(input, csvFile);
      await user.click(screen.getByRole('button', { name: /Tải lên để kiểm tra/i }));

      await waitFor(() => {
        expect(screen.getByText(/ACCEPT · Đã vượt qua kiểm tra bảo mật/i)).toBeInTheDocument();
        expect(screen.getByText(/chưa đồng nghĩa/i)).toBeInTheDocument();
        expect(screen.getByText(/Gate 2 · Prompt Injection/i)).toBeInTheDocument();
      });
    });
  });

  describe('UX-09 AccessManagementPage', () => {
    it('requires confirmation dialog and reason before revoking access', async () => {
      const user = userEvent.setup();
      vi.spyOn(apiClient, 'searchAccounts').mockResolvedValue({
        results: [
          {
            id: '20000000-0000-4000-8000-000000000001',
            legal_name: 'ABC Vietnam Ltd',
            tax_code: '0123456789',
            industry: 'Manufacturing',
            status: 'ACTIVE',
            match_status: 'SINGLE',
          },
        ],
        requires_manual_selection: false,
      });
      const revokeSpy = vi.spyOn(apiClient, 'revokeUserAccess').mockResolvedValue({
        user_id: '10000000-0000-4000-8000-000000000001',
        account_id: '20000000-0000-4000-8000-000000000001',
        revoked: true,
        cache_cleared: false,
        message: 'Database access grant revoked.',
      });

      render(<AccessManagementPage token="tok" userRole="ADMIN" />);
      await user.type(
        screen.getByLabelText(/User ID \(UUID\)/i),
        '10000000-0000-4000-8000-000000000001',
      );
      await waitFor(() => {
        expect(screen.getByRole('option', { name: /ABC Vietnam Ltd/i })).toBeInTheDocument();
      });
      await user.selectOptions(
        screen.getByLabelText(/Chọn Account trong hệ thống/i),
        '20000000-0000-4000-8000-000000000001',
      );
      await user.type(screen.getByLabelText(/Lý do thu hồi quyền/i), 'Chuyển bộ phận');
      await user.click(screen.getByRole('button', { name: /Thu hồi quyền truy cập/i }));

      expect(screen.getByRole('dialog', { name: /Xác nhận thu hồi quyền truy cập/i })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Xác nhận thu hồi/i }));

      await waitFor(() => {
        expect(revokeSpy).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/Đã thu hồi quyền truy cập/i)).toBeInTheDocument();
      });
    });
  });

  describe('UX-10 AuditLogPage', () => {
    it('shows dependency notice, hides metadata by default, and supports preview states', async () => {
      const user = userEvent.setup();
      render(<AuditLogPage userRole="ADMIN" />);
      expect(screen.getByText(/Dependency Backend: Chưa có Audit Log API/i)).toBeInTheDocument();
      expect(screen.getByText(/Metadata nhạy cảm.*không hiển thị mặc định/i)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Access Denied \(403\)/i }));
      expect(screen.getByText(/Không có quyền truy cập \(403\)/i)).toBeInTheDocument();
    });
  });

  describe('UX-11 CrosswalkReviewPage', () => {
    it('loads the Crosswalk review list from the API', async () => {
      vi.spyOn(apiClient, 'getCrosswalkMappings').mockResolvedValue([]);

      render(<CrosswalkReviewPage token="tok" userId="admin-id" userRole="ADMIN" />);

      await waitFor(() => {
        expect(apiClient.getCrosswalkMappings).toHaveBeenCalledWith('tok');
      });
      expect(screen.getByText('Crosswalk mappings')).toBeInTheDocument();
    });
  });
});
