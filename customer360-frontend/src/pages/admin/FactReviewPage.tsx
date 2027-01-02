import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "../../components/ui/Alert";
import { Badge, type BadgeVariant } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Drawer } from "../../components/ui/Drawer";
import { Select } from "../../components/ui/Select";
import { Table, type TableColumn } from "../../components/ui/Table";
import { apiClient, ApiError } from "../../services/apiClient";
import { useI18n } from "../../i18n";
import type {
  FactPageFact,
  FactReviewDetailResponse,
  FactReviewFilterOptions,
  FactReviewQueueItem,
  FactReviewStatus,
  FactSectionKey,
  FactType,
  UserRole,
} from "../../types/api";
import styles from "./AdminPages.module.css";

const STATUS_META: Record<
  FactReviewStatus,
  { labelKey: string; variant: BadgeVariant }
> = {
  PENDING: { labelKey: "admin.facts.statusPending", variant: "warning" },
  APPROVED: { labelKey: "admin.facts.statusApproved", variant: "success" },
  REJECTED: { labelKey: "admin.facts.statusRejected", variant: "error" },
};

const SECTION_LABEL_KEY: Record<FactSectionKey, string> = {
  account_and_site: "admin.facts.sectionAccountAndSite",
  contacts_and_roles: "admin.facts.sectionContactsAndRoles",
  recent_interactions: "admin.facts.sectionRecentInteractions",
  commercial_facts: "admin.facts.sectionCommercialFacts",
  service_issues: "admin.facts.sectionServiceIssues",
};

const TYPE_LABEL_KEY: Record<FactType, string> = {
  account_profile: "admin.facts.typeAccountProfile",
  site: "admin.facts.typeSite",
  contact: "admin.facts.typeContact",
  interaction: "admin.facts.typeInteraction",
  commercial_document: "admin.facts.typeCommercialDocument",
  service_issue: "admin.facts.typeServiceIssue",
};

const SECTION_OPTIONS: FactSectionKey[] = [
  "account_and_site",
  "contacts_and_roles",
  "recent_interactions",
  "commercial_facts",
  "service_issues",
];

const STATUS_OPTIONS: FactReviewStatus[] = ["PENDING", "APPROVED", "REJECTED"];

const EMPTY_FILTERS: FactReviewFilterOptions = { accounts: [], source_pdfs: [] };

interface FactReviewPageProps {
  token: string;
  userRole: UserRole;
}

function getErrorMessage(error: unknown, t: (key: string) => string): string {
  if (error instanceof ApiError) return error.message;
  return t("admin.facts.connectionError");
}

