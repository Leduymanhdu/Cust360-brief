import type {
  AccountCreatePayload,
  AccountEvidenceQuery,
  ApiAccount,
  AccountSearchResponse,
  ApiBriefing,
  CitationsResponse,
  CrosswalkMapping,
  CrosswalkMappingDraft,
  CrosswalkPdfUploadResponse,
  CrosswalkReviewStatus,
  EvidenceListResponse,
  FeedbackPayload,
  FeedbackResponse,
  ImportJobResponse,
  LoginResponse,
  RevokeAccessRequest,
  RevokeAccessResponse,
  UnmappedCrosswalkPdf,
} from '../types/api';
import { buildMockAccountEvidenceResponse } from '../data/evidence.mock';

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

async function downloadFile(
  path: string,
  token: string,
  fallbackFilename: string,
  failureMessage: string,
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const contentType = response.headers.get('content-type') ?? '';
    const payload: unknown = contentType.includes('application/json')
      ? await response.json()
      : await response.text();
    const detail =
      typeof payload === 'object' && payload !== null && 'detail' in payload
        ? String((payload as { detail: unknown }).detail)
        : `${failureMessage} (HTTP ${response.status}).`;
    if (response.status === 401) {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
      window.dispatchEvent(new Event('customer360:unauthorized'));
    }
    throw new ApiError(detail, response.status);
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  return { blob: await response.blob(), filename: match?.[1] ?? fallbackFilename };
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

  createAccount(token: string, payload: AccountCreatePayload) {
    return request<ApiAccount>('/admin/accounts', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Truy vấn Evidence (PDF text & commercial records) theo Account theo contract KAN-34.
   * Luôn gọi API thật; chỉ dùng mock KAN-34 khi DEV và bật VITE_USE_MOCK_EVIDENCE=true.
   */
  getAccountEvidence(token: string, accountId: string, params: AccountEvidenceQuery = {}) {
    if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_EVIDENCE === 'true') {
      return Promise.resolve(buildMockAccountEvidenceResponse(accountId, params));
    }

    const search = new URLSearchParams();
    const evidenceType = params.evidence_type ?? 'ALL';
    search.set('evidence_type', evidenceType);
    if (evidenceType !== 'PDF') {
      if (params.source_system?.trim()) search.set('source_system', params.source_system.trim());
      if (params.record_type) search.set('record_type', params.record_type);
      if (params.status?.trim()) search.set('status', params.status.trim());
      if (params.currency) search.set('currency', params.currency);
    }
    search.set('limit', String(params.limit ?? 50));
    search.set('offset', String(params.offset ?? 0));

    return request<EvidenceListResponse>(
      `/accounts/${encodeURIComponent(accountId)}/evidence?${search.toString()}`,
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

  getCrosswalkMappings(token: string) {
    return request<CrosswalkMapping[]>('/crosswalk', token);
  },

  uploadCrosswalkPdf(token: string, file: File) {
    const form = new FormData();
    form.append('file', file);
    return request<CrosswalkPdfUploadResponse>('/crosswalk/pdf', token, {
      method: 'POST',
      body: form,
    });
  },

  getUnmappedCrosswalkPdfs(token: string) {
    return request<UnmappedCrosswalkPdf[]>('/crosswalk/uploads/unmapped', token);
  },

  createMappingForUploadedCrosswalkPdf(
    token: string,
    uploadId: string,
    payload: CrosswalkMappingDraft,
  ) {
    return request<CrosswalkMapping>(
      `/crosswalk/uploads/${encodeURIComponent(uploadId)}/mapping`,
      token,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },

  downloadUnmappedCrosswalkPdf(token: string, uploadId: string, fileName: string) {
    return downloadFile(
      `/crosswalk/uploads/${encodeURIComponent(uploadId)}/pdf`,
      token,
      fileName,
      'Tải PDF Crosswalk thất bại',
    );
  },

  reviewCrosswalkMapping(
    token: string,
    crosswalkId: string,
    reviewStatus: Extract<CrosswalkReviewStatus, 'APPROVED' | 'REJECTED'>,
  ) {
    return request<CrosswalkMapping>(`/crosswalk/${encodeURIComponent(crosswalkId)}/review`, token, {
      method: 'PATCH',
      body: JSON.stringify({ review_status: reviewStatus }),
    });
  },

  downloadCrosswalkPdf(token: string, crosswalkId: string) {
    return downloadFile(
      `/crosswalk/${encodeURIComponent(crosswalkId)}/pdf`,
      token,
      `crosswalk-${crosswalkId}.pdf`,
      'Tải PDF Crosswalk thất bại',
    );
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
    return downloadFile(
      `/briefings/${encodeURIComponent(briefingId)}/export`,
      token,
      `briefing-${briefingId}.pdf`,
      'Xuất PDF thất bại',
    );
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
