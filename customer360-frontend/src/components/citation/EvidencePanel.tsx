import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Drawer';
import type { ApiCitation } from '../../types/api';
import styles from './EvidencePanel.module.css';

const SOURCE_TYPE_LABEL: Record<ApiCitation['source_type'], string> = {
  PDF: 'Tài liệu PDF',
  COMMERCIAL: 'Dữ liệu thương mại',
};

const VALIDATION_META: Record<
  ApiCitation['validation_status'],
  { label: string; variant: 'success' | 'error' | 'warning' | 'info' }
> = {
  VALID: { label: 'Đã xác minh', variant: 'success' },
  PENDING: { label: 'Chờ kiểm chứng', variant: 'info' },
  INVALID: { label: 'Không hợp lệ', variant: 'error' },
  REJECTED: { label: 'Bị từ chối', variant: 'warning' },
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
      title="Nguồn bằng chứng"
      width="min(440px, 100vw)"
      footer={
        <>
          {canOpenEvidence && citation && onOpenEvidence ? (
            <Button variant="primary" onClick={() => onOpenEvidence(citation)}>
              Mở bằng chứng
            </Button>
          ) : null}
          <Button variant="quiet" onClick={onClose}>
            Đóng
          </Button>
        </>
      }
    >
      {loading ? (
        <p className={styles.state} role="status">
          Đang tải nguồn bằng chứng…
        </p>
      ) : error ? (
        <div className={styles.state}>
          <Alert variant="error" title="Không tải được nguồn">
            {error}
          </Alert>
          {onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              Thử lại
            </Button>
          ) : null}
        </div>
      ) : !citation ? (
        <Alert variant="warning" title="Thiếu nguồn">
          {number != null
            ? `Không tìm thấy nguồn bằng chứng cho trích dẫn [${number}].`
            : 'Trích dẫn này chưa có nguồn bằng chứng kèm theo.'}
        </Alert>
      ) : (
        <>
          <div className={styles.summary}>
            <span className={styles.marker}>[{citation.citation_number}]</span>
            <p className={styles.claim}>{citation.claim_text}</p>
          </div>

          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>Loại nguồn</dt>
              <dd>{SOURCE_TYPE_LABEL[citation.source_type]}</dd>
            </div>
            <div className={styles.fact}>
              <dt>{citation.source_type === 'PDF' ? 'Tên file' : 'Tên bản ghi'}</dt>
              <dd>{citation.source_name || citation.source_id || 'Không có dữ liệu'}</dd>
            </div>
            <div className={styles.fact}>
              <dt>{citation.source_type === 'PDF' ? 'Trang' : 'Ngày'}</dt>
              <dd>
                {citation.source_type === 'PDF'
                  ? citation.page_number != null
                    ? `Trang ${citation.page_number}`
                    : 'Không xác định'
                  : citation.source_date
                    ? formatSourceDate(citation.source_date)
                    : 'Không xác định'}
              </dd>
            </div>
            <div className={styles.fact}>
              <dt>Trạng thái kiểm chứng</dt>
              <dd>
                <Badge variant={VALIDATION_META[citation.validation_status].variant}>
                  {VALIDATION_META[citation.validation_status].label}
                </Badge>
              </dd>
            </div>
          </dl>

          <div className={styles.excerptBlock}>
            <p className={styles.excerptLabel}>Đoạn trích</p>
            {citation.source_excerpt ? (
              <blockquote className={styles.excerpt}>{citation.source_excerpt}</blockquote>
            ) : (
              <p className={styles.muted}>Không có đoạn trích cho nguồn này.</p>
            )}
          </div>

          {!citation.source_id && !isIneligible ? (
            <Alert variant="warning" title="Thiếu mã nguồn">
              Trích dẫn này không có mã nguồn nên không thể mở trực tiếp trong trang Bằng chứng tài khoản.
            </Alert>
          ) : null}

          {isIneligible && (
            <Alert
              variant={citation.validation_status === 'INVALID' ? 'error' : 'warning'}
              title={citation.validation_status === 'INVALID' ? 'Trích dẫn không hợp lệ' : 'Trích dẫn bị từ chối'}
            >
              {citation.validation_status === 'INVALID'
                ? 'Nguồn không khớp với câu khẳng định trong briefing hoặc không đủ điều kiện hiển thị. Không thể mở trực tiếp như bằng chứng đã xác minh.'
                : 'Nguồn đã bị từ chối trong quá trình kiểm chứng. Cần rà soát lại trước khi sử dụng và không mở trực tiếp từ trích dẫn này.'}
            </Alert>
          )}
        </>
      )}
    </Drawer>
  );
}

export default EvidencePanel;
