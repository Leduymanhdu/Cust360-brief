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
 * Phục vụ duyệt/từ chối mapping từ hệ thống nguồn sang Account đích.
 * Quy tắc: Khi có mơ hồ, UI KHÔNG tự chọn hoặc tự merge — bắt buộc người dùng quyết định.
 */
export function CrosswalkReviewPage({ userRole }: { userRole: UserRole }) {
  const [selectedMapping, setSelectedMapping] = useState<CrosswalkMapping | null>(null);
  const [decisionAction, setDecisionAction] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionError, setDecisionError] = useState('');

  // Chưa có API Crosswalk Review nên danh sách thật luôn rỗng (không dùng dữ liệu khách hàng giả).
  const mappings: CrosswalkMapping[] = [];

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
            Rà soát các bản ghi ánh xạ đang chờ (<code>PENDING</code>) giữa mã khách hàng ở hệ thống nguồn và Account chuẩn trong Customer 360.
          </p>
        </div>
      </header>

      <Alert variant="warning" title="Dependency Backend & Quyền Data Steward">
        <p style={{ margin: '0 0 8px' }}>
          Bảng <code>crosswalk</code> đã có trong schema PostgreSQL, nhưng quy trình hiện tại vẫn thao tác qua Excel và Backend <strong>chưa triển khai API Crosswalk Review</strong>.
          Ngoài ra, vai trò hiện tại của bạn là <code>{userRole}</code>; nhóm cần chốt liệu <code>DATA_STEWARD</code> là role riêng hay permission mở rộng từ role hiện có.
        </p>
        <pre className={styles.codeBlock}>{EXPECTED_CROSSWALK_CONTRACT}</pre>
      </Alert>

      <Alert variant="info" title="Nguyên tắc xử lý trường hợp mơ hồ">
        Nếu một mã nguồn khớp nhiều hơn một Account đích hoặc thiếu thông tin định danh, hệ thống sẽ gắn cờ mơ hồ để Data Steward tự kiểm tra và quyết định.{' '}
        <strong>Giao diện tuyệt đối không tự động chọn hoặc tự gộp (auto-merge) Account.</strong>
      </Alert>

      <Card>
        <div className={styles.header} style={{ marginBottom: 'var(--space-4)' }}>
          <h2 className={styles.sectionTitle} style={{ margin: 0 }}>Danh sách Mapping đang chờ duyệt</h2>
          <Badge variant="warning">PENDING: {mappings.length}</Badge>
        </div>
        <Table
          columns={columns}
          data={mappings}
          rowKey={(row) => row.id}
          emptyMessage="Chưa có bản ghi Crosswalk nào hiển thị (đang chờ Backend triển khai Crosswalk Review API)."
        />
      </Card>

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
