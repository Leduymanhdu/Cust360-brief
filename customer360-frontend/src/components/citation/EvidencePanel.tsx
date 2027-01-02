import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Drawer';
import { useI18n } from '../../i18n';
import type { ApiCitation } from '../../types/api';
import styles from './EvidencePanel.module.css';

const SOURCE_TYPE_LABEL_KEY: Record<ApiCitation['source_type'], string> = {
  PDF: 'evidence.sourceType.PDF',
  COMMERCIAL: 'evidence.sourceType.COMMERCIAL',
};

const VALIDATION_META: Record<
  ApiCitation['validation_status'],
  { labelKey: string; variant: 'success' | 'error' | 'warning' | 'info' }
> = {
  VALID: { labelKey: 'evidence.validation.VALID', variant: 'success' },
  PENDING: { labelKey: 'evidence.validation.PENDING', variant: 'info' },
  INVALID: { labelKey: 'evidence.validation.INVALID', variant: 'error' },
  REJECTED: { labelKey: 'evidence.validation.REJECTED', variant: 'warning' },
};

// Trạng thái duyệt Crosswalk của nguồn PDF, lấy trực tiếp từ API Citation.
const CROSSWALK_META: Record<
  'PENDING' | 'APPROVED' | 'REJECTED',
  { labelKey: string; variant: 'success' | 'error' | 'warning' }
> = {
  PENDING: { labelKey: 'evidence.crosswalk.PENDING', variant: 'warning' },
  APPROVED: { labelKey: 'evidence.crosswalk.APPROVED', variant: 'success' },
  REJECTED: { labelKey: 'evidence.crosswalk.REJECTED', variant: 'error' },
};

export interface EvidencePanelProps {
  open: boolean;
  onClose: () => void;
  /** Số hiệu trích dẫn đang chọn; null khi không có trích dẫn nào được chọn. */
  citationNumber: number | null;
  /** Nguồn bằng chứng tương ứng. Thiếu dữ liệu => trạng thái "thiếu nguồn". */
  citation?: ApiCitation;
  /** Nguồn đang được tải. */
  loading?: boolean;
  /** Lỗi khi tải nguồn => trạng thái "không tải được". */
  error?: string;
  /** Thử tải lại nguồn. */
  onRetry?: () => void;
  /** Mở đúng nguồn bằng chứng này trong trang Bằng chứng của tài khoản. */
  onOpenEvidence?: (citation: ApiCitation) => void;
}

function formatSourceDate(value: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return value;
  }
}

/**
 * Panel nguồn bằng chứng (Evidence source panel).
 * Mở bằng Drawer trượt từ phải — hoạt động bằng thao tác chọn (click/bàn phím),
 * không phụ thuộc hover, và tự co giãn trên màn hình nhỏ.
 */
