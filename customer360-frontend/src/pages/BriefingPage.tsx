import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { CitationBadge } from '../components/citation/CitationBadge';
import { EvidencePanel } from '../components/citation/EvidencePanel';
import { FeedbackForm } from '../components/feedback/FeedbackForm';
import { ExportPDFButton } from '../components/briefing/ExportPDFButton';
import { apiClient, ApiError } from '../services/apiClient';
import type { ApiAccount, ApiBriefing, ApiCitation, BriefingSectionKey, FeedbackPayload } from '../types/api';
import '../styles/briefing.css';

const sectionOrder: { key: BriefingSectionKey; title: string; eyebrow: string }[] = [
  { key: 'account_and_site', title: 'Tổng quan tài khoản & địa điểm', eyebrow: 'HỒ SƠ KHÁCH HÀNG' },
  { key: 'contacts_and_roles', title: 'Liên hệ & vai trò', eyebrow: 'CON NGƯỜI' },
  { key: 'recent_interactions', title: 'Tương tác gần đây', eyebrow: 'HOẠT ĐỘNG' },
  { key: 'commercial_facts', title: 'Thông tin thương mại', eyebrow: 'THƯƠNG MẠI' },
  { key: 'service_issues', title: 'Vấn đề dịch vụ', eyebrow: 'HỖ TRỢ' },
  { key: 'suggested_questions_and_gaps', title: 'Câu hỏi đề xuất & dữ liệu còn thiếu', eyebrow: 'CHUẨN BỊ' },
];

const STATUS_LABEL: Record<ApiBriefing['status'], string> = {
  GENERATING: 'Đang tạo',
  COMPLETED: 'Đã hoàn tất',
  FAILED: 'Thất bại',
  BLOCKED: 'Bị chặn',
};

const SOURCE_TYPE_LABEL: Record<ApiCitation['source_type'], string> = {
  PDF: 'Tài liệu PDF',
  COMMERCIAL: 'Dữ liệu thương mại',
};

const VALIDATION_LABEL: Record<ApiCitation['validation_status'], string> = {
  VALID: 'Đã xác minh',
  PENDING: 'Chờ kiểm chứng',
  INVALID: 'Không hợp lệ',
  REJECTED: 'Bị từ chối',
};

const PENDING_STATUS: Record<
  Exclude<ApiBriefing['status'], 'COMPLETED'>,
  { title: string; message: string; variant: 'info' | 'warning' | 'error' }
> = {
  GENERATING: {
    title: 'Briefing đang được tạo',
    message: 'Hệ thống đang tổng hợp dữ liệu cho tài khoản này. Vui lòng chờ trong giây lát rồi tải lại.',
    variant: 'info',
  },
  FAILED: {
    title: 'Tạo briefing thất bại',
    message: 'Không thể tạo briefing cho tài khoản này. Hãy thử lại hoặc liên hệ quản trị viên.',
    variant: 'error',
  },
  BLOCKED: {
    title: 'Briefing bị chặn',
    message: 'Briefing bị tạm chặn do kiểm tra bảo mật hoặc xác thực trích dẫn. Cần rà soát lại nguồn dữ liệu trước khi tiếp tục.',
    variant: 'warning',
  },
};

function formatDateTime(value: string): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  } catch {
    return value;
  }
}

const WarningIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }}>
    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" strokeLinejoin="round" />
    <line x1="12" y1="9" x2="12" y2="13" strokeLinecap="round" />
    <line x1="12" y1="17" x2="12.01" y2="17" strokeLinecap="round" />
  </svg>
);

