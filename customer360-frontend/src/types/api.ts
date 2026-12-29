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
}

export interface CitationsResponse {
  briefing_id: string;
  citations: ApiCitation[];
}

export type EvidenceType = 'ALL' | 'COMMERCIAL' | 'PDF';
export type EvidenceFilterType = EvidenceType;
export type CommercialRecordType = 'QUOTATION' | 'ORDER';
export type EvidenceCurrency = 'VND' | 'USD';

/** Thông tin truy vết nguồn (lineage) theo contract KAN-34. */
export interface EvidenceLineage {
  evidence_id: string;
  source_system: string | null;
  source_record_id: string | null;
  file_name: string | null;
  file_hash: string | null;
  page_number: number | null;
  crosswalk_id?: string | null;
  crosswalk_status?: CrosswalkReviewStatus | null;
}

/** Evidence trang PDF đã trích xuất text và qua security screening (KAN-34). */
export interface PdfEvidence {
  evidence_id: string;
  evidence_type: 'PDF';
  account_id: string;
  file_name: string;
  file_hash: string;
  source_id: string;
  page_number: number | null;
  extracted_text: string | null;
  source_date: string | null;
  refresh_at: string;
  is_usable: true;
  crosswalk_status: 'APPROVED';
  lineage: EvidenceLineage;
}

/** Evidence bản ghi thương mại quotation/order (KAN-34). */
export interface CommercialEvidence {
  evidence_id: string;
  evidence_type: 'COMMERCIAL';
  account_id: string;
  source_id: string;
  source_system: string;
  source_record_id: string;
  record_type: CommercialRecordType;
  status: string;
  currency: EvidenceCurrency;
  amount: string | number;
  record_date: string;
  refresh_at: string;
  lineage: EvidenceLineage;
}

export type AccountEvidenceItem = PdfEvidence | CommercialEvidence;

export interface EvidencePagination {
  limit: number;
  offset: number;
  total: number;
  has_more: boolean;
}

export interface EvidenceListResponse {
  account_id: string;
  items: AccountEvidenceItem[];
  pagination: EvidencePagination;
}

export interface AccountEvidenceQuery {
  evidence_type?: EvidenceType;
  source_system?: string;
  record_type?: CommercialRecordType | '';
  status?: string;
  currency?: EvidenceCurrency | '';
  limit?: number;
  offset?: number;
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
