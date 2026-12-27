import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Badge, type BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Drawer } from '../components/ui/Drawer';
import { Select } from '../components/ui/Select';
import { Table, type TableColumn } from '../components/ui/Table';
import { apiClient, ApiError } from '../services/apiClient';
import type {
  ApiEvidenceItem,
  EvidenceListResponse,
  EvidenceSourceType,
} from '../types/api';
import styles from './EvidencePage.module.css';

const PAGE_SIZE = 20;

const SOURCE_TYPE_OPTIONS = [
  { value: '', label: 'Tất cả loại bằng chứng' },
  { value: 'PDF', label: 'Tài liệu PDF' },
  { value: 'COMMERCIAL', label: 'Dữ liệu thương mại' },
];

const RECORD_TYPE_OPTIONS = [
  { value: '', label: 'Tất cả bản ghi' },
  { value: 'ORDER', label: 'Đơn hàng (ORDER)' },
  { value: 'QUOTATION', label: 'Báo giá (QUOTATION)' },
];

const SOURCE_TYPE_LABEL: Record<EvidenceSourceType, string> = {
  PDF: 'Tài liệu PDF',
  COMMERCIAL: 'Dữ liệu thương mại',
};

const CROSSWALK_META: Record<'PENDING' | 'APPROVED' | 'REJECTED', { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Crosswalk chờ duyệt', variant: 'warning' },
  APPROVED: { label: 'Crosswalk đã duyệt', variant: 'success' },
  REJECTED: { label: 'Crosswalk bị từ chối', variant: 'error' },
};

/**
 * Chỉ hiển thị văn bản PDF khi tài khoản sở hữu nguồn, văn bản khả dụng
 * (is_usable ở backend) và Crosswalk của nguồn đã APPROVED.
 */
function isEligiblePdf(item: ApiEvidenceItem): boolean {
  return item.source_type === 'PDF' && item.crosswalk_status === 'APPROVED';
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return value;
  }
}

function formatAmount(item: ApiEvidenceItem): string {
  if (item.total_amount == null || item.total_amount === '') return '—';
  const value = Number(item.total_amount);
  if (Number.isNaN(value)) return '—';
  const amount = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);
  return item.currency ? `${amount} ${item.currency}` : amount;
}

type ErrorKind = 'network' | 'unauthorized' | 'forbidden' | 'not_found' | 'generic';

const ERROR_TITLE: Record<ErrorKind, string> = {
  network: 'Lỗi kết nối mạng',
  unauthorized: 'Phiên đăng nhập hết hạn',
  forbidden: 'Không có quyền truy cập',
  not_found: 'Không tìm thấy tài khoản',
  generic: 'Không tải được bằng chứng',
};

function EvidenceDetail({ item }: { item: ApiEvidenceItem }) {
  if (item.source_type === 'PDF') {
    const eligible = isEligiblePdf(item);
    return (
      <>
        {eligible ? null : (
          <Alert variant="warning" title="Nguồn không đủ điều kiện">
            Chỉ hiển thị văn bản PDF khi tài khoản sở hữu nguồn, văn bản khả dụng và Crosswalk đã được APPROVED.
          </Alert>
        )}
        <dl className={styles.facts}>
          <div className={styles.fact}>
            <dt>Tên file</dt>
            <dd>{item.source_name || 'Không có dữ liệu'}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Trang</dt>
            <dd>{item.page_number != null ? `Trang ${item.page_number}` : 'Không xác định'}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Định danh nguồn</dt>
            <dd>{item.source_id || 'Không có dữ liệu'}</dd>
          </div>
          <div className={styles.fact}>
            <dt>Trạng thái duyệt (Crosswalk)</dt>
            <dd>
              {item.crosswalk_status ? (
                <Badge variant={CROSSWALK_META[item.crosswalk_status].variant}>
                  {CROSSWALK_META[item.crosswalk_status].label}
                </Badge>
              ) : (
                'Không có dữ liệu'
              )}
            </dd>
          </div>
          <div className={styles.fact}>
            <dt>Khả dụng (usable)</dt>
            <dd>
              {eligible ? (
                <Badge variant="success">Khả dụng</Badge>
              ) : (
                <Badge variant="warning">Không khả dụng</Badge>
              )}
            </dd>
          </div>
        </dl>
        {eligible ? (
          <>
            <div className={styles.excerptBlock}>
              <p className={styles.excerptLabel}>Văn bản trích xuất</p>
              {item.excerpt ? (
                <blockquote className={styles.excerpt}>{item.excerpt}</blockquote>
              ) : (
                <p className={styles.muted}>Không có văn bản trích xuất cho nguồn này.</p>
              )}
            </div>
            <p className={styles.muted}>
              Backend hiện chưa cung cấp API xem/tải tệp PDF gốc cho Evidence; trang này hiển thị văn bản trích xuất đã kiểm duyệt.
            </p>
          </>
        ) : null}
      </>
    );
  }

  return (
    <>
      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt>Hệ thống nguồn</dt>
          <dd>{item.source_name || 'Không có dữ liệu'}</dd>
        </div>
        <div className={styles.fact}>
          <dt>Mã bản ghi</dt>
          <dd>{item.source_id || 'Không có dữ liệu'}</dd>
        </div>
        <div className={styles.fact}>
          <dt>Loại bản ghi</dt>
          <dd>{item.record_type || 'Không xác định'}</dd>
        </div>
        <div className={styles.fact}>
          <dt>Trạng thái</dt>
          <dd>{item.status || 'Không xác định'}</dd>
        </div>
        <div className={styles.fact}>
          <dt>Ngày bản ghi</dt>
          <dd>{formatDate(item.source_date)}</dd>
        </div>
        <div className={styles.fact}>
          <dt>Giá trị</dt>
          <dd>{formatAmount(item)}</dd>
        </div>
      </dl>
      <div className={styles.excerptBlock}>
        <p className={styles.excerptLabel}>Tóm tắt bản ghi</p>
        {item.excerpt ? (
          <blockquote className={styles.excerpt}>{item.excerpt}</blockquote>
        ) : (
          <p className={styles.muted}>Không có tóm tắt cho bản ghi này.</p>
        )}
      </div>
    </>
  );
}

