import { useState } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Drawer } from '../../components/ui/Drawer';
import { Modal } from '../../components/ui/Modal';
import { Table, type TableColumn } from '../../components/ui/Table';
import type { CrosswalkMapping, CrosswalkReviewStatus, UserRole } from '../../types/api';
import styles from './AdminPages.module.css';

export interface UnlinkedCrosswalkPdf {
  id: string;
  file_name: string;
  status: string;
  suggested_source_account_name?: string | null;
  preview_text?: string | null;
}

export interface CrosswalkReviewPageProps {
  userRole: UserRole;
  /** Danh sách PDF chưa gắn Account (tùy chọn khi BE cung cấp). */
  unlinkedPdfs?: UnlinkedCrosswalkPdf[];
  /** Danh sách Crosswalk mapping cần duyệt (tùy chọn khi BE cung cấp). */
  mappings?: CrosswalkMapping[];
  /** Mở xem trước tệp PDF chưa gắn Account. */
  onOpenPdf?: (pdf: UnlinkedCrosswalkPdf) => void;
  /** Tạo mapping mới từ tệp PDF chưa gắn Account. */
  onCreateMapping?: (pdf: UnlinkedCrosswalkPdf) => void;
}

type ReviewTab = 'pdfs' | 'mappings';

const STATUS_META: Record<CrosswalkReviewStatus, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Chờ duyệt (PENDING)', variant: 'warning' },
  APPROVED: { label: 'Đã duyệt (APPROVED)', variant: 'success' },
  REJECTED: { label: 'Từ chối (REJECTED)', variant: 'error' },
};

const EXPECTED_CROSSWALK_CONTRACT = `Endpoints cần có từ Backend:
- GET  /api/v1/steward/crosswalk?status=PENDING
- POST /api/v1/steward/crosswalk/{id}/approve   { "note": "..." }
- POST /api/v1/steward/crosswalk/{id}/reject    { "reason": "..." }`;

/**
 * Trang Data Steward Crosswalk Review (UX-11).
 * Tách rõ 2 khu vực bằng tab: "PDF chưa gắn Account" và "Crosswalk mappings".
 * Quy tắc: Khi có mơ hồ, UI KHÔNG tự chọn hoặc tự merge — bắt buộc người dùng quyết định.
 */
