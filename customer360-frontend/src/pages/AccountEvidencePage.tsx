import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Drawer } from '../components/ui/Drawer';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { apiClient, ApiError } from '../services/apiClient';
import type {
  AccountEvidenceItem,
  AccountEvidenceQuery,
  ApiAccount,
  CommercialRecordType,
  EvidenceCurrency,
  EvidenceListResponse,
  EvidenceType,
} from '../types/api';
import styles from './AccountEvidencePage.module.css';

const DEFAULT_LIMIT = 50;

const RECORD_TYPE_LABEL: Record<CommercialRecordType, string> = {
  QUOTATION: 'Báo giá (QUOTATION)',
  ORDER: 'Đơn hàng (ORDER)',
};

function formatDateTime(value: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  } catch {
    return value;
  }
}

function formatDate(value: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return value;
  }
}

function formatAmount(amount: string | number, currency: EvidenceCurrency): string {
  const numeric = typeof amount === 'number' ? amount : Number(amount);
  if (Number.isNaN(numeric)) return `${amount} ${currency}`;
  return `${new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(numeric)} ${currency}`;
}

function truncateText(text: string | null, max = 320): string {
  if (!text) return '';
  if (text.length <= max) return text;
  return `${text.slice(0, max).trimEnd()}…`;
}

function classifyEvidenceError(reason: unknown): {
  status: number | null;
  title: string;
  message: string;
} {
  if (reason instanceof ApiError) {
    switch (reason.status) {
      case 401:
        return {
          status: 401,
          title: 'Phiên đăng nhập không hợp lệ (401)',
          message: 'Phiên đăng nhập đã hết hạn hoặc thiếu Bearer token. Vui lòng đăng nhập lại.',
        };
      case 403:
        return {
          status: 403,
          title: 'Không có quyền truy cập (403)',
          message: 'Bạn không có quyền truy cập Evidence của tài khoản này theo Account Scope.',
        };
      case 404:
        return {
          status: 404,
          title: 'Không tìm thấy tài khoản (404)',
          message: 'Tài khoản không tồn tại hoặc không còn hoạt động.',
        };
      default:
        return {
          status: reason.status,
          title: `Không tải được Evidence (HTTP ${reason.status})`,
          message: reason.message,
        };
    }
  }
  return {
    status: null,
    title: 'Không tải được Evidence',
    message: reason instanceof Error ? reason.message : 'Đã xảy ra lỗi khi truy vấn dữ liệu Evidence.',
  };
}

/**
 * Trang truy vấn Evidence (PDF text & Commercial records) theo Account (UX 11 / KAN-34).
 * Gọi GET /api/v1/accounts/{account_id}/evidence; không tự quyết định quyền ở FE.
 */