export function EvidencePanel({
  open,
  onClose,
  citationNumber,
  citation,
  loading = false,
  error,
  onRetry,
  onOpenEvidence,
}: EvidencePanelProps) {
  const { t } = useI18n();
  const number = citationNumber ?? (citation ? citation.citation_number : null);
  const isIneligible =
    citation?.validation_status === 'INVALID' || citation?.validation_status === 'REJECTED';
  const canOpenEvidence = Boolean(
    !loading && !error && citation?.source_id && !isIneligible && onOpenEvidence,
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={t('evidence.panel.title')}
      width="min(440px, 100vw)"
      footer={
        <>
          {canOpenEvidence && citation && onOpenEvidence ? (
            <Button variant="primary" onClick={() => onOpenEvidence(citation)}>
              {t('evidence.panel.open')}
            </Button>
          ) : null}
          <Button variant="quiet" onClick={onClose}>
            {t('evidence.action.close')}
          </Button>
        </>
      }
    >
      {loading ? (
        <p className={styles.state} role="status">
          {t('evidence.panel.loading')}
        </p>
      ) : error ? (
        <div className={styles.state}>
          <Alert variant="error" title={t('evidence.panel.loadErrorTitle')}>
            {error}
          </Alert>
          {onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              {t('evidence.action.retry')}
            </Button>
          ) : null}
        </div>
      ) : !citation ? (
        <Alert variant="warning" title={t('evidence.panel.missingSourceTitle')}>
          {number != null
            ? t('evidence.panel.missingSourceWithNumber', { number })
            : t('evidence.panel.missingSourceNoNumber')}
        </Alert>
      ) : (
        <>
          <div className={styles.summary}>
            <span className={styles.marker}>[{citation.citation_number}]</span>
            <p className={styles.claim}>{citation.claim_text}</p>
          </div>

          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>{t('evidence.panel.sourceType')}</dt>
              <dd>{t(SOURCE_TYPE_LABEL_KEY[citation.source_type])}</dd>
            </div>
            <div className={styles.fact}>
              <dt>{citation.source_type === 'PDF' ? t('evidence.panel.fileName') : t('evidence.panel.recordName')}</dt>
              <dd>{citation.source_name || citation.source_id || t('evidence.noData')}</dd>
            </div>
            <div className={styles.fact}>
              <dt>{citation.source_type === 'PDF' ? t('evidence.panel.page') : t('evidence.panel.date')}</dt>
              <dd>
                {citation.source_type === 'PDF'
                  ? citation.page_number != null
                    ? t('evidence.detail.pageValue', { page: citation.page_number })
                    : t('evidence.detail.unknown')
                  : citation.source_date
                    ? formatSourceDate(citation.source_date)
                    : t('evidence.detail.unknown')}
              </dd>
            </div>
            <div className={styles.fact}>
              <dt>{t('evidence.panel.validationStatus')}</dt>
              <dd>
                <Badge variant={VALIDATION_META[citation.validation_status].variant}>
                  {t(VALIDATION_META[citation.validation_status].labelKey)}
                </Badge>
              </dd>
            </div>
            {citation.source_type === 'PDF' ? (
              <div className={styles.fact}>
                <dt>{t('evidence.panel.crosswalkStatus')}</dt>
                <dd>
                  {citation.crosswalk_status ? (
                    <Badge variant={CROSSWALK_META[citation.crosswalk_status].variant}>
                      {t(CROSSWALK_META[citation.crosswalk_status].labelKey)}
                    </Badge>
                  ) : (
                    t('evidence.detail.unknown')
                  )}
                </dd>
              </div>
            ) : null}
          </dl>

          {citation.source_type === 'PDF' && (citation.file_hash || citation.crosswalk_id) ? (
            <dl className={styles.facts} aria-label={t('evidence.panel.traceAria')}>
              {citation.file_hash ? (
                <div className={styles.fact}>
                  <dt>{t('evidence.panel.fileHash')}</dt>
                  <dd>{citation.file_hash}</dd>
                </div>
              ) : null}
              {citation.crosswalk_id ? (
                <div className={styles.fact}>
                  <dt>{t('evidence.panel.crosswalkId')}</dt>
                  <dd>{citation.crosswalk_id}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          <div className={styles.excerptBlock}>
            <p className={styles.excerptLabel}>{t('evidence.panel.excerpt')}</p>
            {citation.source_excerpt ? (
              <blockquote className={styles.excerpt}>{citation.source_excerpt}</blockquote>
            ) : (
              <p className={styles.muted}>{t('evidence.panel.noExcerpt')}</p>
            )}
          </div>

          {!citation.source_id && !isIneligible ? (
            <Alert variant="warning" title={t('evidence.panel.missingSourceIdTitle')}>
              {t('evidence.panel.missingSourceIdBody')}
            </Alert>
          ) : null}

          {isIneligible && (
            <Alert
              variant={citation.validation_status === 'INVALID' ? 'error' : 'warning'}
              title={citation.validation_status === 'INVALID' ? t('evidence.panel.invalidTitle') : t('evidence.panel.rejectedTitle')}
            >
              {citation.validation_status === 'INVALID'
                ? t('evidence.panel.invalidBody')
                : t('evidence.panel.rejectedBody')}
            </Alert>
          )}
        </>
      )}
    </Drawer>
  );
}

export default EvidencePanel;
