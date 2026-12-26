import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Drawer } from '../components/ui/Drawer';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { Table, type TableColumn } from '../components/ui/Table';
import { isEvidenceMockEnabled } from '../data/evidence.mock';
import { apiClient, ApiError } from '../services/apiClient';
import type {
  AccountEvidenceItem,
  ApiAccount,
  CommercialRecordType,
  EvidenceCurrency,
  EvidenceFilterType,
  EvidenceListResponse,
} from '../types/api';
import styles from './AccountEvidencePage.module.css';

const DEFAULT_LIMIT = 20;

const EVIDENCE_TYPE_OPTIONS = [
  { value: 'ALL', label: 'Tất cả loại bằng chứng' },
  { value: 'PDF', label: 'Tài liệu PDF (đã duyệt)' },
  { value: 'COMMERCIAL', label: 'Dữ liệu thương mại' },
];

const RECORD_TYPE_OPTIONS = [
  { value: '', label: 'Tất cả loại bản ghi' },
  { value: 'QUOTATION', label: 'Báo giá (QUOTATION)' },
  { value: 'ORDER', label: 'Đơn hàng (ORDER)' },
];

const CURRENCY_OPTIONS = [
  { value: '', label: 'Tất cả tiền tệ' },
  { value: 'VND', label: 'VND' },
  { value: 'USD', label: 'USD' },
];

const LIMIT_OPTIONS = [
  { value: '10', label: '10 / trang' },
  { value: '20', label: '20 / trang' },
  { value: '50', label: '50 / trang' },
  { value: '100', label: '100 / trang' },
];

function parseEvidenceType(raw: string | null): EvidenceFilterType {
  if (raw === 'PDF' || raw === 'COMMERCIAL' || raw === 'ALL') return raw;
  return 'ALL';
}

function parseRecordType(raw: string | null): CommercialRecordType | '' {
  if (raw === 'QUOTATION' || raw === 'ORDER') return raw;
  return '';
}

function parseCurrency(raw: string | null): EvidenceCurrency | '' {
  if (raw === 'VND' || raw === 'USD') return raw;
  return '';
}

function parsePositiveInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  const parsed = Number(raw);
  return Math.min(Math.max(parsed, min), max);
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return value;
  }
}

function formatDateTime(value: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function formatAmount(amount: string | number, currency: string): string {
  const numeric = Number(amount);
  if (Number.isNaN(numeric)) return `${amount} ${currency}`;
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(numeric)} ${currency}`;
}

function truncateExcerpt(text: string | null, max = 140): string {
  if (!text) return 'Không có đoạn trích.';
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1)}…`;
}

function isApprovedUsablePdf(item: AccountEvidenceItem): boolean {
  return (
    item.evidence_type === 'PDF' &&
    item.is_usable === true &&
    item.crosswalk_status === 'APPROVED'
  );
}

function EvidenceDetailDrawerContent({ item }: { item: AccountEvidenceItem }) {
  if (item.evidence_type === 'PDF') {
    const eligible = isApprovedUsablePdf(item);
    return (
      <>
        {eligible ? null : (
          <Alert variant="warning" title="Nguồn PDF chưa đủ điều kiện">
            Chỉ hiển thị văn bản PDF khi tài khoản sở hữu nguồn, trạng thái khả dụng là usable và
            Crosswalk mapping đã APPROVED.
          </Alert>
        )}
        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>Tên file</dt>
            <dd>{item.file_name || 'Không có dữ liệu'}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Trang</dt>
            <dd>{item.page_number != null ? `Trang ${item.page_number}` : 'Không xác định'}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Trạng thái usable</dt>
            <dd>
              <Badge variant={item.is_usable ? 'success' : 'error'}>
                {item.is_usable ? 'Khả dụng (usable)' : 'Không khả dụng'}
              </Badge>
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Trạng thái Crosswalk</dt>
            <dd>
              <Badge variant={item.crosswalk_status === 'APPROVED' ? 'success' : 'warning'}>
                {item.crosswalk_status}
              </Badge>
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Mã băm file (SHA-256)</dt>
            <dd>{item.file_hash}</dd>
          </div>
          {item.lineage.crosswalk_id ? (
            <div className={styles.fact}>
              <dt>Crosswalk ID</dt>
              <dd>{item.lineage.crosswalk_id}</dd>
            </div>
          ) : null}
          <div className={styles.fact}>
            <dt>Thời điểm trích xuất</dt>
            <dd>{formatDateTime(item.refresh_at)}</dd>
          </div>
        </dl>
        {eligible ? (
          <div className={styles.excerptBlock}>
            <p className={styles.excerptLabel}>Đoạn trích PDF</p>
            {item.extracted_text ? (
              <blockquote className={styles.excerpt}>{item.extracted_text}</blockquote>
            ) : (
              <p className={styles.muted}>Không có văn bản trích xuất cho trang này.</p>
            )}
          </div>
        ) : null}
      </>
    );
  }

  return (
    <dl className={styles.facts}>
      <div className={styles.fact}>
        <dt>Hệ thống nguồn</dt>
        <dd>{item.source_system}</dd>
      </div>
      <div className={styles.fact}>
        <dt>Mã bản ghi nguồn</dt>
        <dd>{item.source_record_id}</dd>
      </div>
      <div className={styles.fact}>
        <dt>Loại bản ghi</dt>
        <dd>{item.record_type}</dd>
      </div>
      <div className={styles.fact}>
        <dt>Trạng thái</dt>
        <dd>
          <Badge variant="info">{item.status}</Badge>
        </dd>
      </div>
      <div className={styles.fact}>
        <dt>Giá trị</dt>
        <dd>{formatAmount(item.amount, item.currency)}</dd>
      </div>
      <div className={styles.fact}>
        <dt>Ngày bản ghi</dt>
        <dd>{formatDate(item.record_date)}</dd>
      </div>
      <div className={styles.fact}>
        <dt>Cập nhật lúc</dt>
        <dd>{formatDateTime(item.refresh_at)}</dd>
      </div>
      <div className={styles.fact}>
        <dt>Evidence ID</dt>
        <dd>{item.lineage.evidence_id}</dd>
      </div>
    </dl>
  );
}

