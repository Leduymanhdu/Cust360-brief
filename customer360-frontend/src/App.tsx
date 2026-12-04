import { useEffect, useState, type FormEvent } from 'react';
import { ImportPage } from './pages/admin/ImportPage';
import AccountSearchPage from './pages/AccountSearchPage';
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

export default function App() {
  const [user, setUser] = useState<ApiUser | null>(() => readStoredUser());
  const [token, setToken] = useState(() => sessionStorage.getItem(sessionKeys.token) ?? '');
  const [page, setPage] = useState<'accounts' | 'imports'>('accounts');
  const [selectedAccount, setSelectedAccount] = useState<ApiAccount | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const [query, setQuery] = useState('');
  const [accounts, setAccounts] = useState<ApiAccount[]>([]);
  const [requiresManualSelection, setRequiresManualSelection] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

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

  async function search(term: string) {
    setSearching(true);
    setSearchError('');
    try {
      const result = await apiClient.searchAccounts(token, term);
      setAccounts(result.results);
      setRequiresManualSelection(result.requires_manual_selection);
    } catch (reason) {
      setAccounts([]);
      setRequiresManualSelection(false);
      setSearchError(reason instanceof Error ? reason.message : 'Không thể tìm tài khoản.');
    } finally {
      setSearching(false);
      setHasSearched(true);
    }
  }

  useEffect(() => {
    if (!token) return;
    void search('');
    // Chỉ chạy lại khi token đổi (đăng nhập mới); từ khoá do người dùng điều khiển qua form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(query);
  }

  function resetSearch() {
    setQuery('');
    setAccounts([]);
    setRequiresManualSelection(false);
    setSearchError('');
    setSearching(false);
    setHasSearched(false);
  }

  function logout() {
    sessionStorage.removeItem(sessionKeys.token);
    sessionStorage.removeItem(sessionKeys.user);
    setUser(null);
    setToken('');
    setSelectedAccount(null);
    setPage('accounts');
    resetSearch();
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
        <AccountSearchPage
          query={query}
          onQueryChange={setQuery}
          onSubmit={submitSearch}
          results={accounts}
          requiresManualSelection={requiresManualSelection}
          searching={searching}
          error={searchError}
          hasSearched={hasSearched}
          onSelect={setSelectedAccount}
        />
      )}
      <footer className="app-footer">Customer 360 · Dữ liệu hiển thị theo quyền truy cập tài khoản.</footer>
    </div>
  );
}
