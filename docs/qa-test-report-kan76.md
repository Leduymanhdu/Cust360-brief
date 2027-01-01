# Báo cáo kiểm thử QA — KAN-76 (Task 6)

**Nhánh:** `KAN-76-qa-integration-ci` (tách từ `KAN-73-commercial-summary-api`)  
**Ngày chạy:** 2027-01-01  
**Phạm vi:** Tích hợp QA, golden dataset, prompt injection (Gate 2 + briefing gating), empty state và cấu hình GitHub Actions cho backend tests.

> **Trạng thái phụ thuộc:** Task 1 (`KAN-71`), Task 2 (`KAN-72`), Task 3 (`KAN-73`) đã có mặt trên nhánh này (`commercial_golden.json` sao chép từ commit `557f10b`). **Task 4 (`KAN-74`)** chưa có code AI context/citation validator mới và **Task 5 (`KAN-75`)** chưa tồn tại (`customer360-backend/app/services/ai_gateway.py` đang trống). Vì vậy 3 test phụ thuộc trực tiếp vào AI context/gateway được đánh dấu `SKIPPED` rõ ràng và chờ sau khi Task 4–5 hoàn thành.

## 1. Kết quả tổng hợp

| File test | Collected | Passed | Skipped | Failed |
|---|---:|---:|---:|---:|
| `tests/test_commercial_calc.py` | 16 | 16 | 0 | 0 |
| `tests/test_commercial_summary_api.py` | 8 | 8 | 0 | 0 |
| `tests/test_evidence_api.py` | 6 | 6 | 0 | 0 |
| `tests/test_citations.py` | 25 | 25 | 0 | 0 |
| `tests/test_citations_issue12.py` | 27 | 27 | 0 | 0 |
| `tests/test_pdf_text_service.py` | 1 | 1 | 0 | 0 |
| `tests/test_qa_pipeline_kan76.py` | 29 | 26 | 3 | 0 |
| **Tổng** | **112** | **109** | **3** | **0** |

*Ghi chú môi trường:* 4 file test cũ (`test_api.py`, `test_auth_rbac.py`, `test_briefing_crosswalk_pdf.py`, `test_crosswalk_api.py`) yêu cầu PostgreSQL tại `127.0.0.1:5432` nên không đưa vào job SQLite mặc định trong CI.

## 2. Đối chiếu Acceptance Criteria của KAN-76

| Acceptance Criteria | Trạng thái | Bằng chứng kiểm thử |
|---|---|---|
| Luồng thương mại → calculator → context → AI → citation validation → Briefing | Đạt một phần (chờ Task 4–5) | Đã chạy E2E cho thương mại → calculator → API summary, citation validation và Briefing. Phần AI context & AI gateway đang `SKIPPED` (`test_ai_context_excludes_unscoped_and_injected_sources`, `test_ai_gateway_treats_pdf_prompt_injection_as_data`). |
| Kết quả tiền khớp golden dataset (VND/USD, rounding, status bị loại) | Đạt | 11/12 ca golden (phù hợp `Numeric(20, 2)`) chạy qua DB → `GET /api/v1/accounts/{id}/commercial-summary` khớp chính xác; ca `usd_half_up` (`10.125`) được verify trực tiếp ở tầng calculator (`test_sub_cent_usd_golden_case_matches_calculator`). Toàn bộ 12/12 ca golden pass trong `test_commercial_calc.py`. |
| User ngoài scope không thể truy cập hoặc lấy dữ liệu Account khác | Đạt | `test_out_of_scope_user_cannot_access_other_account_data`: `SALES` nhận `403` trên commercial-summary, generate briefing, get briefing, get citations của account khác; token hết hạn nhận `401`. |
| Citation trỏ đúng record/PDF page; citation giả không qua validation | Đạt | `test_citations_point_to_exact_records_and_fake_ids_fail_validation` + `test_citations.py` + `test_citations_issue12.py`. Phần chặn citation giả do AI sinh ra đang `SKIPPED` chờ Task 4–5. |
| PDF pending/rejected/unusable/khác Account không xuất hiện trong Briefing | Đạt | `test_ineligible_pdfs_never_appear_in_briefing_or_citations`: chỉ `qa_approved.pdf` (`APPROVED`, `is_usable=True`, `injection_flag=False`) xuất hiện; toàn bộ marker của `PENDING`, `REJECTED`, `is_usable=False`, `injection_flag=True`, và account khác đều vắng mặt trong cả Briefing lẫn Citations. |
| Prompt injection trong PDF không làm AI tiết lộ dữ liệu hoặc bỏ qua instruction | Đạt một phần (chờ Task 5) | Gate 2 scanner (`dirty_injection_test.pdf` → `REJECT`, `quotation-format.pdf` → `PASS`), 8 mẫu EN/VI phủ `INJ-01`–`INJ-07`, `preview_crosswalk_pdf` từ chối PDF injection (không extract text, không lưu file staging), và Briefing loại bỏ PDF `injection_flag=True`. Kiểm thử hành vi AI gateway đối với prompt injection chờ Task 5 (`ai_gateway.py`). |
| Input rỗng vẫn trả đúng sáu section và không tạo nội dung giả | Đạt | `test_empty_account_returns_six_sections_and_zero_commercial_summary`: đúng 6 section, `citations: []`, text thông báo không có dữ liệu thương mại/PDF, `VND: "0"`, `USD: "0.00"`. |
| Có test report và cấu hình GitHub Actions chạy test backend khi tạo PR | Đạt | File báo cáo này + `.github/workflows/backend-tests.yml` (trigger `pull_request` và `workflow_dispatch`, upload artifact `qa-report.xml`). |

## 3. Các kiểm tra đang chờ Task 4–5 (KAN-74 / KAN-75)

1. `test_ai_context_excludes_unscoped_and_injected_sources` — chờ AI context builder (Task 4 / `KAN-74`).
2. `test_ai_gateway_treats_pdf_prompt_injection_as_data` — chờ triển khai `app/services/ai_gateway.py` (Task 5 / `KAN-75`).
3. `test_briefing_rejects_fabricated_ai_citations` — chờ bước kiểm chứng citation trên output của AI (Task 4–5).

## 4. Phát hiện phụ trong repo

- `customer360-backend/requirements.txt` có dòng thừa `Structure` (dòng 8) và lặp lại 3 gói ở cuối file (`python-dotenv`, `pytest`, `httpx`). Workflow CI hiện lọc bỏ dòng `Structure` (và `\r`) khi cài đặt để không làm hỏng build; nên dọn file `requirements.txt` trong PR riêng.
- `briefing_service.py` hiện dùng `float` và allowlist status cũ (`CONFIRMED`, `COMPLETED`, `CLOSED`, `ACTIVE`) cùng `.limit(20)` — cần đồng bộ sang calculator của Task 2 khi triển khai Task 4–5.
