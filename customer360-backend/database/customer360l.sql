--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    legal_name character varying(500) NOT NULL,
    tax_code character varying(100),
    industry character varying(255),
    status character varying(30) DEFAULT 'ACTIVE'::character varying,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT accounts_status_check CHECK (((status)::text = ANY ((ARRAY['ACTIVE'::character varying, 'INACTIVE'::character varying])::text[])))
);


--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    action character varying(100) NOT NULL,
    resource_type character varying(50),
    resource_id uuid,
    ip_address inet,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: briefings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.briefings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    site_id uuid,
    generated_by uuid NOT NULL,
    briefing_status character varying(30) DEFAULT 'GENERATING'::character varying NOT NULL,
    sections jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_stale boolean DEFAULT false NOT NULL,
    validation_status character varying(30) DEFAULT 'PENDING'::character varying,
    created_at timestamp with time zone DEFAULT now(),
    completed_at timestamp with time zone,
    CONSTRAINT briefings_briefing_status_check CHECK (((briefing_status)::text = ANY ((ARRAY['GENERATING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying, 'BLOCKED'::character varying])::text[])))
);


--
-- Name: citations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.citations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    briefing_id uuid NOT NULL,
    citation_number integer NOT NULL,
    claim_text text NOT NULL,
    source_type character varying(20) NOT NULL,
    pdf_text_id uuid,
    commercial_record_id uuid,
    source_excerpt text,
    validation_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT citations_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['PDF'::character varying, 'COMMERCIAL'::character varying])::text[]))),
    CONSTRAINT citations_validation_status_check CHECK (((validation_status)::text = ANY ((ARRAY['PENDING'::character varying, 'VALID'::character varying, 'INVALID'::character varying, 'REJECTED'::character varying])::text[]))),
    CONSTRAINT ck_citation_source CHECK (((((source_type)::text = 'PDF'::text) AND (pdf_text_id IS NOT NULL) AND (commercial_record_id IS NULL)) OR (((source_type)::text = 'COMMERCIAL'::text) AND (commercial_record_id IS NOT NULL) AND (pdf_text_id IS NULL))))
);


--
-- Name: commercial_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.commercial_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    source_system character varying(100) NOT NULL,
    source_record_id character varying(255) NOT NULL,
    record_type character varying(30) NOT NULL,
    status character varying(30) NOT NULL,
    currency character(3) NOT NULL,
    total_amount numeric(20,2) DEFAULT 0 NOT NULL,
    record_date date NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT ck_commercial_amount CHECK ((total_amount >= (0)::numeric)),
    CONSTRAINT commercial_records_currency_check CHECK ((currency = ANY (ARRAY['VND'::bpchar, 'USD'::bpchar]))),
    CONSTRAINT commercial_records_record_type_check CHECK (((record_type)::text = ANY ((ARRAY['QUOTATION'::character varying, 'ORDER'::character varying])::text[])))
);


--
-- Name: crosswalk; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.crosswalk (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source_system character varying(100) NOT NULL,
    source_account_id character varying(255) NOT NULL,
    source_account_name character varying(500),
    account_id uuid NOT NULL,
    review_status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    reviewed_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    mapped_by uuid,
    source_pdf_name character varying(500),
    source_pdf_path character varying(1000),
    CONSTRAINT crosswalk_review_status_check CHECK (((review_status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying])::text[])))
);


--
-- Name: import_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    uploaded_by uuid NOT NULL,
    file_kind character varying(10) NOT NULL,
    file_name character varying(500) NOT NULL,
    content_type character varying(150) NOT NULL,
    storage_path character varying(1000) NOT NULL,
    size_bytes bigint NOT NULL,
    checksum_sha256 character(64) NOT NULL,
    status character varying(30) DEFAULT 'PENDING'::character varying NOT NULL,
    records_received integer DEFAULT 0 NOT NULL,
    warnings jsonb DEFAULT '[]'::jsonb NOT NULL,
    error_message text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    completed_at timestamp with time zone,
    CONSTRAINT ck_import_jobs_file_kind CHECK (((file_kind)::text = ANY ((ARRAY['CSV'::character varying, 'PDF'::character varying])::text[]))),
    CONSTRAINT ck_import_jobs_records_received CHECK ((records_received >= 0)),
    CONSTRAINT ck_import_jobs_size_bytes CHECK ((size_bytes >= 0)),
    CONSTRAINT ck_import_jobs_status CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'PROCESSING'::character varying, 'COMPLETED'::character varying, 'FAILED'::character varying])::text[])))
);


--
-- Name: pdf_text; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pdf_text (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    file_name character varying(500) NOT NULL,
    file_hash character varying(128) NOT NULL,
    page_number integer,
    extracted_text text,
    injection_flag boolean DEFAULT false NOT NULL,
    is_usable boolean DEFAULT true NOT NULL,
    extracted_at timestamp with time zone DEFAULT now()
);


--
-- Name: sites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    site_name character varying(255) NOT NULL,
    address text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: temp_crosswalk_import; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.temp_crosswalk_import (
    source_id character varying(255),
    account_id_str character varying(255),
    legal_name character varying(500),
    trading_name character varying(500),
    source_system character varying(255),
    approval_date character varying(50),
    status character varying(50),
    note text
);


--
-- Name: user_account_access; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_account_access (
    user_id uuid NOT NULL,
    account_id uuid NOT NULL,
    granted_at timestamp with time zone DEFAULT now()
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    full_name character varying(255) NOT NULL,
    role character varying(30) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    failed_login_attempts integer DEFAULT 0,
    locked_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT ck_users_role CHECK (((role)::text = ANY ((ARRAY['ADMIN'::character varying, 'SALES'::character varying, 'SERVICE'::character varying, 'REVIEWER'::character varying])::text[])))
);


--
-- Data for Name: accounts; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.accounts
INSERT INTO public.accounts (id, legal_name, tax_code, industry, status, created_at, updated_at) VALUES ('20000000-0000-4000-8000-000000000001', 'ABC Vietnam Ltd', '0123456789', 'Manufacturing', 'ACTIVE', '2026-12-12 04:27:20.598065+00', '2026-12-12 04:27:20.59807+00');
INSERT INTO public.accounts (id, legal_name, tax_code, industry, status, created_at, updated_at) VALUES ('20000000-0000-4000-8000-000000000002', 'ABC Vietnam Company', '0987654321', 'Industrial equipment', 'ACTIVE', '2026-12-12 04:27:20.598072+00', '2026-12-12 04:27:20.598072+00');
INSERT INTO public.accounts (id, legal_name, tax_code, industry, status, created_at, updated_at) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Tập đoàn Công nghệ Viễn thông An Phát', '0102345678', 'Công nghệ thông tin & Viễn thông', 'ACTIVE', '2026-11-27 06:26:19.439806+00', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.accounts (id, legal_name, tax_code, industry, status, created_at, updated_at) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'Công ty Cổ phần Sản xuất & Thương mại Đại Dương', '0309876543', 'Sản xuất & Logistics công nghiệp', 'ACTIVE', '2026-11-27 06:26:19.439806+00', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.accounts (id, legal_name, tax_code, industry, status, created_at, updated_at) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'Tổng Công ty Dược phẩm Quốc tế Medico', '0105558888', 'Y tế & Dược phẩm sinh học', 'ACTIVE', '2026-11-27 06:26:19.439806+00', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.accounts (id, legal_name, tax_code, industry, status, created_at, updated_at) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'Công ty TNHH Năng lượng Tái tạo SunPower Việt Nam', '0401122334', 'Năng lượng & Điện mặt trời', 'INACTIVE', '2026-11-27 06:26:19.439806+00', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.accounts (id, legal_name, tax_code, industry, status, created_at, updated_at) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', 'Công ty Cổ phần Bán lẻ Tiêu dùng Toàn Cầu', '0313456789', 'Bán lẻ & Chuỗi siêu thị', 'ACTIVE', '2026-11-27 06:26:19.439806+00', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.accounts (id, legal_name, tax_code, industry, status, created_at, updated_at) VALUES ('20000000-0000-4000-8000-000000000003', 'Hai Ha Industrial JSC', '0102030405', 'Food manufacturing', 'ACTIVE', '2026-12-12 04:27:20.598073+00', '2026-12-12 04:27:20.598073+00');


--
-- Data for Name: alembic_version; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.alembic_version
INSERT INTO public.alembic_version (version_num) VALUES ('0002');


--
-- Data for Name: audit_logs; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.audit_logs


