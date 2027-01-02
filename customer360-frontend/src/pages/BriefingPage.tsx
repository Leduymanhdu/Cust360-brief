import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { CitationBadge } from '../components/citation/CitationBadge';
import { EvidencePanel } from '../components/citation/EvidencePanel';
import { FeedbackForm } from '../components/feedback/FeedbackForm';
import { ExportPDFButton } from '../components/briefing/ExportPDFButton';
import { useI18n } from '../i18n';
import { apiClient, ApiError } from '../services/apiClient';
import type { ApiAccount, ApiBriefing, ApiCitation, BriefingSectionKey, FeedbackPayload } from '../types/api';
import '../styles/briefing.css';

const sectionOrder: BriefingSectionKey[] = [
  'account_and_site',
  'contacts_and_roles',
  'recent_interactions',
  'commercial_facts',
  'service_issues',
  'suggested_questions_and_gaps',
];

const SECTION_LABEL_KEY: Record<BriefingSectionKey, string> = {
  account_and_site: 'account_site',
  contacts_and_roles: 'contacts_roles',
  recent_interactions: 'recent_interactions',
  commercial_facts: 'commercial_facts',
  service_issues: 'service_issues',
  suggested_questions_and_gaps: 'suggested_questions',
};

const STATUS_LABEL_KEY: Record<ApiBriefing['status'], string> = {
  GENERATING: 'briefing.status.generating',
  COMPLETED: 'briefing.status.completed',
  FAILED: 'briefing.status.failed',
  BLOCKED: 'briefing.status.blocked',
};

const SOURCE_TYPE_LABEL_KEY: Record<ApiCitation['source_type'], string> = {
  PDF: 'briefing.sourceType.PDF',
  COMMERCIAL: 'briefing.sourceType.COMMERCIAL',
};

const VALIDATION_LABEL_KEY: Record<ApiCitation['validation_status'], string> = {
  VALID: 'briefing.validation.VALID',
  PENDING: 'briefing.validation.PENDING',
  INVALID: 'briefing.validation.INVALID',
  REJECTED: 'briefing.validation.REJECTED',
};

const PENDING_STATUS: Record<
  Exclude<ApiBriefing['status'], 'COMPLETED'>,
  { titleKey: string; messageKey: string; variant: 'info' | 'warning' | 'error' }