export function CrosswalkReviewPage({
  userRole,
  unlinkedPdfs = [],
  mappings = [],
  onOpenPdf,
  onCreateMapping,
}: CrosswalkReviewPageProps) {
  const [activeTab, setActiveTab] = useState<ReviewTab>(() =>
    unlinkedPdfs.length === 0 && mappings.length > 0 ? 'mappings' : 'pdfs',
  );
  const [selectedMapping, setSelectedMapping] = useState<CrosswalkMapping | null>(null);
  const [decisionAction, setDecisionAction] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionError, setDecisionError] = useState('');

  const pdfColumns: TableColumn<UnlinkedCrosswalkPdf>[] = [
    {
      key: 'file_name',
      header: 'Tên tệp PDF',
      render: (row) => (
        <div>
          <div className={styles.mono}>{row.file_name}</div>
          {row.suggested_source_account_name ? (
            <small className={styles.fieldHelper}>Gợi ý: {row.suggested_source_account_name}</small>
          ) : null}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => <Badge variant="warning">{row.status}</Badge>,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (row) => (
        <div className={styles.actions} style={{ justifyContent: 'flex-end' }}>
          <Button
            size="sm"
            variant="secondary"
            disabled={!onOpenPdf}
            onClick={() => onOpenPdf?.(row)}
          >
            Mở PDF
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!onCreateMapping}
            onClick={() => onCreateMapping?.(row)}
          >
            Tạo mapping
          </Button>
        </div>
      ),
    },
  ];

  const mappingColumns: TableColumn<CrosswalkMapping>[] = [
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
      key: 'target_account_id',
      header: 'Account đích dự kiến',
      render: (row) => (
        <div>
          <div>{row.target_account_name || 'Chờ tra cứu Account'}</div>
          <div className={styles.mono}>{row.target_account_id}</div>
        </div>
      ),
    },
    {
      key: 'review_status',
      header: 'Trạng thái review',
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

  function openConfirm(action: 'APPROVE' | 'REJECT') {
    setDecisionAction(action);
    setDecisionNote('');
    setDecisionError('');
  }

  function submitDecision() {
    if (decisionAction === 'REJECT' && !decisionNote.trim()) {
      setDecisionError('Vui lòng nhập lý do từ chối mapping.');
      return;
    }
    setDecisionError('Không thể lưu quyết định vì Backend chưa cung cấp Crosswalk Review API.');
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>DATA STEWARD · UX-11</p>
          <h1 className={styles.title}>Duyệt Crosswalk Mapping</h1>
          <p className={styles.subtitle}>
            Quản lý hai bước riêng biệt: rà soát tệp PDF chưa gắn Account và duyệt các ánh xạ đang chờ (<code>PENDING</code>).
          </p>
        </div>
      </header>

      <Alert variant="warning" title="Lưu ý API & Nguyên tắc duyệt thủ công">
        <p style={{ margin: 0 }}>
          Backend <strong>chưa triển khai API Crosswalk Review</strong> (vai trò hiện tại: <code>{userRole}</code>).
          Khi có mơ hồ, <strong>giao diện tuyệt đối không tự động chọn hoặc tự gộp (auto-merge) Account</strong> — Data Steward tự kiểm tra và quyết định.
        </p>
        <details className={styles.contractDetails}>
          <summary>Xem contract API dự kiến</summary>
          <pre className={styles.codeBlock}>{EXPECTED_CROSSWALK_CONTRACT}</pre>
        </details>
      </Alert>

      <div className={styles.tabList} role="tablist" aria-label="Khu vực duyệt Crosswalk">
        <button
          id="tab-unlinked-pdfs"
          type="button"
          role="tab"
          aria-selected={activeTab === 'pdfs'}
          aria-controls="panel-unlinked-pdfs"
          className={`${styles.tabButton} ${activeTab === 'pdfs' ? styles.tabButtonActive : ''}`}
          onClick={() => setActiveTab('pdfs')}
        >
          <span>PDF chưa gắn Account</span>
          <Badge variant={unlinkedPdfs.length > 0 ? 'warning' : 'neutral'}>
            {unlinkedPdfs.length}
          </Badge>
        </button>

        <button
          id="tab-crosswalk-mappings"
          type="button"
          role="tab"
          aria-selected={activeTab === 'mappings'}
          aria-controls="panel-crosswalk-mappings"
          className={`${styles.tabButton} ${activeTab === 'mappings' ? styles.tabButtonActive : ''}`}
          onClick={() => setActiveTab('mappings')}
        >
          <span>Crosswalk mappings</span>
          <Badge variant={mappings.length > 0 ? 'warning' : 'neutral'}>
            {mappings.length}
          </Badge>
        </button>
      </div>

      {activeTab === 'pdfs' ? (
        <section
          id="panel-unlinked-pdfs"
          role="tabpanel"
          aria-labelledby="tab-unlinked-pdfs"
        >
          <Card>
            <div className={styles.header} style={{ marginBottom: 'var(--space-3)' }}>
              <h2 className={styles.sectionTitle} style={{ margin: 0 }}>
                PDF chưa gắn Account
              </h2>
              <Badge variant={unlinkedPdfs.length > 0 ? 'warning' : 'neutral'}>
                {unlinkedPdfs.length} tệp
              </Badge>
            </div>
            {unlinkedPdfs.length === 0 ? (
              <div className={styles.compactEmpty}>
                <p>Không có tệp PDF nào đang chờ gắn Account.</p>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('mappings')}>
                  Xem Crosswalk mappings ({mappings.length})
                </Button>
              </div>
            ) : (
              <Table
                columns={pdfColumns}
                data={unlinkedPdfs}
                rowKey={(row) => row.id}
                emptyMessage="Không có tệp PDF nào đang chờ gắn Account."
              />
            )}
          </Card>
        </section>
      ) : (
        <section
          id="panel-crosswalk-mappings"
          role="tabpanel"
          aria-labelledby="tab-crosswalk-mappings"
        >
          <Card>
            <div className={styles.header} style={{ marginBottom: 'var(--space-3)' }}>
              <h2 className={styles.sectionTitle} style={{ margin: 0 }}>
                Danh sách Crosswalk mappings
              </h2>
              <Badge variant={mappings.length > 0 ? 'warning' : 'neutral'}>
                PENDING: {mappings.length}
              </Badge>
            </div>
            {mappings.length === 0 ? (
              <div className={styles.compactEmpty}>
                <p>Chưa có bản ghi Crosswalk mapping nào cần duyệt.</p>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab('pdfs')}>
                  Xem PDF chưa gắn Account ({unlinkedPdfs.length})
                </Button>
              </div>
            ) : (
              <Table
                columns={mappingColumns}
                data={mappings}
                rowKey={(row) => row.id}
                emptyMessage="Chưa có bản ghi Crosswalk nào hiển thị."
              />
            )}
          </Card>
        </section>
      )}

      <Drawer
        open={selectedMapping != null}
        onClose={() => setSelectedMapping(null)}
        title="Chi tiết Crosswalk Mapping"
        width="min(480px, 100vw)"
        footer={
          selectedMapping?.review_status === 'PENDING' ? (
            <>
              <Button variant="danger" onClick={() => openConfirm('REJECT')}>
                Từ chối (Reject)
              </Button>
              <Button variant="primary" onClick={() => openConfirm('APPROVE')}>
                Phê duyệt (Approve)
              </Button>
            </>
          ) : (
            <Button variant="quiet" onClick={() => setSelectedMapping(null)}>Đóng</Button>
          )
        }
      >
        {selectedMapping ? (
          <>
            {selectedMapping.is_ambiguous ? (
              <Alert variant="warning" title="Mapping có dấu hiệu mơ hồ">
                Cần đối chiếu thủ công mã số thuế và tên pháp lý trước khi phê duyệt. UI không tự chọn thay người dùng.
              </Alert>
            ) : null}
            <dl className={styles.facts}>
              <div>
                <dt>Hệ thống nguồn</dt>
                <dd>{selectedMapping.source_system}</dd>
              </div>
              <div>
                <dt>Source Account ID</dt>
                <dd className={styles.mono}>{selectedMapping.source_account_id}</dd>
              </div>
              <div>
                <dt>Tên tại nguồn</dt>
                <dd>{selectedMapping.source_account_name || 'Chưa có dữ liệu'}</dd>
              </div>
              <div>
                <dt>Account đích dự kiến</dt>
                <dd>{selectedMapping.target_account_name || selectedMapping.target_account_id}</dd>
              </div>
              <div>
                <dt>Trạng thái review</dt>
                <dd>
                  <Badge variant={STATUS_META[selectedMapping.review_status].variant}>
                    {STATUS_META[selectedMapping.review_status].label}
                  </Badge>
                </dd>
              </div>
            </dl>
          </>
        ) : null}
      </Drawer>

      <Modal
        open={decisionAction != null}
        onClose={() => setDecisionAction(null)}
        title={decisionAction === 'APPROVE' ? 'Xác nhận phê duyệt mapping' : 'Xác nhận từ chối mapping'}
        footer={
          <>
            <Button variant="quiet" onClick={() => setDecisionAction(null)}>Hủy</Button>
            <Button
              variant={decisionAction === 'APPROVE' ? 'primary' : 'danger'}
              onClick={submitDecision}
            >
              {decisionAction === 'APPROVE' ? 'Xác nhận Approve' : 'Xác nhận Reject'}
            </Button>
          </>
        }
      >
        <div className={styles.form}>
          <p style={{ margin: 0 }}>
            {decisionAction === 'APPROVE'
              ? 'Xác nhận gán chính thức nguồn dữ liệu này vào Account đích dự kiến.'
              : 'Từ chối ánh xạ hiện tại và yêu cầu đối soát lại từ nguồn.'}
          </p>
          <div>
            <label className={styles.fieldLabel} htmlFor="crosswalk-note">
              {decisionAction === 'REJECT' ? 'Lý do từ chối *' : 'Ghi chú (tùy chọn)'}
            </label>
            <textarea
              id="crosswalk-note"
              rows={3}
              className={styles.textarea}
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
            />
          </div>
          {decisionError ? <Alert variant="error">{decisionError}</Alert> : null}
        </div>
      </Modal>
    </main>
  );
}

export default CrosswalkReviewPage;
