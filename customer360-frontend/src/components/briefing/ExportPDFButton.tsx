import { useState } from 'react';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useI18n } from '../../i18n';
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
  const { t } = useI18n();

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
          ? t('briefing.export.demoSuccessMessage', { filename })
          : t('briefing.export.successMessage', { filename }),
      );
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setAccessDenied(true);
        setErrorMessage(t('briefing.export.forbiddenMessage'));
      } else {
        setErrorMessage(
          reason instanceof Error ? reason.message : t('briefing.export.errorMessage'),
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
          <Badge variant="warning" title={t('briefing.export.demoBadgeTitle')}>
            {t('briefing.export.demoBadge')}
          </Badge>
        ) : null}
        <Button
          variant="primary"
          loading={exporting}
          disabled={disabled || !briefingId || !token}
          onClick={() => void handleExport()}
        >
          {exporting ? t('briefing.export.exporting') : t('briefing.export.export')}
        </Button>
      </div>

      {isDemoWatermark && !errorMessage && !statusMessage ? (
        <Alert className={styles.notice} variant="info" role="status">
          {t('briefing.export.demoNotice')}
        </Alert>
      ) : null}

      {statusMessage ? (
        <Alert
          className={styles.notice}
          variant="success"
          title={t('briefing.export.successTitle')}
          role="status"
        >
          {statusMessage}
        </Alert>
      ) : null}

      {errorMessage ? (
        <Alert
          className={styles.notice}
          variant={accessDenied ? 'warning' : 'error'}
          title={accessDenied ? t('briefing.export.forbiddenTitle') : t('briefing.export.errorTitle')}
        >
          {errorMessage}
        </Alert>
      ) : null}
    </div>
  );
}
