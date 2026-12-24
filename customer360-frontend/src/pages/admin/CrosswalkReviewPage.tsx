import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Drawer } from '../../components/ui/Drawer';
import { Modal } from '../../components/ui/Modal';
import { Table, type TableColumn } from '../../components/ui/Table';
import { apiClient, ApiError } from '../../services/apiClient';
import type { CrosswalkMapping, CrosswalkReviewStatus, UserRole } from '../../types/api';
import styles from './AdminPages.module.css';

const STATUS_META: Record<CrosswalkReviewStatus, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Chờ duyệt (PENDING)', variant: 'warning' },
  APPROVED: { label: 'Đã duyệt (APPROVED)', variant: 'success' },
  REJECTED: { label: 'Từ chối (REJECTED)', variant: 'error' },
};

interface CrosswalkReviewPageProps {
  token: string;
  userId: string;
  userRole: UserRole;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Không thể kết nối tới dịch vụ Crosswalk. Vui lòng thử lại.';
}

export function CrosswalkReviewPage({
  token,
  userId,
  userRole,
}: CrosswalkReviewPageProps) {
  const [mappings, setMappings] = useState<CrosswalkMapping[]>([]);
  const [selectedMapping, setSelectedMapping] = useState<CrosswalkMapping | null>(null);
  const [decisionAction, setDecisionAction] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [downloadError, setDownloadError] = useState('');

  const loadMappings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMappings(await apiClient.getCrosswalkMappings(token));
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadMappings();
  }, [loadMappings]);

  const pendingCount = useMemo(
    () => mappings.filter((mapping) => mapping.review_status === 'PENDING').length,
    [mappings],
  );

  const columns: TableColumn<CrosswalkMapping>[] = [
    { key: 'source_system', header: 'Hệ thống nguồn' },
    {
      key: 'source_account_id',
      header: 'Source ID / Tên nguồn',
      render: (row) => (
        <div>
          <div className={styles.mono}>{row.source_account_id}</div>
          <div>{row.source_account_name || 'Chưa có tên nguồn'}</div>
        </div>
      ),
    },
    {
      key: 'account_id',
      header: 'Account đích',
      render: (row) => (
        <div>
          <div>{row.account_name || 'Account'}</div>
          <div className={styles.mono}>{row.account_id}</div>
        </div>
      ),
    },
    {
      key: 'source_pdf_name',
      header: 'PDF nguồn',
      render: (row) => row.source_pdf_name || 'Không có PDF đính kèm',
    },
    {
      key: 'review_status',
      header: 'Trạng thái',
      render: (row) => {
        const meta = STATUS_META[row.review_status];
        return <Badge variant={meta.variant}>{meta.label}</Badge>;
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (row) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedMapping(row)}>
          Xem chi tiết
        </Button>
      ),
    },
  ];

  const canReview =
    selectedMapping?.review_status === 'PENDING' &&
    (userRole === 'ADMIN' || userRole === 'REVIEWER') &&
    selectedMapping.mapped_by !== userId &&
    selectedMapping.pdf_uploaded_by !== userId;

  function openConfirm(action: 'APPROVED' | 'REJECTED') {
    setDecisionAction(action);
    setDecisionError('');
  }

  async function submitDecision() {
    if (!selectedMapping || !decisionAction || submitting) return;
    setSubmitting(true);
    setDecisionError('');
    try {
      const reviewed = await apiClient.reviewCrosswalkMapping(
        token,
        selectedMapping.id,
        decisionAction,
      );
      setMappings((current) =>
        current.map((mapping) => (mapping.id === reviewed.id ? reviewed : mapping)),
      );
      setSelectedMapping(reviewed);
      setDecisionAction(null);
    } catch (submitError) {
      setDecisionError(getErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  async function downloadSourcePdf() {
    if (!selectedMapping || downloading) return;
    setDownloading(true);
    setDownloadError('');
    try {
      const { blob, filename } = await apiClient.downloadCrosswalkPdf(
        token,
        selectedMapping.id,
      );
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch (downloadFailure) {
      setDownloadError(getErrorMessage(downloadFailure));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>DATA STEWARD · UX-11</p>
          <h1 className={styles.title}>Duyệt Crosswalk Mapping</h1>
          <p className={styles.subtitle}>
            Rà soát mã khách hàng hệ thống nguồn được ánh xạ sang Account chuẩn.
            Chỉ mapping đang chờ mới có thể được quyết định.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void loadMappings()} disabled={loading}>
          Làm mới
        </Button>
      </header>

      {error ? <Alert variant="error" title="Không tải được Crosswalk">{error}</Alert> : null}
      {userRole !== 'ADMIN' && userRole !== 'REVIEWER' ? (
        <Alert variant="error" title="Không có quyền truy cập">
          Chỉ ADMIN hoặc REVIEWER được xem và xử lý Crosswalk mapping.
        </Alert>
      ) : null}

      <Alert variant="info" title="Nguyên tắc xử lý trường hợp mơ hồ">
        Khi thiếu thông tin hoặc có khả năng khớp nhiều Account, cần kiểm tra PDF nguồn
        và tự quyết định. Hệ thống không tự chọn hoặc tự gộp Account.
      </Alert>

      <Card>
        <div className={styles.header} style={{ marginBottom: 'var(--space-4)' }}>
          <h2 className={styles.sectionTitle} style={{ margin: 0 }}>
            Crosswalk mappings
          </h2>
          <Badge variant="warning">Đang chờ: {pendingCount}</Badge>
        </div>
        <Table
          columns={columns}
          data={mappings}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Không có Crosswalk mapping."
        />
      </Card>

      <Drawer
        open={selectedMapping != null}
        onClose={() => setSelectedMapping(null)}
        title="Chi tiết Crosswalk Mapping"
        width="min(520px, 100vw)"
        footer={
          selectedMapping?.review_status === 'PENDING' && canReview ? (
            <>
              <Button variant="danger" onClick={() => openConfirm('REJECTED')}>
                Từ chối
              </Button>
              <Button variant="primary" onClick={() => openConfirm('APPROVED')}>
                Phê duyệt
              </Button>
            </>
          ) : (
            <Button variant="quiet" onClick={() => setSelectedMapping(null)}>
              Đóng
            </Button>
          )
        }
      >
        {selectedMapping ? (
          <>
            <dl className={styles.facts}>
              <div><dt>Hệ thống nguồn</dt><dd>{selectedMapping.source_system}</dd></div>
              <div><dt>Source Account ID</dt><dd className={styles.mono}>{selectedMapping.source_account_id}</dd></div>
              <div><dt>Tên tại nguồn</dt><dd>{selectedMapping.source_account_name || 'Chưa có dữ liệu'}</dd></div>
              <div><dt>Account đích</dt><dd>{selectedMapping.account_name || selectedMapping.account_id}</dd></div>
              <div><dt>PDF nguồn</dt><dd>{selectedMapping.source_pdf_name || 'Chưa có PDF'}</dd></div>
              <div><dt>Người upload PDF</dt><dd className={styles.mono}>{selectedMapping.pdf_uploaded_by || 'Không rõ'}</dd></div>
              <div><dt>Người tạo mapping</dt><dd className={styles.mono}>{selectedMapping.mapped_by || 'Không rõ'}</dd></div>
              <div>
                <dt>Trạng thái review</dt>
                <dd><Badge variant={STATUS_META[selectedMapping.review_status].variant}>{STATUS_META[selectedMapping.review_status].label}</Badge></dd>
              </div>
              {selectedMapping.reviewed_by ? (
                <div><dt>Người quyết định</dt><dd className={styles.mono}>{selectedMapping.reviewed_by}</dd></div>
              ) : null}
              {selectedMapping.reviewed_at ? (
                <div><dt>Thời điểm quyết định</dt><dd>{new Date(selectedMapping.reviewed_at).toLocaleString()}</dd></div>
              ) : null}
            </dl>
            {selectedMapping.source_pdf_upload_id ? (
              <Button variant="secondary" onClick={() => void downloadSourcePdf()} disabled={downloading}>
                {downloading ? 'Đang tải PDF…' : 'Tải PDF nguồn'}
              </Button>
            ) : null}
            {downloadError ? <Alert variant="error">{downloadError}</Alert> : null}
            {selectedMapping.review_status === 'PENDING' && !canReview ? (
              <Alert variant="warning">
                Bạn không thể duyệt mapping do mình tạo hoặc PDF do mình upload.
              </Alert>
            ) : null}
          </>
        ) : null}
      </Drawer>

      <Modal
        open={decisionAction != null}
        onClose={() => {
          if (!submitting) setDecisionAction(null);
        }}
        title={decisionAction === 'APPROVED' ? 'Xác nhận phê duyệt mapping' : 'Xác nhận từ chối mapping'}
        footer={
          <>
            <Button variant="quiet" onClick={() => setDecisionAction(null)} disabled={submitting}>
              Hủy
            </Button>
            <Button
              variant={decisionAction === 'APPROVED' ? 'primary' : 'danger'}
              onClick={() => void submitDecision()}
              disabled={submitting}
            >
              {submitting ? 'Đang lưu…' : decisionAction === 'APPROVED' ? 'Xác nhận duyệt' : 'Xác nhận từ chối'}
            </Button>
          </>
        }
      >
        <div className={styles.form}>
          <p style={{ margin: 0 }}>
            {decisionAction === 'APPROVED'
              ? 'Mapping sẽ được dùng cho dữ liệu downstream sau khi duyệt.'
              : 'PDF và mapping bị từ chối sẽ không được dùng cho dữ liệu downstream.'}
          </p>
          {decisionError ? <Alert variant="error">{decisionError}</Alert> : null}
        </div>
      </Modal>
    </main>
  );
}

export default CrosswalkReviewPage;
