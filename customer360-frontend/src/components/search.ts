/**
 * Account Search Component — TypeScript
 */
import { ApiService } from '../services/api.js';
import { Toast } from './toast.js';
import { AuthUser, Account } from '../types/api.js';

export const SearchComponent = {
  accounts: [] as Account[],
  currentFilter: 'ALL',

  render(
    container: HTMLElement,
    currentUser: AuthUser,
    onNavigateToLogin: () => void
  ): void {
    container.innerHTML = `
      <div class="search-view-container">
        <div class="search-page-header">
          <div class="search-title-group">
            <h1 class="search-title">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-primary)" stroke-width="2.2">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <span>Tìm kiếm tài khoản doanh nghiệp</span>
            </h1>
            <p class="search-description">Tra cứu hồ sơ khách hàng 360, phạm vi phân quyền và trạng thái tóm tắt</p>
          </div>
          <button type="button" id="btn-back-to-login" class="btn-back-login">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            <span>Quay lại Đăng nhập</span>
          </button>
        </div>

        <div class="search-box-card">
          <form id="search-form" class="search-form-row">
            <div class="search-input-wrapper">
              <span class="search-icon-left">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
              </span>
              <input type="text" id="account-search-input" class="search-input-control"
                placeholder="Nhập tên pháp lý, mã số thuế hoặc ngành nghề..." autocomplete="off"/>
              <button type="button" id="btn-clear-search-text" class="btn-clear-search">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <button type="submit" class="btn-search-submit">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <span>Tìm kiếm</span>
            </button>
          </form>

          <div class="filter-pills-row">
            <span class="filter-label">Bộ lọc nhanh:</span>
            <button type="button" class="filter-pill active" data-filter="ALL">Tất cả ngành</button>
            <button type="button" class="filter-pill" data-filter="Viễn thông">CNTT & Viễn thông</button>
            <button type="button" class="filter-pill" data-filter="Sản xuất">Sản xuất</button>
            <button type="button" class="filter-pill" data-filter="Dược phẩm">Y tế & Dược phẩm</button>
            <button type="button" class="filter-pill" data-filter="Bán lẻ">Bán lẻ</button>
            <button type="button" class="filter-pill" data-filter="Năng lượng">Năng lượng</button>
          </div>
        </div>

        <div class="results-summary-bar">
          <div>Kết quả tra cứu: <span id="results-count-text" class="results-count-badge">0 tài khoản</span></div>
        </div>

        <div id="accounts-results-grid" class="accounts-grid"></div>

        <div id="accounts-empty-state" class="empty-state-box">
          <div class="empty-illustration">
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              <line x1="8" y1="11" x2="14" y2="11"></line>
            </svg>
          </div>
          <h3 class="empty-title">Không tìm thấy tài khoản phù hợp</h3>
          <p class="empty-subtitle">Vui lòng thử tìm kiếm bằng mã số thuế, tên pháp lý khác hoặc thiết lập lại bộ lọc.</p>
          <button type="button" id="btn-reset-filters" class="btn-reset-search">Xem tất cả tài khoản</button>
        </div>
      </div>

      <!-- Briefing Modal -->
      <div id="briefing-modal-backdrop" class="modal-backdrop">
        <div class="modal-dialog">
          <div class="modal-header">
            <div class="modal-title-group">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-primary)" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
              </svg>
              <h2 id="modal-account-title" class="modal-title">Hồ sơ Customer 360</h2>
            </div>
            <button type="button" id="btn-close-briefing-modal" class="btn-close-modal">✕</button>
          </div>
          <div id="briefing-modal-body" class="modal-body"></div>
          <div class="modal-footer">
            <button type="button" id="btn-footer-close-modal" class="btn-modal-close-action">Đóng cửa sổ</button>
          </div>
        </div>
      </div>
    `;

    this._attachEvents(container, currentUser, onNavigateToLogin);
    void this._executeSearch('');
  },

  _attachEvents(
    container: HTMLElement,
    _currentUser: AuthUser,
    onNavigateToLogin: () => void
  ): void {
    const backBtn = container.querySelector<HTMLButtonElement>('#btn-back-to-login')!;
    const searchForm = container.querySelector<HTMLFormElement>('#search-form')!;
    const searchInput = container.querySelector<HTMLInputElement>('#account-search-input')!;
    const clearBtn = container.querySelector<HTMLButtonElement>('#btn-clear-search-text')!;
    const resetBtn = container.querySelector<HTMLButtonElement>('#btn-reset-filters')!;
    const filterPills = container.querySelectorAll<HTMLButtonElement>('.filter-pill');
    const modalBackdrop = container.querySelector<HTMLElement>('#briefing-modal-backdrop')!;
    const modalCloseBtn = container.querySelector<HTMLButtonElement>('#btn-close-briefing-modal')!;
    const modalFooterCloseBtn = container.querySelector<HTMLButtonElement>('#btn-footer-close-modal')!;

    backBtn.addEventListener('click', () => onNavigateToLogin());

    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      void this._executeSearch(searchInput.value.trim());
    });

    searchInput.addEventListener('input', () => {
      const val = searchInput.value;
      clearBtn.classList.toggle('visible', val.trim().length > 0);
      void this._executeSearch(val.trim());
    });

    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearBtn.classList.remove('visible');
      searchInput.focus();
      void this._executeSearch('');
    });

    resetBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearBtn.classList.remove('visible');
      filterPills.forEach((p) => p.classList.remove('active'));
      container.querySelector<HTMLButtonElement>('[data-filter="ALL"]')?.classList.add('active');
      this.currentFilter = 'ALL';
      void this._executeSearch('');
    });

    filterPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        filterPills.forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        this.currentFilter = pill.dataset['filter'] ?? 'ALL';
        void this._executeSearch(searchInput.value.trim());
      });
    });

    const closeModal = () => modalBackdrop.classList.remove('visible');
    modalCloseBtn.addEventListener('click', closeModal);
    modalFooterCloseBtn.addEventListener('click', closeModal);
    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  },

  async _executeSearch(query: string): Promise<void> {
    const resultsGrid = document.querySelector<HTMLElement>('#accounts-results-grid');
    const emptyState = document.querySelector<HTMLElement>('#accounts-empty-state');
    const countText = document.querySelector<HTMLElement>('#results-count-text');
    if (!resultsGrid || !emptyState || !countText) return;

    const res = await ApiService.searchAccounts(query);
    let list = res.data ?? [];

    if (this.currentFilter && this.currentFilter !== 'ALL') {
      list = list.filter((acc) =>
        acc.industry.toLowerCase().includes(this.currentFilter.toLowerCase())
      );
    }

    this.accounts = list;
    countText.textContent = `${list.length} tài khoản`;

    if (list.length === 0) {
      resultsGrid.innerHTML = '';
      emptyState.classList.add('visible');
    } else {
      emptyState.classList.remove('visible');
      this._renderCards(resultsGrid, list);
    }
  },

  _renderCards(container: HTMLElement, accounts: Account[]): void {
    container.innerHTML = accounts
      .map((acc) => {
        const isRevoked = !acc.has_permission;
        const statusClass = isRevoked ? 'revoked' : acc.status === 'ACTIVE' ? 'active' : 'inactive';
        const statusLabel = isRevoked
          ? 'QUYỀN BỊ THU HỒI'
          : acc.status === 'ACTIVE'
          ? 'ĐANG HOẠT ĐỘNG'
          : 'TẠM NGỪNG';

        const sitesHtml = acc.sites
          .map((s) => `<span class="site-chip" title="${s.address ?? ''}">📍 ${s.site_name}</span>`)
          .join('');

        return `
          <div class="account-card" data-account-id="${acc.id}">
            <div>
              <div class="account-card-header">
                <div class="account-name-group">
                  <h3 class="account-legal-name">${acc.legal_name}</h3>
                  <span class="account-code-tag">MST: ${acc.tax_code}</span>
                </div>
                <span class="status-badge ${statusClass}">${statusLabel}</span>
              </div>
              <div class="account-detail-rows">
                <div class="detail-row">
                  <span class="detail-label">Lĩnh vực:</span>
                  <span class="detail-val">${acc.industry}</span>
                </div>
                <div class="detail-row">
                  <span class="detail-label">Mã ID:</span>
                  <span class="detail-val" style="font-family:var(--font-mono);font-size:0.8rem">${acc.id}</span>
                </div>
              </div>
              <div class="sites-container">
                <div class="sites-label">📍 Địa điểm (${acc.sites.length}):</div>
                <div class="sites-chips-list">${sitesHtml || '<span style="font-size:0.75rem;color:var(--color-text-muted)">Không có địa điểm</span>'}</div>
              </div>
            </div>
            <div class="account-actions">
              <button type="button" class="btn-view-briefing" data-action="view-briefing" data-account-id="${acc.id}">
                Xem tóm tắt hồ sơ (Customer 360)
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll<HTMLButtonElement>('[data-action="view-briefing"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const accId = btn.dataset['accountId'];
        if (accId) void this._handleViewBriefing(accId);
      });
    });
  },

  async _handleViewBriefing(accountId: string): Promise<void> {
    const modalBackdrop = document.querySelector<HTMLElement>('#briefing-modal-backdrop')!;
    const modalTitle = document.querySelector<HTMLElement>('#modal-account-title')!;
    const modalBody = document.querySelector<HTMLElement>('#briefing-modal-body')!;

    modalTitle.textContent = 'Đang kiểm tra quyền và tải hồ sơ...';
    modalBody.innerHTML = `<div style="text-align:center;padding:2rem"><p style="color:var(--color-text-secondary)">Đang xác thực tới Authorization Service...</p></div>`;
    modalBackdrop.classList.add('visible');

    const response = await ApiService.getAccountBriefing(accountId);

    // ALT BRANCH 1: [Permission revoked] -> HTTP 403
    if (response.status === 403 || !response.ok) {
      const errData = response.data;
      modalTitle.textContent = 'Quyền truy cập bị từ chối';
      modalBody.innerHTML = `
        <div class="diagram-callout revoked">
          <svg class="diagram-callout-icon" viewBox="0 0 20 20" fill="currentColor">
            <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd"/>
          </svg>
          <div class="diagram-callout-content">
            <span class="diagram-step-tag">[PERMISSION REVOKED] → HTTP 403</span>
            <strong>Display access revoked</strong>
            <span>${errData.message ?? 'Quyền truy cập đã bị thu hồi.'}</span>
          </div>
        </div>
        <div class="compliance-banner">
          <span>Nguyên tắc hệ thống: No automatic write-back to CRM / ERP</span>
        </div>`;
      Toast.show('Cảnh báo HTTP 403: Quyền truy cập đã bị thu hồi.', 'error');
      return;
    }

    // ALT BRANCH 2: [Permission still valid] -> HTTP 200
    const briefing = response.data?.data;
    if (!briefing) return;

    modalTitle.textContent = briefing.legal_name ?? 'Hồ sơ khách hàng 360';

    const citationsHtml = (briefing.citations ?? [])
      .map(
        (c) => `
        <div class="citation-card">
          <span class="citation-source-tag">${c.source_type} [Trích dẫn #${c.citation_number}]</span>
          <p style="font-weight:600;margin-bottom:0.2rem">${c.claim_text}</p>
          <p style="font-size:0.8rem;color:var(--color-text-muted)">${c.source_excerpt ?? 'N/A'}</p>
        </div>`
      )
      .join('');

    const warningsHtml = (briefing.sections?.risk_warnings ?? [])
      .map((w) => `<li style="margin-left:1.25rem;font-size:0.88rem;color:var(--color-warning-dark)">${w}</li>`)
      .join('');

    modalBody.innerHTML = `
      <div class="diagram-callout valid">
        <svg class="diagram-callout-icon" viewBox="0 0 20 20" fill="currentColor">
          <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"/>
        </svg>
        <div class="diagram-callout-content">
          <span class="diagram-step-tag">[PERMISSION STILL VALID] → HTTP 200</span>
          <strong>Display Briefing and warnings</strong>
          <span>Xác thực quyền thành công • Đã lưu Audit Log.</span>
        </div>
      </div>
      <div class="briefing-section">
        <div class="briefing-section-title">Tổng quan doanh nghiệp</div>
        <p class="briefing-section-text">${briefing.sections?.company_overview ?? 'Không có mô tả.'}</p>
      </div>
      <div class="briefing-section">
        <div class="briefing-section-title">Tóm tắt thương mại</div>
        <p class="briefing-section-text">${briefing.sections?.commercial_summary ?? 'Không có dữ liệu.'}</p>
        <div style="margin-top:0.5rem;font-size:0.82rem;color:var(--color-text-muted)"><strong>Trạng thái:</strong> ${briefing.freshness_status ?? ''}</div>
      </div>
      <div class="briefing-section">
        <div class="briefing-section-title">Bằng chứng & Trích dẫn nguồn</div>
        <div class="citations-list">${citationsHtml || '<p style="font-size:0.85rem;color:var(--color-text-muted)">Chưa có trích dẫn.</p>'}</div>
      </div>
      <div class="briefing-section" style="border-left:3px solid var(--color-warning)">
        <div class="briefing-section-title">Cảnh báo rủi ro</div>
        <ul style="display:flex;flex-direction:column;gap:0.35rem;margin-top:0.4rem">${warningsHtml || '<li style="margin-left:1.25rem;font-size:0.88rem">Không có cảnh báo rủi ro cao.</li>'}</ul>
      </div>
      <div class="compliance-banner">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
        </svg>
        <span>Tuân thủ kiến trúc: No automatic write-back to CRM / ERP</span>
      </div>`;

    Toast.show('Đã tải thành công hồ sơ tóm tắt khách hàng 360.', 'success');
  },
};
