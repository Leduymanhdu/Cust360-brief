// =====================================================
// Shared TypeScript types for Customer 360 Backend
// =====================================================

export type UserRole = 'ADMIN' | 'SALES' | 'SERVICE';

export interface JwtPayload {
  userId: string;
  email: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
}

export interface LoginRequest {
  username_or_email: string;
  password: string;
}

export interface LoginResponse {
  success: boolean;
  message: string;
  token?: string;
  user?: AuthUser;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  error?: string;
}

export interface AccountSite {
  id: string;
  site_name: string;
  address: string | null;
}

export interface AccountResult {
  id: string;
  legal_name: string;
  tax_code: string | null;
  industry: string | null;
  status: string;
  has_permission: boolean;
  sites: AccountSite[];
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
  source_excerpt: string | null;
}

export interface BriefingResult {
  id: string;
  account_id: string;
  legal_name: string;
  tax_code: string | null;
  industry: string | null;
  status: string;
  briefing_status: string;
  freshness_status: string;
  validation_status: string;
  sections: BriefingSection;
  citations: Citation[];
  system_notice: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  ipAddress: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}
