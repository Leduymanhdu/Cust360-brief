import type {
  AccountSearchResponse,
  ApiBriefing,
  CitationsResponse,
  FeedbackPayload,
  FeedbackResponse,
  ImportJobResponse,
  LoginResponse,
  RevokeAccessRequest,
  RevokeAccessResponse,
} from '../types/api';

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
    const detail = extractDetail(payload);
    if (response.status === 401) {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
      window.dispatchEvent(new Event('customer360:unauthorized'));
    }
    throw new ApiError(detail, response.status);
  }
  return payload as T;
}

/**
 * Trích xuất thông báo lỗi đọc được từ payload lỗi của API.
 * FastAPI trả `detail` dạng chuỗi cho lỗi thông thường,
 * hoặc dạng mảng object cho lỗi validation (422).
 */
function extractDetail(payload: unknown): string {
  if (typeof payload === 'object' && payload !== null && 'detail' in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item) => {
          if (typeof item === 'object' && item !== null && 'msg' in item) {
            const msg = String((item as { msg: unknown }).msg);
            const loc = (item as { loc?: unknown[] }).loc;
            const field = Array.isArray(loc) && loc.length > 0 ? loc[loc.length - 1] : '';
            return field ? `${String(field)}: ${msg}` : msg;
          }
          return String(item);
        })
        .join('; ');
    }
    return String(detail);
  }
  return 'Yêu cầu thất bại.';
}

export const apiClient = {
  login(email: string, password: string) {
    return request<LoginResponse>('/auth/login', undefined, {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
  },

  register(fullName: string, email: string, password: string) {
    return request<LoginResponse>('/auth/register', undefined, {
      method: 'POST',
      body: JSON.stringify({ full_name: fullName.trim(), email: email.trim(), password }),
    });
  },

  searchAccounts(token: string, query = '') {
    return request<AccountSearchResponse>(
      `/accounts/search?q=${encodeURIComponent(query.trim())}`,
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
      const detail = extractDetail(payload);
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
