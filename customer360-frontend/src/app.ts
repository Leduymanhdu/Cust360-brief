/**
 * Main Application — TypeScript
 */
import { LoginComponent } from './components/login.js';
import { SearchComponent } from './components/search.js';
import { Toast } from './components/toast.js';
import { ApiService } from './services/api.js';
import { AuthUser } from './types/api.js';

type Screen = 'login' | 'search';

class App {
  private currentUser: AuthUser = {
    id: 'usr-guest',
    email: '',
    full_name: 'Khách',
    role: 'SALES',
    is_active: true,
  };
  private currentScreen: Screen = 'login';

  init(): void {
    window.addEventListener('hashchange', () => this._handleRouting());

    const initialHash = window.location.hash.replace('#', '') as Screen;
    this.currentScreen = initialHash === 'search' ? 'search' : 'login';
    this._render();
  }

  private _handleRouting(): void {
    const hash = window.location.hash.replace('#', '') as Screen;
    this.currentScreen = hash === 'search' ? 'search' : 'login';
    this._render();
  }

  private _navigateTo(screen: Screen): void {
    this.currentScreen = screen;
    window.location.hash = screen;
    this._render();
  }

  private _render(): void {
    this._renderHeader();
    this._renderMainContent();
  }

  private _renderHeader(): void {
    const header = document.getElementById('app-header');
    if (!header) return;

    const isSearch = this.currentScreen === 'search';
    header.innerHTML = `
      <div class="brand-wrapper">
        <div class="brand-logo-icon">360</div>
        <div class="brand-text-group">
          <span class="brand-name">Customer 360</span>
          <span class="brand-subtitle">Enterprise Briefing & Account Scope</span>
        </div>
      </div>
      <div class="header-right">
        ${
          isSearch
            ? `<div class="user-badge">
                <div class="user-avatar-circle">${(this.currentUser.full_name ?? 'U').charAt(0)}</div>
                <span class="user-info-text">${this.currentUser.full_name ?? this.currentUser.email}</span>
                <span class="user-role-tag">${this.currentUser.role}</span>
               </div>
               <button type="button" id="header-btn-logout" class="btn-logout">
                 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                   <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                   <polyline points="16 17 21 12 16 7"></polyline>
                   <line x1="21" y1="12" x2="9" y2="12"></line>
                 </svg>
                 <span>Đăng xuất</span>
               </button>`
            : `<div style="font-size:0.85rem;color:var(--color-text-secondary);font-weight:500">Phiên bản 2.0 TypeScript</div>`
        }
      </div>
    `;

    if (isSearch) {
      document.getElementById('header-btn-logout')?.addEventListener('click', async () => {
        await ApiService.logout(this.currentUser.id);
        Toast.show('Đã đăng xuất khỏi tài khoản.', 'info');
        this._navigateTo('login');
      });
    }
  }

  private _renderMainContent(): void {
    const main = document.getElementById('app-content');
    if (!main) return;

    if (this.currentScreen === 'login') {
      LoginComponent.render(
        main,
        (user: AuthUser) => {
          this.currentUser = user;
          this._navigateTo('search');
        },
        () => this._navigateTo('search')
      );
    } else {
      SearchComponent.render(main, this.currentUser, () => this._navigateTo('login'));
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new App().init();
});
