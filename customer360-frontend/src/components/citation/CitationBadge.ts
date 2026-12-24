/**
 * CitationBadge — Issue 12: Giao diện hiển thị Citation rõ ràng
 *
 * AC3: Nút số Citation trong phần Briefing dẫn tới Citation tương ứng;
 *      danh sách hiển thị tên file, trang, đoạn trích và trạng thái.
 * AC7: Hiển thị file_hash và crosswalk_id nếu có để hỗ trợ truy vết.
 */

export interface CitationSource {
  citation_number: number;
  claim_text: string;
  source_type: 'PDF' | 'COMMERCIAL';
  source_id: string;
  source_name: string;
  page_number: number | null;
  source_excerpt: string | null;
  validation_status: 'PENDING' | 'VALID' | 'INVALID' | 'REJECTED';
  // Issue 12 AC7: extended traceability fields
  file_hash: string | null;
  crosswalk_id: string | null;
}

type BadgeState = 'idle' | 'hovered' | 'pinned';

const STATUS_LABEL: Record<CitationSource['validation_status'], string> = {
  VALID:    'Đã xác minh',
  PENDING:  'Đang kiểm tra',
  INVALID:  'Không hợp lệ',
  REJECTED: 'Bị từ chối',
};

const STATUS_CLASS: Record<CitationSource['validation_status'], string> = {
  VALID:    'citation-status--valid',
  PENDING:  'citation-status--pending',
  INVALID:  'citation-status--invalid',
  REJECTED: 'citation-status--rejected',
};

/**
 * Render nội dung tooltip cho một Citation.
 * AC3 Issue 12: hiển thị tên file, trang, đoạn trích, trạng thái.
 * AC7: hiển thị file_hash và crosswalk_id nếu có.
 */
function renderTooltipContent(c: CitationSource): string {
  const sourceTypeLabel = c.source_type === 'PDF' ? 'Tài liệu PDF' : 'CSV / Thương mại';
  const pageInfo = c.page_number != null ? `Trang ${c.page_number}` : '';
  const excerpt = c.source_excerpt
    ? `<p class="citation-tooltip__excerpt">${escapeHtml(c.source_excerpt)}</p>`
    : '';
  const statusClass = STATUS_CLASS[c.validation_status];
  const statusLabel = STATUS_LABEL[c.validation_status];

  // AC7: traceability extras
  const hashRow = c.file_hash
    ? `<div class="citation-tooltip__trace"><span class="citation-tooltip__trace-label">Hash:</span>
       <code class="citation-tooltip__trace-value">${c.file_hash.slice(0, 16)}…</code></div>`
    : '';
  const crosswalkRow = c.crosswalk_id
    ? `<div class="citation-tooltip__trace"><span class="citation-tooltip__trace-label">Crosswalk ID:</span>
       <code class="citation-tooltip__trace-value">${c.crosswalk_id.slice(0, 8)}…</code></div>`
    : '';

  return `
    <div class="citation-tooltip" role="tooltip" id="citation-tooltip-${c.citation_number}">
      <div class="citation-tooltip__header">
        <span class="citation-tooltip__type">${sourceTypeLabel}</span>
        ${pageInfo ? `<span class="citation-tooltip__page">${pageInfo}</span>` : ''}
        <span class="citation-tooltip__status ${statusClass}">${statusLabel}</span>
      </div>
      <p class="citation-tooltip__source-name">${escapeHtml(c.source_name)}</p>
      <p class="citation-tooltip__claim">${escapeHtml(c.claim_text)}</p>
      ${excerpt}
      ${hashRow}
      ${crosswalkRow}
    </div>
  `.trim();
}

/**
 * Tạo một citation badge element.
 * Click để pin tooltip, hover để xem nhanh, Escape để đóng.
 */
