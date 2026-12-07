import { useState } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Drawer } from '../../components/ui/Drawer';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Table, type TableColumn } from '../../components/ui/Table';
import type { AuditLogEntry, UserRole } from '../../types/api';
import styles from './AdminPages.module.css';

type UiPreviewState = 'live_pending' | 'loading' | 'empty' | 'error' | 'denied';

const EXPECTED_AUDIT_SCHEMA = `{
  "items": [
    {
      "id": "uuid",
      "user_id": "uuid | null",
      "user_email": "string | null",
      "action": "string (e.g. REVOKE_ACCOUNT_ACCESS, ADMIN_IMPORT_CSV)",
      "resource_type": "string | null",
      "resource_id": "uuid | null",
      "ip_address": "string | null",
      "metadata": "object (nhạy cảm — ẩn mặc định trên bảng)",
      "created_at": "ISO-8601 datetime"
    }
  ],
  "total": 0,
  "page": 1,
  "page_size": 20
}`;

/**
 * Trang Admin Audit Log (UX-10).
 * Hiển thị bảng nhật ký hệ thống, bộ lọc/phân trang, ẩn metadata nhạy cảm mặc định,
 * và ghi rõ dependency Audit Log API vì backend chưa có endpoint GET danh sách.
 */
export function AuditLogPage({ userRole }: { userRole: UserRole }) {
  const [actionFilter, setActionFilter] = useState('');
  const [resourceFilter, setResourceFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [previewState, setPreviewState] = useState<UiPreviewState>('live_pending');
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  if (userRole !== 'ADMIN') {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>ADMINISTRATION · UX-10</p>
            <h1 className={styles.title}>Nhật ký hệ thống (Audit Logs)</h1>
          </div>
        </header>
        <Alert variant="warning" title="Không có quyền truy cập (403)">
          Trang tra cứu Audit Log chỉ dành cho vai trò <strong>ADMIN</strong>. Backend cần xác thực role trước khi trả bất kỳ bản ghi nhật ký nào.
        </Alert>
      </main>
    );
  }

  const columns: TableColumn<AuditLogEntry>[] = [
    {
      key: 'created_at',
      header: 'Thời gian',
      render: (row) => new Date(row.created_at).toLocaleString('vi-VN'),
    },
    {
      key: 'user_id',
      header: 'Người dùng',
      render: (row) => row.user_email || row.user_id || 'Hệ thống',
    },
    {
      key: 'action',
      header: 'Hành động',
      render: (row) => <Badge variant="info">{row.action}</Badge>,
    },
    {
      key: 'resource_type',
      header: 'Loại tài nguyên',
      render: (row) => row.resource_type || '—',
    },
    {
      key: 'resource_id',
      header: 'Mã tài nguyên',
      render: (row) => <span className={styles.mono}>{row.resource_id || '—'}</span>,
    },
    {
      key: 'details',
      header: 'Chi tiết',
      align: 'right',
      render: (row) => (
        <Button size="sm" variant="quiet" onClick={() => setSelectedLog(row)}>
          Xem metadata
        </Button>
      ),
    },
  ];

  const logs: AuditLogEntry[] = [];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMINISTRATION · UX-10</p>
          <h1 className={styles.title}>Nhật ký hệ thống (Audit Logs)</h1>
          <p className={styles.subtitle}>
            Tra cứu thao tác xác thực, phân quyền và import dữ liệu. Metadata nhạy cảm luôn được ẩn mặc định khỏi bảng.
          </p>
        </div>
      </header>

      <Alert variant="warning" title="Dependency Backend: Chưa có Audit Log API">
        Bảng <code>audit_logs</code> đã tồn tại trong PostgreSQL, nhưng router backend hiện tại chưa có endpoint đọc danh sách.
        Cần Backend bổ sung <code>GET /api/v1/admin/audit-logs</code> (hỗ trợ query <code>action</code>, <code>resource_type</code>, <code>user_id</code>, <code>from</code>, <code>to</code>, <code>page</code>, <code>page_size</code>) theo schema:
        <pre className={styles.codeBlock}>{EXPECTED_AUDIT_SCHEMA}</pre>
      </Alert>

      <Card>
        <h2 className={styles.sectionTitle}>Bộ lọc tra cứu (kích hoạt khi có API)</h2>
        <div className={styles.filterBar}>
          <Input
            name="audit-action"
            label="Hành động / User"
            placeholder="Ví dụ: REVOKE_ACCOUNT_ACCESS"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            disabled
          />
          <Select
            name="audit-resource"
            label="Loại tài nguyên"
            value={resourceFilter}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'IMPORT_JOB', label: 'IMPORT_JOB' },
              { value: 'USER_ACCOUNT_ACCESS', label: 'USER_ACCOUNT_ACCESS' },
              { value: 'BRIEFING', label: 'BRIEFING' },
            ]}
            onChange={(e) => setResourceFilter(e.target.value)}
            disabled
          />
          <Input
            name="audit-from"
            label="Từ ngày"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            disabled
          />
          <Input
            name="audit-to"
            label="Đến ngày"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            disabled
          />
          <Button variant="secondary" disabled>
            Áp dụng bộ lọc
          </Button>
        </div>
      </Card>

      <div className={styles.previewBar}>
        <span>Kiểm tra các trạng thái giao diện UX-10:</span>
        {(['live_pending', 'loading', 'empty', 'error', 'denied'] as UiPreviewState[]).map((mode) => (
          <Button
            key={mode}
            size="sm"
            variant={previewState === mode ? 'primary' : 'quiet'}
            onClick={() => setPreviewState(mode)}
          >
            {mode === 'live_pending'
              ? 'Chờ API'
              : mode === 'loading'
                ? 'Loading'
                : mode === 'empty'
                  ? 'Empty'
                  : mode === 'error'
                    ? 'Error'
                    : 'Access Denied (403)'}
          </Button>
        ))}
      </div>

      {previewState === 'denied' ? (
        <Alert variant="warning" title="Không có quyền truy cập (403)">
          Bạn không có quyền xem nhật ký hệ thống. Mọi chi tiết nhạy cảm đã được ẩn.
        </Alert>
      ) : previewState === 'error' ? (
        <Alert variant="error" title="Không tải được nhật ký hệ thống">
          Yêu cầu tới API Audit Log gặp lỗi mạng hoặc lỗi máy chủ (500). Vui lòng thử lại sau.
        </Alert>
      ) : (
        <Card>
          <Table
            columns={columns}
            data={logs}
            rowKey={(row) => row.id}
            loading={previewState === 'loading'}
            emptyMessage={
              previewState === 'empty'
                ? 'Không có bản ghi nhật ký nào khớp bộ lọc đã chọn.'
                : 'Chưa có dữ liệu vì Backend chưa triển khai GET /api/v1/admin/audit-logs.'
            }
          />
          <div className={styles.actions} style={{ marginTop: 'var(--space-4)', justifyContent: 'space-between' }}>
            <span className={styles.fieldHelper}>
              Metadata nhạy cảm (IP, payload, lý do chi tiết) không hiển thị mặc định trên bảng.
            </span>
            <div className={styles.actions}>
              <Button size="sm" variant="quiet" disabled>Trang trước</Button>
              <span className={styles.fieldHelper}>Trang 1 / 1</span>
              <Button size="sm" variant="quiet" disabled>Trang sau</Button>
            </div>
          </div>
        </Card>
      )}

      <Drawer
        open={selectedLog != null}
        onClose={() => setSelectedLog(null)}
        title="Chi tiết bản ghi Audit Log"
        footer={<Button variant="quiet" onClick={() => setSelectedLog(null)}>Đóng</Button>}
      >
        {selectedLog ? (
          <>
            <Alert variant="warning" title="Thông tin có thể chứa metadata nhạy cảm">
              Chỉ sử dụng cho mục đích điều tra bảo mật/kiểm toán; không chia sẻ ra ngoài phạm vi quản trị.
            </Alert>
            <pre className={styles.codeBlock}>
              {JSON.stringify(selectedLog.metadata ?? {}, null, 2)}
            </pre>
          </>
        ) : null}
      </Drawer>
    </main>
  );
}

export default AuditLogPage;
