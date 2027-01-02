export type UserRole = 'ADMIN' | 'SALES' | 'SERVICE' | 'REVIEWER';
export type AccountStatus = 'ACTIVE' | 'INACTIVE';

export interface ApiUser {
  id: string;
  email: string;
  role: UserRole;
  full_name: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  user: ApiUser;
}

/** Payload cho POST /api/v1/auth/register (không cho tự chọn role hoặc Account). */
export interface RegisterRequest {
  email: string;
  password: string;
  full_name: string;
}

/** Phản hồi của POST /api/v1/auth/register. */
export interface RegisterResponse extends LoginResponse {
  onboarding_status?: string;
  account_access_granted?: boolean;
  message?: string;
}

export interface ApiSite {
  id: string;
  site_name: string;
  address: string | null;
}

export interface ApiAccount {
  id: string;
  legal_name: string;
  tax_code: string | null;
  industry: string | null;
  status: AccountStatus;
  match_status: 'EXACT' | 'AMBIGUOUS' | 'SINGLE';
  website?: string | null;
  sites?: ApiSite[];
}

export interface AccountCreatePayload {
  legal_name: string;
  tax_code?: string | null;
  industry?: string | null;
}

export interface AccountSearchResponse {
  results: ApiAccount[];
  requires_manual_selection: boolean;
}

export interface BriefingSection {
  content: string;
  citations: number[];
}

export type BriefingSectionKey =
  | 'account_and_site'
  | 'contacts_and_roles'
  | 'recent_interactions'
  | 'commercial_facts'
  | 'service_issues'
  | 'suggested_questions_and_gaps';

export interface ApiBriefing {
  briefing_id: string;
  account_id: string;
  site_id: string | null;
  status: 'GENERATING' | 'COMPLETED' | 'FAILED' | 'BLOCKED';
  is_stale: boolean;
  sections: Record<BriefingSectionKey, BriefingSection>;
  validation_status: 'PENDING' | 'PASSED' | 'FAILED' | 'BLOCKED';
  created_at: string;
  completed_at: string | null;
}

/**
 * Nguồn bằng chứng (Evidence) đi kèm một trích dẫn [n] trong briefing.
 *
 * Evidence API cần trả về đủ các trường sau để panel nguồn hiển thị trọn vẹn:
 * - citation_number: số hiệu trích dẫn, khớp với [n] trong nội dung briefing.
 * - claim_text: câu khẳng định mà nguồn này dùng để chống lưng.
 * - source_type: loại nguồn — "PDF" (tài liệu tải lên) hoặc "COMMERCIAL" (bản ghi thương mại/hệ thống).
 * - source_name: tên file với nguồn PDF, tên record/hệ thống với nguồn thương mại. Bắt buộc có.
 * - source_id: định danh nguồn, dùng làm fallback khi thiếu source_name.
 * - page_number: số trang với nguồn PDF; null với nguồn thương mại.
 * - source_date: ngày của bản ghi với nguồn thương mại; null với nguồn PDF.
 * - source_excerpt: đoạn trích nguyên văn để người dùng đối chiếu.
 * - validation_status: PENDING | VALID | INVALID | REJECTED.
 * - crosswalk_status: trạng thái duyệt Crosswalk của nguồn PDF; null với nguồn thương mại.
 */
export interface ApiCitation {
  citation_number: number;
  claim_text: string;
  source_type: 'PDF' | 'COMMERCIAL';
  source_id: string;
  page_number: number | null;
  source_excerpt: string | null;
  validation_status: 'PENDING' | 'VALID' | 'INVALID' | 'REJECTED';
  source_name?: string;
  source_date?: string | null;
  file_hash?: string | null;
  crosswalk_id?: string | null;
  crosswalk_status?: CrosswalkReviewStatus | null;
}

export interface CitationsResponse {
  briefing_id: string;
  citations: ApiCitation[];
}

export interface ImportJobResponse {
  job_id: string;
  status: 'PROCESSING' | 'FAILED';
  decision: 'ACCEPT' | 'REJECT';
  import_status: string;
  records_received: number;
  security_results: Record<string, Record<string, unknown>>;
  rejection_reason: string | null;
  message: string;
}

/** Loại phản hồi/báo cáo sự cố gắn với một phần của briefing. */
export type FeedbackType =
  | 'INCORRECT_DATA'
  | 'MISSING_DATA'
  | 'CITATION_ISSUE'
  | 'UI_BUG'
  | 'OTHER';

/**
 * Phản hồi/báo cáo sự cố gắn với cuộc họp (briefing) và phần cụ thể.
 *
 * Feedback API hiện CHƯA có điểm cuối ở backend. Khi bổ sung
 * (POST /briefings/{briefing_id}/feedback), endpoint cần nhận các trường sau:
 * - briefing_id: cuộc họp/briefing mà phản hồi thuộc về (bắt buộc).
 * - section_key: phần briefing bị phản hồi (bắt buộc).
 * - feedback_type: loại phản hồi, thuộc FeedbackType (bắt buộc).
 * - description: mô tả lỗi/chi tiết (bắt buộc, tối thiểu 10 ký tự).
 * - citation_number: số hiệu trích dẫn liên kết nếu có; null nếu không liên kết.
 */
export interface FeedbackPayload {
  briefing_id: string;
  section_key: BriefingSectionKey;
  feedback_type: FeedbackType;
  description: string;
  citation_number: number | null;
}

/** Kết quả Feedback API trả về sau khi nhận phản hồi. */
export interface FeedbackResponse {
  feedback_id: string;
  status: 'RECEIVED';
  created_at: string;
}