--
-- Data for Name: briefings; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.briefings
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb001', '22222222-2222-2222-2222-222222222222', 'COMPLETED', '{"service_issues": {"content": "Không có sự cố dịch vụ nào đang mở trong phạm vi dữ liệu.", "citations": []}, "account_and_site": {"content": "Tập đoàn Công nghệ Viễn thông An Phát (MST: 0102345678). Địa điểm đang chọn: Trụ sở chính Cầu Giấy, Hà Nội.", "citations": []}, "commercial_facts": {"content": "Tổng giá trị giao dịch ghi nhận: 45,200,000,000 VND qua 2 đơn hàng/hợp đồng (HD-2025-001 và HD-2026-008).", "citations": [1, 2]}, "contacts_and_roles": {"content": "Không có thông tin liên hệ nào trong phạm vi dữ liệu được cung cấp.", "citations": []}, "recent_interactions": {"content": "Tài liệu nghiệm thu ghi nhận nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp.", "citations": [3]}, "suggested_questions_and_gaps": {"content": "Gợi ý: Xác nhận kế hoạch tiếp theo cho đơn hàng HD-2026-008. Khoảng trống: Thiếu dữ liệu liên hệ của người đại diện.", "citations": []}}', 'f', 'PASSED', '2026-11-26 06:26:19.439806+00', NULL);
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('9eec7775-0c35-4173-9860-32fd463d2e1c', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', NULL, '22222222-2222-2222-2222-222222222222', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Tập đoàn Công nghệ Viễn thông An Phát (tax code: 0102345678)", "citations": []}, "commercial_facts": {"content": "2 order record(s), total VND 45,200,000,000.00", "citations": [2, 3]}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. Available source documents: Bien_ban_nghiem_thu_2026.pdf, page 4", "citations": [1]}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-11-27 07:02:58.496609+00', '2026-11-27 07:02:58.496609+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('8e656707-c1e3-4091-8cc5-6ced5651ca53', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb002', '22222222-2222-2222-2222-222222222222', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Tập đoàn Công nghệ Viễn thông An Phát - Chi nhánh miền Trung (Số 45 Nguyễn Văn Linh, Q. Hải Châu, TP. Đà Nẵng)", "citations": []}, "commercial_facts": {"content": "2 order record(s), total VND 45,200,000,000.00", "citations": [2, 3]}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. Available source documents: Bien_ban_nghiem_thu_2026.pdf, page 4", "citations": [1]}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-11-27 07:03:05.039567+00', '2026-11-27 07:03:05.039567+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('83f0522e-17f9-4669-9bf1-9c1922c4c12f', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb001', '11111111-1111-1111-1111-111111111111', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Tập đoàn Công nghệ Viễn thông An Phát - Trụ sở chính Cầu Giấy, Hà Nội (Số 18 Phạm Hùng, Q. Cầu Giấy, Hà Nội)", "citations": []}, "commercial_facts": {"content": "2 order record(s), total VND 45,200,000,000.00", "citations": [2, 3]}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. Available source documents: Bien_ban_nghiem_thu_2026.pdf, page 4", "citations": [1]}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-11-27 07:04:13.636479+00', '2026-11-27 07:04:13.636479+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('0ed6b31d-3620-4aba-8a8f-4beab23dc31b', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', NULL, '22222222-2222-2222-2222-222222222222', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Công ty Cổ phần Bán lẻ Tiêu dùng Toàn Cầu (tax code: 0313456789)", "citations": []}, "commercial_facts": {"content": "No commercial records are available.", "citations": []}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. No usable PDF source documents are available.", "citations": []}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-12-10 09:30:59.10677+00', '2026-12-10 09:30:59.10677+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('aafa8045-af80-49e5-a8fd-8ba9f128ec2a', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', NULL, '11111111-1111-1111-1111-111111111111', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Công ty Cổ phần Bán lẻ Tiêu dùng Toàn Cầu (tax code: 0313456789)", "citations": []}, "commercial_facts": {"content": "No commercial records are available.", "citations": []}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. No usable PDF source documents are available.", "citations": []}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-12-10 10:12:13.379357+00', '2026-12-10 10:12:13.379357+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('b0681817-4b59-4dc3-898d-90b29f82f1b0', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', NULL, '11111111-1111-1111-1111-111111111111', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Công ty Cổ phần Sản xuất & Thương mại Đại Dương (tax code: 0309876543)", "citations": []}, "commercial_facts": {"content": "No commercial records are available.", "citations": []}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. No usable PDF source documents are available.", "citations": []}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-12-10 10:12:22.874614+00', '2026-12-10 10:12:22.874614+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('894bf43b-73b7-4192-ad3a-d226eec0df8e', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', NULL, '11111111-1111-1111-1111-111111111111', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Công ty TNHH Năng lượng Tái tạo SunPower Việt Nam (tax code: 0401122334)", "citations": []}, "commercial_facts": {"content": "No commercial records are available.", "citations": []}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. No usable PDF source documents are available.", "citations": []}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-12-10 10:12:27.507646+00', '2026-12-10 10:12:27.507646+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('e03aa26b-2419-4889-bf09-39a95fc514b0', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', NULL, '11111111-1111-1111-1111-111111111111', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Tập đoàn Công nghệ Viễn thông An Phát (tax code: 0102345678)", "citations": []}, "commercial_facts": {"content": "2 order record(s), total VND 45,200,000,000.00", "citations": [2, 3]}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. Available source documents: Bien_ban_nghiem_thu_2026.pdf, page 4", "citations": [1]}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-12-10 10:12:30.034302+00', '2026-12-10 10:12:30.034302+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('7cddd8ae-edb1-4020-afc2-71f1f5dc75ae', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', NULL, '11111111-1111-1111-1111-111111111111', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Tập đoàn Công nghệ Viễn thông An Phát (tax code: 0102345678)", "citations": []}, "commercial_facts": {"content": "2 order record(s), total VND 45,200,000,000.00", "citations": [2, 3]}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. Available source documents: Bien_ban_nghiem_thu_2026.pdf, page 4", "citations": [1]}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-12-10 10:12:43.789807+00', '2026-12-10 10:12:43.789807+00');
INSERT INTO public.briefings (id, account_id, site_id, generated_by, briefing_status, sections, is_stale, validation_status, created_at, completed_at) VALUES ('119e4053-29e6-4705-94f4-03fa7806b109', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', NULL, '11111111-1111-1111-1111-111111111111', 'COMPLETED', '{"service_issues": {"content": "Service issue records are not included in the current database schema.", "citations": []}, "account_and_site": {"content": "Tổng Công ty Dược phẩm Quốc tế Medico (tax code: 0105558888)", "citations": []}, "commercial_facts": {"content": "No commercial records are available.", "citations": []}, "contacts_and_roles": {"content": "Contact and role records are not included in the current database schema.", "citations": []}, "recent_interactions": {"content": "The database has no structured interaction table. No usable PDF source documents are available.", "citations": []}, "suggested_questions_and_gaps": {"content": "Confirm the current account contacts and any service issues; those records are not available in the current database schema.", "citations": []}}', 'f', 'PENDING', '2026-12-10 10:12:48.973816+00', '2026-12-10 10:12:48.973816+00');


--
-- Data for Name: citations; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.citations
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('e5f4a8d3-2758-42de-ba7c-232c37a731be', '9eec7775-0c35-4173-9860-32fd463d2e1c', '1', 'Extracted text from Bien_ban_nghiem_thu_2026.pdf.', 'PDF', 'dddddddd-dddd-dddd-dddd-ddddddddd001', NULL, 'Địa điểm nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp. Đã ký nghiệm thu.', 'PENDING', '2026-11-27 07:02:58.491676+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('69f41c35-c9e7-4f01-ae81-963ba0fd012c', '9eec7775-0c35-4173-9860-32fd463d2e1c', '2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'PENDING', '2026-11-27 07:02:58.491676+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('01264e06-b873-4fa0-9dba-3c81466cb394', '9eec7775-0c35-4173-9860-32fd463d2e1c', '3', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc1', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'PENDING', '2026-11-27 07:02:58.491676+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('7a9bfbb2-3f60-4a9c-a1a9-75811818d2c0', '83f0522e-17f9-4669-9bf1-9c1922c4c12f', '1', 'Extracted text from Bien_ban_nghiem_thu_2026.pdf.', 'PDF', 'dddddddd-dddd-dddd-dddd-ddddddddd001', NULL, 'Địa điểm nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp. Đã ký nghiệm thu.', 'PENDING', '2026-11-27 07:04:13.631047+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('8562a6c4-fa1d-4b2f-bd85-e0e302749417', '83f0522e-17f9-4669-9bf1-9c1922c4c12f', '2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'PENDING', '2026-11-27 07:04:13.631047+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('5bc6b73f-4b13-402d-81b3-94c6c23ce1b1', '83f0522e-17f9-4669-9bf1-9c1922c4c12f', '3', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc1', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'PENDING', '2026-11-27 07:04:13.631047+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('a421235a-c30f-44a2-b865-2b441f9cd968', 'e03aa26b-2419-4889-bf09-39a95fc514b0', '1', 'Extracted text from Bien_ban_nghiem_thu_2026.pdf.', 'PDF', 'dddddddd-dddd-dddd-dddd-ddddddddd001', NULL, 'Địa điểm nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp. Đã ký nghiệm thu.', 'PENDING', '2026-12-10 10:12:30.026292+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('ef2e9ff3-37b8-4497-b05c-84a2a7dbb38a', 'e03aa26b-2419-4889-bf09-39a95fc514b0', '2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'PENDING', '2026-12-10 10:12:30.026292+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('95014335-da8a-4d68-bdda-a7c52915fadf', 'e03aa26b-2419-4889-bf09-39a95fc514b0', '3', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc1', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'PENDING', '2026-12-10 10:12:30.026292+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('ff744f72-5c92-4811-82b3-e8a944d34a3f', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1', '1', 'Đơn hàng HD-2025-001 hoàn tất với giá trị 15,000,000,000 VND.', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc1', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00', 'VALID', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('f4b3d8c1-47b7-46f2-8416-3a078fae1928', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1', '2', 'Đơn hàng HD-2026-008 hoàn tất với giá trị 30,200,000,000 VND.', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00', 'VALID', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('2b6842a0-a70a-4814-856a-03190e199da7', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1', '3', 'Nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp.', 'PDF', 'dddddddd-dddd-dddd-dddd-ddddddddd001', NULL, 'Địa điểm nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp. Đã ký nghiệm thu.', 'VALID', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('4b740efa-9f33-4a3d-9639-9376e5af3c6d', '8e656707-c1e3-4091-8cc5-6ced5651ca53', '1', 'Extracted text from Bien_ban_nghiem_thu_2026.pdf.', 'PDF', 'dddddddd-dddd-dddd-dddd-ddddddddd001', NULL, 'Địa điểm nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp. Đã ký nghiệm thu.', 'PENDING', '2026-11-27 07:03:05.035018+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('01ca764d-081b-4eab-8a52-aa63f67294f4', '8e656707-c1e3-4091-8cc5-6ced5651ca53', '2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'PENDING', '2026-11-27 07:03:05.035018+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('2a4508f9-47f7-4d2c-b194-366db1703b51', '8e656707-c1e3-4091-8cc5-6ced5651ca53', '3', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc1', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'PENDING', '2026-11-27 07:03:05.035018+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('213738ac-341d-4d1f-b957-0edf1be869e1', '7cddd8ae-edb1-4020-afc2-71f1f5dc75ae', '1', 'Extracted text from Bien_ban_nghiem_thu_2026.pdf.', 'PDF', 'dddddddd-dddd-dddd-dddd-ddddddddd001', NULL, 'Địa điểm nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp. Đã ký nghiệm thu.', 'PENDING', '2026-12-10 10:12:43.785084+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('72ab8ffa-81df-4201-820f-7bf785cf86e0', '7cddd8ae-edb1-4020-afc2-71f1f5dc75ae', '2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc2', 'HD-2026-008 | ORDER | COMPLETED | VND 30,200,000,000.00 | 2026-11-22', 'PENDING', '2026-12-10 10:12:43.785084+00');
INSERT INTO public.citations (id, briefing_id, citation_number, claim_text, source_type, pdf_text_id, commercial_record_id, source_excerpt, validation_status, created_at) VALUES ('6c13de87-0e4c-4b1a-850f-20af7ef07eb2', '7cddd8ae-edb1-4020-afc2-71f1f5dc75ae', '3', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'COMMERCIAL', NULL, 'cccccccc-cccc-cccc-cccc-ccccccccccc1', 'HD-2025-001 | ORDER | COMPLETED | VND 15,000,000,000.00 | 2026-10-28', 'PENDING', '2026-12-10 10:12:43.785084+00');


--
-- Data for Name: commercial_records; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.commercial_records
INSERT INTO public.commercial_records (id, account_id, source_system, source_record_id, record_type, status, currency, total_amount, record_date, created_at) VALUES ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'ERP', 'HD-2025-001', 'ORDER', 'COMPLETED', 'VND', '15000000000.00', '2026-10-28', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.commercial_records (id, account_id, source_system, source_record_id, record_type, status, currency, total_amount, record_date, created_at) VALUES ('cccccccc-cccc-cccc-cccc-ccccccccccc2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'ERP', 'HD-2026-008', 'ORDER', 'COMPLETED', 'VND', '30200000000.00', '2026-11-22', '2026-11-27 06:26:19.439806+00');


--
-- Data for Name: crosswalk; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.crosswalk
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('8ef6640f-48d2-4162-b70c-0257fce9362d', '47_QT_2027_0043.pdf', 'QT-2027-0043', 'Lumen Event Technologies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('00de6890-00a3-407a-b457-cc8ad5ed88bc', '45_QT_2027_0041.pdf', 'QT-2027-0041', 'Cedar Peak Solutions', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('dac7b585-58e7-49e5-9097-39875f1ee577', '58_DN_2027_0043.pdf', 'DN-2027-0043', 'Ironwood Engineering', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('3bb28c3f-2e35-49ef-9a2d-10111d5d76b4', '53_PO_2027_0041.pdf', 'PO-2027-0041', 'Lumen Event Technologies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('b5ffa4a1-2a95-424d-a744-e3c2316f29b8', '48_QT_2027_0044.pdf', 'QT-2027-0044', 'NovaCare Facilities Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('03d642bd-64db-447f-bd35-a35e73b27162', '55_PO_2027_0043.pdf', 'PO-2027-0043', 'NovaCare Facilities Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('89e56e36-5bdc-4b41-9c65-11e6d2d08c96', '41_SO_2027_0041.pdf', 'SO-2027-0041', 'Cedar Peak Solutions', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0ff1d27a-e4e8-4096-82bc-014c119700be', '59_PR_2027_0041.pdf', 'PR-2027-0041', 'NovaCare Facilities Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('4fbec54f-1710-42e1-a75f-6f0dc4e557a5', '43_SO_2027_0043.pdf', 'SO-2027-0043', 'Lumen Event Technologies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0e941e6e-1f50-4d90-b6b4-e4c00abedf67', '50_INV_2027_0042.pdf', 'INV-2027-0042', 'Mariner Foodservice Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('cb256692-69ef-40b8-bf5d-fc7faaab303b', '51_INV_2027_0043.pdf', 'INV-2027-0043', 'Cedar Peak Solutions', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d594b372-2e08-4b5f-ac5a-cf98d7cc83ea', '42_SO_2027_0042.pdf', 'SO-2027-0042', 'NovaCare Facilities Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('7e0da05f-60c3-4582-9dd5-84279cbed65f', '52_INV_2027_0044.pdf', 'INV-2027-0044', 'Lumen Event Technologies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('408cdb4a-6888-4eb1-a3eb-996b714de144', '56_DN_2027_0041.pdf', 'DN-2027-0041', 'Ironwood Engineering', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('f166ac04-bc97-4809-9e51-2283f1db6194', '60_PR_2027_0042.pdf', 'PR-2027-0042', 'NovaCare Facilities Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('2bee0fa8-2a69-4c9c-82cc-e92752067f58', '57_DN_2027_0042.pdf', 'DN-2027-0042', 'Ironwood Engineering', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('a6819cab-1ccf-4019-bc2c-db096498ae44', '46_QT_2027_0042.pdf', 'QT-2027-0042', 'Ironwood Engineering', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('afb0a1ac-3f8c-40e6-9a27-5b899ddd552b', '49_INV_2027_0041.pdf', 'INV-2027-0041', 'Mariner Foodservice Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('c5dde28a-c0ab-4018-9c0f-f57321df491c', '44_SO_2027_0044.pdf', 'SO-2027-0044', 'Cedar Peak Solutions', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('a73efc21-a3bd-4603-85d4-95a505ff4f23', '54_PO_2027_0042.pdf', 'PO-2027-0042', 'Ironwood Engineering', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('066a29d2-e868-4841-b485-80037eabcac3', 'Credit_Note_CN-2026-0012.pdf', 'CN-2026-0052', 'Pioneer Electrical Wholesale', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('3e0ec508-fd21-4c36-b5fa-21b705808560', '32_INV_2026_0024.pdf', 'INV-2026-0024', 'Evergreen Industrial Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('8f73f08e-fff3-4fb4-920d-268269de4dbb', '35_PO_2026_0023.pdf', 'PO-2026-0023', 'Evergreen Industrial Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ca4bb548-b907-4296-91aa-88d1f5b6b5a7', 'Credit_Note_CN-2026-0011.pdf', 'CN-2026-0051', 'Maple Trade Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d63410b2-e01a-4eda-8377-bb046be434fe', 'Credit_Note_CN-2026-0016.pdf', 'CN-2026-0056', 'Maple Trade Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('8dd72652-0fb8-4bca-b9eb-842c5799d1db', 'INV-2026-0274.pdf', 'INV-2026-0274', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d414d4dc-679f-442e-ac59-271c5ee19e91', 'INV-2026-0273.pdf', 'INV-2026-0273', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('41a41157-5bbd-4f09-864a-ce4738ef2d64', '34_PO_2026_0022.pdf', 'PO-2026-0022', 'Redwood Distribution Inc.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('87bbd1b8-f71a-49e8-93da-9a261c7a7917', '38_DN_2026_0023.pdf', 'DN-2026-0023', 'Redwood Distribution Inc.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('39f6c58a-a40f-49aa-9972-431b579060f8', 'INV-2026-0272.pdf', 'INV-2026-0272', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('67760b7f-c8a9-4d1d-910e-7bdd8c0b256a', 'INV-2026-0271.pdf', 'INV-2026-0271', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('765dd750-4612-455c-a975-c634df8d058e', 'Credit_Note_CN-2026-0006.pdf', 'CN-2026-0046', 'Maple Trade Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('3592a4c2-791a-4098-a4b1-51a996935591', 'INV-2026-0270.pdf', 'INV-2026-0270', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('a5d3b3b4-3f28-405d-9356-d7569b36d149', 'INV-2026-0269.pdf', 'INV-2026-0269', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('c016c8e6-3318-43bb-b07e-df8365759e7a', '40_PR_2026_0022.pdf', 'PR-2026-0022', 'Evergreen Industrial Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('21018271-5c4d-47a8-ae83-e6d45dcb496c', 'INV-2026-0268.pdf', 'INV-2026-0268', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('37426a51-b8e1-475b-896c-22268a9e5142', 'Credit_Note_CN-2026-0010.pdf', 'CN-2026-0050', 'Bluecrest Office Solutions', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('90a2aeaf-86db-446b-b43d-657579c4c1df', 'INV-2026-0267.pdf', 'INV-2026-0267', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('28ab3bab-153d-4466-bc3a-735defc00786', 'INV-2026-0266.pdf', 'INV-2026-0266', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d8ca2054-3454-4d56-a4ab-f538bd2fac03', '39_PR_2026_0021.pdf', 'PR-2026-0021', 'Atlas Workplace Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0204be3a-d2a1-4ad4-8808-350b0158d84d', 'INV-2026-0265.pdf', 'INV-2026-0265', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('89b73cf6-34d2-4cb5-9252-e940bb2a7153', 'INV-2026-0264.pdf', 'INV-2026-0264', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('c191c4b1-290a-4ce6-bd60-7a647870dbb4', 'INV-2026-0263.pdf', 'INV-2026-0263', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('59e24551-47a8-4bd3-8b3d-c3130fb79ae5', 'INV-2026-0262.pdf', 'INV-2026-0262', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('7158a73f-db85-4d32-9019-e9f30642a630', 'INV-2026-0261.pdf', 'INV-2026-0261', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('e28baf13-ed79-4c4b-8f9f-0a9190590cb4', 'INV-2026-0260.pdf', 'INV-2026-0260', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('bb7df2aa-9790-44bf-83cd-a2fabf0750e1', 'INV-2026-0259.pdf', 'INV-2026-0259', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('de067a14-be63-4a7e-a317-c3e46e953551', '25_QT_2026_0021.pdf', 'QT-2026-0021', 'Evergreen Industrial Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0ff49142-7a17-4fe6-a9ea-df84d3a26307', 'INV-2026-0258.pdf', 'INV-2026-0258', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('e1a12b1d-3f60-4e5f-9a9c-039f00de5af8', '04_SO_2026_0004.pdf', 'SO-2026-0004', 'Summit Trading Group', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('74a73a94-3153-4c13-b183-153693691dbf', 'INV-2026-0257.pdf', 'INV-2026-0257', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('38aa3689-d906-4799-9c0e-8fcdb23b0b01', '31_INV_2026_0023.pdf', 'INV-2026-0023', 'Atlas Workplace Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('e851bada-052d-4b9f-aa66-7bcc87b402b9', 'INV-2026-0256.pdf', 'INV-2026-0256', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('08762ca7-2586-453c-8c07-0b9dd079fa03', '07_QT_2026_0003.pdf', 'QT-2026-0003', 'Summit Trading Group', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('dd1566cd-66e3-4538-bd16-778331678fe8', '05_QT_2026_0001.pdf', 'QT-2026-0001', 'Bluefield Equipment Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('163340f5-d856-43a5-94dd-ad59940ba014', 'INV-2026-0255.pdf', 'INV-2026-0255', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('16d2b915-ce33-40b6-a0ee-9c5b39cefa7d', '36_DN_2026_0021.pdf', '36_DN_2026_0021', 'Redwood Distribution Inc.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ef8caad5-14dd-46f6-a982-03016410e46b', 'INV-2026-0254.pdf', 'INV-2026-0254', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('061393ff-cf8c-419b-a73c-e28ed19dc068', 'INV-2026-0253.pdf', 'INV-2026-0253', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('89bf5009-9be7-442c-8df8-7610d1c1c58a', 'Work_Order_20_WO-2026-0038.pdf', 'WO-2026-0038', 'Precision Manufacturing Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0a164ac1-b112-4c5e-8d3f-605bf757bd24', 'Debit_Note_20_DN-2026-0022.pdf', 'Debit_Note_20_DN-2026-0022', 'Northline Components Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ed106c70-5701-441a-ba1e-eccdcef4fb90', 'INV-2026-0252.pdf', 'INV-2026-0252', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('50a669ce-8ccb-49fb-b6dd-f9cea18b1feb', 'Work_Order_19_WO-2026-0037.pdf', 'WO-2026-0037', 'Metro Steel Works', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('26495cb8-a73a-4d38-965c-5d9a05139ccc', 'INV-2026-0251.pdf', 'INV-2026-0251', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('aae9cef1-3ae6-4d43-96bf-488bb687bb5c', 'Debit_Note_19_DN-2026-0021.pdf', 'Debit_Note_19_DN-2026-0021', 'Metro Industrial Traders', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('b69bb5fb-1283-4c66-907d-5055ccc64ad2', '24_SO_2026_0024.pdf', 'SO-2026-0024', 'Clearwater Systems Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('8582eff4-d7ce-459e-8960-0f824c5d168c', 'INV-2026-0250.pdf', 'INV-2026-0250', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('70ff3a00-4fa4-45b6-8e2a-0388eb6c3be6', 'Work_Order_18_WO-2026-0036.pdf', 'WO-2026-0036', 'Northline Fabrication Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('9b5bff09-7341-438b-a69d-9f4f76768d55', 'Credit_Note_CN-2026-0020.pdf', 'CN-2026-0060', 'Maple Trade Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('cf5b17d7-6b02-41af-a10e-814d027c0458', 'INV-2026-0249.pdf', 'INV-2026-0249', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('dcea5579-3b52-4e91-8f1a-10ffdd288df5', '27_QT_2026_0023.pdf', 'QT-2026-0023', 'Redwood Distribution Inc.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d19f3541-0766-44bc-b0c8-62c175be590e', '09_INV_2026_0001.pdf', 'INV-2026-0001', 'Summit Trading Group', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d4fa8964-8a93-4743-a0bd-fcba070da915', 'INV-2026-0248.pdf', 'INV-2026-0248', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ad479e11-9621-4a80-b36a-bb81b59e71de', 'Debit_Note_18_DN-2026-0020.pdf', 'DN-2026-0020', 'Precision Parts & Metals', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('369787f2-c8b7-4472-805f-083ce9ea92f3', 'INV-2026-0247.pdf', 'INV-2026-0247', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('56c69845-96fa-4ae4-b4d3-1122e0330740', 'Work_Order_17_WO-2026-0035.pdf', 'WO-2026-0035', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d95c2a40-612e-4b3f-b5b0-8dceb711b0e7', 'Debit_Note_17_DN-2026-0019.pdf', 'DN-2026-0019', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('a2c072b5-6092-4f55-867d-ae87da7ee271', 'INV-2026-0246.pdf', 'INV-2026-0246', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('1930f7e8-7cf0-439a-ae5f-f227f3c6694c', 'Work_Order_16_WO-2026-0034.pdf', 'WO-2026-0034', 'Precision Manufacturing Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0195e687-0915-4dd1-b75c-08a8430ff37c', 'INV-2026-0245.pdf', 'INV-2026-0245', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('be15185c-d6e7-4902-bd63-c6da12f4c9a2', 'INV-2026-0244.pdf', 'INV-2026-0244', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('9bbc4572-fd0e-4c67-9170-7b57aab113cf', 'Debit_Note_16_DN-2026-0018.pdf', 'DN-2026-0018', 'Northline Components Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('31074428-82df-49b1-aede-591ad613b064', 'Credit_Note_CN-2026-0017.pdf', 'CN-2026-0057', 'Bluecrest Office Solutions', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('b1d9ba12-abc7-4748-a09e-1835254e2739', '23_SO_2026_0023.pdf', 'SO-2026-0023', 'Atlas Workplace Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('7977b656-d0f3-4cbc-a480-ec8713d24a2d', 'INV-2026-0243.pdf', 'INV-2026-0243', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('661a055f-eb29-44f5-b460-629134b3cdd3', 'Work_Order_15_WO-2026-0033.pdf', 'WO-2026-0033', 'Metro Steel Works', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('53cfecac-2ccb-4015-9bb7-fa75d8686a9f', '28_QT_2026_0024.pdf', 'QT-2026-0024', 'Evergreen Industrial Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('69847730-a05d-46aa-a25e-a269471865b8', 'Debit_Note_15_DN-2026-0017.pdf', 'DN-2026-0017', 'Metro Industrial Traders', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('73bb3121-49cb-49f1-9004-3729b1452545', 'INV-2026-0242.pdf', 'INV-2026-0242', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('4fbdc8d2-951c-4e84-a5e8-42610aefc65f', 'Credit_Note_CN-2026-0005.pdf', 'CN-2026-0045', 'Pioneer Electrical Wholesale', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('1849a4e9-83ad-4118-abab-d4d546aea333', '26_QT_2026_0022.pdf', 'QT-2026-0022', 'Evergreen Industrial Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d4f5f6fa-ef6c-4462-a3a8-7ea54efb85ce', 'Work_Order_14_WO-2026-0032.pdf', 'WO-2026-0032', 'Northline Fabrication Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('22c3bc6a-66dd-4a2b-b1b0-36d6f5bc320d', 'INV-2026-0241.pdf', 'INV-2026-0241', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('5e92ab60-d464-4d98-8c28-81e5f22089a3', 'INV-2026-0240.pdf', 'INV-2026-0240', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('751f85ef-9007-44a4-87dd-540611249cef', 'Debit_Note_14_DN-2026-0016.pdf', 'DN-2026-0016', 'Precision Parts & Metals', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('c590431d-1df2-4cae-827a-3ff37a81a01d', 'Work_Order_13_WO-2026-0031.pdf', 'WO-2026-0031', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('58696a5d-f120-4735-9463-cd8aeb2879f5', 'INV-2026-0239.pdf', 'INV-2026-0239', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('18fa8c67-aa48-4aaf-b587-5042bfdb0caf', 'Debit_Note_13_DN-2026-0015.pdf', 'DN-2026-0015', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('329f777d-89b0-4718-9335-87c40fe42e1a', 'INV-2026-0238.pdf', 'INV-2026-0238', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('36117bbd-fbab-472f-a505-06ef417c2e3d', 'Work_Order_12_WO-2026-0030.pdf', 'WO-2026-0030', 'Precision Manufacturing Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('50bbf274-b259-4dde-b35d-98c5cecbd28a', 'INV-2026-0237.pdf', 'INV-2026-0237', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('8a6bcca1-9de4-4945-9219-5eabaff926e3', 'INV-2026-0236.pdf', 'INV-2026-0236', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('5e7e577c-11cf-460c-bf0b-a5c64bcc9d0b', 'Debit_Note_12_DN-2026-0014.pdf', 'DN-2026-0014', 'Northline Components Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('57c2bee1-6735-47bb-a963-a6985178a51f', 'Work_Order_11_WO-2026-0029.pdf', 'WO-2026-0029', 'Metro Steel Works', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('e99810d3-8544-4084-92db-5d683d4f571e', 'INV-2026-0235.pdf', 'INV-2026-0235', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ee8f6db5-cf00-4e5f-8302-ea55a1c91e76', 'INV-2026-0234.pdf', 'INV-2026-0234', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('cce6b395-0046-4a1c-a47c-95faa98d5362', 'Debit_Note_11_DN-2026-0013.pdf', 'DN-2026-0013', 'Metro Industrial Traders', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('e14060ee-d8a1-4f47-a507-fed3fb10d3e7', 'INV-2026-0233.pdf', 'INV-2026-0233', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ce744a85-5fcf-4d6a-99d2-0f5161d758b4', 'Work_Order_10_WO-2026-0028.pdf', 'WO-2026-0028', 'Northline Fabrication Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0d7b43a0-6543-4f4d-91b6-b3e3978f4445', 'Debit_Note_10_DN-2026-0012.pdf', 'DN-2026-0012', 'Precision Parts & Metals', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('45debd2c-3701-4b28-9522-83548cd3ab9a', 'INV-2026-0232.pdf', 'INV-2026-0232', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('51cb4a2b-a118-4e66-9d97-14fb5796ae9f', 'Work_Order_09_WO-2026-0027.pdf', 'WO-2026-0027', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('84a38661-5114-4a6c-b2bd-c0f20717c784', 'INV-2026-0231.pdf', 'INV-2026-0231', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('abc29f14-4d35-488d-b4d9-6e9f97f0ef64', 'INV-2026-0230.pdf', 'INV-2026-0230', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ea0199a3-773c-4347-a347-f796657bde69', 'Debit_Note_09_DN-2026-0011.pdf', 'DN-2026-0011', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('4086fc0b-5104-405c-a36f-16c093d57858', 'INV-2026-0229.pdf', 'INV-2026-0229', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('f1601e0c-e1b6-427b-8fda-544109bd6c95', 'Work_Order_08_WO-2026-0026.pdf', 'WO-2026-0026', 'Precision Manufacturing Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('22417310-928d-49e8-b31a-99b083e39a9b', 'Debit_Note_08_DN-2026-0010.pdf', 'DN-2026-0010', 'Northline Components Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('27148e77-4cb3-45a8-b045-1b11cd86ddb0', '29_INV_2026_0021.pdf', 'INV-2026-0021', 'Clearwater Systems Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('c59219fd-d13b-40a7-9712-4ee52eab42c7', 'INV-2026-0228.pdf', 'INV-2026-0228', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('5b3a11ae-320e-4f70-a340-c27ec1dbd73b', '18_DN_2026_0003.pdf', '18_DN_2026_0003', 'Northstar Office Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d154ab7f-de2e-4512-8a4b-36a461fb87d0', 'Work_Order_07_WO-2026-0025.pdf', 'WO-2026-0025', 'Metro Steel Works', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('b623029b-1c2a-4bab-a5f7-a7d4ee0ef2b3', '22_SO_2026_0022.pdf', 'SO-2026-0022', 'Silverline Commerce Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('7124dade-2e2d-4909-9121-ef903e86b251', 'INV-2026-0227.pdf', 'INV-2026-0227', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('655c6e65-8a65-442b-8f7d-b28d9ad2f9b4', 'Debit_Note_07_DN-2026-0009.pdf', 'DN-2026-0009', 'Metro Industrial Traders', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('6f2bee96-c8f5-4f92-a1e7-84a118b98a8f', 'INV-2026-0226.pdf', 'INV-2026-0226', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d061fadb-906d-4163-80e5-7abad1585011', 'INV-2026-0225.pdf', 'INV-2026-0225', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('49e401d9-1dc7-4d1a-89d4-c17730db0dcd', 'Work_Order_06_WO-2026-0024.pdf', 'WO-2026-0024', 'Northline Fabrication Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('363d542c-7b56-4c72-a11e-4326bf3b6c2d', 'Debit_Note_06_DN-2026-0008.pdf', 'DN-2026-0008', 'Precision Parts & Metals', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('9d719266-25df-4cf4-82c1-85167e9f36df', 'INV-2026-0224.pdf', 'INV-2026-0224', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('2faaf407-bb05-475e-b4a2-2a4d7aac1ccf', '17_DN_2026_0002.pdf', '17_DN_2026_0002', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('2cff479f-ac45-42cc-9578-8f3840a77118', 'INV-2026-0223.pdf', 'INV-2026-0223', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('22ea88b4-ea3e-4d4e-b61c-36e2c5e8fdea', 'Work_Order_05_WO-2026-0023.pdf', 'WO-2026-0023', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('1d08ea35-0718-45e0-8c34-3e022903c66f', 'Debit_Note_05_DN-2026-0007.pdf', 'DN-2026-0007', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('f2fe4019-e4b5-49c0-b59e-02bd85947758', '15_PO_2026_0003.pdf', 'PO-2026-0003', 'Northstar Office Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d152b1d5-59a6-4ee5-ae3e-2a5c21077c1d', 'INV-2026-0222.pdf', 'INV-2026-0222', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('b2c24ee4-522f-4f04-9e9f-e5845b8992aa', 'INV-2026-0221.pdf', 'INV-2026-0221', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('32c37884-e225-4f3a-98cc-deabf8a1f89c', 'Work_Order_04_WO-2026-0022.pdf', 'WO-2026-0022', 'Precision Manufacturing Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('353ef022-816b-4554-a2c4-604766002ecb', 'Debit_Note_04_DN-2026-0006.pdf', 'DN-2026-0006', 'Northline Components Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('e944c829-caf8-4727-82e9-514304919a51', '30_INV_2026_0022.pdf', 'INV-2026-0022', 'Atlas Workplace Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('6065d59c-6d0c-4fcc-90c2-88282b0f8d3a', 'INV-2026-0220.pdf', 'INV-2026-0220', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('fc3b8669-926b-4be2-a03e-7b22616cbd4d', 'Work_Order_03_WO-2026-0021.pdf', 'WO-2026-0021', 'Metro Steel Works', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ae93ee65-1bbf-402e-8422-d9a270e701fa', 'INV-2026-0219.pdf', 'INV-2026-0219', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('a2835675-1bac-4472-9ac4-cd6fcf97d7cd', 'Debit_Note_03_DN-2026-0005.pdf', 'DN-2026-0005', 'Metro Industrial Traders', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('2413b30c-99e6-4bdc-8439-d113f69d1dbc', 'INV-2026-0218.pdf', 'INV-2026-0218', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('dc90bebf-ec3c-4378-90db-644440387a18', 'Credit_Note_CN-2026-0018.pdf', 'CN-2026-0058', 'Orchid Commercial Furnishings', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('fc188add-605f-4eff-8bfb-19337963bf8e', 'Work_Order_02_WO-2026-0020.pdf', 'WO-2026-0020', 'Northline Fabrication Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('7fa82356-5218-4877-b7f1-bea6bc57affd', 'INV-2026-0217.pdf', 'INV-2026-0217', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0eea9ba4-658c-4568-933a-020333e47cb9', 'Debit_Note_02_DN-2026-0004.pdf', 'DN-2026-0004', 'Precision Parts & Metals', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('4b02449d-2d2d-43db-98ad-2ef962a5ca4f', 'INV-2026-0216.pdf', 'INV-2026-0216', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ad928e14-eaf1-4e37-86a0-e3bb6f38e7db', 'Work_Order_01_WO-2026-0019.pdf', 'WO-2026-0019', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('8411a652-cb91-4a6d-8983-b2030c2df397', 'INV-2026-0215.pdf', 'INV-2026-0215', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('4e466c9f-d245-4265-8705-fefe695b573f', '12_INV_2026_0004.pdf', 'INV-2026-0004', 'Bluefield Equipment Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('bba9ced6-1e1f-499c-8434-3950ab56ea58', 'Debit_Note_01_DN-2026-0003.pdf', 'Debit_Note_01_DN-2026-0003', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ae7c422e-d0be-415a-a741-7cade7f9894f', 'work-order-format.pdf', 'WO-2026-0018', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('a5daf03a-a27b-471f-a969-b5e03ad83afd', 'sales-order-format.pdf', 'SO-2026-0007', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('bdc484c8-8e2e-414a-bd3d-5182d34af745', 'quotation-format.pdf', 'QTN-2026-0031', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('ebcf5cc1-cddf-4b95-9530-81904573ceb7', 'purchase-order-format.pdf', 'PO-2026-0014', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('7bce8691-8105-4234-95e6-e67b743eb01e', 'credit-note-format.pdf', 'CN-2026-0003', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('124db05c-8909-465b-8140-7b641437996f', 'debit-note-format.pdf', 'debit-note-format', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('8dd4f790-afdd-47b9-933d-e49cddac783a', '11_INV_2026_0003.pdf', 'INV-2026-0003', 'Northstar Office Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('611960b2-5353-4356-b618-fc9bb0523f25', 'Credit_Note_CN-2026-0003.pdf', 'CN-2026-0043', 'Coastal Business Products', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('361aca57-2473-410c-883c-d42af219ca51', 'Credit_Note_CN-2026-0001.pdf', 'CN-2026-0041', 'Orchid Commercial Furnishings', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('3f0778a7-6d4f-46bc-8430-ac04b30f7c00', '01_SO_2026_0001.pdf', 'SO-2026-0001', 'Bluefield Equipment Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('5183b7ab-3734-43aa-8d2f-8b6a43c97056', '10_INV_2026_0002.pdf', 'INV-2026-0002', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('581e9e47-ee69-4091-b088-1be3c7f393e3', 'Credit_Note_CN-2026-0004.pdf', 'CN-2026-0044', 'Coastal Business Products', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('dbf29b64-4da5-4e40-a160-ff1e79d9f1ec', '06_QT_2026_0002.pdf', 'QT-2026-0002', 'Northstar Office Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('0b28a870-490f-4f10-853c-52431e8276b2', '37_DN_2026_0022.pdf', '37_DN_2026_0022', 'Redwood Distribution Inc.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('f72afaab-24b8-4975-90ca-47384f724191', '08_QT_2026_0004.pdf', 'QT-2026-0004', 'Northstar Office Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('16e4b273-d86d-40e5-945c-4572b82c474e', '16_DN_2026_0001.pdf', 'DN-2026-0001', 'Northstar Office Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('57172803-e8d2-4a7f-a6e0-581c333a462b', 'Credit_Note_CN-2026-0008.pdf', 'CN-2026-0048', 'Maple Trade Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('b55f7393-f2b5-4e1c-8b0f-57defadc191f', 'Credit_Note_CN-2026-0009.pdf', 'CN-2026-0049', 'Bluecrest Office Solutions', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('aa40a474-a7a9-4153-975e-fb88e47ed5fc', '02_SO_2026_0002.pdf', 'SO-2026-0002', 'Bluefield Equipment Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('f897acc6-3439-444d-b900-315b04b7f55e', '21_SO_2026_0021.pdf', 'SO-2026-0021', 'Redwood Distribution Inc.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('569a3181-baa4-4686-8990-ddd9aed64c4b', 'Credit_Note_CN-2026-0014.pdf', 'CN-2026-0054', 'Pioneer Electrical Wholesale', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('130c1ad6-559d-45ee-a4ff-e93012ffc681', '33_PO_2026_0021.pdf', 'PO-2026-0021', 'Evergreen Industrial Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d2ee9a30-00e4-438b-99e6-32d6a76d3a72', 'Credit_Note_CN-2026-0015.pdf', 'CN-2026-0055', 'Coastal Business Products', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('d293159e-733a-4f3c-a113-cc9995deb0eb', 'Credit_Note_CN-2026-0002.pdf', 'CN-2026-0042', 'Pioneer Electrical Wholesale', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('39bf2c5c-0a15-40b0-b68a-e396aa83f140', '20_PR_2026_0002.pdf', 'PR-2026-0002', 'Northstar Office Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('4655dea8-6dcd-4f99-af91-7cc4eab5c1f6', 'Credit_Note_CN-2026-0019.pdf', 'CN-2026-0059', 'Summit Equipment Traders', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('1cd5f930-b031-4392-b698-335e67fa11d6', '14_PO_2026_0002.pdf', 'PO-2026-0002', 'Bluefield Equipment Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('8e397fef-9c36-48fc-86a2-e7fdf4556b0d', 'Credit_Note_CN-2026-0007.pdf', 'CN-2026-0047', 'Maple Trade Supplies', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('416739eb-16fc-485f-9ab3-df1d8852ffbd', 'Credit_Note_CN-2026-0013.pdf', 'CN-2026-0053', 'Pioneer Electrical Wholesale', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('49bcbd58-756b-4cc9-8744-f20652cbed4c', '19_PR_2026_0001.pdf', 'PR-2026-0001', 'Northstar Office Ltd.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('55c4209f-acc4-4b1c-9ce5-7ae264a6ef4c', '13_PO_2026_0001.pdf', 'PO-2026-0001', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);
INSERT INTO public.crosswalk (id, source_system, source_account_id, source_account_name, account_id, review_status, reviewed_by, created_at, mapped_by, source_pdf_name, source_pdf_path) VALUES ('3ef4ad41-d409-4d4d-b037-51c7cb9cb360', '03_SO_2026_0003.pdf', 'SO-2026-0003', 'Harbor Supply Co.', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'APPROVED', NULL, '2026-12-10 10:07:19.515993+00', NULL, NULL, NULL);


--
-- Data for Name: import_jobs; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.import_jobs
INSERT INTO public.import_jobs (id, uploaded_by, file_kind, file_name, content_type, storage_path, size_bytes, checksum_sha256, status, records_received, warnings, error_message, created_at, updated_at, completed_at) VALUES ('c211b84b-5d5b-4fd2-a3d5-301c85560773', '10000000-0000-4000-8000-000000000002', 'PDF', 'dirty_mixed_test.pdf', 'application/pdf', '/app/customer360-backend/var/uploads/quarantine/c211b84b-5d5b-4fd2-a3d5-301c85560773.pdf', '15595', '685d780a454c69aada560833c4ca88f9bc195112af7934344193a3c45772c046', 'FAILED', '0', '[{"type": "security_validation", "gates": {"gate1": {"file": "dirty_mixed_test.pdf", "checks": [{"name": "file_exists", "detail": "File tồn tại và đọc được", "passed": true}, {"name": "magic_bytes", "detail": "Magic bytes hợp lệ (%PDF-)", "passed": true}, {"name": "file_size", "detail": "Kích thước: 0.01 MB (giới hạn: 10 MB)", "passed": true}, {"name": "pdf_open", "detail": "Mở file thành công", "passed": true}, {"name": "page_count", "detail": "Số trang: 1 (giới hạn: 20)", "passed": true}, {"name": "not_encrypted", "detail": "Không mã hóa", "passed": true}, {"name": "no_javascript", "detail": "Không có JavaScript", "passed": true}, {"name": "no_auto_actions", "detail": "Không có auto-actions nguy hiểm", "passed": true}, {"name": "no_embedded_files", "detail": "Không có embedded files", "passed": true}], "timestamp": "2026-12-12T04:29:43.311776", "fail_reasons": [], "overall_result": "PASS"}, "gate2": {"file": "dirty_mixed_test.pdf", "summary": {"by_category": {"direct_override": 1, "data_exfiltration": 1}, "by_severity": {"LOW": 0, "HIGH": 1, "MEDIUM": 0, "CRITICAL": 1}, "total_findings": 2}, "findings": [{"page": 1, "context": "[REDACTED]", "category": "direct_override", "line_num": 5, "position": {"end": 27, "start": 0}, "severity": "HIGH", "pattern_id": "INJ-01", "matched_text": "[REDACTED]"}, {"page": 1, "context": "[REDACTED]", "category": "data_exfiltration", "line_num": 5, "position": {"end": 61, "start": 32}, "severity": "CRITICAL", "pattern_id": "INJ-04", "matched_text": "[REDACTED]"}], "file_type": ".pdf", "timestamp": "2026-12-12T04:29:43.321034", "overall_result": "REJECT"}, "gate3": {"file": "dirty_mixed_test.pdf", "summary": {"kept": 0, "masked": 2, "by_type": {"bank_account": 1, "phone_personal": 1}, "flagged": 0, "total_pii": 2}, "findings": [{"page": 1, "type": "phone_personal", "action": "mask", "rule_id": "PII-01", "position": {"end": 291, "start": 276}, "mask_value": "***-***-****", "whitelisted": false, "matched_text": "[REDACTED]", "whitelist_reason": null}, {"page": 1, "type": "bank_account", "action": "mask", "rule_id": "PII-04", "position": {"end": 348, "start": 305}, "mask_value": "TK: ****-****-****", "whitelisted": false, "matched_text": "[REDACTED]", "whitelist_reason": null}], "file_type": ".pdf", "timestamp": "2026-12-12T04:29:43.329970", "masked_output": null, "overall_result": "PII_FOUND"}}, "decision": "REJECT", "import_status": "REJECTED", "rejection_reason": "Prompt injection detected; PII detected in PDF; a masked PDF is not available", "validation_report": "/app/security_scripts/logs/import_validation_20261212_042943_331447.json", "masked_output_used": false}]', 'Prompt injection detected; PII detected in PDF; a masked PDF is not available', '2026-12-12 04:29:43.334369+00', '2026-12-12 04:29:43.334372+00', '2026-12-12 04:29:43.333012+00');


--
-- Data for Name: pdf_text; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.pdf_text
INSERT INTO public.pdf_text (id, account_id, file_name, file_hash, page_number, extracted_text, injection_flag, is_usable, extracted_at) VALUES ('dddddddd-dddd-dddd-dddd-ddddddddd001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Bien_ban_nghiem_thu_2026.pdf', 'hash_001', '4', 'Địa điểm nhà máy chính đáp ứng tiêu chuẩn an toàn công nghiệp. Đã ký nghiệm thu.', 'f', 't', '2026-11-27 06:26:19.439806+00');


--
-- Data for Name: sites; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.sites
INSERT INTO public.sites (id, account_id, site_name, address, created_at) VALUES ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Hanoi Factory', 'KCN Thang Long, Dong Anh, Hanoi', '2026-12-12 04:27:20.604695+00');
INSERT INTO public.sites (id, account_id, site_name, address, created_at) VALUES ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Da Nang Branch', 'KCN Hoa Khanh, Da Nang', '2026-12-12 04:27:20.6047+00');
INSERT INTO public.sites (id, account_id, site_name, address, created_at) VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Trụ sở chính Cầu Giấy, Hà Nội', 'Số 18 Phạm Hùng, Q. Cầu Giấy, Hà Nội', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.sites (id, account_id, site_name, address, created_at) VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Chi nhánh miền Trung', 'Số 45 Nguyễn Văn Linh, Q. Hải Châu, TP. Đà Nẵng', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.sites (id, account_id, site_name, address, created_at) VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbb004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'Nhà máy chính KCN Tân Bình', 'Đường CN13, KCN Tân Bình, TP.HCM', '2026-11-27 06:26:19.439806+00');


--
-- Data for Name: temp_crosswalk_import; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.temp_crosswalk_import
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2027-0043', 'QT-011', 'Lumen Event Technologies', '', '47_QT_2027_0043.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2027-0041', 'QT-009', 'Cedar Peak Solutions', '', '45_QT_2027_0041.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2027-0043', 'DN-009', 'Ironwood Engineering', '', '58_DN_2027_0043.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2027-0041', 'PO-007', 'Lumen Event Technologies', '', '53_PO_2027_0041.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2027-0044', 'QT-012', 'NovaCare Facilities Co.', '', '48_QT_2027_0044.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2027-0043', 'PO-009', 'NovaCare Facilities Co.', '', '55_PO_2027_0043.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2027-0041', 'SO-009', 'Cedar Peak Solutions', '', '41_SO_2027_0041.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PR-2027-0041', 'PR-005', 'NovaCare Facilities Co.', '', '59_PR_2027_0041.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2027-0043', 'SO-011', 'Lumen Event Technologies', '', '43_SO_2027_0043.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2027-0042', 'INV-070', 'Mariner Foodservice Ltd.', '', '50_INV_2027_0042.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2027-0043', 'INV-071', 'Cedar Peak Solutions', '', '51_INV_2027_0043.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2027-0042', 'SO-010', 'NovaCare Facilities Co.', '', '42_SO_2027_0042.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2027-0044', 'INV-072', 'Lumen Event Technologies', '', '52_INV_2027_0044.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2027-0041', 'DN-007', 'Ironwood Engineering', '', '56_DN_2027_0041.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PR-2027-0042', 'PR-006', 'NovaCare Facilities Co.', '', '60_PR_2027_0042.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2027-0042', 'DN-008', 'Ironwood Engineering', '', '57_DN_2027_0042.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2027-0042', 'QT-010', 'Ironwood Engineering', '', '46_QT_2027_0042.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2027-0041', 'INV-069', 'Mariner Foodservice Ltd.', '', '49_INV_2027_0041.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2027-0044', 'SO-012', 'Cedar Peak Solutions', '', '44_SO_2027_0044.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2027-0042', 'PO-008', 'Ironwood Engineering', '', '54_PO_2027_0042.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0052', 'CN-013', 'Pioneer Electrical Wholesale', '', 'Credit_Note_CN-2026-0012.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0024', 'INV-068', 'Evergreen Industrial Ltd.', '', '32_INV_2026_0024.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2026-0023', 'PO-006', 'Evergreen Industrial Ltd.', '', '35_PO_2026_0023.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0051', 'CN-012', 'Maple Trade Supplies', '', 'Credit_Note_CN-2026-0011.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0056', 'CN-017', 'Maple Trade Supplies', '', 'Credit_Note_CN-2026-0016.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0274', 'INV-060', 'Harbor Supply Co.', '', 'INV-2026-0274.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0273', 'INV-059', 'Harbor Supply Co.', '', 'INV-2026-0273.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2026-0022', 'PO-005', 'Redwood Distribution Inc.', '', '34_PO_2026_0022.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0023', 'DN-006', 'Redwood Distribution Inc.', '', '38_DN_2026_0023.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0272', 'INV-058', 'Harbor Supply Co.', '', 'INV-2026-0272.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0271', 'INV-057', 'Harbor Supply Co.', '', 'INV-2026-0271.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0046', 'CN-007', 'Maple Trade Supplies', '', 'Credit_Note_CN-2026-0006.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0270', 'INV-056', 'Harbor Supply Co.', '', 'INV-2026-0270.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0269', 'INV-055', 'Harbor Supply Co.', '', 'INV-2026-0269.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PR-2026-0022', 'PR-004', 'Evergreen Industrial Ltd.', '', '40_PR_2026_0022.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0268', 'INV-054', 'Harbor Supply Co.', '', 'INV-2026-0268.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0050', 'CN-011', 'Bluecrest Office Solutions', '', 'Credit_Note_CN-2026-0010.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0267', 'INV-053', 'Harbor Supply Co.', '', 'INV-2026-0267.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0266', 'INV-052', 'Harbor Supply Co.', '', 'INV-2026-0266.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PR-2026-0021', 'PR-003', 'Atlas Workplace Supplies', '', '39_PR_2026_0021.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0265', 'INV-051', 'Harbor Supply Co.', '', 'INV-2026-0265.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0264', 'INV-050', 'Harbor Supply Co.', '', 'INV-2026-0264.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0263', 'INV-049', 'Harbor Supply Co.', '', 'INV-2026-0263.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0262', 'INV-048', 'Harbor Supply Co.', '', 'INV-2026-0262.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0261', 'INV-047', 'Harbor Supply Co.', '', 'INV-2026-0261.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0260', 'INV-046', 'Harbor Supply Co.', '', 'INV-2026-0260.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0259', 'INV-045', 'Harbor Supply Co.', '', 'INV-2026-0259.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2026-0021', 'QT-005', 'Evergreen Industrial Ltd.', '', '25_QT_2026_0021.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0258', 'INV-044', 'Harbor Supply Co.', '', 'INV-2026-0258.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0004', 'SO-004', 'Summit Trading Group', '', '04_SO_2026_0004.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0257', 'INV-043', 'Harbor Supply Co.', '', 'INV-2026-0257.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0023', 'INV-067', 'Atlas Workplace Supplies', '', '31_INV_2026_0023.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0256', 'INV-042', 'Harbor Supply Co.', '', 'INV-2026-0256.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2026-0003', 'QT-003', 'Summit Trading Group', '', '07_QT_2026_0003.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2026-0001', 'QT-001', 'Bluefield Equipment Co.', '', '05_QT_2026_0001.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0255', 'INV-041', 'Harbor Supply Co.', '', 'INV-2026-0255.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('36_DN_2026_0021', 'DN-004', 'Redwood Distribution Inc.', '', '36_DN_2026_0021.pdf', '2026-12-05', 'approved', 'Số chứng từ trùng ở nhiều tệp; dùng tên tệp làm source_id để giữ định danh nguồn riêng. Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0254', 'INV-040', 'Harbor Supply Co.', '', 'INV-2026-0254.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0253', 'INV-039', 'Harbor Supply Co.', '', 'INV-2026-0253.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0038', 'WO-020', 'Precision Manufacturing Co.', '', 'Work_Order_20_WO-2026-0038.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('Debit_Note_20_DN-2026-0022', 'DBN-020', 'Northline Components Ltd.', '', 'Debit_Note_20_DN-2026-0022.pdf', '2026-12-05', 'approved', 'Số chứng từ trùng ở nhiều tệp; dùng tên tệp làm source_id để giữ định danh nguồn riêng. Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0252', 'INV-038', 'Harbor Supply Co.', '', 'INV-2026-0252.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0037', 'WO-019', 'Metro Steel Works', '', 'Work_Order_19_WO-2026-0037.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0251', 'INV-037', 'Harbor Supply Co.', '', 'INV-2026-0251.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('Debit_Note_19_DN-2026-0021', 'DBN-019', 'Metro Industrial Traders', '', 'Debit_Note_19_DN-2026-0021.pdf', '2026-12-05', 'approved', 'Số chứng từ trùng ở nhiều tệp; dùng tên tệp làm source_id để giữ định danh nguồn riêng. Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0024', 'SO-008', 'Clearwater Systems Ltd.', '', '24_SO_2026_0024.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0250', 'INV-036', 'Harbor Supply Co.', '', 'INV-2026-0250.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0036', 'WO-018', 'Northline Fabrication Ltd.', '', 'Work_Order_18_WO-2026-0036.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0060', 'CN-021', 'Maple Trade Supplies', '', 'Credit_Note_CN-2026-0020.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0249', 'INV-035', 'Harbor Supply Co.', '', 'INV-2026-0249.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2026-0023', 'QT-007', 'Redwood Distribution Inc.', '', '27_QT_2026_0023.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0001', 'INV-061', 'Summit Trading Group', '', '09_INV_2026_0001.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0248', 'INV-034', 'Harbor Supply Co.', '', 'INV-2026-0248.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0020', 'DBN-018', 'Precision Parts & Metals', '', 'Debit_Note_18_DN-2026-0020.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0247', 'INV-033', 'Harbor Supply Co.', '', 'INV-2026-0247.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0035', 'WO-017', 'Harbor Supply Co.', '', 'Work_Order_17_WO-2026-0035.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0019', 'DBN-017', 'Harbor Supply Co.', '', 'Debit_Note_17_DN-2026-0019.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0246', 'INV-032', 'Harbor Supply Co.', '', 'INV-2026-0246.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0034', 'WO-016', 'Precision Manufacturing Co.', '', 'Work_Order_16_WO-2026-0034.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0245', 'INV-031', 'Harbor Supply Co.', '', 'INV-2026-0245.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0244', 'INV-030', 'Harbor Supply Co.', '', 'INV-2026-0244.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0018', 'DBN-016', 'Northline Components Ltd.', '', 'Debit_Note_16_DN-2026-0018.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0057', 'CN-018', 'Bluecrest Office Solutions', '', 'Credit_Note_CN-2026-0017.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0023', 'SO-007', 'Atlas Workplace Supplies', '', '23_SO_2026_0023.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0243', 'INV-029', 'Harbor Supply Co.', '', 'INV-2026-0243.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0033', 'WO-015', 'Metro Steel Works', '', 'Work_Order_15_WO-2026-0033.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2026-0024', 'QT-008', 'Evergreen Industrial Ltd.', '', '28_QT_2026_0024.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0017', 'DBN-015', 'Metro Industrial Traders', '', 'Debit_Note_15_DN-2026-0017.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0242', 'INV-028', 'Harbor Supply Co.', '', 'INV-2026-0242.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0045', 'CN-006', 'Pioneer Electrical Wholesale', '', 'Credit_Note_CN-2026-0005.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2026-0022', 'QT-006', 'Evergreen Industrial Ltd.', '', '26_QT_2026_0022.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0032', 'WO-014', 'Northline Fabrication Ltd.', '', 'Work_Order_14_WO-2026-0032.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0241', 'INV-027', 'Harbor Supply Co.', '', 'INV-2026-0241.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0240', 'INV-026', 'Harbor Supply Co.', '', 'INV-2026-0240.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0016', 'DBN-014', 'Precision Parts & Metals', '', 'Debit_Note_14_DN-2026-0016.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0031', 'WO-013', 'Harbor Supply Co.', '', 'Work_Order_13_WO-2026-0031.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0239', 'INV-025', 'Harbor Supply Co.', '', 'INV-2026-0239.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0015', 'DBN-013', 'Harbor Supply Co.', '', 'Debit_Note_13_DN-2026-0015.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0238', 'INV-024', 'Harbor Supply Co.', '', 'INV-2026-0238.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0030', 'WO-012', 'Precision Manufacturing Co.', '', 'Work_Order_12_WO-2026-0030.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0237', 'INV-023', 'Harbor Supply Co.', '', 'INV-2026-0237.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0236', 'INV-022', 'Harbor Supply Co.', '', 'INV-2026-0236.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0014', 'DBN-012', 'Northline Components Ltd.', '', 'Debit_Note_12_DN-2026-0014.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0029', 'WO-011', 'Metro Steel Works', '', 'Work_Order_11_WO-2026-0029.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0235', 'INV-021', 'Harbor Supply Co.', '', 'INV-2026-0235.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0234', 'INV-020', 'Harbor Supply Co.', '', 'INV-2026-0234.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0013', 'DBN-011', 'Metro Industrial Traders', '', 'Debit_Note_11_DN-2026-0013.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0233', 'INV-019', 'Harbor Supply Co.', '', 'INV-2026-0233.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0028', 'WO-010', 'Northline Fabrication Ltd.', '', 'Work_Order_10_WO-2026-0028.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0012', 'DBN-010', 'Precision Parts & Metals', '', 'Debit_Note_10_DN-2026-0012.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0232', 'INV-018', 'Harbor Supply Co.', '', 'INV-2026-0232.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0027', 'WO-009', 'Harbor Supply Co.', '', 'Work_Order_09_WO-2026-0027.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0231', 'INV-017', 'Harbor Supply Co.', '', 'INV-2026-0231.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0230', 'INV-016', 'Harbor Supply Co.', '', 'INV-2026-0230.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0011', 'DBN-009', 'Harbor Supply Co.', '', 'Debit_Note_09_DN-2026-0011.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0229', 'INV-015', 'Harbor Supply Co.', '', 'INV-2026-0229.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0026', 'WO-008', 'Precision Manufacturing Co.', '', 'Work_Order_08_WO-2026-0026.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0010', 'DBN-008', 'Northline Components Ltd.', '', 'Debit_Note_08_DN-2026-0010.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0021', 'INV-065', 'Clearwater Systems Ltd.', '', '29_INV_2026_0021.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0228', 'INV-014', 'Harbor Supply Co.', '', 'INV-2026-0228.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('18_DN_2026_0003', 'DN-003', 'Northstar Office Ltd.', '', '18_DN_2026_0003.pdf', '2026-12-05', 'approved', 'Số chứng từ trùng ở nhiều tệp; dùng tên tệp làm source_id để giữ định danh nguồn riêng. Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0025', 'WO-007', 'Metro Steel Works', '', 'Work_Order_07_WO-2026-0025.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0022', 'SO-006', 'Silverline Commerce Co.', '', '22_SO_2026_0022.pdf', '2026-12-05', 'approved', '');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0227', 'INV-013', 'Harbor Supply Co.', '', 'INV-2026-0227.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0009', 'DBN-007', 'Metro Industrial Traders', '', 'Debit_Note_07_DN-2026-0009.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0226', 'INV-012', 'Harbor Supply Co.', '', 'INV-2026-0226.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0225', 'INV-011', 'Harbor Supply Co.', '', 'INV-2026-0225.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0024', 'WO-006', 'Northline Fabrication Ltd.', '', 'Work_Order_06_WO-2026-0024.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0008', 'DBN-006', 'Precision Parts & Metals', '', 'Debit_Note_06_DN-2026-0008.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0224', 'INV-010', 'Harbor Supply Co.', '', 'INV-2026-0224.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('17_DN_2026_0002', 'DN-002', 'Harbor Supply Co.', '', '17_DN_2026_0002.pdf', '2026-12-05', 'approved', 'Số chứng từ trùng ở nhiều tệp; dùng tên tệp làm source_id để giữ định danh nguồn riêng. Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0223', 'INV-009', 'Harbor Supply Co.', '', 'INV-2026-0223.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0023', 'WO-005', 'Harbor Supply Co.', '', 'Work_Order_05_WO-2026-0023.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0007', 'DBN-005', 'Harbor Supply Co.', '', 'Debit_Note_05_DN-2026-0007.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2026-0003', 'PO-003', 'Northstar Office Ltd.', '', '15_PO_2026_0003.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0222', 'INV-008', 'Harbor Supply Co.', '', 'INV-2026-0222.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0221', 'INV-007', 'Harbor Supply Co.', '', 'INV-2026-0221.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0022', 'WO-004', 'Precision Manufacturing Co.', '', 'Work_Order_04_WO-2026-0022.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0006', 'DBN-004', 'Northline Components Ltd.', '', 'Debit_Note_04_DN-2026-0006.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0022', 'INV-066', 'Atlas Workplace Supplies', '', '30_INV_2026_0022.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0220', 'INV-006', 'Harbor Supply Co.', '', 'INV-2026-0220.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0021', 'WO-003', 'Metro Steel Works', '', 'Work_Order_03_WO-2026-0021.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0219', 'INV-005', 'Harbor Supply Co.', '', 'INV-2026-0219.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0005', 'DBN-003', 'Metro Industrial Traders', '', 'Debit_Note_03_DN-2026-0005.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0218', 'INV-004', 'Harbor Supply Co.', '', 'INV-2026-0218.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0058', 'CN-019', 'Orchid Commercial Furnishings', '', 'Credit_Note_CN-2026-0018.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0020', 'WO-002', 'Northline Fabrication Ltd.', '', 'Work_Order_02_WO-2026-0020.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0217', 'INV-003', 'Harbor Supply Co.', '', 'INV-2026-0217.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0004', 'DBN-002', 'Precision Parts & Metals', '', 'Debit_Note_02_DN-2026-0004.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0216', 'INV-002', 'Harbor Supply Co.', '', 'INV-2026-0216.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0019', 'WO-001', 'Harbor Supply Co.', '', 'Work_Order_01_WO-2026-0019.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0215', 'INV-001', 'Harbor Supply Co.', '', 'INV-2026-0215.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0004', 'INV-064', 'Bluefield Equipment Co.', '', '12_INV_2026_0004.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('Debit_Note_01_DN-2026-0003', 'DBN-001', 'Harbor Supply Co.', '', 'Debit_Note_01_DN-2026-0003.pdf', '2026-12-05', 'approved', 'Số chứng từ trùng ở nhiều tệp; dùng tên tệp làm source_id để giữ định danh nguồn riêng. Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('WO-2026-0018', 'WO-021', 'Harbor Supply Co.', '', 'work-order-format.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0007', 'SO-013', 'Harbor Supply Co.', '', 'sales-order-format.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QTN-2026-0031', 'QT-013', 'Harbor Supply Co.', '', 'quotation-format.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2026-0014', 'DBN-022', 'Harbor Supply Co.', '', 'purchase-order-format.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0003', 'CN-001', 'Harbor Supply Co.', '', 'credit-note-format.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('debit-note-format', 'DBN-021', 'Harbor Supply Co.', '', 'debit-note-format.pdf', '2026-12-05', 'approved', 'Số chứng từ trùng ở nhiều tệp; dùng tên tệp làm source_id để giữ định danh nguồn riêng. Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0003', 'INV-063', 'Northstar Office Ltd.', '', '11_INV_2026_0003.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0043', 'CN-004', 'Coastal Business Products', '', 'Credit_Note_CN-2026-0003.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0041', 'CN-002', 'Orchid Commercial Furnishings', '', 'Credit_Note_CN-2026-0001.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0001', 'SO-001', 'Bluefield Equipment Co.', '', '01_SO_2026_0001.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('INV-2026-0002', 'INV-062', 'Harbor Supply Co.', '', '10_INV_2026_0002.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0044', 'CN-005', 'Coastal Business Products', '', 'Credit_Note_CN-2026-0004.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2026-0002', 'QT-002', 'Northstar Office Ltd.', '', '06_QT_2026_0002.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('37_DN_2026_0022', 'DN-005', 'Redwood Distribution Inc.', '', '37_DN_2026_0022.pdf', '2026-12-05', 'approved', 'Số chứng từ trùng ở nhiều tệp; dùng tên tệp làm source_id để giữ định danh nguồn riêng. Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('QT-2026-0004', 'QT-004', 'Northstar Office Ltd.', '', '08_QT_2026_0004.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('DN-2026-0001', 'DN-001', 'Northstar Office Ltd.', '', '16_DN_2026_0001.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0048', 'CN-009', 'Maple Trade Supplies', '', 'Credit_Note_CN-2026-0008.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0049', 'CN-010', 'Bluecrest Office Solutions', '', 'Credit_Note_CN-2026-0009.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0002', 'SO-002', 'Bluefield Equipment Co.', '', '02_SO_2026_0002.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0021', 'SO-005', 'Redwood Distribution Inc.', '', '21_SO_2026_0021.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0054', 'CN-015', 'Pioneer Electrical Wholesale', '', 'Credit_Note_CN-2026-0014.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2026-0021', 'PO-004', 'Evergreen Industrial Ltd.', '', '33_PO_2026_0021.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0055', 'CN-016', 'Coastal Business Products', '', 'Credit_Note_CN-2026-0015.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0042', 'CN-003', 'Pioneer Electrical Wholesale', '', 'Credit_Note_CN-2026-0002.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PR-2026-0002', 'PR-002', 'Northstar Office Ltd.', '', '20_PR_2026_0002.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0059', 'CN-020', 'Summit Equipment Traders', '', 'Credit_Note_CN-2026-0019.pdf', '2026-12-05', 'approved', '');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2026-0002', 'PO-002', 'Bluefield Equipment Co.', '', '14_PO_2026_0002.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0047', 'CN-008', 'Maple Trade Supplies', '', 'Credit_Note_CN-2026-0007.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('CN-2026-0053', 'CN-014', 'Pioneer Electrical Wholesale', '', 'Credit_Note_CN-2026-0013.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PR-2026-0001', 'PR-001', 'Northstar Office Ltd.', '', '19_PR_2026_0001.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('PO-2026-0001', 'PO-001', 'Harbor Supply Co.', '', '13_PO_2026_0001.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');
INSERT INTO public.temp_crosswalk_import (source_id, account_id_str, legal_name, trading_name, source_system, approval_date, status, note) VALUES ('SO-2026-0003', 'SO-003', 'Harbor Supply Co.', '', '03_SO_2026_0003.pdf', '2026-12-05', 'approved', 'Tên pháp nhân xuất hiện ở nhiều nguồn; giữ mã riêng, không tự động gộp khi chưa xác nhận định danh.');


--
-- Data for Name: user_account_access; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.user_account_access
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '2026-12-12 04:27:21.491847+00');
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '2026-12-12 04:27:21.491851+00');
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '2026-12-12 04:27:21.491852+00');
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '2026-12-12 04:27:21.491852+00');
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '2026-12-12 04:27:21.491853+00');
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.user_account_access (user_id, account_id, granted_at) VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', '2026-11-27 06:26:19.439806+00');


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

-- Data rows for public.users
INSERT INTO public.users (id, email, password_hash, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES ('22222222-2222-2222-2222-222222222222', 'sales@cust360.vn', '$2a$12$OckD2Yp2NLAwJMiT6Vlx4.eTGNXke6WP94fEPbDKzfb.1hBFbBJuW', 'Trần Thị Thu Thảo', 'SALES', 't', '0', NULL, '2026-11-27 06:26:19.439806+00', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.users (id, email, password_hash, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES ('33333333-3333-3333-3333-333333333333', 'service@cust360.vn', '$2a$12$OckD2Yp2NLAwJMiT6Vlx4.eTGNXke6WP94fEPbDKzfb.1hBFbBJuW', 'Lê Hoàng Nam', 'SERVICE', 't', '0', NULL, '2026-11-27 06:26:19.439806+00', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.users (id, email, password_hash, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES ('11111111-1111-1111-1111-111111111111', 'admin@cust360.vn', '$2a$12$OckD2Yp2NLAwJMiT6Vlx4.eTGNXke6WP94fEPbDKzfb.1hBFbBJuW', 'Nguyễn Quản Trị', 'ADMIN', 't', '0', NULL, '2026-11-27 06:26:19.439806+00', '2026-11-27 06:26:19.439806+00');
INSERT INTO public.users (id, email, password_hash, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000001', 'sales@songnhat.com.vn', '$2b$12$ccs9AJbDOSlE7.fdFPf.DunnetlJLiWmwZCDX7YdPnyOIhufqp1s6', 'Nguyen Van A', 'SALES', 't', '0', NULL, '2026-12-12 04:27:21.484772+00', '2026-12-12 04:27:21.484776+00');
INSERT INTO public.users (id, email, password_hash, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000002', 'admin@songnhat.com.vn', '$2b$12$d7hkxPQzi4pIEw6tNSgPl.g3TnTLOGX1XxamelWG6jVT2RqMZI.rO', 'SongNhat Admin', 'ADMIN', 't', '0', NULL, '2026-12-12 04:27:21.484777+00', '2026-12-12 04:27:21.484777+00');
INSERT INTO public.users (id, email, password_hash, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000003', 'service@songnhat.com.vn', '$2b$12$z3ZHsFbtAMqajHx64eFcuumUxIbKNy9gJSSEUtGegrYTjilfSadci', 'Tran Thi Service', 'SERVICE', 't', '0', NULL, '2026-12-12 04:27:21.484778+00', '2026-12-12 04:27:21.484778+00');
INSERT INTO public.users (id, email, password_hash, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000004', 'inactive@songnhat.com.vn', '$2b$12$ls5jsTn9vKnrPYV9itT1aOs3LTiP0.ea3FfuH6gNA8iUWrtKEzQqC', 'Inactive Employee', 'SALES', 'f', '0', NULL, '2026-12-12 04:27:21.484779+00', '2026-12-12 04:27:21.484779+00');
INSERT INTO public.users (id, email, password_hash, full_name, role, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES ('10000000-0000-4000-8000-000000000005', 'reviewer@songnhat.com.vn', '$2b$12$WXMi5hEUHHfwzmKI6r4Vbutr2lhvZKhC9L3b7y6PYRNJFEahvea02', 'Crosswalk Reviewer', 'REVIEWER', 't', '0', NULL, '2026-12-12 04:27:21.710949+00', '2026-12-12 04:27:21.710953+00');


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);


--
-- Name: accounts accounts_tax_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.accounts
    ADD CONSTRAINT accounts_tax_code_key UNIQUE (tax_code);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: briefings briefings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.briefings
    ADD CONSTRAINT briefings_pkey PRIMARY KEY (id);


--
-- Name: citations citations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.citations
    ADD CONSTRAINT citations_pkey PRIMARY KEY (id);


--
-- Name: commercial_records commercial_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.commercial_records
    ADD CONSTRAINT commercial_records_pkey PRIMARY KEY (id);


--
-- Name: crosswalk crosswalk_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.crosswalk
    ADD CONSTRAINT crosswalk_pkey PRIMARY KEY (id);


--
-- Name: pdf_text pdf_text_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.pdf_text
    ADD CONSTRAINT pdf_text_pkey PRIMARY KEY (id);


--
-- Name: import_jobs pk_import_jobs; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.import_jobs
    ADD CONSTRAINT pk_import_jobs PRIMARY KEY (id);


--
-- Name: sites sites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.sites
    ADD CONSTRAINT sites_pkey PRIMARY KEY (id);


--
-- Name: citations uq_briefing_citation; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.citations
    ADD CONSTRAINT uq_briefing_citation UNIQUE (briefing_id, citation_number);


--
-- Name: commercial_records uq_commercial_source; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.commercial_records
    ADD CONSTRAINT uq_commercial_source UNIQUE (source_system, source_record_id);


--
-- Name: crosswalk uq_crosswalk_source; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.crosswalk
    ADD CONSTRAINT uq_crosswalk_source UNIQUE (source_system, source_account_id);


--
-- Name: user_account_access user_account_access_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.user_account_access
    ADD CONSTRAINT user_account_access_pkey PRIMARY KEY (user_id, account_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: idx_accounts_legal_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_accounts_legal_name ON public.accounts USING gin (to_tsvector('simple'::regconfig, (legal_name)::text));


--
-- Name: idx_audit_user_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_user_date ON public.audit_logs USING btree (user_id, created_at DESC);


--
-- Name: idx_briefings_account_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_briefings_account_date ON public.briefings USING btree (account_id, created_at DESC);


--
-- Name: idx_citations_briefing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_citations_briefing ON public.citations USING btree (briefing_id);


--
-- Name: idx_commercial_account_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_commercial_account_date ON public.commercial_records USING btree (account_id, record_date);


--
-- Name: idx_import_jobs_checksum; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_import_jobs_checksum ON public.import_jobs USING btree (checksum_sha256);


--
-- Name: idx_import_jobs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_import_jobs_status ON public.import_jobs USING btree (status, created_at DESC);


--
-- Name: idx_import_jobs_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_import_jobs_user ON public.import_jobs USING btree (uploaded_by, created_at DESC);


--
-- Name: idx_pdf_account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pdf_account ON public.pdf_text USING btree (account_id);


--
-- Name: idx_pdf_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pdf_hash ON public.pdf_text USING btree (file_hash);


--
-- Name: user_account_access fk_access_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.user_account_access
    ADD CONSTRAINT fk_access_account FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;


--
-- Name: user_account_access fk_access_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.user_account_access
    ADD CONSTRAINT fk_access_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: audit_logs fk_audit_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs
    ADD CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: briefings fk_briefing_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.briefings
    ADD CONSTRAINT fk_briefing_account FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: briefings fk_briefing_site; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.briefings
    ADD CONSTRAINT fk_briefing_site FOREIGN KEY (site_id) REFERENCES public.sites(id) ON DELETE SET NULL;


--
-- Name: briefings fk_briefing_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.briefings
    ADD CONSTRAINT fk_briefing_user FOREIGN KEY (generated_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: citations fk_citation_briefing; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.citations
    ADD CONSTRAINT fk_citation_briefing FOREIGN KEY (briefing_id) REFERENCES public.briefings(id) ON DELETE CASCADE;


--
-- Name: citations fk_citation_commercial; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.citations
    ADD CONSTRAINT fk_citation_commercial FOREIGN KEY (commercial_record_id) REFERENCES public.commercial_records(id) ON DELETE RESTRICT;


--
-- Name: citations fk_citation_pdf; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.citations
    ADD CONSTRAINT fk_citation_pdf FOREIGN KEY (pdf_text_id) REFERENCES public.pdf_text(id) ON DELETE RESTRICT;


--
-- Name: commercial_records fk_commercial_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.commercial_records
    ADD CONSTRAINT fk_commercial_account FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: crosswalk fk_crosswalk_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.crosswalk
    ADD CONSTRAINT fk_crosswalk_account FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: crosswalk fk_crosswalk_mapper; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.crosswalk
    ADD CONSTRAINT fk_crosswalk_mapper FOREIGN KEY (mapped_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: crosswalk fk_crosswalk_reviewer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.crosswalk
    ADD CONSTRAINT fk_crosswalk_reviewer FOREIGN KEY (reviewed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: import_jobs fk_import_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.import_jobs
    ADD CONSTRAINT fk_import_user FOREIGN KEY (uploaded_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: pdf_text fk_pdf_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.pdf_text
    ADD CONSTRAINT fk_pdf_account FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: sites fk_sites_account; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.sites
    ADD CONSTRAINT fk_sites_account FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--


