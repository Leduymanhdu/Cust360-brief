import type { FormEvent } from "react";
import { Alert } from "../components/ui/Alert";
import { Badge, type BadgeVariant } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import type { ApiAccount } from "../types/api";
import styles from "./AccountSearchPage.module.css";

export interface AccountSearchPageProps {
  /** Từ khoá hiện tại trong ô tìm kiếm (do App giữ để bảo toàn khi quay lại từ Briefing). */
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onRetry?: () => void;
  results: ApiAccount[];
  /** Backend báo có nhiều kết quả — người dùng phải tự chọn, không tự mở kết quả đầu tiên. */
  requiresManualSelection: boolean;
  searching: boolean;
  error: string;
  /** Đã chạy ít nhất một lần tìm kiếm (dùng để phân biệt trạng thái rỗng ban đầu). */
  hasSearched: boolean;
  onSelect: (account: ApiAccount) => void;
  onViewEvidence?: (account: ApiAccount) => void;
}

const MATCH_BADGE: Record<
  ApiAccount["match_status"],
  { label: string; variant: BadgeVariant } | null
> = {
  EXACT: { label: "Khớp chính xác", variant: "primary" },
  AMBIGUOUS: { label: "Cần xác nhận", variant: "warning" },
  SINGLE: null,
};

const SearchAddonIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" strokeLinecap="round" />
  </svg>
);

export function AccountSearchPage({
  query,
  onQueryChange,
  onSubmit,
  onRetry,
  results,
  requiresManualSelection,
  searching,
  error,
  hasSearched,
  onSelect,
  onViewEvidence,
}: AccountSearchPageProps) {
  const showEmpty =
    hasSearched && !searching && !error && results.length === 0;
  const activeCount = results.filter((item) => item.status === "ACTIVE").length;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>TRA CỨU KHÁCH HÀNG</p>
        <h1 className={styles.title}>Tìm kiếm tài khoản</h1>
        <p className={styles.subtitle}>
          Tìm theo tên pháp lý hoặc mã số thuế. Chỉ các tài khoản trong phạm vi
          được cấp quyền mới hiển thị.
        </p>
      </header>

      <form className={styles.searchBar} onSubmit={onSubmit} role="search">
        <Input
          className={styles.searchField}
          name="account-query"
          type="search"
          aria-label="Tên khách hàng hoặc mã số thuế"
          placeholder="Nhập tên pháp lý hoặc mã số thuế…"
          leftAddon={<SearchAddonIcon />}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        <Button type="submit" variant="primary" loading={searching}>
          Tìm kiếm
        </Button>
      </form>

      {hasSearched && !searching && !error ? (
        <section className={styles.kpiStrip} aria-label="Tóm tắt kết quả tìm kiếm">
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Trong phạm vi</span>
            <span className={styles.kpiValue}>{results.length}</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Đang hoạt động</span>
            <span className={styles.kpiValue}>{activeCount}</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Chế độ chọn</span>
            <span className={styles.kpiValue}>
              {requiresManualSelection ? "Thủ công" : results.length === 1 ? "Khớp đơn" : "—"}
            </span>
          </div>
        </section>
      ) : null}

      {(requiresManualSelection && !error) || error ? (
        <div className={styles.alerts}>
          {requiresManualSelection && !error ? (
            <Alert variant="warning" title="Nhiều tài khoản phù hợp">
              Vui lòng chọn đúng tài khoản trong danh sách bên dưới. Hệ thống
              không tự mở kết quả đầu tiên.
            </Alert>
          ) : null}
          {error ? (
            <Alert variant="error" title="Không thể tìm kiếm">
              <p style={{ margin: 0 }}>{error}</p>
              {onRetry ? (
                <div style={{ marginTop: "8px" }}>
                  <Button size="sm" variant="secondary" onClick={onRetry}>
                    Thử lại
                  </Button>
                </div>
              ) : null}
            </Alert>
          ) : null}
        </div>
      ) : null}

      {searching ? (
        <p className={styles.status} role="status">
          Đang tìm kiếm tài khoản…
        </p>
      ) : null}

      {!searching && results.length > 0 ? (
        <>
          <div className={styles.resultsHeader}>
            <span className={styles.resultsCount}>
              {results.length} kết quả
            </span>
          </div>
          <div className={styles.grid} aria-live="polite">
            {results.map((account) => {
              const match = MATCH_BADGE[account.match_status];
              return (
                <Card key={account.id} className={styles.cardContent}>
                  <div className={styles.cardTop}>
                    <Badge
                      variant={account.status === "ACTIVE" ? "success" : "error"}
                    >
                      {account.status === "ACTIVE"
                        ? "Đang hoạt động"
                        : "Tạm ngưng"}
                    </Badge>
                    {match ? (
                      <Badge variant={match.variant}>{match.label}</Badge>
                    ) : null}
                  </div>

                  <h2 className={styles.cardTitle}>{account.legal_name}</h2>

                  <dl className={styles.facts}>
                    <div className={styles.fact}>
                      <dt>Mã số thuế</dt>
                      <dd className={account.tax_code ? "" : styles.factEmpty}>
                        {account.tax_code || "Chưa có dữ liệu"}
                      </dd>
                    </div>
                    <div className={styles.fact}>
                      <dt>Ngành</dt>
                      <dd className={account.industry ? "" : styles.factEmpty}>
                        {account.industry || "Chưa có dữ liệu"}
                      </dd>
                    </div>
                    {account.website ? (
                      <div className={`${styles.fact} ${styles.factFull}`}>
                        <dt>Trang web</dt>
                        <dd>
                          <a
                            className={styles.websiteLink}
                            href={account.website}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {account.website}
                          </a>
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  {account.sites?.length ? (
                    <div className={styles.sites}>
                      <strong>Địa điểm</strong>
                      {account.sites.map((site) => (
                        <span key={site.id}>
                          {site.site_name}
                          {site.address ? ` · ${site.address}` : ""}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className={styles.cardAction} style={{ display: "grid", gap: "8px" }}>
                    <Button
                      variant="secondary"
                      fullWidth
                      onClick={() => onSelect(account)}
                    >
                      Mở briefing
                    </Button>
                    {onViewEvidence ? (
                      <Button
                        variant="quiet"
                        fullWidth
                        onClick={() => onViewEvidence(account)}
                      >
                        Xem Evidence
                      </Button>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      ) : null}

      {showEmpty ? (
        <div className={styles.empty}>
          Không tìm thấy tài khoản nào trong phạm vi được cấp quyền. Hãy thử
          một từ khoá khác.
        </div>
      ) : null}
    </main>
  );
}

export default AccountSearchPage;