export default function BriefingPage({
  account: initialAccount,
  token,
  onBack,
}: {
  account?: ApiAccount;
  token: string;
  onBack?: () => void;
}) {
  const { accountId: routeAccountId } = useParams<{ accountId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const resolvedAccountId = initialAccount?.id ?? routeAccountId ?? '';
  const [account, setAccount] = useState<ApiAccount | null>(initialAccount ?? null);
  const [briefing, setBriefing] = useState<ApiBriefing | null>(null);
  const [citations, setCitations] = useState<ApiCitation[]>([]);
  const [citationsLoading, setCitationsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [citationError, setCitationError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const citationParam = searchParams.get('citation');
  const selectedCitation =
    citationParam && /^\d+$/.test(citationParam) ? Number(citationParam) : null;
  const feedbackParam = searchParams.get('feedback');
  const feedbackSection: BriefingSectionKey | null =
    feedbackParam === '1'
      ? 'account_and_site'
      : sectionOrder.some((s) => s.key === feedbackParam)
        ? (feedbackParam as BriefingSectionKey)
        : null;

  const setSelectedCitation = useCallback(
    (num: number | null) => {
      const next = new URLSearchParams(searchParams);
      if (num == null) next.delete('citation');
      else next.set('citation', String(num));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const setFeedbackSection = useCallback(
    (section: BriefingSectionKey | null) => {
      const next = new URLSearchParams(searchParams);
      if (section == null) next.delete('feedback');
      else next.set('feedback', section);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handleBack = useCallback(() => {
    if (onBack) onBack();
    else navigate('/accounts');
  }, [onBack, navigate]);

  useEffect(() => {
    if (initialAccount) setAccount(initialAccount);
  }, [initialAccount]);

  useEffect(() => {
    if (!resolvedAccountId) {
      setLoading(false);
      setError('Thiếu mã tài khoản để tạo briefing.');
      return;
    }

    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      setForbidden(false);
      setCitationError('');
      setCitationsLoading(false);

      try {
        if (!initialAccount || initialAccount.id !== resolvedAccountId) {
          const searchResult = await apiClient.searchAccounts(token, '');
          const matched = searchResult.results.find((item) => item.id === resolvedAccountId) ?? null;
          if (active && matched) setAccount(matched);
        }

        const generated = await apiClient.generateBriefing(token, resolvedAccountId);
        const result = await apiClient.getBriefing(token, generated.briefing_id);
        if (!active) return;
        setBriefing(result);

        if (result.status === 'COMPLETED') {
          setCitationsLoading(true);
          try {
            const citationResult = await apiClient.getCitations(token, generated.briefing_id);
            if (active) setCitations(citationResult.citations);
          } catch (reason) {
            if (active) setCitationError(reason instanceof Error ? reason.message : 'Không tải được citations.');
          } finally {
            if (active) setCitationsLoading(false);
          }
        }
      } catch (reason) {
        if (!active) return;
        if (reason instanceof ApiError && reason.status === 403) {
          setForbidden(true);
          setError('Bạn không có quyền truy cập tài khoản này (HTTP 403).');
        } else {
          setError(reason instanceof Error ? reason.message : 'Không tải được briefing.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [resolvedAccountId, initialAccount, token, reloadKey]);

  const reload = useCallback(() => {
    setBriefing(null);
    setCitations([]);
    setReloadKey((key) => key + 1);
  }, []);

  const submitFeedback = useCallback(
    async (payload: FeedbackPayload) => {
      await apiClient.submitFeedback(token, payload);
    },
    [token],
  );

  const citationMap = Object.fromEntries(citations.map((citation) => [citation.citation_number, citation]));
  const selectedEvidence = selectedCitation != null ? citationMap[selectedCitation] : undefined;

  const feedbackMeta = feedbackSection
    ? sectionOrder.find((section) => section.key === feedbackSection)
    : undefined;
  const feedbackContext =
    feedbackSection && feedbackMeta
      ? {
          briefingId: briefing?.briefing_id ?? '',
          accountName: account?.legal_name ?? resolvedAccountId,
          sectionKey: feedbackSection,
          sectionTitle: feedbackMeta.title,
        }
      : undefined;
  const feedbackCitations =
    feedbackSection && briefing ? briefing.sections[feedbackSection].citations : [];

  return (
    <main className="briefing-page">
      <header className="briefing-header">
        <nav aria-label="Breadcrumb" className="breadcrumb briefing-screen-only">
          <button className="text-button" type="button" onClick={handleBack}>Tài khoản</button>
          <span aria-hidden="true">/</span>
          <span>{account?.legal_name ?? resolvedAccountId}</span>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Briefing</span>
        </nav>
        <div className="header-main">
          <div>
            <p className="page-kicker">CUSTOMER 360</p>
            <h1>Briefing khách hàng</h1>
            <p className="header-account">{account?.legal_name ?? resolvedAccountId}</p>
            <p className="updated-at">
              Mã số thuế: {account?.tax_code || 'Chưa có'} · Ngành: {account?.industry || 'Chưa có'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
            {resolvedAccountId ? (
              <Button
                variant="secondary"
                onClick={() =>
                  navigate(`/accounts/${encodeURIComponent(resolvedAccountId)}/evidence`)
                }
              >
                Bằng chứng tài khoản
              </Button>
            ) : null}
            {briefing?.status === 'COMPLETED' ? (
              <ExportPDFButton briefingId={briefing.briefing_id} token={token} />
            ) : null}
          </div>
        </div>
      </header>

      {briefing?.is_stale ? (
        <div className="alert alert-warning briefing-stale" role="alert">
          <WarningIcon />
          <span>
            <strong>Dữ liệu đã cũ.</strong> Briefing này được tạo trước lần cập nhật dữ liệu tài khoản gần nhất; nội dung có thể chưa phản ánh trạng thái mới nhất.
          </span>
        </div>
      ) : null}

      {loading && <div className="empty-state" role="status">Đang tạo và tải briefing từ backend…</div>}

      {!loading && error && (
        <section className="card briefing-status-card">
          <Alert variant={forbidden ? 'warning' : 'error'} title={forbidden ? 'Không có quyền truy cập' : 'Không tải được briefing'}>
            {error}
          </Alert>
          <div className="briefing-status-actions">
            {!forbidden ? (
              <Button variant="primary" onClick={reload}>Thử lại</Button>
            ) : null}
            <Button variant="secondary" onClick={handleBack}>Quay lại danh sách</Button>
          </div>
        </section>
      )}

      {!loading && !error && briefing && (
        briefing.status === 'COMPLETED' ? (
          <>
            <section className="briefing-kpi-strip briefing-screen-only" aria-label="Tổng quan trạng thái briefing">
              <div className="briefing-kpi-card">
                <span className="briefing-kpi-label">Trạng thái</span>
                <span className="briefing-kpi-value">{STATUS_LABEL[briefing.status]}</span>
              </div>
              <div className="briefing-kpi-card">
                <span className="briefing-kpi-label">Kiểm chứng</span>
                <span className="briefing-kpi-value">{briefing.validation_status}</span>
              </div>
              <div className="briefing-kpi-card">
                <span className="briefing-kpi-label">Trích dẫn nguồn</span>
                <span className="briefing-kpi-value">{citations.length} nguồn</span>
              </div>
              <div className="briefing-kpi-card">
                <span className="briefing-kpi-label">Độ mới dữ liệu</span>
                <span className="briefing-kpi-value">{briefing.is_stale ? 'Đã cũ (Stale)' : 'Mới nhất'}</span>
              </div>
            </section>

            <nav className="briefing-toc briefing-screen-only" aria-label="Điều hướng nhanh các phần briefing">
              {sectionOrder.map(({ key, title }) => (
                <a key={key} href={`#section-${key}`}>
                  {title}
                </a>
              ))}
              <a href="#citations-title">Nguồn trích dẫn ({citations.length})</a>
            </nav>

            <section className="card">
              <div className="briefing-summary">
                <div>
                  <p className="section-eyebrow">HỒ SƠ TÀI KHOẢN</p>
                  <h2>{account?.legal_name ?? resolvedAccountId}</h2>
                  <dl className="account-facts">
                    <div><dt>Mã số thuế</dt><dd>{account?.tax_code || 'Chưa có dữ liệu'}</dd></div>
                    <div><dt>Ngành</dt><dd>{account?.industry || 'Chưa có dữ liệu'}</dd></div>
                    <div>
                      <dt>Trạng thái</dt>
                      <dd>
                        {account
                          ? account.status === 'ACTIVE'
                            ? 'Đang hoạt động'
                            : 'Tạm ngưng'
                          : 'Chưa có dữ liệu'}
                      </dd>
                    </div>
                    <div><dt>Phạm vi</dt><dd>{briefing.site_id ? 'Theo địa điểm' : 'Toàn tài khoản'}</dd></div>
                  </dl>
                  {account?.sites?.length ? (
                    <div className="briefing-sites">
                      <strong>Địa điểm ({account.sites.length})</strong>
                      {account.sites.map((site) => (
                        <span key={site.id}>{site.site_name}{site.address ? ` · ${site.address}` : ''}</span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div>
                  <p className="section-eyebrow">SIÊU DỮ LIỆU BRIEFING</p>
                  <h2>Trạng thái & kiểm chứng</h2>
                  <dl className="account-facts">
                    <div><dt>Trạng thái</dt><dd>{STATUS_LABEL[briefing.status]}</dd></div>
                    <div><dt>Kiểm tra trích dẫn</dt><dd>{briefing.validation_status}</dd></div>
                    <div><dt>Dữ liệu cũ</dt><dd>{briefing.is_stale ? 'Có' : 'Không'}</dd></div>
                    <div><dt>Mã briefing</dt><dd>{briefing.briefing_id}</dd></div>
                    <div><dt>Tạo lúc</dt><dd>{formatDateTime(briefing.created_at)}</dd></div>
                    <div><dt>Hoàn tất</dt><dd>{briefing.completed_at ? formatDateTime(briefing.completed_at) : '—'}</dd></div>
                  </dl>
                </div>
              </div>
            </section>

            {sectionOrder.map(({ key, title, eyebrow }) => {
              const section = briefing.sections[key];
              const hasContent = Boolean(section.content?.trim());
              return (
                <section aria-labelledby={`section-${key}`} className="card live-briefing-section" key={key}>
                  <div className="section-heading">
                    <div>
                      <p className="section-eyebrow">{eyebrow}</p>
                      <h2 id={`section-${key}`}>{title}</h2>
                    </div>
                    <button
                      className="button button-quiet briefing-screen-only"
                      type="button"
                      onClick={() => setFeedbackSection(key)}
                    >
                      Gửi phản hồi
                    </button>
                  </div>
                  {hasContent ? (
                    <p className="live-section-content">{section.content}</p>
                  ) : (
                    <p className="section-empty">Chưa có dữ liệu cho mục này.</p>
                  )}
                  {section.citations.length > 0 && (
                    <div className="section-citations" aria-label="Trích dẫn cho mục này">
                      <span>Nguồn (chọn để xem chi tiết):</span>
                      {section.citations.map((number) => (
                        <CitationBadge
                          key={number}
                          citationNumber={number}
                          citation={citationMap[number]}
                          isLoading={citationsLoading}
                          onSelect={setSelectedCitation}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}

            <section className="card" aria-labelledby="citations-title">
              <div className="section-heading"><div><p className="section-eyebrow">NGUỒN</p><h2 id="citations-title">Trích dẫn</h2></div></div>
              {citationError && <Alert variant="error">{citationError}</Alert>}
              {citations.length ? (
                <ol className="citation-list">
                  {citations.map((citation) => (
                    <li key={citation.citation_number}>
                      <div>
                        <CitationBadge
                          citationNumber={citation.citation_number}
                          citation={citation}
                          isLoading={citationsLoading}
                          onSelect={setSelectedCitation}
                        />
                      </div>
                      <div>
                        <strong>{citation.claim_text}</strong>
                        <p>{citation.source_excerpt || 'Không có đoạn trích nguồn.'}</p>
                        <small>
                          {SOURCE_TYPE_LABEL[citation.source_type]}
                          {' · '}{citation.source_name}
                          {citation.source_type === 'PDF' && citation.page_number != null
                            ? ` · Trang ${citation.page_number}`
                            : ''}
                          {' · '}{VALIDATION_LABEL[citation.validation_status]}
                        </small>
                        <p>
                          <button
                            className="text-button"
                            type="button"
                            aria-label={`Xem nguồn trích dẫn [${citation.citation_number}]`}
                            onClick={() => setSelectedCitation(citation.citation_number)}
                          >
                            Xem nguồn
                          </button>
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : !citationError ? (
                <p className="section-empty">Briefing chưa có trích dẫn nguồn kèm theo.</p>
              ) : null}
            </section>
          </>
        ) : (
          <section className="card briefing-status-card">
            <Alert variant={PENDING_STATUS[briefing.status].variant} title={PENDING_STATUS[briefing.status].title}>
              {PENDING_STATUS[briefing.status].message}
            </Alert>
            <div className="briefing-status-actions">
              <Button variant="primary" onClick={reload}>
                {briefing.status === 'GENERATING' ? 'Tải lại' : 'Thử lại'}
              </Button>
              <Button variant="secondary" onClick={handleBack}>Quay lại danh sách</Button>
            </div>
          </section>
        )
      )}

      <EvidencePanel
        open={selectedCitation != null}
        onClose={() => setSelectedCitation(null)}
        citationNumber={selectedCitation}
        citation={selectedEvidence}
        loading={citationsLoading}
        error={citationError || undefined}
        onRetry={reload}
        onOpenEvidence={
          resolvedAccountId
            ? (citation) => {
                const params = new URLSearchParams();
                params.set('type', citation.source_type);
                params.set('source_id', citation.source_id);
                if (citation.source_type === 'PDF' && citation.page_number != null) {
                  params.set('source_page', String(citation.page_number));
                }
                navigate(
                  `/accounts/${encodeURIComponent(resolvedAccountId)}/evidence?${params.toString()}`,
                );
              }
            : undefined
        }
      />

      <FeedbackForm
        open={feedbackSection != null}
        context={feedbackContext}
        citationNumbers={feedbackCitations}
        onClose={() => setFeedbackSection(null)}
        onSubmit={submitFeedback}
      />
    </main>
  );
}
