import { useId, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Table, type TableColumn } from '../../components/ui/Table';
import { apiClient, ApiError } from '../../services/apiClient';
import type { CrosswalkPdfUploadResponse, ImportJobResponse, UserRole } from '../../types/api';
import styles from './AdminPages.module.css';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.csv', '.pdf'];

const GATE_LABELS: Record<string, { title: string; scope: string }> = {
  gate1: { title: 'Gate 1 · Kiểm tra PDF', scope: 'Cấu trúc tệp, số trang & dung lượng PDF' },
  gate2: { title: 'Gate 2 · Prompt Injection', scope: 'Quét chỉ thị ẩn / tấn công prompt' },
  gate3: { title: 'Gate 3 · PII Masking', scope: 'Phát hiện & che dữ liệu nhạy cảm' },
};

interface SessionImportRecord {
  job_id: string;
  file_name: string;
  decision: 'ACCEPT' | 'REJECT';
  status: 'PROCESSING' | 'FAILED';
  import_status: string;
  created_at: string;
}

function gateBadgeVariant(overallResult: string): BadgeVariant {
  switch (overallResult.toUpperCase()) {
    case 'PASS':
    case 'CLEAN':
      return 'success';
    case 'PII_FOUND':
    case 'FLAG':
    case 'SKIP':
      return 'warning';
    case 'FAIL':
    case 'REJECT':
    case 'ERROR':
      return 'error';
    default:
      return 'neutral';
  }
}

function validateSelectedFile(candidate: File): string {
  const lower = candidate.name.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return 'Chỉ hỗ trợ tệp định dạng .csv hoặc .pdf.';
  }
  if (candidate.size === 0) {
    return 'Tệp đang rỗng (0 bytes). Vui lòng chọn tệp có nội dung.';
  }
  if (candidate.size > MAX_UPLOAD_BYTES) {
    return 'Tệp vượt quá giới hạn 10 MiB.';
  }
  return '';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

/**
 * Trang Admin Import CSV/PDF (UX-08).
 * Gọi POST /api/v1/admin/import/csv hoặc /pdf để chạy security gates;
 * tách rõ trạng thái qua security validation (ACCEPT) với nạp dữ liệu nghiệp vụ.
 */
