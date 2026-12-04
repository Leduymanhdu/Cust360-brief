export type UserRole = 'ADMIN' | 'SALES' | 'SERVICE';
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

export interface ApiCitation {
  citation_number: number;
  claim_text: string;
  source_type: 'PDF' | 'COMMERCIAL';
  source_id: string;
  page_number: number | null;
  source_excerpt: string | null;
  validation_status: 'PENDING' | 'VALID' | 'INVALID' | 'REJECTED';
  source_name?: string;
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
