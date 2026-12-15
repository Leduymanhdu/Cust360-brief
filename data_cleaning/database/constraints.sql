-- Ràng buộc bổ sung cho cơ sở dữ liệu Customer 360.
-- Tệp này tương thích với PostgreSQL 16 và có thể chạy sau init.sql.
-- Các khối DO bỏ qua ràng buộc cốt lõi đã có trong init.sql để tránh tạo trùng.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'users'::regclass
          AND conname IN ('ck_users_role_allowed', 'users_role_check')
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT ck_users_role_allowed
            CHECK (role IN ('ADMIN', 'SALES', 'SERVICE'));
    END IF;
END;
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'crosswalk'::regclass
          AND conname IN ('uq_crosswalk_source_system_account_id', 'uq_crosswalk_source')
    ) THEN
        ALTER TABLE crosswalk
            ADD CONSTRAINT uq_crosswalk_source_system_account_id
            UNIQUE (source_system, source_account_id);
    END IF;
END;
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'commercial_records'::regclass
          AND conname IN ('ck_commercial_record_type_allowed', 'commercial_records_record_type_check')
    ) THEN
        ALTER TABLE commercial_records
            ADD CONSTRAINT ck_commercial_record_type_allowed
            CHECK (record_type IN ('QUOTATION', 'ORDER'));
    END IF;
END;
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'commercial_records'::regclass
          AND conname IN ('ck_commercial_total_amount_nonnegative', 'ck_commercial_amount')
    ) THEN
        ALTER TABLE commercial_records
            ADD CONSTRAINT ck_commercial_total_amount_nonnegative
            CHECK (total_amount >= 0);
    END IF;
END;
$$;

-- Các mã định danh và tên bắt buộc phải có nội dung sau khi loại bỏ khoảng trắng.
ALTER TABLE users
    ADD CONSTRAINT ck_users_email_nonempty
    CHECK (TRIM(email) <> '');

ALTER TABLE users
    ADD CONSTRAINT ck_users_full_name_nonempty
    CHECK (TRIM(full_name) <> '');

ALTER TABLE users
    ADD CONSTRAINT ck_users_failed_login_nonnegative
    CHECK (failed_login_attempts >= 0);

ALTER TABLE accounts
    ADD CONSTRAINT ck_accounts_legal_name_nonempty
    CHECK (TRIM(legal_name) <> '');

ALTER TABLE accounts
    ADD CONSTRAINT ck_accounts_tax_code_nonempty
    CHECK (tax_code IS NULL OR TRIM(tax_code) <> '');

ALTER TABLE sites
    ADD CONSTRAINT ck_sites_site_name_nonempty
    CHECK (TRIM(site_name) <> '');

ALTER TABLE crosswalk
    ADD CONSTRAINT ck_crosswalk_source_system_nonempty
    CHECK (TRIM(source_system) <> '');

ALTER TABLE crosswalk
    ADD CONSTRAINT ck_crosswalk_source_account_id_nonempty
    CHECK (TRIM(source_account_id) <> '');

ALTER TABLE commercial_records
    ADD CONSTRAINT ck_commercial_source_system_nonempty
    CHECK (TRIM(source_system) <> '');

ALTER TABLE commercial_records
    ADD CONSTRAINT ck_commercial_source_record_id_nonempty
    CHECK (TRIM(source_record_id) <> '');

ALTER TABLE citations
    ADD CONSTRAINT ck_citations_number_positive
    CHECK (citation_number > 0);

ALTER TABLE citations
    ADD CONSTRAINT ck_citations_claim_text_nonempty
    CHECK (TRIM(claim_text) <> '');

ALTER TABLE pdf_text
    ADD CONSTRAINT ck_pdf_text_file_name_nonempty
    CHECK (TRIM(file_name) <> '');

ALTER TABLE pdf_text
    ADD CONSTRAINT ck_pdf_text_file_hash_nonempty
    CHECK (TRIM(file_hash) <> '');

ALTER TABLE pdf_text
    ADD CONSTRAINT ck_pdf_text_page_number_positive
    CHECK (page_number IS NULL OR page_number > 0);

ALTER TABLE audit_logs
    ADD CONSTRAINT ck_audit_logs_action_nonempty
    CHECK (TRIM(action) <> '');

ALTER TABLE briefings
    ADD CONSTRAINT ck_briefings_completion_after_creation
    CHECK (completed_at IS NULL OR completed_at >= created_at);