export interface AccountEvidencePageProps {
  token: string;
  account?: ApiAccount;
  onBack?: () => void;
}

export function AccountEvidencePage({ token, account: initialAccount, onBack }: AccountEvidencePageProps) {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const resolvedAccountId = initialAccount?.id ?? routeAccountId ?? '';
  const [account, setAccount] = useState<ApiAccount | null>(initialAccount ?? null);
  const [response, setResponse] = useState<EvidenceListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [selectedItem, setSelectedItem] = useState<AccountEvidenceItem | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const evidenceType = parseEvidenceType(searchParams.get('evidence_type'));
  const sourceSystem = searchParams.get('source_system') ?? '';
  const recordType = parseRecordType(searchParams.get('record_type'));
  const statusFilter = searchParams.get('status') ?? '';
  const currency = parseCurrency(searchParams.get('currency'));
  const limit = parsePositiveInt(searchParams.get('limit'), DEFAULT_LIMIT, 1, 100);
  const offset = parsePositiveInt(searchParams.get('offset'), 0, 0, 100000);

  const [sourceSystemDraft, setSourceSystemDraft] = useState(sourceSystem);
  const [statusDraft, setStatusDraft] = useState(statusFilter);

  const mockActive = isEvidenceMockEnabled();

  useEffect(() => {
    setSourceSystemDraft(sourceSystem);
    setStatusDraft(statusFilter);
  }, [sourceSystem, statusFilter]);

  useEffect(() => {
    if (initialAccount) setAccount(initialAccount);
  }, [initialAccount]);

  const updateParams = useCallback(
    (patch: Record<string, string | number | null | undefined>) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === '' || (key === 'evidence_type' && value === 'ALL')) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handleBack = useCallback(() => {
    if (onBack) onBack();
    else navigate('/accounts');
  }, [onBack, navigate]);

  useEffect(() => {
    if (!resolvedAccountId) {
      setLoading(false);
      setError('Thiếu mã tài khoản để tải bằng chứng.');
      setErrorStatus(400);
      return;
    }

    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      setErrorStatus(null);
      try {
        if (!initialAccount || initialAccount.id !== resolvedAccountId) {
          try {
            const searchResult = await apiClient.searchAccounts(token, '');
            const matched = searchResult.results.find((item) => item.id === resolvedAccountId) ?? null;
            if (active && matched) setAccount(matched);
          } catch {
            // Keep loading evidence even if optional account metadata lookup fails.
          }
        }

        const data = await apiClient.getAccountEvidence(token, resolvedAccountId, {
          evidence_type: evidenceType,
          source_system: sourceSystem || undefined,
          record_type: recordType || undefined,
          status: statusFilter || undefined,
          currency: currency || undefined,
          limit,
          offset,
        });
        if (!active) return;
        setResponse(data);
      } catch (reason) {
        if (!active) return;
        setResponse(null);
        if (reason instanceof ApiError) {
          setErrorStatus(reason.status);
          if (reason.status === 403) {
            setError('Bạn không có quyền truy cập bằng chứng của tài khoản này (HTTP 403).');
          } else if (reason.status === 404) {
            setError('Không tìm thấy tài khoản đang hoạt động (HTTP 404).');
          } else {
            setError(reason.message);
          }
        } else {
          setError(reason instanceof Error ? reason.message : 'Không tải được dữ liệu bằng chứng.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [
    resolvedAccountId,
    initialAccount,
    token,
    evidenceType,
    sourceSystem,
    recordType,
    statusFilter,
    currency,
    limit,
    offset,
    reloadKey,
  ]);

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateParams({
      source_system: sourceSystemDraft.trim() || null,
      status: statusDraft.trim() || null,
      offset: 0,
    });
  }

  function handleClearFilters() {
    setSourceSystemDraft('');
    setStatusDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  }

  const items = response?.items ?? [];
  const pagination = response?.pagination ?? {
    limit,
    offset,
    total: 0,
    has_more: false,
  };
  const pdfCount = items.filter((item) => item.evidence_type === 'PDF').length;
  const commercialCount = items.filter((item) => item.evidence_type === 'COMMERCIAL').length;
  const startRow = pagination.total === 0 ? 0 : pagination.offset + 1;
  const endRow = Math.min(pagination.offset + items.length, pagination.total);

  const columns: TableColumn<AccountEvidenceItem>[] = [
    {
      key: 'evidence_type',
      header: 'Loại',
      width: '130px',
      render: (item) => (
        <Badge variant={item.evidence_type === 'PDF' ? 'primary' : 'info'}>
          {item.evidence_type === 'PDF' ? 'PDF' : 'Thương mại'}
        </Badge>
      ),
    },
    {
      key: 'source',
      header: 'Nguồn',
      render: (item) =>
        item.evidence_type === 'PDF' ? (
          <div className={styles.sourceCell}>
            <strong>{item.file_name}</strong>
            <small>
              {item.page_number != null ? `Trang ${item.page_number}` : 'Chưa rõ số trang'} ·{' '}
              {item.file_hash.slice(0, 12)}
            </small>
          </div>
        ) : (
          <div className={styles.sourceCell}>
            <strong>{item.source_system}</strong>
            <small>
              {item.source_record_id} · {item.record_type}
            </small>
          </div>
        ),
    },
    {
      key: 'summary',
      header: 'Đoạn trích / Tóm tắt',
      render: (item) =>
        item.evidence_type === 'PDF' ? (
          <span className={styles.excerptCell}>
            {isApprovedUsablePdf(item)
              ? truncateExcerpt(item.extracted_text)
              : 'Nguồn PDF chưa đủ điều kiện hiển thị.'}
          </span>
        ) : (
          <span className={styles.excerptCell}>
            {formatAmount(item.amount, item.currency)} · Ngày {formatDate(item.record_date)}
          </span>
        ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      width: '200px',
      render: (item) =>
        item.evidence_type === 'PDF' ? (
          <div className={styles.statusStack}>
            <Badge variant={item.is_usable ? 'success' : 'error'}>
              {item.is_usable ? 'Usable' : 'Không usable'}
            </Badge>
            <Badge variant={item.crosswalk_status === 'APPROVED' ? 'success' : 'warning'}>
              {item.crosswalk_status}
            </Badge>
          </div>
        ) : (
          <Badge variant="neutral">{item.status}</Badge>
        ),
    },
    {
      key: 'refresh_at',
      header: 'Cập nhật',
      width: '150px',
      render: (item) => <span className={styles.muted}>{formatDateTime(item.refresh_at)}</span>,
    },
    {
      key: 'actions',
      header: 'Chi tiết',
      width: '120px',
      align: 'right',
      render: (item) => (
        <Button size="sm" variant="secondary" onClick={() => setSelectedItem(item)}>
          Xem
        </Button>
      ),
    },
  ];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
          <button type="button" className={styles.breadcrumbLink} onClick={handleBack}>
            Tài khoản
          </button>
          <span aria-hidden="true">/</span>
          <span>{account?.legal_name ?? resolvedAccountId}</span>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Bằng chứng</span>
        </nav>

        <div className={styles.headerMain}>
          <div>
            <p className={styles.eyebrow}>ACCOUNT EVIDENCE</p>
            <h1 className={styles.title}>Bằng chứng tài khoản</h1>
            <p className={styles.subtitle}>
              {account?.legal_name ?? resolvedAccountId} · Hiển thị văn bản PDF khả dụng đã duyệt
              Crosswalk (APPROVED) và bản ghi thương mại thuộc đúng phạm vi tài khoản.
            </p>
          </div>
          <div className={styles.headerActions}>
            <Button
              variant="secondary"
              onClick={() => navigate(`/accounts/${encodeURIComponent(resolvedAccountId)}/briefing`)}
            >
              Mở briefing
            </Button>
            <Button variant="quiet" onClick={handleBack}>
              Quay lại
            </Button>
          </div>
        </div>
      </header>

      {mockActive ? (
        <div className={styles.notice}>
          <Alert variant="info" title="Chế độ mock development">
            Trang đang dùng dữ liệu mẫu vì <code>VITE_USE_MOCK_EVIDENCE=true</code> được bật trong
            môi trường development. Môi trường tích hợp/production luôn gọi API thật.
          </Alert>
        </div>
      ) : null}

      <Card className={styles.filterCard}>
        <form onSubmit={handleFilterSubmit}>
          <div className={styles.filters}>
            <Select
              name="evidence-type"
              label="Loại bằng chứng"
              options={EVIDENCE_TYPE_OPTIONS}
              value={evidenceType}
              onChange={(event) =>
                updateParams({
                  evidence_type: event.target.value,
                  offset: 0,
                })
              }
            />
            <Select
              name="record-type"
              label="Loại bản ghi thương mại"
              options={RECORD_TYPE_OPTIONS}
              value={recordType}
              onChange={(event) =>
                updateParams({
                  record_type: event.target.value || null,
                  offset: 0,
                })
              }
            />
            <Select
              name="currency"
              label="Tiền tệ"
              options={CURRENCY_OPTIONS}
              value={currency}
              onChange={(event) =>
                updateParams({
                  currency: event.target.value || null,
                  offset: 0,
                })
              }
            />
            <Input
              name="source-system"
              label="Hệ thống nguồn"
              placeholder="VD: ERP, CRM"
              value={sourceSystemDraft}
              onChange={(event) => setSourceSystemDraft(event.target.value)}
            />
            <Input
              name="commercial-status"
              label="Trạng thái thương mại"
              placeholder="VD: CONFIRMED"
              value={statusDraft}
              onChange={(event) => setStatusDraft(event.target.value)}
            />
            <Select
              name="page-limit"
              label="Số dòng mỗi trang"
              options={LIMIT_OPTIONS}
              value={String(limit)}
              onChange={(event) =>
                updateParams({
                  limit: event.target.value,
                  offset: 0,
                })
              }
            />
          </div>
          <div className={styles.filterActions}>
            <Button type="submit" variant="primary">
              Áp dụng bộ lọc
            </Button>
            <Button type="button" variant="secondary" onClick={handleClearFilters}>
              Xoá bộ lọc
            </Button>
          </div>
        </form>
      </Card>

      {error ? (
        <Card className={styles.errorCard}>
          <Alert
            variant={errorStatus === 403 ? 'warning' : 'error'}
            title={
              errorStatus === 403
                ? 'Không có quyền truy cập'
                : errorStatus === 404
                  ? 'Không tìm thấy tài khoản'
                  : 'Không tải được bằng chứng'
            }
          >
            {error}
          </Alert>
          <div className={styles.errorActions}>
            {errorStatus !== 403 && errorStatus !== 404 ? (
              <Button variant="primary" onClick={() => setReloadKey((k) => k + 1)}>
                Thử lại
              </Button>
            ) : null}
            <Button variant="secondary" onClick={handleBack}>
              Quay lại danh sách
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <section className={styles.kpiStrip} aria-label="Tóm tắt bằng chứng">
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Tổng bản ghi</span>
              <span className={styles.kpiValue}>{pagination.total}</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>PDF trên trang này</span>
              <span className={styles.kpiValue}>{pdfCount}</span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Thương mại trên trang này</span>
              <span className={styles.kpiValue}>{commercialCount}</span>
            </div>
          </section>

          <Card>
            <Table
              columns={columns}
              data={items}
              rowKey={(item) => item.evidence_id}
              loading={loading}
              emptyMessage="Tài khoản chưa có bằng chứng phù hợp với bộ lọc hiện tại."
            />

            <div className={styles.pagination}>
              <span className={styles.pageInfo}>
                {pagination.total === 0
                  ? '0 bản ghi'
                  : `Hiển thị ${startRow}–${endRow} / ${pagination.total} bản ghi (limit=${pagination.limit}, offset=${pagination.offset})`}
              </span>
              <div className={styles.pageButtons}>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={loading || pagination.offset <= 0}
                  onClick={() =>
                    updateParams({ offset: Math.max(0, pagination.offset - pagination.limit) })
                  }
                >
                  Trang trước
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={loading || !pagination.has_more}
                  onClick={() => updateParams({ offset: pagination.offset + pagination.limit })}
                >
                  Trang sau
                </Button>
              </div>
            </div>
          </Card>
        </>
      )}

      <Drawer
        open={selectedItem != null}
        onClose={() => setSelectedItem(null)}
        title="Chi tiết bằng chứng"
        width="min(480px, 100vw)"
        footer={
          <Button variant="quiet" onClick={() => setSelectedItem(null)}>
            Đóng
          </Button>
        }
      >
        {selectedItem ? <EvidenceDetailDrawerContent item={selectedItem} /> : null}
      </Drawer>
    </main>
  );
}

export default AccountEvidencePage;
