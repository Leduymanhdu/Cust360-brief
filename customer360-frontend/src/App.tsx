import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AccessManagementPage } from './pages/admin/AccessManagementPage';
import { AuditLogPage } from './pages/admin/AuditLogPage';
import { CrosswalkReviewPage } from './pages/admin/CrosswalkReviewPage';
import { FactReviewPage } from './pages/admin/FactReviewPage';
import { ImportPage } from './pages/admin/ImportPage';
import AccountSearchPage from './pages/AccountSearchPage';
import BriefingPage from './pages/BriefingPage';
import EvidencePage from './pages/EvidencePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterPage } from './pages/RegisterPage';
import { apiClient, sessionKeys } from './services/apiClient';
import { useI18n } from './i18n';
import { useTheme, type ThemePreference } from './theme';
import type { ApiAccount, ApiUser } from './types/api';

function readStoredUser(): ApiUser | null {
  try {
    return JSON.parse(sessionStorage.getItem(sessionKeys.user) ?? 'null') as ApiUser | null;
  } catch {
    return null;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" strokeLinecap="round" />
  </svg>
);

const UploadIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
    <polyline points="17 8 12 3 7 8" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="12" y1="3" x2="12" y2="15" strokeLinecap="round" />
  </svg>
);

const ShieldIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinejoin="round" />
  </svg>
);

const LogIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeLinejoin="round" />
    <polyline points="14 2 14 8 20 8" strokeLinejoin="round" />
    <line x1="16" y1="13" x2="8" y2="13" strokeLinecap="round" />
    <line x1="16" y1="17" x2="8" y2="17" strokeLinecap="round" />
  </svg>
);

const CrosswalkIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <polyline points="16 3 21 3 21 8" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="4" y1="20" x2="21" y2="3" strokeLinecap="round" />
    <polyline points="21 16 21 21 16 21" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="15" y1="15" x2="21" y2="21" strokeLinecap="round" />
    <line x1="4" y1="4" x2="9" y2="9" strokeLinecap="round" />
  </svg>
);

const FactsIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <line x1="8" y1="6" x2="21" y2="6" strokeLinecap="round" />
    <line x1="8" y1="12" x2="21" y2="12" strokeLinecap="round" />
    <line x1="8" y1="18" x2="21" y2="18" strokeLinecap="round" />
    <line x1="3" y1="6" x2="3.01" y2="6" strokeLinecap="round" />
    <line x1="3" y1="12" x2="3.01" y2="12" strokeLinecap="round" />
    <line x1="3" y1="18" x2="3.01" y2="18" strokeLinecap="round" />
  </svg>
);

const SunIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4" strokeLinecap="round" />
  </svg>
);

const MoonIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const SystemIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="2" y="4" width="20" height="13" rx="2" strokeLinejoin="round" />
    <path d="M8 21h8m-4-4v4" strokeLinecap="round" />
  </svg>
);

const ThemeIcon: Record<ThemePreference, ReactNode> = {
  light: <SunIcon />,
  dark: <MoonIcon />,
  system: <SystemIcon />,
};