export function AccountEvidencePage({
  account,
  token,
  onBack,
}: {
  account?: ApiAccount;
  token: string;
  onBack?: () => void;
}) {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const resolvedAccountId = account?.id ?? routeAccountId ?? '';
  const usingDevMock = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_EVIDENCE === 'true';

  // Form filter inputs
  const [evidenceType, setEvidenceType] = useState<EvidenceType>('ALL');
  const [sourceSystem, setSourceSystem] = useState('');
  const [recordType, setRecordType] = useState<CommercialRecordType | ''>('');
  const [statusFilter, setStatusFilter] = useState('');
  const [currency, setCurrency] = useState<EvidenceCurrency | ''>('');
  const [limit, setLimit] = useState<number>(DEFAULT_LIMIT);

  // Applied query sent to GET /api/v1/accounts/{account_id}/evidence
  const [appliedQuery, setAppliedQuery] = useState<AccountEvidenceQuery>({
    evidence_type: 'ALL',
    limit: DEFAULT_LIMIT,
    offset: 0,
  });

  const [data, setData] = useState<EvidenceListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState<ReturnType<typeof classifyEvidenceError> | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedItem, setSelectedItem] = useState<AccountEvidenceItem | null>(null);
  const prevAccountIdRef = useRef(resolvedAccountId);

  // Reset applied query only when navigating from one account to another
  useEffect(() => {
    if (prevAccountIdRef.current === resolvedAccountId) return;
    prevAccountIdRef.current = resolvedAccountId;
    setEvidenceType('ALL');
    setSourceSystem('');
    setRecordType('');
    setStatusFilter('');
    setCurrency('');
    setLimit(DEFAULT_LIMIT);
    setSelectedItem(null);
    setAppliedQuery({ evidence_type: 'ALL', limit: DEFAULT_LIMIT, offset: 0 });
  }, [resolvedAccountId]);

  useEffect(() => {
    if (!resolvedAccountId) {
      setLoading(false);
      setErrorInfo({
        status: null,
        title: 'Thiếu mã tài khoản',
        message: 'Không xác định được Account ID để truy vấn Evidence.',
      });
      return;
    }

    let active = true;
    async function load() {
      setLoading(true);
      setErrorInfo(null);
      try {
        const res = await apiClient.getAccountEvidence(token, resolvedAccountId, appliedQuery);
        if (active) setData(res);
      } catch (reason) {
        if (active) {
          setData(null);
          setErrorInfo(classifyEvidenceError(reason));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [resolvedAccountId, token, appliedQuery, reloadKey]);

  const handleBack = useCallback(() => {
    if (onBack) onBack();
    else navigate('/accounts');
  }, [onBack, navigate]);

  const retry = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedQuery({
      evidence_type: evidenceType,
      source_system: evidenceType === 'PDF' ? undefined : sourceSystem.trim() || undefined,
      record_type: evidenceType === 'PDF' ? undefined : recordType || undefined,
      status: evidenceType === 'PDF' ? undefined : statusFilter.trim() || undefined,
      currency: evidenceType === 'PDF' ? undefined : currency || undefined,
      limit,
      offset: 0,
    });
  }

  function resetFilters() {
    setEvidenceType('ALL');
    setSourceSystem('');
    setRecordType('');
    setStatusFilter('');
    setCurrency('');
    setLimit(DEFAULT_LIMIT);
    setAppliedQuery({ evidence_type: 'ALL', limit: DEFAULT_LIMIT, offset: 0 });
  }

  const hasActiveFilters = Boolean(
    (appliedQuery.evidence_type && appliedQuery.evidence_type !== 'ALL') ||
      appliedQuery.source_system ||
      appliedQuery.record_type ||
      appliedQuery.status ||
      appliedQuery.currency,
  );

  const items = data?.items ?? [];
  const pagination = data?.pagination;
  const pdfCount = items.filter((item) => item.evidence_type === 'PDF').length;
  const commercialCount = items.filter((item) => item.evidence_type === 'COMMERCIAL').length;
  const commercialFiltersDisabled = evidenceType === 'PDF';
  const currentOffset = pagination?.offset ?? 0;
  const currentLimit = pagination?.limit ?? limit;
  const rangeStart = items.length > 0 ? currentOffset + 1 : 0;
  const rangeEnd = currentOffset + items.length;

  return (
    <main className={styles.page}>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <button className="text-button" type="button" onClick={handleBack}>
          Tài khoản
        </button>
        <span aria-hidden="true">/</span>
        <span>{account?.legal_name ?? resolvedAccountId}</span>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Evidence</span>
      </nav>

      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ACCOUNT EVIDENCE · KAN-34</p>
          <h1 className={styles.title}>Nguồn bằng chứng theo tài khoản</h1>
          <p className={styles.subtitle}>
            {account ? `${account.legal_name}${account.tax_code ? ` · MST: ${account.tax_code}` : ''}` : `Account ID: ${resolvedAccountId}`}
          </p>
        </div>
        <div className={styles.actions}>
          {resolvedAccountId ? (
            <Button
              variant="secondary"
              onClick={() => navigate(`/accounts/${encodeURIComponent(resolvedAccountId)}/briefing`)}
            >
              Mở briefing
            </Button>
          ) : null}
          <Button variant="quiet" onClick={handleBack}>
            Quay lại danh sách
          </Button>
        </div>
      </header>

      {usingDevMock ? (
        <Alert variant="warning" title="Chế độ dữ liệu mẫu phát triển (KAN-34 Mock)">
          Đang bật <code>VITE_USE_MOCK_EVIDENCE=true</code>. Khi tích hợp môi trường thật, tắt biến này để gọi trực tiếp{' '}
          <code>GET /api/v1/accounts/&#123;account_id&#125;/evidence</code>.
        </Alert>
      ) : null}

      <Card>
        <form onSubmit={applyFilters}>
          <div className={styles.filterGrid}>
            <Select
              name="evidence_type"
              label="Loại Evidence"
              value={evidenceType}
              options={[
                { value: 'ALL', label: 'Tất cả (ALL)' },
                { value: 'PDF', label: 'Tài liệu PDF (PDF)' },
                { value: 'COMMERCIAL', label: 'Thương mại (COMMERCIAL)' },
              ]}
              onChange={(e) => setEvidenceType(e.target.value as EvidenceType)}
            />
            <Select
              name="record_type"
              label="Loại bản ghi (Commercial)"
              value={recordType}
              disabled={commercialFiltersDisabled}
              options={[
                { value: '', label: 'Tất cả' },
                { value: 'QUOTATION', label: 'Báo giá (QUOTATION)' },
                { value: 'ORDER', label: 'Đơn hàng (ORDER)' },
              ]}
              onChange={(e) => setRecordType(e.target.value as CommercialRecordType | '')}
            />
            <Select
              name="currency"
              label="Tiền tệ (Commercial)"
              value={currency}
              disabled={commercialFiltersDisabled}
              options={[
                { value: '', label: 'Tất cả' },
                { value: 'VND', label: 'VND' },
                { value: 'USD', label: 'USD' },
              ]}
              onChange={(e) => setCurrency(e.target.value as EvidenceCurrency | '')}
            />
            <Input
              name="source_system"
              label="Hệ thống nguồn (Commercial)"
              placeholder="Ví dụ: ERP, SAP"
              maxLength={100}
              disabled={commercialFiltersDisabled}
              value={sourceSystem}
              onChange={(e) => setSourceSystem(e.target.value)}
            />
            <Input
              name="status"
              label="Trạng thái (Commercial)"
              placeholder="Ví dụ: CONFIRMED"
              maxLength={30}
              disabled={commercialFiltersDisabled}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            />
            <Select
              name="limit"
              label="Số dòng / trang"
              value={String(limit)}
              options={[
                { value: '10', label: '10 mục' },
                { value: '20', label: '20 mục' },
                { value: '50', label: '50 mục (mặc định)' },
                { value: '100', label: '100 mục' },
              ]}
              onChange={(e) => setLimit(Number(e.target.value))}
            />
          </div>

          <div className={styles.actions} style={{ marginTop: 'var(--space-4)' }}>
            <Button type="submit" variant="primary" loading={loading}>
              Áp dụng bộ lọc
            </Button>
            <Button variant="quiet" onClick={resetFilters} disabled={loading}>
              Đặt lại bộ lọc
            </Button>
          </div>

          <p className={styles.filterNote}>
            Theo contract KAN-34: các bộ lọc thương mại (hệ thống nguồn, loại bản ghi, trạng thái, tiền tệ) chỉ áp dụng cho bản ghi <code>COMMERCIAL</code> và không lọc bỏ trang <code>PDF</code> khi chọn Tất cả.
          </p>
        </form>
      </Card>

      {loading ? (
        <div className="empty-state" role="status">
          Đang tải danh sách Evidence từ backend…
        </div>
      ) : null}

      {!loading && errorInfo ? (
        <Card>
          <Alert
            variant={errorInfo.status === 403 || errorInfo.status === 404 ? 'warning' : 'error'}
            title={errorInfo.title}
          >
            {errorInfo.message}
          </Alert>
          <div className={styles.actions} style={{ marginTop: 'var(--space-4)' }}>
            {errorInfo.status !== 403 && errorInfo.status !== 404 && errorInfo.status !== 401 ? (
              <Button variant="primary" onClick={retry}>
                Thử lại
              </Button>
            ) : null}
            <Button variant="secondary" onClick={handleBack}>
              Quay lại danh sách tài khoản
            </Button>
          </div>
        </Card>
      ) : null}

      {!loading && !errorInfo && data ? (
        <>
          <section className={styles.kpiStrip} aria-label="Tóm tắt Evidence">
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Tổng khớp điều kiện</span>
              <span className={styles.kpiValue}>{pagination?.total ?? 0}</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Đang hiển thị</span>
              <span className={styles.kpiValue}>{items.length}</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>PDF trong trang</span>
              <span className={styles.kpiValue}>{pdfCount}</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Commercial trong trang</span>
              <span className={styles.kpiValue}>{commercialCount}</span>
            </div>
          </section>

          {items.length === 0 ? (
            <div className={styles.emptyBox}>
              <p style={{ margin: 0 }}>
                {hasActiveFilters
                  ? 'Không tìm thấy bản ghi Evidence nào khớp với bộ lọc hiện tại.'
                  : 'Tài khoản này chưa có dữ liệu PDF text hoặc commercial records được lưu.'}
              </p>
              <div className={styles.actions}>
                {hasActiveFilters ? (
                  <Button variant="secondary" onClick={resetFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : null}
                <Button variant="quiet" onClick={retry}>
                  Tải lại
                </Button>
              </div>
            </div>
          ) : (
            <section className={styles.list} aria-label="Danh sách Evidence">
              {items.map((item) =>
                item.evidence_type === 'PDF' ? (
                  <Card key={item.evidence_id}>
                    <div className={styles.itemTop}>
                      <div>
                        <div className={styles.badges}>
                          <Badge variant="info">PDF</Badge>
                          <Badge variant="success">Đã sàng lọc (is_usable)</Badge>
                          <Badge variant="neutral">
                            {item.page_number != null ? `Trang ${item.page_number}` : 'Trang: Không xác định'}
                          </Badge>
                        </div>
                        <h2 className={styles.itemTitle}>{item.file_name}</h2>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => setSelectedItem(item)}>
                        Truy vết &amp; toàn văn
                      </Button>
                    </div>

                    <blockquote className={styles.excerpt}>
                      {item.extracted_text ? truncateText(item.extracted_text) : 'Không có đoạn trích văn bản.'}
                    </blockquote>

                    <dl className={styles.facts}>
                      <div>
                        <dt>Tên file</dt>
                        <dd>{item.file_name}</dd>
                      </div>
                      <div>
                        <dt>Số trang</dt>
                        <dd>{item.page_number != null ? `Trang ${item.page_number}` : 'Không xác định'}</dd>
                      </div>
                      <div>
                        <dt>Source ID / File hash</dt>
                        <dd className={styles.mono}>{item.source_id || item.file_hash}</dd>
                      </div>
                      <div>
                        <dt>Cập nhật lúc</dt>
                        <dd>{formatDateTime(item.refresh_at)}</dd>
                      </div>
                    </dl>
                  </Card>
                ) : (
                  <Card key={item.evidence_id}>
                    <div className={styles.itemTop}>
                      <div>
                        <div className={styles.badges}>
                          <Badge variant="primary">COMMERCIAL</Badge>
                          <Badge variant="info">{RECORD_TYPE_LABEL[item.record_type]}</Badge>
                          <Badge variant="neutral">{item.status}</Badge>
                        </div>
                        <h2 className={styles.itemTitle}>
                          {formatAmount(item.amount, item.currency)} · {item.source_system}
                        </h2>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => setSelectedItem(item)}>
                        Xem truy vết
                      </Button>
                    </div>

                    <dl className={styles.facts}>
                      <div>
                        <dt>Loại bản ghi</dt>
                        <dd>{RECORD_TYPE_LABEL[item.record_type]}</dd>
                      </div>
                      <div>
                        <dt>Trạng thái</dt>
                        <dd>{item.status}</dd>
                      </div>
                      <div>
                        <dt>Ngày bản ghi</dt>
                        <dd>{formatDate(item.record_date)}</dd>
                      </div>
                      <div>
                        <dt>Số tiền &amp; Tiền tệ</dt>
                        <dd>{formatAmount(item.amount, item.currency)}</dd>
                      </div>
                      <div>
                        <dt>Hệ thống nguồn</dt>
                        <dd>{item.source_system}</dd>
                      </div>
                      <div>
                        <dt>Mã bản ghi nguồn</dt>
                        <dd className={styles.mono}>{item.source_record_id}</dd>
                      </div>
                    </dl>
                  </Card>
                ),
              )}
            </section>
          )}

          {pagination ? (
            <Card>
              <div className={styles.pagination}>
                <span className={styles.subtitle}>
                  Hiển thị {rangeStart}–{rangeEnd} / {pagination.total} bản ghi (offset {currentOffset}, limit {currentLimit})
                </span>
                <div className={styles.actions}>
                  <Button
                    size="sm"
                    variant="quiet"
                    disabled={currentOffset === 0 || loading}
                    onClick={() =>
                      setAppliedQuery((prev) => ({
                        ...prev,
                        offset: Math.max(0, currentOffset - currentLimit),
                      }))
                    }
                  >
                    Trang trước
                  </Button>
                  <Button
                    size="sm"
                    variant="quiet"
                    disabled={!pagination.has_more || loading}
                    onClick={() =>
                      setAppliedQuery((prev) => ({
                        ...prev,
                        offset: currentOffset + currentLimit,
                      }))
                    }
                  >
                    Trang sau
                  </Button>
                </div>
              </div>
            </Card>
          ) : null}
        </>
      ) : null}

      <Drawer
        open={selectedItem != null}
        onClose={() => setSelectedItem(null)}
        title="Thông tin truy vết nguồn (Lineage)"
        width="min(480px, 100vw)"
        footer={
          <Button variant="quiet" onClick={() => setSelectedItem(null)}>
            Đóng
          </Button>
        }
      >
        {selectedItem ? (
          <div className={styles.list}>
            {selectedItem.evidence_type === 'PDF' ? (
              <>
                <div className={styles.badges}>
                  <Badge variant="info">PDF</Badge>
                  <Badge variant="success">is_usable: true</Badge>
                </div>
                <dl className={styles.facts}>
                  <div>
                    <dt>Evidence ID</dt>
                    <dd className={styles.mono}>{selectedItem.lineage.evidence_id}</dd>
                  </div>
                  <div>
                    <dt>Tên file</dt>
                    <dd>{selectedItem.lineage.file_name || selectedItem.file_name}</dd>
                  </div>
                  <div>
                    <dt>Số trang</dt>
                    <dd>{selectedItem.lineage.page_number ?? 'Không xác định'}</dd>
                  </div>
                  <div>
                    <dt>File hash / Source ID</dt>
                    <dd className={styles.mono}>{selectedItem.lineage.file_hash || selectedItem.file_hash}</dd>
                  </div>
                  <div>
                    <dt>Source date</dt>
                    <dd>{selectedItem.source_date ? formatDate(selectedItem.source_date) : 'Chưa lưu (null)'}</dd>
                  </div>
                  <div>
                    <dt>Refresh at</dt>
                    <dd>{formatDateTime(selectedItem.refresh_at)}</dd>
                  </div>
                </dl>
                <div>
                  <p className={styles.kpiLabel} style={{ marginBottom: 'var(--space-2)' }}>
                    Nội dung trích xuất đầy đủ
                  </p>
                  <blockquote className={styles.excerpt}>
                    {selectedItem.extracted_text || 'Không có đoạn trích văn bản.'}
                  </blockquote>
                </div>
              </>
            ) : (
              <>
                <div className={styles.badges}>
                  <Badge variant="primary">COMMERCIAL</Badge>
                  <Badge variant="info">{RECORD_TYPE_LABEL[selectedItem.record_type]}</Badge>
                </div>
                <dl className={styles.facts}>
                  <div>
                    <dt>Evidence ID</dt>
                    <dd className={styles.mono}>{selectedItem.lineage.evidence_id}</dd>
                  </div>
                  <div>
                    <dt>Hệ thống nguồn</dt>
                    <dd>{selectedItem.lineage.source_system || selectedItem.source_system}</dd>
                  </div>
                  <div>
                    <dt>Source record ID</dt>
                    <dd className={styles.mono}>{selectedItem.lineage.source_record_id || selectedItem.source_record_id}</dd>
                  </div>
                  <div>
                    <dt>Source ID</dt>
                    <dd className={styles.mono}>{selectedItem.source_id}</dd>
                  </div>
                  <div>
                    <dt>Số tiền &amp; Tiền tệ</dt>
                    <dd>{formatAmount(selectedItem.amount, selectedItem.currency)}</dd>
                  </div>
                  <div>
                    <dt>Trạng thái</dt>
                    <dd>{selectedItem.status}</dd>
                  </div>
                  <div>
                    <dt>Ngày bản ghi</dt>
                    <dd>{formatDate(selectedItem.record_date)}</dd>
                  </div>
                  <div>
                    <dt>Refresh at</dt>
                    <dd>{formatDateTime(selectedItem.refresh_at)}</dd>
                  </div>
                </dl>
              </>
            )}
          </div>
        ) : null}
      </Drawer>
    </main>
  );
}

export default AccountEvidencePage;
