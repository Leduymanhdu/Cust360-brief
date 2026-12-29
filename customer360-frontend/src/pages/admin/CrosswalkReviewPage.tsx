import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Alert } from "../../components/ui/Alert";
import { Badge, type BadgeVariant } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Drawer } from "../../components/ui/Drawer";
import { Modal } from "../../components/ui/Modal";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Table, type TableColumn } from "../../components/ui/Table";
import { apiClient, ApiError } from "../../services/apiClient";
import type {
  CrosswalkMapping,
  CrosswalkReviewStatus,
  ApiAccount,
  UnmappedCrosswalkPdf,
  UserRole,
} from "../../types/api";
import styles from "./AdminPages.module.css";

const STATUS_META: Record<
  CrosswalkReviewStatus,
  { label: string; variant: BadgeVariant }
> = {
  PENDING: { label: "Chờ duyệt (PENDING)", variant: "warning" },
  APPROVED: { label: "Đã duyệt (APPROVED)", variant: "success" },
  REJECTED: { label: "Từ chối (REJECTED)", variant: "error" },
};

interface CrosswalkReviewPageProps {
  token: string;
  userId: string;
  userRole: UserRole;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Không thể kết nối tới dịch vụ Crosswalk. Vui lòng thử lại.";
}

export function CrosswalkReviewPage({
  token,
  userId,
  userRole,
}: CrosswalkReviewPageProps) {
  const [mappings, setMappings] = useState<CrosswalkMapping[]>([]);
  const [unmappedPdfs, setUnmappedPdfs] = useState<UnmappedCrosswalkPdf[]>([]);
  const [selectedMapping, setSelectedMapping] =
    useState<CrosswalkMapping | null>(null);
  const [decisionAction, setDecisionAction] = useState<
    "APPROVED" | "REJECTED" | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [unmappedDownloadId, setUnmappedDownloadId] = useState("");
  const [mappingUpload, setMappingUpload] = useState<UnmappedCrosswalkPdf | null>(null);
  const [accounts, setAccounts] = useState<ApiAccount[]>([]);
  const [sourceSystem, setSourceSystem] = useState("");
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [sourceAccountName, setSourceAccountName] = useState("");
  const [accountId, setAccountId] = useState("");
  const [mappingError, setMappingError] = useState("");
  const [savingMapping, setSavingMapping] = useState(false);
  const [showAccountCreate, setShowAccountCreate] = useState(false);
  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountTaxCode, setNewAccountTaxCode] = useState("");
  const [newAccountIndustry, setNewAccountIndustry] = useState("");
  const [accountCreateError, setAccountCreateError] = useState("");
  const [creatingAccount, setCreatingAccount] = useState(false);

  const loadMappings = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [mappingRows, uploads] = await Promise.all([
        apiClient.getCrosswalkMappings(token),
        apiClient.getUnmappedCrosswalkPdfs(token),
      ]);
      setMappings(mappingRows);
      setUnmappedPdfs(uploads);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadMappings();
  }, [loadMappings]);

  const pendingCount = useMemo(
    () =>
      mappings.filter((mapping) => mapping.review_status === "PENDING").length,
    [mappings],
  );

  const columns: TableColumn<CrosswalkMapping>[] = [
    { key: "source_system", header: "Hệ thống nguồn" },
    {
      key: "source_account_id",
      header: "Source ID / Tên nguồn",
      render: (row) => (
        <div>
          <div className={styles.mono}>{row.source_account_id}</div>
          <div>{row.source_account_name || "Chưa có tên nguồn"}</div>
        </div>
      ),
    },
    {
      key: "account_id",
      header: "Account đích",
      render: (row) => (
        <div>
          <div>{row.account_name || "Account"}</div>
          <div className={styles.mono}>{row.account_id}</div>
        </div>
      ),
    },
    {
      key: "source_pdf_name",
      header: "PDF nguồn",
      render: (row) => row.source_pdf_name || "Không có PDF đính kèm",
    },
    {
      key: "review_status",
      header: "Trạng thái",
      render: (row) => {
        const meta = STATUS_META[row.review_status];
        return <Badge variant={meta.variant}>{meta.label}</Badge>;
      },
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setSelectedMapping(row)}
        >
          Xem chi tiết
        </Button>
      ),
    },
  ];

  const unmappedColumns: TableColumn<UnmappedCrosswalkPdf>[] = [
    { key: "file_name", header: "PDF chưa gắn Account" },
    {
      key: "created_at",
      header: "Thời gian upload",
      render: (row) => new Date(row.created_at).toLocaleString("vi-VN"),
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (row) => (
        <div className={styles.actions}>
          <Button size="sm" variant="secondary" onClick={() => void downloadUnmappedPdf(row)} disabled={!!unmappedDownloadId}>
            {unmappedDownloadId === row.upload_id ? "Đang tải…" : "Xem PDF"}
          </Button>
          {userRole === "ADMIN" ? (
            <Button size="sm" variant="primary" onClick={() => void openMappingForm(row)}>
              Tạo mapping chờ duyệt
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const canReview =
    selectedMapping?.review_status === "PENDING" &&
    (userRole === "ADMIN" || userRole === "REVIEWER") &&
    selectedMapping.mapped_by !== userId &&
    selectedMapping.pdf_uploaded_by !== userId;

  function openConfirm(action: "APPROVED" | "REJECTED") {
    setDecisionAction(action);
    setDecisionError("");
  }

  async function submitDecision() {
    if (!selectedMapping || !decisionAction || submitting) return;
    setSubmitting(true);
    setDecisionError("");
    try {
      const reviewed = await apiClient.reviewCrosswalkMapping(
        token,
        selectedMapping.id,
        decisionAction,
      );
      setMappings((current) =>
        current.map((mapping) =>
          mapping.id === reviewed.id ? reviewed : mapping,
        ),
      );
      setSelectedMapping(reviewed);
      setDecisionAction(null);
    } catch (submitError) {
      setDecisionError(getErrorMessage(submitError));
    } finally {
      setSubmitting(false);
    }
  }

  async function downloadSourcePdf() {
    if (!selectedMapping || downloading) return;
    setDownloading(true);
    setDownloadError("");
    try {
      const { blob, filename } = await apiClient.downloadCrosswalkPdf(
        token,
        selectedMapping.id,
      );
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch (downloadFailure) {
      setDownloadError(getErrorMessage(downloadFailure));
    } finally {
      setDownloading(false);
    }
  }

  async function downloadUnmappedPdf(upload: UnmappedCrosswalkPdf) {
    if (unmappedDownloadId) return;
    setUnmappedDownloadId(upload.upload_id);
    setDownloadError("");
    try {
      const { blob, filename } = await apiClient.downloadUnmappedCrosswalkPdf(
        token,
        upload.upload_id,
        upload.file_name,
      );
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch (downloadFailure) {
      setDownloadError(getErrorMessage(downloadFailure));
    } finally {
      setUnmappedDownloadId("");
    }
  }

  async function openMappingForm(upload: UnmappedCrosswalkPdf) {
    setMappingUpload(upload);
    setMappingError("");
    setSourceSystem("");
    setSourceAccountId("");
    setSourceAccountName("");
    setAccountId("");
    setShowAccountCreate(false);
    setNewAccountName("");
    setNewAccountTaxCode("");
    setNewAccountIndustry("");
    setAccountCreateError("");
    try {
      const result = await apiClient.searchAccounts(token);
      setAccounts(result.results);
    } catch (accountError) {
      setMappingError(getErrorMessage(accountError));
    }
  }

  async function createNewAccount() {
    if (creatingAccount) return;
    if (!newAccountName.trim()) {
      setAccountCreateError("Nhập tên pháp lý của khách hàng.");
      return;
    }
    if (!newAccountTaxCode.trim()) {
      setAccountCreateError("Nhập mã số thuế để kiểm tra trùng và nhận diện đúng Account.");
      return;
    }
    setCreatingAccount(true);
    setAccountCreateError("");
    try {
      const created = await apiClient.createAccount(token, {
        legal_name: newAccountName.trim(),
        tax_code: newAccountTaxCode.trim(),
        industry: newAccountIndustry.trim() || null,
      });
      setAccounts((current) => [...current, created]);
      setAccountId(created.id);
      setShowAccountCreate(false);
      setNewAccountName("");
      setNewAccountTaxCode("");
      setNewAccountIndustry("");
    } catch (createError) {
      setAccountCreateError(getErrorMessage(createError));
      if (createError instanceof ApiError && createError.status === 409) {
        try {
          const refreshed = await apiClient.searchAccounts(token, newAccountName.trim());
          setAccounts((current) => {
            const byId = new Map(current.map((account) => [account.id, account]));
            refreshed.results.forEach((account) => byId.set(account.id, account));
            return [...byId.values()];
          });
        } catch {
          // Keep the original conflict message visible; refreshed search is only a convenience.
        }
      }
    } finally {
      setCreatingAccount(false);
    }
  }

  async function submitMapping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mappingUpload || savingMapping) return;
    setSavingMapping(true);
    setMappingError("");
    try {
      const created = await apiClient.createMappingForUploadedCrosswalkPdf(
        token,
        mappingUpload.upload_id,
        {
          source_system: sourceSystem.trim(),
          source_account_id: sourceAccountId.trim(),
          source_account_name: sourceAccountName.trim() || null,
          account_id: accountId,
        },
      );
      setMappings((current) => [created, ...current]);
      setUnmappedPdfs((current) => current.filter((row) => row.upload_id !== mappingUpload.upload_id));
      setMappingUpload(null);
    } catch (submitError) {
      setMappingError(getErrorMessage(submitError));
    } finally {
      setSavingMapping(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>DATA STEWARD · UX-11</p>
          <h1 className={styles.title}>Duyệt Crosswalk Mapping</h1>
          <p className={styles.subtitle}>
            Rà soát mã khách hàng hệ thống nguồn được ánh xạ sang Account chuẩn.
            Chỉ mapping đang chờ mới có thể được quyết định.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void loadMappings()}
          disabled={loading}
        >
          Làm mới
        </Button>
      </header>

      {error ? (
        <Alert variant="error" title="Không tải được Crosswalk">
          {error}
        </Alert>
      ) : null}
      {userRole !== "ADMIN" && userRole !== "REVIEWER" ? (
        <Alert variant="error" title="Không có quyền truy cập">
          Chỉ ADMIN hoặc REVIEWER được xem và xử lý Crosswalk mapping.
        </Alert>
      ) : null}

      {/* <Alert variant="info" title="Nguyên tắc xử lý trường hợp mơ hồ">
        Khi thiếu thông tin hoặc có khả năng khớp nhiều Account, cần kiểm tra PDF nguồn
        và tự quyết định. Hệ thống không tự chọn hoặc tự gộp Account.
      </Alert> */}

      <Card>
        <div className={styles.header} style={{ marginBottom: "var(--space-4)" }}>
          <h2 className={styles.sectionTitle} style={{ margin: 0 }}>PDF chưa gắn Account</h2>
          <Badge variant="warning">Chờ xác định: {unmappedPdfs.length}</Badge>
        </div>
        <Alert variant="info" title="Chưa xác định được Account">
          PDF được lưu ở hàng chờ để người phụ trách xem nội dung. Chỉ tạo mapping sau khi xác minh hệ thống nguồn, mã khách hàng và Account đích; không tự gán theo phỏng đoán.
        </Alert>
        {downloadError ? <Alert variant="error">{downloadError}</Alert> : null}
        <Table
          columns={unmappedColumns}
          data={unmappedPdfs}
          rowKey={(row) => row.upload_id}
          loading={loading}
          emptyMessage="Chưa có PDF nào đang chờ xác định Account."
        />
      </Card>

      <Card>
        <div
          className={styles.header}
          style={{ marginBottom: "var(--space-4)" }}
        >
          <h2 className={styles.sectionTitle} style={{ margin: 0 }}>
            Crosswalk mappings
          </h2>
          <Badge variant="warning">Đang chờ: {pendingCount}</Badge>
        </div>
        <Table
          columns={columns}
          data={mappings}
          rowKey={(row) => row.id}
          loading={loading}
          emptyMessage="Không có Crosswalk mapping."
        />
      </Card>

      <Drawer
        open={selectedMapping != null}
        onClose={() => setSelectedMapping(null)}
        title="Chi tiết Crosswalk Mapping"
        width="min(520px, 100vw)"
        footer={
          selectedMapping?.review_status === "PENDING" && canReview ? (
            <>
              <Button variant="danger" onClick={() => openConfirm("REJECTED")}>
                Từ chối
              </Button>
              <Button variant="primary" onClick={() => openConfirm("APPROVED")}>
                Phê duyệt
              </Button>
            </>
          ) : (
            <Button variant="quiet" onClick={() => setSelectedMapping(null)}>
              Đóng
            </Button>
          )
        }
      >
        {selectedMapping ? (
          <>
            <dl className={styles.facts}>
              <div>
                <dt>Hệ thống nguồn</dt>
                <dd>{selectedMapping.source_system}</dd>
              </div>
              <div>
                <dt>Source Account ID</dt>
                <dd className={styles.mono}>
                  {selectedMapping.source_account_id}
                </dd>
              </div>
              <div>
                <dt>Tên tại nguồn</dt>
                <dd>
                  {selectedMapping.source_account_name || "Chưa có dữ liệu"}
                </dd>
              </div>
              <div>
                <dt>Account đích</dt>
                <dd>
                  {selectedMapping.account_name || selectedMapping.account_id}
                </dd>
              </div>
              <div>
                <dt>PDF nguồn</dt>
                <dd>{selectedMapping.source_pdf_name || "Chưa có PDF"}</dd>
              </div>
              <div>
                <dt>Người upload PDF</dt>
                <dd className={styles.mono}>
                  {selectedMapping.pdf_uploaded_by || "Không rõ"}
                </dd>
              </div>
              <div>
                <dt>Người tạo mapping</dt>
                <dd className={styles.mono}>
                  {selectedMapping.mapped_by || "Không rõ"}
                </dd>
              </div>
              <div>
                <dt>Trạng thái review</dt>
                <dd>
                  <Badge
                    variant={STATUS_META[selectedMapping.review_status].variant}
                  >
                    {STATUS_META[selectedMapping.review_status].label}
                  </Badge>
                </dd>
              </div>
              {selectedMapping.reviewed_by ? (
                <div>
                  <dt>Người quyết định</dt>
                  <dd className={styles.mono}>{selectedMapping.reviewed_by}</dd>
                </div>
              ) : null}
              {selectedMapping.reviewed_at ? (
                <div>
                  <dt>Thời điểm quyết định</dt>
                  <dd>
                    {new Date(selectedMapping.reviewed_at).toLocaleString()}
                  </dd>
                </div>
              ) : null}
            </dl>
            {selectedMapping.source_pdf_upload_id ? (
              <Button
                variant="secondary"
                onClick={() => void downloadSourcePdf()}
                disabled={downloading}
              >
                {downloading ? "Đang tải PDF…" : "Tải PDF nguồn"}
              </Button>
            ) : null}
            {downloadError ? (
              <Alert variant="error">{downloadError}</Alert>
            ) : null}
            {selectedMapping.review_status === "PENDING" && !canReview ? (
              <Alert variant="warning">
                Bạn không thể duyệt mapping do mình tạo hoặc PDF do mình upload.
              </Alert>
            ) : null}
          </>
        ) : null}
      </Drawer>

      <Modal
        open={decisionAction != null}
        onClose={() => {
          if (!submitting) setDecisionAction(null);
        }}
        title={
          decisionAction === "APPROVED"
            ? "Xác nhận phê duyệt mapping"
            : "Xác nhận từ chối mapping"
        }
        footer={
          <>
            <Button
              variant="quiet"
              onClick={() => setDecisionAction(null)}
              disabled={submitting}
            >
              Hủy
            </Button>
            <Button
              variant={decisionAction === "APPROVED" ? "primary" : "danger"}
              onClick={() => void submitDecision()}
              disabled={submitting}
            >
              {submitting
                ? "Đang lưu…"
                : decisionAction === "APPROVED"
                  ? "Xác nhận duyệt"
                  : "Xác nhận từ chối"}
            </Button>
          </>
        }
      >
        <div className={styles.form}>
          <p style={{ margin: 0 }}>
            {decisionAction === "APPROVED"
              ? "Mapping sẽ được dùng cho dữ liệu downstream sau khi duyệt."
              : "PDF và mapping bị từ chối sẽ không được dùng cho dữ liệu downstream."}
          </p>
          {decisionError ? (
            <Alert variant="error">{decisionError}</Alert>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={mappingUpload != null}
        onClose={() => {
          if (!savingMapping) setMappingUpload(null);
        }}
        title="Xác minh PDF và tạo mapping chờ duyệt"
        size="lg"
      >
        {mappingUpload ? (
          <form className={styles.form} onSubmit={(event) => void submitMapping(event)}>
            <p style={{ margin: 0 }}>
              PDF: <strong>{mappingUpload.file_name}</strong>. Hãy xem file trước khi nhập thông tin nguồn và Account đích.
            </p>
            <Alert variant="warning">
              Mapping sẽ ở trạng thái PENDING và chỉ được dùng sau khi reviewer khác phê duyệt. Nếu chưa xác minh được thông tin, hãy đóng hộp thoại và để PDF trong hàng chờ.
            </Alert>
            <Input
              label="Hệ thống nguồn"
              placeholder="Ví dụ: SAP ERP"
              value={sourceSystem}
              onChange={(event) => setSourceSystem(event.target.value)}
              required
              maxLength={100}
            />
            <Input
              label="Source Account ID"
              placeholder="Mã khách hàng trong hệ thống nguồn"
              value={sourceAccountId}
              onChange={(event) => setSourceAccountId(event.target.value)}
              required
              maxLength={255}
            />
            <Input
              label="Tên khách hàng ở hệ thống nguồn (nếu có)"
              placeholder="Tên đọc được từ PDF"
              value={sourceAccountName}
              onChange={(event) => setSourceAccountName(event.target.value)}
              maxLength={500}
            />
            <Select
              label="Account đích trong Customer 360"
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
              options={accounts.map((account) => ({
                value: account.id,
                label: `${account.legal_name}${account.tax_code ? ` (MST: ${account.tax_code})` : ""}`,
              }))}
              placeholder="Chọn Account đã xác minh"
              required
              disabled={accounts.length === 0}
              helperText={accounts.length ? `Đã tải ${accounts.length} Account trong phạm vi.` : "Đang tải danh sách Account hoặc không có Account khả dụng."}
            />
            {userRole === "ADMIN" ? (
              <div className={styles.form}>
                {!showAccountCreate ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setShowAccountCreate(true);
                      setAccountCreateError("");
                    }}
                  >
                    Không thấy khách hàng? Tạo Account mới
                  </Button>
                ) : (
                  <Card>
                    <h3 className={styles.sectionTitle}>Tạo Account khách hàng</h3>
                    <p>Account sẽ được lưu vào database ngay khi tạo. Hãy xác minh tên và mã số thuế để tránh tạo trùng.</p>
                    <Input
                      label="Tên pháp lý"
                      value={newAccountName}
                      onChange={(event) => setNewAccountName(event.target.value)}
                      required
                      maxLength={500}
                    />
                    <Input
                      label="Mã số thuế"
                      value={newAccountTaxCode}
                      onChange={(event) => setNewAccountTaxCode(event.target.value)}
                      required
                      maxLength={100}
                    />
                    <Input
                      label="Ngành nghề (không bắt buộc)"
                      value={newAccountIndustry}
                      onChange={(event) => setNewAccountIndustry(event.target.value)}
                      maxLength={255}
                    />
                    {accountCreateError ? <Alert variant="error">{accountCreateError}</Alert> : null}
                    <div className={styles.actions}>
                      <Button type="button" variant="primary" onClick={() => void createNewAccount()} loading={creatingAccount}>
                        Tạo Account và chọn làm đích
                      </Button>
                      <Button type="button" variant="quiet" onClick={() => setShowAccountCreate(false)} disabled={creatingAccount}>
                        Hủy
                      </Button>
                    </div>
                  </Card>
                )}
              </div>
            ) : null}
            {mappingError ? <Alert variant="error">{mappingError}</Alert> : null}
            <div className={styles.actions}>
              <Button type="submit" variant="primary" loading={savingMapping} disabled={!accounts.length}>
                Tạo mapping PENDING
              </Button>
              <Button type="button" variant="quiet" onClick={() => setMappingUpload(null)} disabled={savingMapping}>
                Để sau
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </main>
  );
}

export default CrosswalkReviewPage;
