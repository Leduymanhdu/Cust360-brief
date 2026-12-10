import { useState } from 'react';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { apiClient, ApiError } from '../../services/apiClient';
import styles from './ExportPDFButton.module.css';

export interface ExportPDFButtonProps {
  briefingId?: string;
  token?: string;
  disabled?: boolean;
  /** Mặc định true vì endpoint /briefings/{id}/export hiện trả PDF mock có watermark. */
  isDemoWatermark?: boolean;
}

/**
 * Nút Export PDF (UX-07).
 * Gọi GET /api/v1/briefings/{briefing_id}/export để tải file PDF thật từ backend
 * (không giả lập thao tác in trình duyệt như API export).
 */
export function ExportPDFButton({
  briefingId,
  token,
  disabled = false,
  isDemoWatermark = true,
}: ExportPDFButtonProps) {
  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);

  async function handleExport() {
    if (!briefingId || !token || exporting || disabled) return;
    setExporting(true);
    setStatusMessage('');
    setErrorMessage('');
    setAccessDenied(false);

    try {
      const { blob, filename } = await apiClient.exportBriefingPdf(token, briefingId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      setStatusMessage(
        isDemoWatermark
          ? `Đã tải file "${filename}" (bản demo có watermark).`
          : `Đã tải file "${filename}" thành công.`,
      );
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setAccessDenied(true);
        setErrorMessage('Bạn không có quyền xuất PDF cho tài khoản này (HTTP 403).');
      } else {
        setErrorMessage(
          reason instanceof Error ? reason.message : 'Không thể xuất file PDF. Vui lòng thử lại.',
        );
      }
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className={`${styles.wrapper} briefing-screen-only`}>
      <div className={styles.actions}>
        {isDemoWatermark ? (
          <Badge variant="warning" title="Backend đang xuất file PDF mẫu có watermark">
            PDF Demo / Watermark
          </Badge>
        ) : null}
        <Button
          variant="primary"
          loading={exporting}
          disabled={disabled || !briefingId || !token}
          onClick={() => void handleExport()}
        >
          {exporting ? 'Đang tạo/tải PDF…' : 'Export PDF'}
        </Button>
      </div>

      {isDemoWatermark && !errorMessage && !statusMessage ? (
        <Alert className={styles.notice} variant="info" role="status">
          File tải xuống từ API hiện là bản demo có watermark tích hợp, chưa phải báo cáo khách hàng chính thức.
        </Alert>
      ) : null}

      {statusMessage ? (
        <Alert className={styles.notice} variant="success" title="Xuất PDF thành công" role="status">
          {statusMessage}
        </Alert>
      ) : null}

      {errorMessage ? (
        <Alert
          className={styles.notice}
          variant={accessDenied ? 'warning' : 'error'}
          title={accessDenied ? 'Không có quyền truy cập' : 'Xuất PDF thất bại'}
        >
          {errorMessage}
        </Alert>
      ) : null}
    </div>
  );
}
