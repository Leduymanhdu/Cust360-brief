import type {
  AccountEvidenceQuery,
  AccountSearchResponse,
  ApiBriefing,
  CitationsResponse,
  EvidenceListResponse,
  FeedbackPayload,
  FeedbackResponse,
  ImportJobResponse,
  LoginResponse,
  RevokeAccessRequest,
  RevokeAccessResponse,
} from '../types/api';
import {
  buildMockAccountEvidenceResponse,
  isEvidenceMockEnabled,
} from '../data/evidence.mock';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
const TOKEN_KEY = 'customer360.access_token';
const USER_KEY = 'customer360.user';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  token?: string,
  options: RequestInit = {},
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const contentType = response.headers.get('content-type') ?? '';
  const payload: unknown = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const detail =
      typeof payload === 'object' && payload !== null && 'detail' in payload
        ? String((payload as { detail: unknown }).detail)
        : `Yêu cầu thất bại (HTTP ${response.status}).`;
    if (response.status === 401) {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
      window.dispatchEvent(new Event('customer360:unauthorized'));
    }
    throw new ApiError(detail, response.status);
  }
  return payload as T;
}

export const apiClient = {
  login(email: string, password: string) {
    return request<LoginResponse>('/auth/login', undefined, {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
  },

  searchAccounts(token: string, query = '') {
    return request<AccountSearchResponse>(
      `/accounts/search?q=${encodeURIComponent(query.trim())}`,
      token,
    );
  },

  /**
   * Lấy danh sách bằng chứng (PDF đã duyệt + bản ghi thương mại) của một tài khoản.
   * Gọi GET /api/v1/accounts/{account_id}/evidence với bộ lọc và limit/offset.
   * Chỉ dùng mock khi chạy development và bật rõ ràng VITE_USE_MOCK_EVIDENCE=true.
   */
  getAccountEvidence(
    token: string,
    accountId: string,
    params: AccountEvidenceQuery = {},
  ): Promise<EvidenceListResponse> {
    if (isEvidenceMockEnabled()) {
      return Promise.resolve(buildMockAccountEvidenceResponse(accountId, params));
    }

    const query = new URLSearchParams();
    if (params.evidence_type && params.evidence_type !== 'ALL') {
      query.set('evidence_type', params.evidence_type);
    }
    const sourceSystem = params.source_system?.trim();
    if (sourceSystem) query.set('source_system', sourceSystem);
    if (params.record_type) query.set('record_type', params.record_type);
    const status = params.status?.trim();
    if (status) query.set('status', status);
    if (params.currency) query.set('currency', params.currency);
    if (params.limit != null) query.set('limit', String(params.limit));
    if (params.offset != null) query.set('offset', String(params.offset));

    const suffix = query.toString();
    return request<EvidenceListResponse>(
      `/accounts/${encodeURIComponent(accountId)}/evidence${suffix ? `?${suffix}` : ''}`,
      token,
    );
  },

  generateBriefing(token: string, accountId: string) {
    return request<{ briefing_id: string; status: 'GENERATING' | 'COMPLETED'; message: string }>(
      '/briefings/generate',
      token,
      { method: 'POST', body: JSON.stringify({ account_id: accountId }) },
    );
  },

  getBriefing(token: string, briefingId: string) {
    return request<ApiBriefing>(`/briefings/${briefingId}`, token);
  },

  getCitations(token: string, briefingId: string) {
    return request<CitationsResponse>(`/briefings/${briefingId}/citations`, token);
  },

  /**
   * Gửi phản hồi/báo cáo sự cố cho một phần của briefing.
   * LƯU Ý: endpoint POST /briefings/{briefing_id}/feedback chưa được backend triển khai,
   * nên hiện tại lời gọi sẽ trả lỗi (404). Giữ sẵn hợp đồng để nối khi có điểm cuối.
   */
  submitFeedback(token: string, payload: FeedbackPayload) {
    return request<FeedbackResponse>(`/briefings/${payload.briefing_id}/feedback`, token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  importFile(token: string, file: File) {
    const path = file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'csv';
    const form = new FormData();
    form.append('file', file);
    return request<ImportJobResponse>(`/admin/import/${path}`, token, {
      method: 'POST',
      body: form,
    });
  },

  /**
   * Tải xuống PDF briefing từ backend (GET /api/v1/briefings/{briefing_id}/export).
   * Hiện backend trả về file PDF bản demo có watermark.
   */
  async exportBriefingPdf(token: string, briefingId: string): Promise<{ blob: Blob; filename: string }> {
    const response = await fetch(`${API_BASE}/briefings/${briefingId}/export`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!response.ok) {
      const contentType = response.headers.get('content-type') ?? '';
      const payload: unknown = contentType.includes('application/json')
        ? await response.json()
        : await response.text();
      const detail =
        typeof payload === 'object' && payload !== null && 'detail' in payload
          ? String((payload as { detail: unknown }).detail)
          : `Xuất PDF thất bại (HTTP ${response.status}).`;
      if (response.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
        window.dispatchEvent(new Event('customer360:unauthorized'));
      }
      throw new ApiError(detail, response.status);
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match?.[1] ?? `briefing-${briefingId}.pdf`;
    return { blob: await response.blob(), filename };
  },

  /** Thu hồi quyền truy cập Account của một user (Admin). */
  revokeUserAccess(token: string, userId: string, payload: RevokeAccessRequest) {
    return request<RevokeAccessResponse>(`/admin/users/${encodeURIComponent(userId)}/revoke-access`, token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const sessionKeys = { token: TOKEN_KEY, user: USER_KEY } as const;