export function ImportPage({ token, userRole }: { token: string; userRole: UserRole }) {
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [result, setResult] = useState<ImportJobResponse | null>(null);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [crosswalkBusy, setCrosswalkBusy] = useState(false);
  const [crosswalkUpload, setCrosswalkUpload] = useState<CrosswalkPdfUploadResponse | null>(null);
  const [crosswalkError, setCrosswalkError] = useState('');
  const [sessionJobs, setSessionJobs] = useState<SessionImportRecord[]>([]);

  function handlePickedFile(picked: File | null) {
    setResult(null);
    setError('');
    setCrosswalkUpload(null);
    setCrosswalkError('');
    setForbidden(false);
    if (!picked) {
      setFile(null);
      setFileError('');
      return;
    }
    const validationError = validateSelectedFile(picked);
    if (validationError) {
      setFile(null);
      setFileError(validationError);
      return;
    }
    setFile(picked);
    setFileError('');
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    handlePickedFile(event.target.files?.[0] ?? null);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragActive(false);
    handlePickedFile(event.dataTransfer.files?.[0] ?? null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setForbidden(false);
    setResult(null);

    try {
      const response = await apiClient.importFile(token, file);
      setResult(response);
      setSessionJobs((prev) => [
        {
          job_id: response.job_id,
          file_name: file.name,
          decision: response.decision,
          status: response.status,
          import_status: response.import_status,
          created_at: new Date().toLocaleTimeString('vi-VN'),
        },
        ...prev,
      ]);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 403) {
        setForbidden(true);
        setError('Bạn không có quyền Admin để thực hiện import dữ liệu (HTTP 403).');
      } else {
        setError(reason instanceof Error ? reason.message : 'Không tải được tệp.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitCrosswalkUpload() {
    if (!file || !file.name.toLowerCase().endsWith('.pdf') || crosswalkBusy) return;
    setCrosswalkBusy(true);
    setCrosswalkError('');
    setCrosswalkUpload(null);
    try {
      setCrosswalkUpload(await apiClient.uploadCrosswalkPdf(token, file));
    } catch (reason) {
      setCrosswalkError(reason instanceof Error ? reason.message : 'Không đưa được PDF vào hàng chờ Crosswalk.');
    } finally {
      setCrosswalkBusy(false);
    }
  }

  if (userRole !== 'ADMIN') {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>ADMINISTRATION</p>
            <h1 className={styles.title}>Kiểm tra tệp nhập (Admin Import)</h1>
          </div>
        </header>
        <Alert variant="warning" title="Không có quyền truy cập (403)">
          Trang này chỉ dành cho vai trò <strong>ADMIN</strong>. Giao diện chỉ ẩn/chặn điều hướng hỗ trợ; backend vẫn kiểm tra quyền trên mọi endpoint <code>/api/v1/admin/*</code>.
        </Alert>
      </main>
    );
  }

  const gateEntries = result ? Object.entries(result.security_results ?? {}) : [];

  const sessionColumns: TableColumn<SessionImportRecord>[] = [
    { key: 'created_at', header: 'Thời gian (phiên)' },
    { key: 'file_name', header: 'Tên tệp' },
    {
      key: 'job_id',
      header: 'Job ID',
      render: (row) => <span className={styles.mono}>{row.job_id}</span>,
    },
    {
      key: 'decision',
      header: 'Security Gate',
      render: (row) => (
        <Badge variant={row.decision === 'ACCEPT' ? 'success' : 'error'}>
          {row.decision}
        </Badge>
      ),
    },
    { key: 'status', header: 'Trạng thái hàng đợi' },
  ];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>ADMINISTRATION · UX-08</p>
          <h1 className={styles.title}>Kiểm tra tệp nhập (Admin Import)</h1>
          <p className={styles.subtitle}>
            Tải tệp CSV hoặc PDF lên để chạy chuỗi cổng kiểm tra bảo mật (PDF validation, Prompt Injection, PII Masking).
          </p>
        </div>
      </header>

      <Card>
        <form className={styles.form} onSubmit={submit} noValidate>
          <label
            htmlFor={inputId}
            className={`${styles.dropzone} ${dragActive ? styles.dropzoneActive : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
          >
            <input
              id={inputId}
              className={styles.fileInput}
              type="file"
              accept=".csv,.pdf,text/csv,application/pdf"
              onChange={chooseFile}
              disabled={busy}
            />
            <strong>Kéo thả tệp vào đây hoặc bấm để chọn tệp</strong>
            <span className={styles.fieldHelper}>
              Định dạng hỗ trợ: <code>.csv</code>, <code>.pdf</code> · Giới hạn tối đa: <strong>10 MiB</strong> · Yêu cầu quyền <strong>ADMIN</strong>
            </span>
            {file ? (
              <span className={styles.fileName}>
                Đã chọn: {file.name} ({formatBytes(file.size)})
              </span>
            ) : null}
          </label>

          {fileError ? (
            <Alert variant="error" title="Tệp không hợp lệ">
              {fileError}
            </Alert>
          ) : null}

          <div className={styles.actions}>
            <Button type="submit" variant="primary" loading={busy} disabled={!file}>
              {busy ? 'Đang tải và chạy security gates…' : 'Tải lên để kiểm tra'}
            </Button>
            {file && !busy ? (
              <Button variant="quiet" onClick={() => handlePickedFile(null)}>
                Bỏ chọn tệp
              </Button>
            ) : null}
          </div>
        </form>

        {busy ? (
          <Alert variant="info" role="status" title="Đang upload và xác thực bảo mật">
            Hệ thống đang kiểm tra định dạng tệp, prompt injection và dữ liệu nhạy cảm PII…
          </Alert>
        ) : null}

        {error ? (
          <Alert
            variant={forbidden ? 'warning' : 'error'}
            title={forbidden ? 'Từ chối quyền truy cập' : 'Upload / kiểm tra thất bại'}
          >
            {error}
          </Alert>
        ) : null}
      </Card>

      <Card>
        <p className={styles.eyebrow}>QUY TRÌNH DUYỆT ACCOUNT MAPPING</p>
        <h2 className={styles.sectionTitle}>Đưa PDF vào hàng chờ Crosswalk</h2>
        <p>
          Luồng này lưu PDF sau security validation để Data Steward xem tài liệu, xác định nguồn và Account, rồi tạo mapping chờ reviewer duyệt.
          Nếu chưa biết Account hoặc mã nguồn, vẫn có thể gửi PDF vào hàng chờ mà không gán đại.
        </p>
        {file && !file.name.toLowerCase().endsWith('.pdf') ? (
          <Alert variant="warning">Hàng chờ Crosswalk chỉ nhận PDF.</Alert>
        ) : null}
        {crosswalkError ? <Alert variant="error" title="Không gửi được PDF">{crosswalkError}</Alert> : null}
        {crosswalkUpload ? (
          <Alert variant="success" title="PDF đã vào hàng chờ Crosswalk">
            {crosswalkUpload.file_name} đang chờ Data Steward xác định nguồn và Account. Mở{' '}
            <a href="/steward/crosswalk">Duyệt Crosswalk Mapping</a> để xem PDF trong mục “PDF chưa gắn Account”.
          </Alert>
        ) : null}
        <div className={styles.actions}>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void submitCrosswalkUpload()}
            loading={crosswalkBusy}
            disabled={!file || !file.name.toLowerCase().endsWith('.pdf') || busy || crosswalkBusy}
          >
            {crosswalkBusy ? 'Đang kiểm tra và đưa vào hàng chờ…' : 'Gửi PDF vào quy trình duyệt Crosswalk'}
          </Button>
        </div>
      </Card>

      {!result && !busy && !error ? (
        <div className={styles.emptyBox}>
          Chưa có kết quả kiểm tra nào trong lượt này. Hãy chọn một tệp CSV hoặc PDF để bắt đầu.
        </div>
      ) : null}

      {result ? (
        <Card aria-live="polite">
          <div className={styles.header}>
            <div>
              <p className={styles.eyebrow}>KẾT QUẢ SECURITY VALIDATION</p>
              <h2 className={styles.sectionTitle}>
                {result.decision === 'ACCEPT'
                  ? 'ACCEPT · Đã vượt qua kiểm tra bảo mật'
                  : 'REJECT · Tệp bị từ chối & cách ly'}
              </h2>
            </div>
            <Badge variant={result.decision === 'ACCEPT' ? 'success' : 'error'}>
              {result.decision}
            </Badge>
          </div>

          <p>{result.message}</p>

          {result.decision === 'ACCEPT' ? (
            <Alert variant="info" title="Phân biệt trạng thái xử lý">
              Tệp đã qua <strong>security validation</strong> và được xếp vào trạng thái <code>{result.status}</code> ({result.import_status}).
              Kết quả này <strong>chưa đồng nghĩa</strong> dữ liệu đã được nạp xong vào bảng nghiệp vụ hoặc xuất hiện trong briefing.
            </Alert>
          ) : (
            <Alert variant="error" title="Lý do từ chối">
              {result.rejection_reason || 'Tệp không đạt yêu cầu ở ít nhất một cổng bảo mật.'}
            </Alert>
          )}

          <dl className={styles.facts}>
            <div>
              <dt>Job ID</dt>
              <dd className={styles.mono}>{result.job_id}</dd>
            </div>
            <div>
              <dt>Trạng thái Job</dt>
              <dd>{result.status} · {result.import_status}</dd>
            </div>
            <div>
              <dt>Số bản ghi tiếp nhận</dt>
              <dd>{result.records_received}</dd>
            </div>
          </dl>

          <h3 className={styles.sectionTitle}>Kết quả từng Security Gate</h3>
          <div className={styles.grid3}>
            {gateEntries.map(([gateKey, gateData]) => {
              const meta = GATE_LABELS[gateKey] ?? { title: gateKey, scope: 'Security check' };
              const overall = String(gateData?.overall_result ?? 'UNKNOWN');
              const detail =
                (typeof gateData?.detail === 'string' && gateData.detail) ||
                (typeof gateData?.error === 'string' && gateData.error) ||
                (Array.isArray(gateData?.fail_reasons) && gateData.fail_reasons.join('; ')) ||
                'Đã hoàn tất kiểm tra cổng này.';

              return (
                <div className={styles.gateCard} key={gateKey}>
                  <div className={styles.gateHeader}>
                    <h4 className={styles.gateTitle}>{meta.title}</h4>
                    <Badge variant={gateBadgeVariant(overall)} size="sm">
                      {overall}
                    </Badge>
                  </div>
                  <p className={styles.gateDetail}>{meta.scope}</p>
                  <p className={styles.gateDetail}>{detail}</p>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      <Card>
        <p className={styles.eyebrow}>DEPENDENCY BACKEND · LỊCH SỬ JOB</p>
        <h2 className={styles.sectionTitle}>Lịch sử và trạng thái Import Job</h2>
        <Alert variant="warning" title="Chưa kết nối API lịch sử Job">
          Backend hiện mới có <code>POST /api/v1/admin/import/csv</code> và <code>POST /api/v1/admin/import/pdf</code>, chưa có endpoint{' '}
          <code>GET /api/v1/admin/import/jobs</code> để lấy danh sách job đã lưu trong DB. Bảng dưới đây chỉ ghi nhận các job bạn vừa gửi trong phiên trình duyệt hiện tại.
        </Alert>
        <div style={{ marginTop: 'var(--space-4)' }}>
          <Table
            columns={sessionColumns}
            data={sessionJobs}
            rowKey={(row) => row.job_id}
            emptyMessage="Chưa có job nào được gửi trong phiên hiện tại."
          />
        </div>
      </Card>
    </main>
  );
}

export default ImportPage;