/** Yêu cầu thu hồi quyền truy cập Account của một user (Admin). */
export interface RevokeAccessRequest {
  account_id: string;
  reason: string;
}

/** Kết quả API POST /api/v1/admin/users/{user_id}/revoke-access. */
export interface RevokeAccessResponse {
  user_id: string;
  account_id: string;
  revoked: boolean;
  cache_cleared: boolean;
  message: string;
}

/** Bản ghi Audit Log (chờ BE triển khai GET /api/v1/admin/audit-logs). */
export interface AuditLogEntry {
  id: string;
  user_id: string | null;
  user_email?: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  ip_address?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

/** Crosswalk mapping and review provenance returned by the backend. */
export type CrosswalkReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface CrosswalkMapping {
  id: string;
  source_system: string;
  source_account_id: string;
  source_account_name: string | null;
  account_id: string;
  account_name: string | null;
  mapped_by: string | null;
  source_pdf_upload_id: string | null;
  source_pdf_name: string | null;
  pdf_uploaded_by: string | null;
  review_status: CrosswalkReviewStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

/** Loại nguồn bằng chứng trả về từ Evidence API. */
export type EvidenceSourceType = 'PDF' | 'COMMERCIAL';

/**
 * Một dòng bằng chứng của tài khoản — hoặc văn bản PDF, hoặc bản ghi thương mại.
 *
 * Hợp đồng khớp với `EvidenceItem` ở backend:
 * - source_name: tên file với PDF, tên hệ thống nguồn với bản ghi thương mại.
 * - page_number: số trang PDF; null với bản ghi thương mại.
 * - source_date: ngày bản ghi thương mại; null với PDF.
 * - crosswalk_status: trạng thái Crosswalk (chỉ có với PDF đủ điều kiện).
 */
export interface ApiEvidenceItem {
  id: string;
  source_type: EvidenceSourceType;
  source_name: string;
  source_id: string;
  page_number: number | null;
  source_date: string | null;
  excerpt: string | null;
  record_type?: string | null;
  status?: string | null;
  currency?: string | null;
  /** Giá trị bản ghi thương mại — backend serialize Decimal thành chuỗi. */
  total_amount?: string | null;
  crosswalk_status?: CrosswalkReviewStatus | null;
}

/** Phản hồi của GET /api/v1/accounts/{account_id}/evidence. */
export interface EvidenceListResponse {
  account_id: string;
  items: ApiEvidenceItem[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
}

export interface CrosswalkPdfUploadResponse {
  upload_id: string;
  file_name: string;
  review_status: 'PENDING';
}

export interface UnmappedCrosswalkPdf {
  upload_id: string;
  file_name: string;
  uploaded_by: string;
  created_at: string;
}

export interface CrosswalkMappingDraft {
  source_system: string;
  source_account_id: string;
  source_account_name?: string | null;
  account_id: string;
}

/** Trạng thái duyệt fact (backend quản lý, không phải field GPT trả về). */
export type FactReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** Phần (section) mà một fact được trích ra, theo Extracted Fact Contract v1. */
export type FactSectionKey =
  | 'account_and_site'
  | 'contacts_and_roles'
  | 'recent_interactions'
  | 'commercial_facts'
  | 'service_issues';

/** Loại đối tượng nghiệp vụ của một fact. */
export type FactType =
  | 'account_profile'
  | 'site'
  | 'contact'
  | 'interaction'
  | 'commercial_document'
  | 'service_issue';

/** Một lựa chọn trong bộ lọc hàng chờ fact (Account hoặc PDF nguồn). */
export interface FactFilterOption {
  value: string;
  label: string;
}

export interface FactReviewFilterOptions {
  accounts: FactFilterOption[];
  source_pdfs: FactFilterOption[];
}

/**
 * Một fact trong hàng chờ duyệt.
 *
 * - value: giá trị GPT đề xuất; field không có trong nguồn là null.
 * - evidence_quote: trích nguyên văn từ đúng trang nguồn, dùng để đối chiếu.
 * - confidence: độ tin cậy [0, 1], chỉ để gợi ý, không tự duyệt.
 * - page_number / source_pdf_name / account_name: nguồn trang để người đánh giá kiểm tra.
 */
export interface FactReviewQueueItem {
  id: string;
  account_id: string;
  account_name: string | null;
  source_pdf_upload_id: string;
  source_pdf_name: string | null;
  pdf_text_id: string;
  page_number: number;
  section_key: FactSectionKey;
  fact_type: FactType;
  value: Record<string, unknown>;
  evidence_quote: string;
  confidence: number;
  review_status: FactReviewStatus;
  created_at: string;
}

/** Phản hồi của GET /api/v1/facts. */
export interface FactReviewListResponse {
  items: FactReviewQueueItem[];
  total: number;
  filter_options: FactReviewFilterOptions;
}

/** Một fact xuất hiện trên cùng trang PDF với fact đang mở chi tiết. */
export interface FactPageFact {
  id: string;
  fact_index: number;
  section_key: FactSectionKey;
  fact_type: FactType;
  value: Record<string, unknown>;
  evidence_quote: string;
  confidence: number;
  review_status: FactReviewStatus;
  is_target: boolean;
}

/** Nội dung trang PDF nguồn để đối chiếu với evidence_quote. */
export interface FactPageContent {
  pdf_text_id: string;
  file_name: string;
  page_number: number;
  extracted_text: string | null;
  is_usable: boolean;
  injection_flag: boolean;
}

/** Phản hồi của GET /api/v1/facts/{fact_id}. */
export interface FactReviewDetailResponse {
  fact: FactReviewQueueItem;
  page: FactPageContent | null;
  page_facts: FactPageFact[];
}
