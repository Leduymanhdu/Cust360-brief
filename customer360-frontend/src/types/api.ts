// =====================================================
// Frontend API types — mirrors backend response shapes
// =====================================================

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: 'ADMIN' | 'SALES' | 'SERVICE';
  is_active: boolean;
}

export interface LoginApiResponse {
  success: boolean;
  message: string;
  token?: string;
  user?: AuthUser;
}

export interface AccountSite {
  id: string;
  site_name: string;
  address: string | null;
}

export interface Account {
  id: string;
  legal_name: string;
  tax_code: string;
  industry: string;
  status: 'ACTIVE' | 'INACTIVE';
  has_permission: boolean;
  sites: AccountSite[];
  briefing?: BriefingData | null;
}

export interface BriefingSection {
  company_overview?: string;
  commercial_summary?: string;
  risk_warnings?: string[];
}

export interface Citation {
  citation_number: number;
  claim_text: string;
  source_type: 'PDF' | 'COMMERCIAL';
  validation_status: string;
  source_excerpt?: string;
}

export interface BriefingData {
  id?: string;
  account_id?: string;
  legal_name?: string;
  tax_code?: string | null;
  industry?: string | null;
  status?: string;
  briefing_status?: string;
  freshness_status?: string;
  validation_status?: string;
  sections: BriefingSection;
  citations: Citation[];
  system_notice?: string;
}

export interface SearchApiResponse {
  success: boolean;
  query?: string;
  total: number;
  data: Account[];
  message: string;
}

export interface BriefingApiResponse {
  ok: boolean;
  status: number;
  data: {
    data?: BriefingData;
    message?: string;
    error?: string;
    diagram_step?: string;
    account?: Partial<Account>;
  };
}
