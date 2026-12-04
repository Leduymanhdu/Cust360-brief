import { useState, type ChangeEvent, type FormEvent } from 'react';
import { apiClient } from '../../services/apiClient';
import type { ImportJobResponse } from '../../types/api';

export function ImportPage({ token }: { token: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportJobResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
    setResult(null);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await apiClient.importFile(token, file));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không tải được tệp.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="workspace-section">
      <div className="page-heading">
        <div><p className="eyebrow">ADMINISTRATION</p><h1>Kiểm tra tệp nhập</h1><p className="muted">Tải CSV hoặc PDF lên để chạy các cổng kiểm tra bảo mật.</p></div>
      </div>
      <section className="panel import-panel">
        <form onSubmit={submit}>
          <label htmlFor="import-file">Chọn tệp CSV hoặc PDF</label>
          <input id="import-file" type="file" accept=".csv,.pdf,text/csv,application/pdf" onChange={chooseFile} required />
          <p className="muted">Giới hạn 10 MiB. API yêu cầu quyền ADMIN.</p>
          <button className="button button-primary" disabled={!file || busy}>
            {busy ? 'Đang tải và kiểm tra…' : 'Tải lên để kiểm tra'}
          </button>
        </form>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
      </section>

      {result && (
        <section className="panel import-result" aria-live="polite">
          <div className="result-heading">
            <div>
              <p className="eyebrow">KẾT QUẢ KIỂM TRA</p>
              <h2>{result.decision === 'ACCEPT' ? 'Tệp vượt qua kiểm tra bảo mật' : 'Tệp bị từ chối'}</h2>
            </div>
            <span className={`status-pill ${result.decision === 'ACCEPT' ? 'status-active' : 'status-inactive'}`}>{result.decision}</span>
          </div>
          <p>{result.message}</p>
          <dl className="account-facts import-facts">
            <div><dt>Job</dt><dd>{result.job_id}</dd></div>
            <div><dt>Trạng thái</dt><dd>{result.status} · {result.import_status}</dd></div>
            <div><dt>Số dòng nhận</dt><dd>{result.records_received}</dd></div>
            {result.rejection_reason && <div><dt>Lý do từ chối</dt><dd>{result.rejection_reason}</dd></div>}
          </dl>
          <details>
            <summary>Chi tiết các cổng kiểm tra</summary>
            <pre>{JSON.stringify(result.security_results, null, 2)}</pre>
          </details>
          {result.decision === 'ACCEPT' && <p className="alert alert-info">Tệp đã qua xác thực bảo mật và được đưa vào trạng thái chờ xử lý. Kết quả này chưa khẳng định dữ liệu đã được gắn vào tài khoản hoặc xuất hiện trong briefing.</p>}
        </section>
      )}
    </main>
  );
}

export default ImportPage;