export function createCitationBadge(citation: CitationSource): HTMLElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'citation-badge';
  btn.setAttribute('aria-label', `Trích dẫn số ${citation.citation_number}`);
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-describedby', `citation-tooltip-${citation.citation_number}`);
  btn.textContent = `[${citation.citation_number}]`;

  let state: BadgeState = 'idle';
  let tooltipEl: HTMLElement | null = null;

  function showTooltip(): void {
    if (tooltipEl) return;
    tooltipEl = document.createElement('div');
    tooltipEl.innerHTML = renderTooltipContent(citation);
    tooltipEl = tooltipEl.firstElementChild as HTMLElement;
    btn.parentElement?.appendChild(tooltipEl);
    btn.setAttribute('aria-expanded', 'true');
  }

  function hideTooltip(): void {
    if (!tooltipEl) return;
    tooltipEl.remove();
    tooltipEl = null;
    btn.setAttribute('aria-expanded', 'false');
  }

  btn.addEventListener('mouseenter', () => {
    if (state === 'idle') {
      state = 'hovered';
      showTooltip();
    }
  });

  btn.addEventListener('mouseleave', () => {
    if (state === 'hovered') {
      state = 'idle';
      hideTooltip();
    }
  });

  btn.addEventListener('focus', () => {
    if (state === 'idle') showTooltip();
  });

  btn.addEventListener('blur', () => {
    if (state === 'hovered') hideTooltip();
  });

  btn.addEventListener('click', () => {
    if (state === 'pinned') {
      state = 'idle';
      hideTooltip();
    } else {
      state = 'pinned';
      showTooltip();
    }
  });

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' && state === 'pinned') {
      state = 'idle';
      hideTooltip();
    }
  });

  return btn;
}

/**
 * Inject citation badges vào nội dung Briefing section.
 * Thay thế `[N]` trong text thành badge button tương ứng với citation N.
 *
 * AC3 Issue 12: nút số Citation dẫn tới Citation tương ứng.
 */
export function injectCitationBadges(
  container: HTMLElement,
  citations: CitationSource[]
): void {
  const citationMap = new Map<number, CitationSource>(
    citations.map((c) => [c.citation_number, c])
  );

  // Replace [N] patterns in text nodes
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    textNodes.push(node as Text);
  }

  for (const textNode of textNodes) {
    const text = textNode.textContent ?? '';
    if (!/\[\d+\]/.test(text)) continue;

    const fragment = document.createDocumentFragment();
    const parts = text.split(/(\[\d+\])/);
    for (const part of parts) {
      const match = part.match(/^\[(\d+)\]$/);
      if (match) {
        const num = parseInt(match[1]!, 10);
        const cit = citationMap.get(num);
        if (cit) {
          fragment.appendChild(createCitationBadge(cit));
        } else {
          // Unknown citation number — render as plain text
          fragment.appendChild(document.createTextNode(part));
        }
      } else {
        fragment.appendChild(document.createTextNode(part));
      }
    }
    textNode.parentNode?.replaceChild(fragment, textNode);
  }
}

/**
 * Render danh sách Citation đầy đủ (AC3 Issue 12):
 * tên file, trang, đoạn trích, trạng thái, và traceability fields (AC7).
 */
export function renderCitationList(
  container: HTMLElement,
  citations: CitationSource[]
): void {
  if (citations.length === 0) {
    container.innerHTML = `
      <p class="citation-list__empty">Briefing chưa có trích dẫn nguồn kèm theo.</p>
    `;
    return;
  }

  container.innerHTML = citations.map((c) => {
    const pageInfo = c.source_type === 'PDF' && c.page_number != null
      ? `<span class="citation-card__page">Trang ${c.page_number}</span>`
      : '';
    const excerpt = c.source_excerpt
      ? `<blockquote class="citation-card__excerpt">${escapeHtml(c.source_excerpt)}</blockquote>`
      : '';
    const statusClass = STATUS_CLASS[c.validation_status];
    const statusLabel = STATUS_LABEL[c.validation_status];
    const sourceTypeLabel = c.source_type === 'PDF' ? 'Tài liệu PDF' : 'CSV / Thương mại';

    // AC7: file_hash and crosswalk_id
    const traceHtml = [
      c.file_hash
        ? `<span class="citation-card__trace" title="File Hash: ${c.file_hash}">🔑 ${c.file_hash.slice(0, 12)}…</span>`
        : '',
      c.crosswalk_id
        ? `<span class="citation-card__trace" title="Crosswalk ID: ${c.crosswalk_id}">🔗 ${c.crosswalk_id.slice(0, 8)}…</span>`
        : '',
    ].filter(Boolean).join('');

    return `
      <div class="citation-card" id="citation-${c.citation_number}">
        <div class="citation-card__header">
          <span class="citation-card__number">[${c.citation_number}]</span>
          <span class="citation-card__type">${sourceTypeLabel}</span>
          ${pageInfo}
          <span class="citation-card__status ${statusClass}">${statusLabel}</span>
        </div>
        <p class="citation-card__source-name">${escapeHtml(c.source_name)}</p>
        <p class="citation-card__claim">${escapeHtml(c.claim_text)}</p>
        ${excerpt}
        ${traceHtml ? `<div class="citation-card__trace-row">${traceHtml}</div>` : ''}
      </div>
    `.trim();
  }).join('\n');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