> = {
  GENERATING: {
    titleKey: 'briefing.pending.generating.title',
    messageKey: 'briefing.pending.generating.message',
    variant: 'info',
  },
  FAILED: {
    titleKey: 'briefing.pending.failed.title',
    messageKey: 'briefing.pending.failed.message',
    variant: 'error',
  },
  BLOCKED: {
    titleKey: 'briefing.pending.blocked.title',
    messageKey: 'briefing.pending.blocked.message',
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
  <svg className="warning-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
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
  const { t } = useI18n();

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
      : sectionOrder.includes(feedbackParam as BriefingSectionKey)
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
      setError(t('briefing.error.missingAccount'));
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
            if (active) setCitationError(reason instanceof Error ? reason.message : t('briefing.error.citations'));
          } finally {
            if (active) setCitationsLoading(false);
          }
        }
      } catch (reason) {
        if (!active) return;
        if (reason instanceof ApiError && reason.status === 403) {
          setForbidden(true);
          setError(t('briefing.error.forbidden'));
        } else {
          setError(reason instanceof Error ? reason.message : t('briefing.error.load'));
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

  const feedbackContext =
    feedbackSection
      ? {
          briefingId: briefing?.briefing_id ?? '',
          accountName: account?.legal_name ?? resolvedAccountId,
          sectionKey: feedbackSection,
          sectionTitle: t(`briefing.section.${SECTION_LABEL_KEY[feedbackSection]}.title`),
        }
      : undefined;
  const feedbackCitations =
    feedbackSection && briefing ? briefing.sections[feedbackSection].citations : [];

  return (
    <main className="briefing-page">
      <header className="briefing-header">
        <nav aria-label={t('briefing.breadcrumb')} className="breadcrumb briefing-screen-only">
          <button className="text-button" type="button" onClick={handleBack}>{t('briefing.breadcrumb.accounts')}</button>
          <span aria-hidden="true">/</span>
          <span>{account?.legal_name ?? resolvedAccountId}</span>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{t('briefing.breadcrumb.briefing')}</span>
        </nav>
        <div className="header-main">
          <div>
            <p className="page-kicker">{t('briefing.kicker')}</p>
            <h1>{t('briefing.header.title')}</h1>
            <p className="header-account">{account?.legal_name ?? resolvedAccountId}</p>
            <p className="updated-at">
              {t('briefing.header.taxCode')}: {account?.tax_code || t('briefing.header.noValue')} · {t('briefing.header.industry')}: {account?.industry || t('briefing.header.noValue')}
            </p>
          </div>
          <div className="header-actions">
            {resolvedAccountId ? (
              <Button
                variant="secondary"
                onClick={() =>
                  navigate(`/accounts/${encodeURIComponent(resolvedAccountId)}/evidence`)
                }
              >
                {t('briefing.header.evidenceButton')}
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
            <strong>{t('briefing.stale.title')}</strong> {t('briefing.stale.body')}
          </span>
        </div>
      ) : null}

      {loading && <div className="empty-state" role="status">{t('briefing.loading')}</div>}

      {!loading && error && (
        <section className="card briefing-status-card">
          <Alert variant={forbidden ? 'warning' : 'error'} title={forbidden ? t('briefing.error.forbiddenTitle') : t('briefing.error.loadTitle')}>
            {error}
          </Alert>
          <div className="briefing-status-actions">
            {!forbidden ? (
              <Button variant="primary" onClick={reload}>{t('briefing.action.retry')}</Button>
            ) : null}
            <Button variant="secondary" onClick={handleBack}>{t('briefing.action.backToList')}</Button>
          </div>
        </section>
      )}

      {!loading && !error && briefing && (
        briefing.status === 'COMPLETED' ? (
          <>
            <section className="briefing-kpi-strip briefing-screen-only" aria-label={t('briefing.kpi.aria')}>
              <div className="briefing-kpi-card">
                <span className="briefing-kpi-label">{t('briefing.kpi.status')}</span>
                <span className="briefing-kpi-value">{t(STATUS_LABEL_KEY[briefing.status])}</span>
              </div>
              <div className="briefing-kpi-card">
                <span className="briefing-kpi-label">{t('briefing.kpi.validation')}</span>
                <span className="briefing-kpi-value">{briefing.validation_status}</span>
              </div>
              <div className="briefing-kpi-card">
                <span className="briefing-kpi-label">{t('briefing.kpi.sources')}</span>
                <span className="briefing-kpi-value">{t('briefing.kpi.sourceCount', { count: citations.length })}</span>
              </div>
              <div className="briefing-kpi-card">
                <span className="briefing-kpi-label">{t('briefing.kpi.freshness')}</span>
                <span className="briefing-kpi-value">{briefing.is_stale ? t('briefing.kpi.stale') : t('briefing.kpi.fresh')}</span>
              </div>
            </section>

            <nav className="briefing-toc briefing-screen-only" aria-label={t('briefing.toc.aria')}>
              {sectionOrder.map((key) => (
                <a key={key} href={`#section-${key}`}>
                  {t(`briefing.section.${SECTION_LABEL_KEY[key]}.title`)}
                </a>
              ))}
              <a href="#citations-title">{t('briefing.toc.citations', { count: citations.length })}</a>
            </nav>

            <section className="card">
              <div className="briefing-summary">
                <div>
                  <p className="section-eyebrow">{t('briefing.summary.accountEyebrow')}</p>
                  <h2>{account?.legal_name ?? resolvedAccountId}</h2>
                  <dl className="account-facts">
                    <div><dt>{t('briefing.facts.taxCode')}</dt><dd>{account?.tax_code || t('briefing.facts.noData')}</dd></div>
                    <div><dt>{t('briefing.facts.industry')}</dt><dd>{account?.industry || t('briefing.facts.noData')}</dd></div>
                    <div>
                      <dt>{t('briefing.facts.status')}</dt>
                      <dd>
                        {account
                          ? account.status === 'ACTIVE'
                            ? t('briefing.account.active')
                            : t('briefing.account.suspended')
                          : t('briefing.facts.noData')}
                      </dd>
                    </div>
                    <div><dt>{t('briefing.facts.scope')}</dt><dd>{briefing.site_id ? t('briefing.account.scopeBySite') : t('briefing.account.scopeWhole')}</dd></div>
                  </dl>
                  {account?.sites?.length ? (
                    <div className="briefing-sites">
                      <strong>{t('briefing.account.sites', { count: account.sites.length })}</strong>
                      {account.sites.map((site) => (
                        <span key={site.id}>{site.site_name}{site.address ? ` · ${site.address}` : ''}</span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div>
                  <p className="section-eyebrow">{t('briefing.summary.metaEyebrow')}</p>
                  <h2>{t('briefing.summary.metaTitle')}</h2>
                  <dl className="account-facts">
                    <div><dt>{t('briefing.facts.status')}</dt><dd>{t(STATUS_LABEL_KEY[briefing.status])}</dd></div>
                    <div><dt>{t('briefing.facts.citationCheck')}</dt><dd>{briefing.validation_status}</dd></div>
                    <div><dt>{t('briefing.facts.isStale')}</dt><dd>{briefing.is_stale ? t('briefing.facts.yes') : t('briefing.facts.no')}</dd></div>
                    <div><dt>{t('briefing.facts.briefingId')}</dt><dd>{briefing.briefing_id}</dd></div>
                    <div><dt>{t('briefing.facts.createdAt')}</dt><dd>{formatDateTime(briefing.created_at)}</dd></div>
                    <div><dt>{t('briefing.facts.completedAt')}</dt><dd>{briefing.completed_at ? formatDateTime(briefing.completed_at) : '—'}</dd></div>
                  </dl>
                </div>
              </div>
            </section>

            {sectionOrder.map((key) => {
              const section = briefing.sections[key];
              const hasContent = Boolean(section.content?.trim());
              return (
                <section aria-labelledby={`section-${key}`} className="card live-briefing-section" key={key}>
                  <div className="section-heading">
                    <div>
                      <p className="section-eyebrow">{t(`briefing.section.${SECTION_LABEL_KEY[key]}.eyebrow`)}</p>
                      <h2 id={`section-${key}`}>{t(`briefing.section.${SECTION_LABEL_KEY[key]}.title`)}</h2>
                    </div>
                    <button
                      className="button button-quiet briefing-screen-only"
                      type="button"
                      onClick={() => setFeedbackSection(key)}
                    >
                      {t('briefing.section.submitFeedback')}
                    </button>
                  </div>
                  {hasContent ? (
                    <p className="live-section-content">{section.content}</p>
                  ) : (
                    <p className="section-empty">{t('briefing.section.empty')}</p>
                  )}
                  {section.citations.length > 0 && (
                    <div className="section-citations" aria-label={t('briefing.section.citationsAria')}>
                      <span>{t('briefing.section.citationsHint')}</span>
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
              <div className="section-heading"><div><p className="section-eyebrow">{t('briefing.citations.eyebrow')}</p><h2 id="citations-title">{t('briefing.citations.title')}</h2></div></div>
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
                        <p>{citation.source_excerpt || t('briefing.citations.noExcerpt')}</p>
                        <small>
                          {t(SOURCE_TYPE_LABEL_KEY[citation.source_type])}
                          {' · '}{citation.source_name}
                          {citation.source_type === 'PDF' && citation.page_number != null
                            ? ` · ${t('briefing.citations.page', { page: citation.page_number })}`
                            : ''}
                          {' · '}{t(VALIDATION_LABEL_KEY[citation.validation_status])}
                        </small>
                        <p>
                          <button
                            className="text-button"
                            type="button"
                            aria-label={t('briefing.citations.viewSourceAria', { number: citation.citation_number })}
                            onClick={() => setSelectedCitation(citation.citation_number)}
                          >
                            {t('briefing.citations.viewSource')}
                          </button>
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : !citationError ? (
                <p className="section-empty">{t('briefing.citations.empty')}</p>
              ) : null}
            </section>
          </>
        ) : (
          <section className="card briefing-status-card">
            <Alert variant={PENDING_STATUS[briefing.status].variant} title={t(PENDING_STATUS[briefing.status].titleKey)}>
              {t(PENDING_STATUS[briefing.status].messageKey)}
            </Alert>
            <div className="briefing-status-actions">
              <Button variant="primary" onClick={reload}>
                {briefing.status === 'GENERATING' ? t('briefing.action.reload') : t('briefing.action.retry')}
              </Button>
              <Button variant="secondary" onClick={handleBack}>{t('briefing.action.backToList')}</Button>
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
