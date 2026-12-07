import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AccessManagementPage } from './pages/admin/AccessManagementPage';
import { AuditLogPage } from './pages/admin/AuditLogPage';
import { CrosswalkReviewPage } from './pages/admin/CrosswalkReviewPage';
import { ImportPage } from './pages/admin/ImportPage';
import AccountSearchPage from './pages/AccountSearchPage';
import BriefingPage from './pages/BriefingPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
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
  const navigate = useNavigate();
  const [user, setUser] = useState<ApiUser | null>(() => readStoredUser());
  const [token, setToken] = useState(() => sessionStorage.getItem(sessionKeys.token) ?? '');
  const [selectedAccount, setSelectedAccount] = useState<ApiAccount | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const [query, setQuery] = useState('');
  const [accounts, setAccounts] = useState<ApiAccount[]>([]);
  const [requiresManualSelection, setRequiresManualSelection] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const resetSearch = useCallback(() => {
    setQuery('');
    setAccounts([]);
    setRequiresManualSelection(false);
    setSearchError('');
    setSearching(false);
    setHasSearched(false);
  }, []);

  useEffect(() => {
    const expireSession = () => {
      setUser(null);
      setToken('');
      setSelectedAccount(null);
      setSessionExpired(true);
      resetSearch();
      navigate('/login', { replace: true });
    };
    window.addEventListener('customer360:unauthorized', expireSession);
    return () => window.removeEventListener('customer360:unauthorized', expireSession);
  }, [navigate, resetSearch]);

  const search = useCallback(
    async (term: string) => {
      if (!token) return;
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
    },
    [token],
  );

  useEffect(() => {
    if (!token) return;
    void search('');
    // Chỉ chạy lại khi đăng nhập mới (token đổi); từ khóa do người dùng gửi qua form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(query);
  }

  function logout() {
    sessionStorage.removeItem(sessionKeys.token);
    sessionStorage.removeItem(sessionKeys.user);
    setUser(null);
    setToken('');
    setSelectedAccount(null);
    setSessionExpired(false);
    resetSearch();
    navigate('/login', { replace: true });
  }

  const isAuthenticated = Boolean(user && token);

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route
          path="/login"
          element={
            <LoginPage
              sessionExpired={sessionExpired}
              onLogin={(nextUser, nextToken) => {
                sessionStorage.setItem(sessionKeys.token, nextToken);
                sessionStorage.setItem(sessionKeys.user, JSON.stringify(nextUser));
                setUser(nextUser);
                setToken(nextToken);
                setSessionExpired(false);
                navigate('/accounts', { replace: true });
              }}
            />
          }
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const currentUser = user as ApiUser;

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link
          className="app-brand"
          to="/accounts"
          onClick={() => setSelectedAccount(null)}
        >
          <span className="brand-mark brand-mark-small">360</span>
          <span><strong>Customer 360</strong><small>Account briefing</small></span>
        </Link>
        <nav className="app-nav" aria-label="Điều hướng chính">
          <NavLink
            to="/accounts"
            className={({ isActive }) => (isActive ? 'nav-active' : '')}
            onClick={() => setSelectedAccount(null)}
          >
            Tài khoản
          </NavLink>
          {currentUser.role === 'ADMIN' ? (
            <>
              <NavLink
                to="/admin/imports"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                Nhập dữ liệu
              </NavLink>
              <NavLink
                to="/admin/access"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                Thu hồi quyền
              </NavLink>
              <NavLink
                to="/admin/audit"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                Audit Log
              </NavLink>
              <NavLink
                to="/steward/crosswalk"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                Crosswalk
              </NavLink>
            </>
          ) : null}
        </nav>
        <div className="user-menu">
          <span><strong>{currentUser.full_name}</strong><small>{currentUser.role}</small></span>
          <button className="button button-quiet" type="button" onClick={logout}>Đăng xuất</button>
        </div>
      </header>

      <Routes>
        <Route path="/" element={<Navigate to="/accounts" replace />} />
        <Route path="/login" element={<Navigate to="/accounts" replace />} />
        <Route
          path="/accounts"
          element={
            <AccountSearchPage
              query={query}
              onQueryChange={setQuery}
              onSubmit={submitSearch}
              onRetry={() => void search(query)}
              results={accounts}
              requiresManualSelection={requiresManualSelection}
              searching={searching}
              error={searchError}
              hasSearched={hasSearched}
              onSelect={(account) => {
                setSelectedAccount(account);
                navigate(`/accounts/${account.id}/briefing`);
              }}
            />
          }
        />
        <Route
          path="/accounts/:accountId/briefing"
          element={
            <BriefingPage
              account={selectedAccount ?? undefined}
              token={token}
              onBack={() => {
                setSelectedAccount(null);
                navigate('/accounts');
              }}
            />
          }
        />
        <Route
          path="/admin/imports"
          element={<ImportPage token={token} userRole={currentUser.role} />}
        />
        <Route
          path="/admin/access"
          element={<AccessManagementPage token={token} userRole={currentUser.role} />}
        />
        <Route
          path="/admin/audit"
          element={<AuditLogPage userRole={currentUser.role} />}
        />
        <Route
          path="/steward/crosswalk"
          element={<CrosswalkReviewPage userRole={currentUser.role} />}
        />
        <Route path="*" element={<NotFoundPage isAuthenticated />} />
      </Routes>

      <footer className="app-footer">
        Customer 360 · Dữ liệu hiển thị theo quyền truy cập tài khoản.
      </footer>
    </div>
  );
}