export interface EvidencePageProps {
  /** Bearer token dùng cho mọi lời gọi Evidence API. */
  token: string;
  /** Tên pháp lý tài khoản (nếu đã có sẵn) để hiển thị tiêu đề. */
  accountName?: string;
  /** Quay lại màn hình trước đó. */
  onBack?: () => void;
}

/**
 * Trang Bằng chứng tài khoản (Account Evidence).
 * Gọi GET /api/v1/accounts/{account_id}/evidence và hiển thị văn bản PDF cùng
 * bản ghi thương mại của một tài khoản, có bộ lọc và phân trang.
 */
export default function EvidencePage({ token, accountName, onBack }: EvidencePageProps) {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const accountId = routeAccountId ?? '';
  const sourceType = (searchParams.get('type') ?? '') as EvidenceSourceType | '';
  const recordType = searchParams.get('record') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const targetSourceId = searchParams.get('source_id') ?? '';
  const targetSourcePageRaw = searchParams.get('source_page') ?? '';
  const targetSourcePage =
    targetSourcePageRaw !== '' && Number.isFinite(Number(targetSourcePageRaw))
      ? Number(targetSourcePageRaw)
      : null;

  const [data, setData] = useState<EvidenceListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorKind, setErrorKind] = useState<ErrorKind | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<ApiEvidenceItem | null>(null);
  const [targetNotFound, setTargetNotFound] = useState(false);
  const autoOpenedTargetRef = useRef('');
  const prevAccountIdRef = useRef(accountId);

  const hasActiveFilters = Boolean(sourceType || recordType || targetSourceId || page > 1);

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(updates).forEach(([key, value]) => {
        if (value == null || value === '') next.delete(key);
        else next.set(key, value);
      });
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handleBack = useCallback(() => {
    if (onBack) onBack();
    else if (accountId) navigate(`/accounts/${encodeURIComponent(accountId)}/briefing`);
    else navigate('/accounts');
  }, [onBack, navigate, accountId]);

  const handleResetFilters = useCallback(() => {
    setSelected(null);
    setTargetNotFound(false);
    autoOpenedTargetRef.current = '';
    setSearchParams({}, { replace: true });
  }, [setSearchParams]);

  useEffect(() => {
    const accountChanged = prevAccountIdRef.current !== accountId;
    if (accountChanged) {
      prevAccountIdRef.current = accountId;
      setData(null);
      setSelected(null);
      setTargetNotFound(false);
      autoOpenedTargetRef.current = '';
    }

    if (!accountId) {
      setData(null);
      setLoading(false);
      setErrorKind('generic');
      setError('Thiếu mã tài khoản để tra cứu bằng chứng.');
      return;
    }

    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      setErrorKind(null);
      try {
        const result = await apiClient.getAccountEvidence(token, accountId, {
          sourceType,
          recordType,
          page,
          pageSize: PAGE_SIZE,
        });
        if (!active) return;
        setData(result);
      } catch (reason) {
        if (!active) return;
        setData(null);
        if (reason instanceof ApiError && reason.status === 401) {
          setErrorKind('unauthorized');
          setError('Phiên đăng nhập đã hết hạn hoặc không hợp lệ (HTTP 401). Vui lòng đăng nhập lại.');
        } else if (reason instanceof ApiError && reason.status === 403) {
          setErrorKind('forbidden');
          setError('Bạn không có quyền truy cập tài khoản này (HTTP 403).');
        } else if (reason instanceof ApiError && reason.status === 404) {
          setErrorKind('not_found');
          setError('Không tìm thấy tài khoản trong phạm vi được cấp quyền (HTTP 404).');
        } else if (reason instanceof TypeError) {
          setErrorKind('network');
          setError('Không thể kết nối tới máy chủ để tải bằng chứng. Vui lòng kiểm tra mạng và thử lại.');
        } else {
          setErrorKind('generic');
          setError(reason instanceof Error ? reason.message : 'Không tải được bằng chứng.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [accountId, token, sourceType, recordType, page, reloadKey]);

  const scopedData = data && data.account_id === accountId ? data : null;
  const items = scopedData?.items ?? [];
  const total = scopedData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    if (!targetSourceId) {
      setTargetNotFound(false);
      autoOpenedTargetRef.current = '';
      return;
    }
    if (loading || error || !scopedData) return;

    const targetKey = `${accountId}|${sourceType}|${targetSourceId}|${targetSourcePage ?? ''}|${page}`;
    if (autoOpenedTargetRef.current === targetKey) return;

    const matches = scopedData.items.filter(
      (item) =>
        (item.id === targetSourceId || item.source_id === targetSourceId) &&
        (!sourceType || item.source_type === sourceType),
    );
    const exactMatch =
      targetSourcePage != null
        ? matches.find((item) => item.page_number === targetSourcePage) ?? null
        : matches[0] ?? null;

    autoOpenedTargetRef.current = targetKey;
    if (exactMatch) {
      setTargetNotFound(false);
      setSelected(exactMatch);
    } else {
      setSelected(null);
      setTargetNotFound(true);
    }
  }, [accountId, error, loading, page, scopedData, sourceType, targetSourceId, targetSourcePage]);

  const columns: TableColumn<ApiEvidenceItem>[] = [
    {
      key: 'source_type',
      header: 'Loại',
      render: (item) => (
        <Badge variant={item.source_type === 'PDF' ? 'info' : 'primary'}>
          {SOURCE_TYPE_LABEL[item.source_type]}
        </Badge>
      ),
    },
    {
      key: 'source_name',
      header: 'Nguồn',
      render: (item) => (
        <span className={styles.sourceCell}>
          <strong>{item.source_name || 'Không có dữ liệu'}</strong>
          <small>{item.source_id}</small>
        </span>
      ),
    },
    {
      key: 'date',
      header: 'Trang / Ngày',
      render: (item) =>
        item.source_type === 'PDF'
          ? item.page_number != null
            ? `Trang ${item.page_number}`
            : '—'
          : formatDate(item.source_date),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (item) =>
        item.source_type === 'PDF' ? (
          item.crosswalk_status ? (
            <Badge variant={CROSSWALK_META[item.crosswalk_status].variant}>
              {CROSSWALK_META[item.crosswalk_status].label}
            </Badge>
          ) : (
            <span className={styles.muted}>Không đủ điều kiện</span>
          )
        ) : (
          <span>{item.status || '—'}</span>
        ),
    },
    {
      key: 'excerpt',
      header: 'Đoạn trích',
      render: (item) => {
        if (item.source_type === 'PDF' && !isEligiblePdf(item)) {
          return <span className={styles.muted}>Không đủ điều kiện</span>;
        }
        return (
          <span className={styles.excerptCell}>
            {item.excerpt ? `${item.excerpt.slice(0, 120)}${item.excerpt.length > 120 ? '…' : ''}` : '—'}
          </span>
        );
      },
    },
    {
      key: 'action',
      header: 'Chi tiết',
      align: 'right',
      render: (item) => {
        const targetLabel = `${item.source_name || item.source_id}${
          item.source_type === 'PDF' && item.page_number != null
            ? ` trang ${item.page_number}`
            : ''
        }`;
        return (
          <Button
            size="sm"
            variant="secondary"
            aria-label={
              item.source_type === 'PDF' ? `Xem PDF ${targetLabel}` : `Xem bản ghi ${targetLabel}`
            }
            onClick={() => setSelected(item)}
          >
            {item.source_type === 'PDF' ? 'Xem PDF' : 'Xem bản ghi'}
          </Button>
        );
      },
    },
  ];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
          <button className="text-button" type="button" onClick={handleBack}>
            Quay lại
          </button>
        </nav>
        <p className={styles.eyebrow}>BẰNG CHỨNG TÀI KHOẢN</p>
        <h1 className={styles.title}>Bằng chứng</h1>
        <p className={styles.subtitle}>
          {accountName ? `${accountName} · ` : ''}
          Văn bản PDF và bản ghi thương mại thuộc tài khoản trong phạm vi được cấp quyền.
        </p>
      </header>

      <section className={styles.filters} aria-label="Bộ lọc bằng chứng">
        <Select
          label="Loại bằng chứng"
          name="source-type"
          value={sourceType}
          options={SOURCE_TYPE_OPTIONS}
          onChange={(event) => {
            const nextType = event.target.value;
            updateParams({
              type: nextType,
              record: nextType === 'PDF' ? null : recordType,
              page: null,
            });
          }}
        />
        <Select
          label="Loại bản ghi thương mại"
          name="record-type"
          value={recordType}
          disabled={sourceType === 'PDF'}
          options={RECORD_TYPE_OPTIONS}
          onChange={(event) => updateParams({ record: event.target.value, page: null })}
        />
        <div className={styles.filterActions}>
          <Button
            variant="secondary"
            disabled={!hasActiveFilters}
            onClick={handleResetFilters}
          >
            Đặt lại bộ lọc
          </Button>
        </div>
      </section>

      {!error && !loading && targetNotFound && targetSourceId ? (
        <section className={styles.targetAlert}>
          <Alert variant="warning" title="Không tìm thấy nguồn trích dẫn">
            Không tìm thấy bằng chứng khớp với mã nguồn &ldquo;{targetSourceId}&rdquo;
            {targetSourcePage != null ? ` (trang ${targetSourcePage})` : ''} trong phạm vi tài khoản hiện tại.
            Nguồn có thể không còn đủ điều kiện, bị lọc bỏ hoặc không còn quyền truy cập.
          </Alert>
          <div className={styles.errorActions}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => updateParams({ source_id: null, source_page: null })}
            >
              Xem tất cả bằng chứng
            </Button>
          </div>
        </section>
      ) : null}

      {error ? (
        <section className={styles.errorCard}>
          <Alert
            variant={
              errorKind === 'forbidden' || errorKind === 'unauthorized' ? 'warning' : 'error'
            }
            title={errorKind ? ERROR_TITLE[errorKind] : ERROR_TITLE.generic}
          >
            {error}
          </Alert>
          <div className={styles.errorActions}>
            {errorKind === 'unauthorized' ? (
              <Button variant="primary" onClick={() => navigate('/login')}>
                Đăng nhập lại
              </Button>
            ) : errorKind !== 'forbidden' && errorKind !== 'not_found' ? (
              <Button variant="primary" onClick={() => setReloadKey((key) => key + 1)}>
                Thử lại
              </Button>
            ) : null}
            <Button variant="secondary" onClick={handleBack}>
              Quay lại
            </Button>
          </div>
        </section>
      ) : (
        <>
          <Table
            columns={columns}
            data={items}
            rowKey={(item) => item.id}
            loading={loading}
            emptyMessage="Tài khoản này chưa có bằng chứng nào phù hợp với bộ lọc."
          />

          {!loading && total > 0 ? (
            <nav className={styles.pagination} aria-label="Phân trang bằng chứng">
              <span className={styles.pageInfo}>
                Tổng {total} bằng chứng · Trang {page}/{totalPages}
              </span>
              <div className={styles.pageButtons}>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Trang trước"
                  disabled={page <= 1}
                  onClick={() => updateParams({ page: page - 1 <= 1 ? null : String(page - 1) })}
                >
                  Trước
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Trang sau"
                  disabled={!scopedData?.has_more}
                  onClick={() => updateParams({ page: String(page + 1) })}
                >
                  Sau
                </Button>
              </div>
            </nav>
          ) : null}
        </>
      )}

      <Drawer
        open={selected != null}
        onClose={() => setSelected(null)}
        title={selected?.source_type === 'PDF' ? 'Trình duyệt PDF' : 'Chi tiết bản ghi thương mại'}
        width="min(560px, 100vw)"
        footer={
          <Button variant="quiet" onClick={() => setSelected(null)}>
            Đóng
          </Button>
        }
      >
        {selected ? <EvidenceDetail item={selected} /> : null}
      </Drawer>
    </main>
  );
}
