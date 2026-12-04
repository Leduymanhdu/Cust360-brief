import { useEffect, useState, type FormEvent } from 'react';
import { ImportPage } from './pages/admin/ImportPage';
import BriefingPage from './pages/BriefingPage';
import { LoginPage } from './pages/LoginPage';
import { apiClient, sessionKeys } from './services/apiClient';
import type { ApiAccount, ApiUser } from './types/api';

function readStoredUser(): ApiUser | null {
  try {
    return JSON.parse(sessionStorage.getItem(sessionKeys.user) ?? 'null') as ApiUser | null;
  } catch {
    return null;
  }
}

function AccountSearch({
  token,
  onSelect,
}: {
  token: string;
  onSelect: (account: ApiAccount) => void;
}) {
  const [query, setQuery] = useState('');
  const [accounts, setAccounts] = useState<ApiAccount[]>([]);
  const [manualSelection, setManualSelection] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function search(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await apiClient.searchAccounts(token, query);
      setAccounts(result.results);
      setManualSelection(result.requires_manual_selection);
    } catch (reason) {
      setAccounts([]);
      setError(reason instanceof Error ? reason.message : 'Không thể tìm tài khoản.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void search(); }, []);

  return (
    <section className="workspace-section">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACCOUNT SCOPE</p>
          <h1>Tra cứu khách hàng</h1>
          <p className="muted">Chỉ các tài khoản được cấp quyền sẽ xuất hiện.</p>
        </div>
      </div>
      <form className="search-form" onSubmit={search}>
        <input
          aria-label="Tên khách hàng hoặc mã số thuế"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Tên khách hàng hoặc mã số thuế"
        />
        <button className="button button-primary" disabled={busy}>
          {busy ? 'Đang tìm…' : 'Tìm kiếm'}
        </button>
      </form>
      {manualSelection && <p className="alert alert-info">Có nhiều kết quả phù hợp. Hãy chọn đúng khách hàng.</p>}
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <div className="account-grid" aria-live="polite">
        {accounts.map((account) => (
          <article className="account-card" key={account.id}>
            <div className="account-card-top">
              <span className={`status-pill ${account.status === 'ACTIVE' ? 'status-active' : 'status-inactive'}`}>
                {account.status === 'ACTIVE' ? 'Đang hoạt động' : 'Tạm ngưng'}
              </span>
              {account.match_status === 'EXACT' && <span className="match-pill">Khớp chính xác</span>}
            </div>
            <h2>{account.legal_name}</h2>
            <dl className="account-facts">
              <div><dt>Mã số thuế</dt><dd>{account.tax_code || 'Chưa có dữ liệu'}</dd></div>
              <div><dt>Ngành</dt><dd>{account.industry || 'Chưa có dữ liệu'}</dd></div>
            </dl>
            {account.sites?.length ? (
              <div className="site-list">
                <strong>Địa điểm</strong>
                {account.sites.map((site) => <span key={site.id}>{site.site_name}{site.address ? ` · ${site.address}` : ''}</span>)}
              </div>
            ) : null}
            <button className="button button-secondary" onClick={() => onSelect(account)}>
              Mở briefing
            </button>
          </article>
        ))}
      </div>
      {!busy && !error && accounts.length === 0 && (
        <div className="empty-state">Không tìm thấy tài khoản trong phạm vi được cấp quyền.</div>
      )}
    </section>
  );
}

export default function App() {
  const [user, setUser] = useState<ApiUser | null>(() => readStoredUser());
  const [token, setToken] = useState(() => sessionStorage.getItem(sessionKeys.token) ?? '');
  const [page, setPage] = useState<'accounts' | 'imports'>('accounts');
  const [selectedAccount, setSelectedAccount] = useState<ApiAccount | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    const expireSession = () => {
      setUser(null);
      setToken('');
      setSelectedAccount(null);
      setSessionExpired(true);
    };
    window.addEventListener('customer360:unauthorized', expireSession);
    return () => window.removeEventListener('customer360:unauthorized', expireSession);
  }, []);

  function logout() {
    sessionStorage.removeItem(sessionKeys.token);
    sessionStorage.removeItem(sessionKeys.user);
    setUser(null);
    setToken('');
    setSelectedAccount(null);
    setPage('accounts');
  }

  if (!user || !token) {
    return (
      <LoginPage
        sessionExpired={sessionExpired}
        onLogin={(nextUser, nextToken) => {
          sessionStorage.setItem(sessionKeys.token, nextToken);
          sessionStorage.setItem(sessionKeys.user, JSON.stringify(nextUser));
          setUser(nextUser);
          setToken(nextToken);
          setSessionExpired(false);
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="app-brand" href="#home" onClick={(event) => { event.preventDefault(); setSelectedAccount(null); setPage('accounts'); }}>
          <span className="brand-mark brand-mark-small">360</span>
          <span><strong>Customer 360</strong><small>Account briefing</small></span>
        </a>
        <nav className="app-nav" aria-label="Điều hướng chính">
          <button className={page === 'accounts' ? 'nav-active' : ''} onClick={() => { setPage('accounts'); setSelectedAccount(null); }}>Tài khoản</button>
          {user.role === 'ADMIN' && <button className={page === 'imports' ? 'nav-active' : ''} onClick={() => { setPage('imports'); setSelectedAccount(null); }}>Nhập dữ liệu</button>}
        </nav>
        <div className="user-menu">
          <span><strong>{user.full_name}</strong><small>{user.role}</small></span>
          <button className="button button-quiet" onClick={logout}>Đăng xuất</button>
        </div>
      </header>
      {page === 'imports' && user.role === 'ADMIN' ? (
        <ImportPage token={token} />
      ) : selectedAccount ? (
        <BriefingPage account={selectedAccount} token={token} onBack={() => setSelectedAccount(null)} />
      ) : (
        <AccountSearch token={token} onSelect={setSelectedAccount} />
      )}
      <footer className="app-footer">Customer 360 · Dữ liệu hiển thị theo quyền truy cập tài khoản.</footer>
    </div>
  );
}