/** Chuẩn hoá hiển thị một giá trị field bất kỳ (null/undefined/số/mảng/object). */
function formatFieldValue(value: unknown, nullLabel: string): string {
  if (value === null || value === undefined) return nullLabel;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

interface ValueListProps {
  value: Record<string, unknown>;
  emptyLabel: string;
  nullLabel: string;
}

/** Bảng key/value cho trường `value` của fact. */
function ValueList({ value, emptyLabel, nullLabel }: ValueListProps) {
  const entries = Object.entries(value ?? {});
  if (entries.length === 0) {
    return <p className={styles.fieldHelper}>{emptyLabel}</p>;
  }
  return (
    <dl className={styles.valueList}>
      {entries.map(([key, raw]) => (
        <div className={styles.valueRow} key={key}>
          <dt className={styles.valueKey}>{key}</dt>
          <dd className={styles.valueVal}>{formatFieldValue(raw, nullLabel)}</dd>
        </div>
      ))}
    </dl>
  );
}

interface HighlightedPageTextProps {
  text: string;
  quote: string;
  notFoundLabel: string;
}

/**
 * Văn bản trang PDF, làm nổi bật evidence_quote đúng vị trí khớp đầu tiên.
 * Nếu không tìm thấy trích dẫn thì hiển thị cảnh báo đối chiếu thủ công.
 */
function HighlightedPageText({
  text,
  quote,
  notFoundLabel,
}: HighlightedPageTextProps) {
  const trimmed = quote.trim();
  const matchIndex = trimmed
    ? text.toLowerCase().indexOf(trimmed.toLowerCase())
    : -1;

  if (!trimmed || matchIndex === -1) {
    return (
      <>
        {trimmed ? <Alert variant="warning">{notFoundLabel}</Alert> : null}
        <pre className={styles.pageText}>{text}</pre>
      </>
    );
  }

  const before = text.slice(0, matchIndex);
  const match = text.slice(matchIndex, matchIndex + trimmed.length);
  const after = text.slice(matchIndex + trimmed.length);

  return (
    <pre className={styles.pageText}>
      {before}
      <mark className={styles.evidenceMark}>{match}</mark>
      {after}
    </pre>
  );
}

export function FactReviewPage({ token, userRole }: FactReviewPageProps) {
  const { t } = useI18n();

  // Bộ lọc theo Account, PDF nguồn, phần và trạng thái duyệt.
  const [accountId, setAccountId] = useState("");
  const [sourcePdfUploadId, setSourcePdfUploadId] = useState("");
  const [sectionKey, setSectionKey] = useState<FactSectionKey | "">("");
  const [reviewStatus, setReviewStatus] = useState<FactReviewStatus | "">(
    "PENDING",
  );

  const [items, setItems] = useState<FactReviewQueueItem[]>([]);
  const [filterOptions, setFilterOptions] =
    useState<FactReviewFilterOptions>(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<FactReviewDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiClient.getFactReviewQueue(token, {
        accountId,
        sourcePdfUploadId,
        sectionKey,
        reviewStatus,
      });
      setItems(response.items);
      setFilterOptions(response.filter_options);
    } catch (loadError) {
      setError(getErrorMessage(loadError, t));
    } finally {
      setLoading(false);
    }
  }, [token, accountId, sourcePdfUploadId, sectionKey, reviewStatus, t]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError("");
    setDetail(null);
    apiClient
      .getFactReviewDetail(token, selectedId)
      .then((response) => {
        if (!cancelled) setDetail(response);
      })
      .catch((loadError) => {
        if (!cancelled) setDetailError(getErrorMessage(loadError, t));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, selectedId, t]);

  const hasActiveFilters =
    accountId !== "" ||
    sourcePdfUploadId !== "" ||
    sectionKey !== "" ||
    reviewStatus !== "PENDING";

  function clearFilters() {
    setAccountId("");
    setSourcePdfUploadId("");
    setSectionKey("");
    setReviewStatus("PENDING");
  }

  const accountOptions = useMemo(
    () => [
      { value: "", label: t("admin.facts.filterAllAccounts") },
      ...filterOptions.accounts.map((option) => ({
        value: option.value,
        label: option.label,
      })),
    ],
    [filterOptions.accounts, t],
  );

  const pdfOptions = useMemo(
    () => [
      { value: "", label: t("admin.facts.filterAllPdfs") },
      ...filterOptions.source_pdfs.map((option) => ({
        value: option.value,
        label: option.label,
      })),
    ],
    [filterOptions.source_pdfs, t],
  );

  const sectionOptions = useMemo(
    () => [
      { value: "", label: t("admin.facts.filterAllSections") },
      ...SECTION_OPTIONS.map((key) => ({
        value: key,
        label: t(SECTION_LABEL_KEY[key]),
      })),
    ],
    [t],
  );

  const statusOptions = useMemo(
    () => [
      { value: "", label: t("admin.facts.filterAllStatuses") },
      ...STATUS_OPTIONS.map((key) => ({
        value: key,
        label: t(STATUS_META[key].labelKey),
      })),
    ],
    [t],
  );

  const columns: TableColumn<FactReviewQueueItem>[] = [
    {
      key: "account_name",
      header: t("admin.facts.colAccount"),
      render: (row) => (
        <div>
          <div>{row.account_name || t("admin.facts.nullValue")}</div>
          <div className={styles.mono}>{row.account_id}</div>
        </div>
      ),
    },
    {
      key: "source_pdf_name",
      header: t("admin.facts.colPdf"),
      render: (row) => row.source_pdf_name || t("admin.facts.nullValue"),
    },
    {
      key: "page_number",
      header: t("admin.facts.colPage"),
      render: (row) => row.page_number,
    },
    {
      key: "section_key",
      header: t("admin.facts.colSection"),
      render: (row) => (
        <div>
          <div>{t(SECTION_LABEL_KEY[row.section_key])}</div>
          <div className={styles.mono}>{t(TYPE_LABEL_KEY[row.fact_type])}</div>
        </div>
      ),
    },
    {
      key: "value",
      header: t("admin.facts.colValue"),
      render: (row) => {
        const entries = Object.entries(row.value ?? {});
        return (
          <div className={styles.mono}>
            {entries.slice(0, 2).map(([key, raw]) => (
              <div key={key}>
                {key}: {formatFieldValue(raw, t("admin.facts.nullValue"))}
              </div>
            ))}
            {entries.length > 2 ? <div>+{entries.length - 2}</div> : null}
          </div>
        );
      },
    },
    {
      key: "confidence",
      header: t("admin.facts.colConfidence"),
      render: (row) =>
        t("admin.facts.confidenceShort", {
          value: Math.round(row.confidence * 100),
        }),
    },
    {
      key: "review_status",
      header: t("admin.facts.colStatus"),
      render: (row) => {
        const meta = STATUS_META[row.review_status];
        return <Badge variant={meta.variant}>{t(meta.labelKey)}</Badge>;
      },
    },
    {
      key: "actions",
      header: t("admin.facts.colActions"),
      align: "right",
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setSelectedId(row.id)}
        >
          {t("admin.facts.viewDetail")}
        </Button>
      ),
    },
  ];

  const pageFactColumns: TableColumn<FactPageFact>[] = [
    {
      key: "fact_index",
      header: "#",
      render: (row) => row.fact_index,
    },
    {
      key: "section_key",
      header: t("admin.facts.colSection"),
      render: (row) => t(SECTION_LABEL_KEY[row.section_key]),
    },
    {
      key: "fact_type",
      header: t("admin.facts.typeLabel"),
      render: (row) => (
        <div>
          <div>{t(TYPE_LABEL_KEY[row.fact_type])}</div>
          {row.is_target ? (
            <Badge variant="primary">{t("admin.facts.targetFact")}</Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "review_status",
      header: t("admin.facts.colStatus"),
      render: (row) => {
        const meta = STATUS_META[row.review_status];
        return <Badge variant={meta.variant}>{t(meta.labelKey)}</Badge>;
      },
    },
    {
      key: "actions",
      header: t("admin.facts.colActions"),
      align: "right",
      render: (row) =>
        row.is_target ? null : (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => setSelectedId(row.id)}
          >
            {t("admin.facts.viewDetail")}
          </Button>
        ),
    },
  ];

  const pageAlert = detail?.page;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{t("admin.facts.eyebrow")}</p>
          <h1 className={styles.title}>{t("admin.facts.title")}</h1>
          <p className={styles.subtitle}>{t("admin.facts.subtitle")}</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void loadQueue()}
          disabled={loading}
        >
          {t("admin.facts.refresh")}
        </Button>
      </header>

      {userRole !== "ADMIN" && userRole !== "REVIEWER" ? (
        <Alert variant="error" title={t("admin.facts.permissionTitle")}>
          {t("admin.facts.permissionBody")}
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="error" title={t("admin.facts.loadErrorTitle")}>
          {error}
        </Alert>
      ) : null}

      <Alert variant="info">{t("admin.facts.readOnlyNote")}</Alert>

      <Card>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardHeaderTitle}>
            {t("admin.facts.title")}
          </h2>
          <div className={styles.actions}>
            <Badge variant="warning">
              {t("admin.facts.pendingBadge", {
                count: items.filter((row) => row.review_status === "PENDING")
                  .length,
              })}
            </Badge>
            <Badge variant="neutral">
              {t("admin.facts.totalBadge", { count: items.length })}
            </Badge>
          </div>
        </div>

        <div className={styles.filterBar}>
          <Select
            label={t("admin.facts.filterAccount")}
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
            options={accountOptions}
          />
          <Select
            label={t("admin.facts.filterPdf")}
            value={sourcePdfUploadId}
            onChange={(event) => setSourcePdfUploadId(event.target.value)}
            options={pdfOptions}
          />
          <Select
            label={t("admin.facts.filterSection")}
            value={sectionKey}
            onChange={(event) =>
              setSectionKey(event.target.value as FactSectionKey | "")
            }
            options={sectionOptions}
          />
          <Select
            label={t("admin.facts.filterStatus")}
            value={reviewStatus}
            onChange={(event) =>
              setReviewStatus(event.target.value as FactReviewStatus | "")
            }
            options={statusOptions}
          />
          <div className={styles.actions}>
            <Button
              variant="quiet"
              onClick={clearFilters}
              disabled={!hasActiveFilters}
            >
              {t("admin.facts.clearFilters")}
            </Button>
          </div>
        </div>

        <Table
          columns={columns}
          data={items}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage={t("admin.facts.empty")}
        />
      </Card>

      <Drawer
        open={selectedId !== ""}
        onClose={() => setSelectedId("")}
        title={t("admin.facts.drawerTitle")}
        width="min(640px, 100vw)"
        footer={
          <Button variant="quiet" onClick={() => setSelectedId("")}>
            {t("ui.close")}
          </Button>
        }
      >
        {detailLoading ? (
          <p className={styles.fieldHelper}>{t("admin.facts.loadingDetail")}</p>
        ) : null}

        {detailError ? (
          <Alert variant="error" title={t("admin.facts.detailErrorTitle")}>
            {detailError}
          </Alert>
        ) : null}

        {detail ? (
          <>
            <dl className={styles.facts}>
              <div>
                <dt>{t("admin.facts.accountLabel")}</dt>
                <dd>
                  {detail.fact.account_name || t("admin.facts.nullValue")}
                </dd>
              </div>
              <div>
                <dt>{t("admin.facts.pdfLabel")}</dt>
                <dd>
                  {detail.fact.source_pdf_name || t("admin.facts.nullValue")}
                </dd>
              </div>
              <div>
                <dt>{t("admin.facts.pageLabel")}</dt>
                <dd>{detail.fact.page_number}</dd>
              </div>
              <div>
                <dt>{t("admin.facts.sectionLabel")}</dt>
                <dd>{t(SECTION_LABEL_KEY[detail.fact.section_key])}</dd>
              </div>
              <div>
                <dt>{t("admin.facts.typeLabel")}</dt>
                <dd>{t(TYPE_LABEL_KEY[detail.fact.fact_type])}</dd>
              </div>
              <div>
                <dt>{t("admin.facts.statusLabel")}</dt>
                <dd>
                  <Badge
                    variant={STATUS_META[detail.fact.review_status].variant}
                  >
                    {t(STATUS_META[detail.fact.review_status].labelKey)}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt>{t("admin.facts.confidenceLabel")}</dt>
                <dd>
                  {t("admin.facts.confidenceShort", {
                    value: Math.round(detail.fact.confidence * 100),
                  })}
                </dd>
              </div>
              <div>
                <dt>{t("admin.facts.createdLabel")}</dt>
                <dd>{new Date(detail.fact.created_at).toLocaleString()}</dd>
              </div>
            </dl>

            <h3 className={styles.sectionTitle}>
              {t("admin.facts.valueLabel")}
            </h3>
            <ValueList
              value={detail.fact.value}
              emptyLabel={t("admin.facts.noValue")}
              nullLabel={t("admin.facts.nullValue")}
            />

            <h3 className={styles.sectionTitle}>
              {t("admin.facts.quoteLabel")}
            </h3>
            <blockquote className={styles.quoteBox}>
              {detail.fact.evidence_quote}
            </blockquote>

            <h3 className={styles.sectionTitle}>
              {pageAlert
                ? t("admin.facts.pageTextTitle", {
                    page: pageAlert.page_number,
                    file: pageAlert.file_name,
                  })
                : t("admin.facts.pageLabel")}
            </h3>
            {detail.page ? (
              <>
                {!detail.page.is_usable ? (
                  <Alert variant="warning">
                    {t("admin.facts.pageNotUsable")}
                  </Alert>
                ) : null}
                {detail.page.injection_flag ? (
                  <Alert variant="error">
                    {t("admin.facts.pageInjection")}
                  </Alert>
                ) : null}
                {detail.page.extracted_text ? (
                  <HighlightedPageText
                    text={detail.page.extracted_text}
                    quote={detail.fact.evidence_quote}
                    notFoundLabel={t("admin.facts.quoteNotFound")}
                  />
                ) : (
                  <Alert variant="info">{t("admin.facts.pageEmpty")}</Alert>
                )}
              </>
            ) : (
              <Alert variant="info">{t("admin.facts.pageEmpty")}</Alert>
            )}

            <h3 className={styles.sectionTitle}>
              {t("admin.facts.pageFactsTitle")}
            </h3>
            <Table
              columns={pageFactColumns}
              data={detail.page_facts}
              rowKey={(row) => row.id}
              emptyMessage={t("admin.facts.empty")}
            />
          </>
        ) : null}
      </Drawer>
    </main>
  );
}

export default FactReviewPage;