function AppearanceControls() {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();

  const themeOptions: { value: ThemePreference; label: string }[] = [
    { value: 'light', label: t('controls.themeLight') },
    { value: 'dark', label: t('controls.themeDark') },
    { value: 'system', label: t('controls.themeSystem') },
  ];

  const localeOptions: { value: typeof locale; label: string }[] = [
    { value: 'vi', label: t('controls.vietnamese') },
    { value: 'en', label: t('controls.english') },
  ];

  return (
    <div className="appearance-controls">
      <div className="control-field">
        <span className="control-label">{t('controls.theme')}</span>
        <div className="segmented" role="group" aria-label={t('controls.theme')}>
          {themeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={theme === option.value ? 'segment segment-active' : 'segment'}
              aria-pressed={theme === option.value}
              title={option.label}
              onClick={() => setTheme(option.value)}
            >
              {ThemeIcon[option.value]}
              <span className="visually-hidden">{option.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="control-field">
        <span className="control-label">{t('controls.language')}</span>
        <div className="segmented" role="group" aria-label={t('controls.language')}>
          {localeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={locale === option.value ? 'segment segment-active' : 'segment'}
              aria-pressed={locale === option.value}
              onClick={() => setLocale(option.value)}
            >
              <span className="segment-text">{option.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const navigate = useNavigate();
  const { t } = useI18n();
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
        setSearchError(reason instanceof Error ? reason.message : t('app.searchError'));
      } finally {
        setSearching(false);
        setHasSearched(true);
      }
    },
    [token, t],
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
        <Route path="/register" element={<RegisterPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const currentUser = user as ApiUser;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#app-main-content">
        {t('app.skipToContent')}
      </a>

      <aside className="app-sidebar">
        <Link
          className="app-brand"
          to="/accounts"
          onClick={() => setSelectedAccount(null)}
        >
          <span className="brand-mark">360</span>
          <span>
            <strong>{t('app.brandName')}</strong>
            <small>{t('app.brandSubtitle')}</small>
          </span>
        </Link>

        <nav className="app-nav" aria-label={t('app.mainNav')}>
          <p className="nav-group-label">{t('nav.groupSearch')}</p>
          <NavLink
            to="/accounts"
            className={({ isActive }) => (isActive ? 'nav-active' : '')}
            onClick={() => setSelectedAccount(null)}
          >
            <SearchIcon />
            <span>{t('nav.accounts')}</span>
          </NavLink>

          {currentUser.role === 'ADMIN' ? (
            <>
              <p className="nav-group-label">{t('nav.groupAdmin')}</p>
              <NavLink
                to="/admin/imports"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                <UploadIcon />
                <span>{t('nav.imports')}</span>
              </NavLink>
              <NavLink
                to="/admin/access"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                <ShieldIcon />
                <span>{t('nav.access')}</span>
              </NavLink>
              <NavLink
                to="/admin/audit"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                <LogIcon />
                <span>{t('nav.audit')}</span>
              </NavLink>
            </>
          ) : null}

          {currentUser.role === 'ADMIN' || currentUser.role === 'REVIEWER' ? (
            <>
              <p className="nav-group-label">{t('nav.groupSteward')}</p>
              <NavLink
                to="/steward/crosswalk"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                <CrosswalkIcon />
                <span>{t('nav.crosswalk')}</span>
              </NavLink>
              <NavLink
                to="/steward/facts"
                className={({ isActive }) => (isActive ? 'nav-active' : '')}
              >
                <FactsIcon />
                <span>{t('nav.facts')}</span>
              </NavLink>
            </>
          ) : null}
        </nav>

        <div className="user-menu">
          <div className="user-info">
            <span className="user-avatar" aria-hidden="true">
              {getInitials(currentUser.full_name)}
            </span>
            <span className="user-meta">
              <strong>{currentUser.full_name}</strong>
              <small>{currentUser.role}</small>
            </span>
          </div>
          <button className="logout-btn" type="button" onClick={logout}>
            {t('nav.logout')}
          </button>
          <AppearanceControls />
        </div>
      </aside>

      <div className="app-main-col">
        <div id="app-main-content" className="app-content" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<Navigate to="/accounts" replace />} />
            <Route path="/login" element={<Navigate to="/accounts" replace />} />
            <Route path="/register" element={<Navigate to="/accounts" replace />} />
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
                  onViewEvidence={(account) => {
                    setSelectedAccount(account);
                    navigate(`/accounts/${account.id}/evidence`);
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
              path="/accounts/:accountId/evidence"
              element={
                <EvidencePage
                  token={token}
                  accountName={selectedAccount?.legal_name}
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
              element={
                <CrosswalkReviewPage
                  token={token}
                  userId={currentUser.id}
                  userRole={currentUser.role}
                />
              }
            />
            <Route
              path="/steward/facts"
              element={
                <FactReviewPage token={token} userRole={currentUser.role} />
              }
            />
            <Route path="*" element={<NotFoundPage isAuthenticated />} />
          </Routes>
        </div>

        <footer className="app-footer">
          {t('app.footer')}
        </footer>
      </div>
    </div>
  );
}
