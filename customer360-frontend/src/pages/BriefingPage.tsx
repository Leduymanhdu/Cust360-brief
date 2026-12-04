import { useEffect, useState } from 'react';
import { CitationBadge } from '../components/citation/CitationBadge';
import { ExportPDFButton } from '../components/briefing/ExportPDFButton';
import { apiClient } from '../services/apiClient';
import type { ApiAccount, ApiBriefing, ApiCitation, BriefingSectionKey } from '../types/api';
import '../styles/briefing.css';

const sectionOrder: { key: BriefingSectionKey; title: string; eyebrow: string }[] = [
  { key: 'account_and_site', title: 'Tổng quan tài khoản & địa điểm', eyebrow: 'HỒ SƠ KHÁCH HÀNG' },
  { key: 'contacts_and_roles', title: 'Liên hệ & vai trò', eyebrow: 'CON NGƯỜI' },
  { key: 'recent_interactions', title: 'Tương tác gần đây', eyebrow: 'HOẠT ĐỘNG' },
  { key: 'commercial_facts', title: 'Thông tin thương mại', eyebrow: 'THƯƠNG MẠI' },
  { key: 'service_issues', title: 'Vấn đề dịch vụ', eyebrow: 'HỖ TRỢ' },
  { key: 'suggested_questions_and_gaps', title: 'Câu hỏi đề xuất & dữ liệu còn thiếu', eyebrow: 'CHUẨN BỊ' },
];

export default function BriefingPage({
  account,
  token,
  onBack,
}: {
  account: ApiAccount;
  token: string;
  onBack: () => void;
}) {
  const [briefing, setBriefing] = useState<ApiBriefing | null>(null);
  const [citations, setCitations] = useState<ApiCitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [citationError, setCitationError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const generated = await apiClient.generateBriefing(token, account.id);
        const result = await apiClient.getBriefing(token, generated.briefing_id);
        if (!active) return;
        setBriefing(result);
        try {
          const citationResult = await apiClient.getCitations(token, generated.briefing_id);
          if (active) setCitations(citationResult.citations);
        } catch (reason) {
          if (active) setCitationError(reason instanceof Error ? reason.message : 'Không tải được citations.');
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Không tải được briefing.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [account.id, token]);

  const citationMap = Object.fromEntries(citations.map((citation) => [citation.citation_number, citation]));

  return (
    <main className="briefing-page">
      <header className="briefing-header">
        <nav aria-label="Breadcrumb" className="breadcrumb briefing-screen-only">
          <button className="text-button" onClick={onBack}>Tài khoản</button>
          <span aria-hidden="true">/</span>
          <span>{account.legal_name}</span>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Briefing</span>
        </nav>
        <div className="header-main">
          <div>
            <p className="page-kicker">CUSTOMER 360</p>
            <h1>Briefing khách hàng</h1>
            <p className="header-account">{account.legal_name}</p>
            <p className="updated-at">Mã số thuế: {account.tax_code || 'Chưa có'} · Ngành: {account.industry || 'Chưa có'}</p>
          </div>
          <ExportPDFButton />
        </div>
      </header>

      {loading && <div className="empty-state" role="status">Đang tạo và tải briefing từ backend…</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {briefing && (
        <>
          <section className="card account-summary-card">
            <div>
              <p className="section-eyebrow">TRẠNG THÁI BRIEFING</p>
              <h2>{briefing.status === 'COMPLETED' ? 'Đã tạo xong' : briefing.status}</h2>
            </div>
            <dl className="briefing-meta">
              <div><dt>Kiểm tra trích dẫn</dt><dd>{briefing.validation_status}</dd></div>
              <div><dt>Dữ liệu cũ</dt><dd>{briefing.is_stale ? 'Có' : 'Không'}</dd></div>
              <div><dt>Mã briefing</dt><dd>{briefing.briefing_id}</dd></div>
            </dl>
          </section>

          {sectionOrder.map(({ key, title, eyebrow }) => {
            const section = briefing.sections[key];
            return (
              <section aria-labelledby={`section-${key}`} className="card live-briefing-section" key={key}>
                <div className="section-heading">
                  <div>
                    <p className="section-eyebrow">{eyebrow}</p>
                    <h2 id={`section-${key}`}>{title}</h2>
                  </div>
                </div>
                <p className="live-section-content">{section.content || 'Backend chưa có dữ liệu cho mục này.'}</p>
                {section.citations.length > 0 && (
                  <div className="section-citations" aria-label="Trích dẫn cho mục này">
                    <span>Nguồn:</span>
                    {section.citations.map((number) => (
                      <CitationBadge key={number} citationNumber={number} citation={citationMap[number]} isLoading={!citations.length} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}

          <section className="card" aria-labelledby="citations-title">
            <div className="section-heading"><div><p className="section-eyebrow">NGUỒN</p><h2 id="citations-title">Trích dẫn</h2></div></div>
            {citationError && <p className="alert alert-error">{citationError}</p>}
            {citations.length ? (
              <ol className="citation-list">
                {citations.map((citation) => (
                  <li key={citation.citation_number}>
                    <div><CitationBadge citationNumber={citation.citation_number} citation={citation} /></div>
                    <div>
                      <strong>{citation.claim_text}</strong>
                      <p>{citation.source_excerpt || 'Không có đoạn trích nguồn.'}</p>
                      <small>{citation.source_type}{citation.page_number ? ` · Trang ${citation.page_number}` : ''} · {citation.validation_status}</small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : !citationError ? (
              <p className="muted">Backend chưa trả citations cho briefing này.</p>
            ) : null}
          </section>
        </>
      )}
    </main>
  );
}
