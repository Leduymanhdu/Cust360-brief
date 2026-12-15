import { useEffect, useId, useState, type FormEvent } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import { apiClient, ApiError } from '../../services/apiClient';
import type { ApiAccount, RevokeAccessResponse, UserRole } from '../../types/api';
import styles from './AdminPages.module.css';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Trang Admin Access Management & Revoke Access (UX-09).
 * Gọi POST /api/v1/admin/users/{user_id}/revoke-access để thu hồi quyền Account của user;
 * ghi rõ dependency API liệt kê user/grant chưa có ở backend.
 */
export function AccessManagementPage({ token, userRole }: { token: string; userRole: UserRole }) {
  const reasonId = useId();
  const [accounts, setAccounts] = useState<ApiAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountsError, setAccountsError] = useState('');

  const [userId, setUserId] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [manualAccountId, setManualAccountId] = useState('');
  const [reason, setReason] = useState('');

  const [fieldErrors, setFieldErrors] = useState<{
    userId?: string;
    accountId?: string;
    reason?: string;
  }>({});

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [notFoundError, setNotFoundError] = useState('');
  const [forbiddenError, setForbiddenError] = useState('');
  const [result, setResult] = useState<RevokeAccessResponse | null>(null);

  useEffect(() => {
    if (userRole !== 'ADMIN') {
      setLoadingAccounts(false);
      return;
    }
    let active = true;
    async function loadAccounts() {
      setLoadingAccounts(true);
      setAccountsError('');
      try {
        const res = await apiClient.searchAccounts(token, '');
        if (!active) return;
        setAccounts(res.results);
      } catch (err) {
        if (!active) return;
        setAccountsError(err instanceof Error ? err.message : 'Không tải được danh sách Account.');
      } finally {
        if (active) setLoadingAccounts(false);
      }
    }
    void loadAccounts();
    return () => {
      active = false;
    };
  }, [token, userRole]);

  const effectiveAccountId = (manualAccountId.trim() || selectedAccountId).trim();
  const selectedAccount = accounts.find((acc) => acc.id === effectiveAccountId);

  function validateForm(): boolean {
    const next: { userId?: string; accountId?: string; reason?: string } = {};
    if (!UUID_PATTERN.test(userId.trim())) {
      next.userId = 'Vui lòng nhập User ID đúng định dạng UUID.';
    }
    if (!UUID_PATTERN.test(effectiveAccountId)) {
      next.accountId = 'Vui lòng chọn Account hoặc nhập Account ID đúng định dạng UUID.';
    }
    const trimmedReason = reason.trim();
    if (!trimmedReason || trimmedReason.length > 500) {
      next.reason = 'Lý do thu hồi là bắt buộc (1–500 ký tự).';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  function handleOpenConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError('');
    setNotFoundError('');
    setForbiddenError('');
    setResult(null);
    if (!validateForm()) return;
    setConfirmOpen(true);
  }

  async function handleConfirmRevoke() {
    setSubmitting(true);
    setSubmitError('');
    setNotFoundError('');
    setForbiddenError('');
    setResult(null);

    try {
      const response = await apiClient.revokeUserAccess(token, userId.trim(), {
        account_id: effectiveAccountId,
        reason: reason.trim(),
      });
      setResult(response);
      setConfirmOpen(false);
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof ApiError) {
        if (err.status === 403) {
          setForbiddenError('Từ chối quyền truy cập: Backend yêu cầu vai trò ADMIN (HTTP 403).');
          return;
        }
        if (err.status === 404) {
          setNotFoundError('Không tìm thấy User hoặc Account tương ứng trong cơ sở dữ liệu (HTTP 404).');
          return;
        }
        setSubmitError(err.message);
      } else {
        setSubmitError(err instanceof Error ? err.message : 'Thu hồi quyền thất bại.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (userRole !== 'ADMIN') {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>ADMINISTRATION · UX-09</p>
            <h1 className={styles.title}>Quản lý & thu hồi quyền truy cập</h1>
          </div>
        </header>
        <Alert variant="warning" title="Không có quyền truy cập (403)">
          Trang này chỉ dành cho vai trò <strong>ADMIN</strong>. Lưu ý: ẩn menu ở UI chỉ để hỗ trợ trải nghiệm; Backend bắt buộc kiểm tra quyền <code>ADMIN</code> khi gọi API.
        </Alert>
      </main>
    );
  }

  const accountOptions = accounts.map((acc) => ({
    value: acc.id,
    label: `${acc.legal_name}${acc.tax_code ? ` (MST: ${acc.tax_code})` : ''}`,
  }));

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMINISTRATION · UX-09</p>
          <h1 className={styles.title}>Quản lý & thu hồi quyền Account</h1>
          <p className={styles.subtitle}>
            Chọn người dùng và Account để kiểm tra hoặc thu hồi quyền truy cập trong bảng phân quyền Account Scope.
          </p>
        </div>
      </header>

      <Alert variant="info" title="Lưu ý bảo mật phân quyền">
        Giao diện quản trị này chỉ là lớp hỗ trợ thao tác. Backend FastAPI luôn kiểm tra xác thực JWT và vai trò <strong>ADMIN</strong> độc lập trên endpoint{' '}
        <code>POST /api/v1/admin/users/&#123;user_id&#125;/revoke-access</code>.
      </Alert>

      <Alert variant="warning" title="Dependency API cần Backend bổ sung để hoàn thiện danh sách chọn">
        Backend hiện mới triển khai endpoint thu hồi quyền (<code>POST /api/v1/admin/users/&#123;user_id&#125;/revoke-access</code>) và tìm Account theo scope (<code>GET /api/v1/accounts/search</code>).
        Để trang tự liệt kê người dùng và các quyền đang gán thay vì nhập UUID thủ công, cần bổ sung:
        <ul style={{ margin: '8px 0 0', paddingLeft: '20px' }}>
          <li><code>GET /api/v1/admin/users</code> — tìm kiếm / liệt kê user (<code>id, email, full_name, role, is_active</code>).</li>
          <li><code>GET /api/v1/admin/users/&#123;user_id&#125;/access</code> — danh sách Account mà user đang được cấp quyền trong <code>user_account_access</code>.</li>
        </ul>
      </Alert>

      <Card>
        <h2 className={styles.sectionTitle}>Thu hồi quyền truy cập Account</h2>
        <form className={styles.form} onSubmit={handleOpenConfirm} noValidate>
          <div className={styles.grid2}>
            <Input
              name="user_id"
              label="User ID (UUID)"
              required
              placeholder="Ví dụ: 10000000-0000-4000-8000-000000000001"
              value={userId}
              errorMessage={fieldErrors.userId}
              helperText="Nhập UUID của nhân viên Sales/Service cần thu hồi quyền (chờ GET /api/v1/admin/users)."
              onChange={(e) => setUserId(e.target.value)}
            />

            <Select
              name="account_select"
              label="Chọn Account trong hệ thống"
              placeholder={loadingAccounts ? 'Đang tải danh sách Account…' : 'Chọn một Account'}
              options={accountOptions}
              value={selectedAccountId}
              disabled={loadingAccounts}
              helperText={
                accountsError
                  ? `Không tải được danh sách Account: ${accountsError}`
                  : `Tìm thấy ${accounts.length} Account từ GET /api/v1/accounts/search.`
              }
              onChange={(e) => {
                setSelectedAccountId(e.target.value);
                setManualAccountId('');
              }}
            />
          </div>

          <Input
            name="manual_account_id"
            label="Hoặc nhập Account ID (UUID) trực tiếp"
            placeholder="Dùng để kiểm tra trường hợp không tìm thấy (404) hoặc Account ngoài danh sách"
            value={manualAccountId}
            errorMessage={fieldErrors.accountId}
            onChange={(e) => setManualAccountId(e.target.value)}
          />

          <div>
            <label className={styles.fieldLabel} htmlFor={reasonId}>
              Lý do thu hồi quyền <span aria-hidden="true">*</span>
            </label>
            <textarea
              id={reasonId}
              name="reason"
              rows={3}
              maxLength={500}
              className={`${styles.textarea} ${fieldErrors.reason ? styles.textareaError : ''}`}
              placeholder="Ví dụ: Nhân sự chuyển bộ phận, kết thúc phạm vi phụ trách tài khoản…"
              value={reason}
              aria-invalid={fieldErrors.reason ? true : undefined}
              onChange={(e) => setReason(e.target.value)}
            />
            {fieldErrors.reason ? (
              <p className={styles.fieldError} role="alert">{fieldErrors.reason}</p>
            ) : (
              <p className={styles.fieldHelper}>Tối đa 500 ký tự. Lý do này sẽ được ghi nhận vào Audit Log ở backend.</p>
            )}
          </div>

          <div className={styles.actions}>
            <Button type="submit" variant="danger" loading={submitting}>
              Thu hồi quyền truy cập
            </Button>
          </div>
        </form>
      </Card>

      {forbiddenError ? (
        <Alert variant="warning" title="Không có quyền thực hiện (403)">
          {forbiddenError}
        </Alert>
      ) : null}

      {notFoundError ? (
        <Alert variant="warning" title="Không tìm thấy User hoặc Account (404)">
          {notFoundError}
        </Alert>
      ) : null}

      {submitError ? (
        <Alert variant="error" title="Thu hồi quyền thất bại">
          {submitError}
        </Alert>
      ) : null}

      {result ? (
        <Card aria-live="polite">
          <div className={styles.header}>
            <div>
              <p className={styles.eyebrow}>KẾT QUẢ THAO TÁC</p>
              <h2 className={styles.sectionTitle}>
                {result.revoked ? 'Đã thu hồi quyền truy cập' : 'Quyền đã bị thu hồi trước đó / chưa được cấp'}
              </h2>
            </div>
            <Badge variant={result.revoked ? 'success' : 'warning'}>
              {result.revoked ? 'REVOKED' : 'NO ACTIVE GRANT'}
            </Badge>
          </div>
          <Alert variant={result.revoked ? 'success' : 'info'}>
            {result.message}
          </Alert>
          <dl className={styles.facts}>
            <div>
              <dt>User ID</dt>
              <dd className={styles.mono}>{result.user_id}</dd>
            </div>
            <div>
              <dt>Account ID</dt>
              <dd className={styles.mono}>{result.account_id}</dd>
            </div>
            <div>
              <dt>Trạng thái xóa cache</dt>
              <dd>{result.cache_cleared ? 'Đã xóa cache' : 'Kiểm tra trực tiếp DB theo từng request'}</dd>
            </div>
          </dl>
        </Card>
      ) : null}

      <Modal
        open={confirmOpen}
        onClose={() => !submitting && setConfirmOpen(false)}
        title="Xác nhận thu hồi quyền truy cập"
        closeOnOverlayClick={!submitting}
        closeOnEscape={!submitting}
        footer={
          <>
            <Button variant="quiet" onClick={() => setConfirmOpen(false)} disabled={submitting}>
              Hủy
            </Button>
            <Button variant="danger" loading={submitting} onClick={() => void handleConfirmRevoke()}>
              Xác nhận thu hồi
            </Button>
          </>
        }
      >
        <p>
          Thao tác này sẽ xóa quyền truy cập của người dùng đối với tài khoản đã chọn trong cơ sở dữ liệu ngay lập tức.
        </p>
        <dl className={styles.facts}>
          <div>
            <dt>User ID</dt>
            <dd className={styles.mono}>{userId.trim()}</dd>
          </div>
          <div>
            <dt>Account</dt>
            <dd>{selectedAccount ? `${selectedAccount.legal_name} (${effectiveAccountId})` : effectiveAccountId}</dd>
          </div>
          <div>
            <dt>Lý do</dt>
            <dd>{reason.trim()}</dd>
          </div>
        </dl>
      </Modal>
    </main>
  );
}

export default AccessManagementPage;
