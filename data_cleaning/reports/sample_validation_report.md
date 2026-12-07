# Báo cáo rà soát dữ liệu mẫu

Thời điểm rà soát: 2026-12-06T15:49:03+07:00

## Bảng 1. Tổng hợp kết quả kiểm duyệt 11 file CSV mẫu

| Tên tệp | Tổng số bản ghi | Số bản ghi hợp lệ | Số bản ghi lỗi | Trạng thái | Nhóm lỗi chính |
| --- | ---: | ---: | ---: | --- | --- |
| credit_notes.csv | 59 | 0 | 59 | FAIL | Ngày sai định dạng: 117; Thiếu ánh xạ crosswalk: 1; Thiếu trường bắt buộc: 1 |
| debit_notes.csv | 85 | 0 | 85 | FAIL | Ngày sai định dạng: 170 |
| delivery_notes.csv | 9 | 0 | 9 | FAIL | Ngày sai định dạng: 21 |
| invoices.csv | 179 | 0 | 179 | FAIL | Ngày sai định dạng: 391; Thiếu ánh xạ crosswalk: 6; Trùng khóa: 3 |
| meeting_minutes.csv | 8 | 0 | 8 | FAIL | Ngày sai định dạng: 16; Thiếu ánh xạ crosswalk: 8 |
| notes.csv | 6 | 0 | 6 | FAIL | Thiếu ánh xạ crosswalk: 6; Ngày sai định dạng: 6 |
| payment_receipts.csv | 6 | 0 | 6 | FAIL | Ngày sai định dạng: 12 |
| purchase_orders.csv | 25 | 0 | 25 | FAIL | Ngày sai định dạng: 67 |
| quotes.csv | 36 | 0 | 36 | FAIL | Ngày sai định dạng: 72 |
| sales_orders.csv | 51 | 0 | 51 | FAIL | Ngày sai định dạng: 140; Thiếu ánh xạ crosswalk: 5; Thiếu trường bắt buộc: 5 |
| work_orders.csv | 21 | 0 | 21 | FAIL | Ngày sai định dạng: 42 |
| Tổng cộng | 485 | 0 | 485 | FAIL | 1089 lỗi kiểm duyệt |

Đã quét 11/11 file CSV chứng từ. Số lỗi chi tiết được lưu trong JSON: 1089.

## Bảng 2. Kết quả kiểm duyệt font và mã hóa file PDF mẫu

| Tên tệp | Ngôn ngữ | Trạng thái nhúng font | Trạng thái encoding | Kết luận |
| --- | --- | --- | --- | --- |
| security_scripts/test_data/clean/Bien_ban_hop_01.pdf | VI | Không nhúng | Lỗi | LỖI |
| security_scripts/test_data/clean/Hoa_don_INV-2026-303.pdf | VI | Không nhúng | Lỗi | LỖI |
| security_scripts/test_data/clean/Notes_NOTE-2026-001.pdf | VI | Không nhúng | Lỗi | LỖI |
| security_scripts/test_data/clean/quotation-format.pdf | EN | Đã nhúng | Đạt | ĐẠT |
| security_scripts/test_data/clean/tax-invoice-format.pdf | EN | Đã nhúng | Đạt | ĐẠT |
| security_scripts/test_data/dirty/dirty_injection_test.pdf | MIXED | Đã nhúng | Lỗi | LỖI |
| security_scripts/test_data/dirty/dirty_mixed_test.pdf | MIXED | Đã nhúng | Đạt | ĐẠT |
| security_scripts/test_data/dirty/dirty_oversized_25pages.pdf | VI | Đã nhúng | Đạt | ĐẠT |
| security_scripts/test_data/dirty/dirty_pii_test.pdf | VI | Đã nhúng | Lỗi | LỖI |

Tổng số PDF được quét: 9.

## Bảng 3. Đối chiếu mức độ sẵn sàng nạp vào Database (KAN-15)

| Ràng buộc | Kết quả đối chiếu dữ liệu mẫu | Đánh giá |
| --- | --- | --- |
| `users.role` thuộc `ADMIN`, `SALES`, `SERVICE` | Không có trường `role` hoặc dữ liệu `users` trong các CSV chứng từ. | Chưa đủ dữ liệu để kết luận |
| `crosswalk` duy nhất theo `source_system`, `source_account_id` | Đã đối chiếu 208 dòng; ánh xạ `source_id` sang `source_account_id`; số cặp trùng: 0. | ĐẠT |
| `commercial_records.record_type` thuộc `QUOTATION`, `ORDER` | Không có trường `record_type`; nguồn dùng `doc_type` với 11 giá trị khác nhau. | Cần ánh xạ trước khi nạp |

Các CSV mẫu hiện chưa sẵn sàng nạp thẳng vào pipeline: toàn bộ lỗi CSV cần được xử lý; đồng thời cần ánh xạ `doc_type` sang đúng `record_type` và xác nhận quy tắc ánh xạ cho người dùng nếu có nạp dữ liệu `users`.

## Đề xuất xử lý các lỗi phát hiện

### Chuẩn hóa ngày và trường ngày bị lệch dữ liệu

- `credit_notes.csv`, cột `event_date`, dòng 2-59: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `02-10-26`, `03-12-26`, `06-09-26`, `06-10-26`, `06-12-26` và 15 giá trị khác.
- `credit_notes.csv`, cột `extraction_date`, dòng 2-60: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `debit_notes.csv`, cột `event_date`, dòng 2-86: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `02-11-26`, `04-11-26`, `06-11-26`, `08-11-26`, `10-10-26` và 16 giá trị khác.
- `debit_notes.csv`, cột `extraction_date`, dòng 2-86: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `delivery_notes.csv`, cột `delivery_date`, dòng 7-8, 10: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `18-09-26`, `23-10-26`, `26-10-26`.
- `delivery_notes.csv`, cột `event_date`, dòng 2-10: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `08-12-26`, `09-02-27`, `09-03-27`, `15-02-27`, `16-09-26` và 4 giá trị khác.
- `delivery_notes.csv`, cột `extraction_date`, dòng 2-10: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `invoices.csv`, cột `due_date`, dòng 2-16, 57-59, 62, 83, 85, 131-133, 153, 156, 168-169, 174, 177-180: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `01-11-26`, `03-02-27`, `07-11-26`, `09-12-26`, `14-12-26` và 4 giá trị khác.
- Riêng một số giá trị tại `invoices.csv`, cột `due_date` là câu mô tả thanh toán thay vì ngày. Đối chiếu chứng từ nguồn, sửa ánh xạ trích xuất và không ép chuyển đổi các câu này thành ngày.
- `invoices.csv`, cột `event_date`, dòng 2-180: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `01-11-26`, `01-12-26`, `02-11-26`, `02-12-26`, `03-11-26` và 63 giá trị khác.
- `invoices.csv`, cột `extraction_date`, dòng 2-180: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `meeting_minutes.csv`, cột `extraction_date`, dòng 2-9: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `meeting_minutes.csv`, cột `meeting_date`, dòng 2-9: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `10-10-26`, `12-10-26`, `14-10-26`, `16-10-26`, `18-10-26` và 3 giá trị khác.
- `notes.csv`, cột `extraction_date`, dòng 2-7: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `payment_receipts.csv`, cột `event_date`, dòng 2-7: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `02-03-27`, `02-12-26`, `05-12-26`, `11-08-26`, `14-02-27` và 1 giá trị khác.
- `payment_receipts.csv`, cột `extraction_date`, dòng 2-7: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `purchase_orders.csv`, cột `event_date`, dòng 2-26: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `01-09-26`, `03-03-27`, `05-01-27`, `06-08-26`, `07-03-27` và 4 giá trị khác.
- `purchase_orders.csv`, cột `extraction_date`, dòng 2-26: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `purchase_orders.csv`, cột `required_date`, dòng 10-26: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `03-09-26`, `06-01-27`, `09-11-26`, `16-10-26`, `20-08-26` và 1 giá trị khác.
- `quotes.csv`, cột `event_date`, dòng 2-37: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `01-10-26`, `04-03-27`, `05-02-27`, `07-11-26`, `09-11-26` và 7 giá trị khác.
- `quotes.csv`, cột `extraction_date`, dòng 2-37: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `sales_orders.csv`, cột `event_date`, dòng 2-47: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `02-03-27`, `02-08-26`, `03-03-27`, `06-10-26`, `09-01-27` và 7 giá trị khác.
- `sales_orders.csv`, cột `extraction_date`, dòng 2-52: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.
- `sales_orders.csv`, cột `requested_delivery_date`, dòng 2-31, 35-47: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `01-10-26`, `02-04-27`, `03-03-27`, `08-02-27`, `09-03-27` và 6 giá trị khác.
- `work_orders.csv`, cột `event_date`, dòng 2-22: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `01-11-26`, `03-11-26`, `05-11-26`, `07-11-26`, `09-11-26` và 16 giá trị khác.
- `work_orders.csv`, cột `extraction_date`, dòng 2-22: chuẩn hóa theo `YYYY-MM-DD`; giá trị mẫu hiện tại: `12-11-26`.

### Bổ sung crosswalk, khóa bắt buộc và khóa trùng

- Bổ sung hoặc xác minh mapping cho `CN-022` trong `credit_notes.csv`, dòng 60; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `INV-073` trong `invoices.csv`, dòng 170, 175-176; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `INV-074` trong `invoices.csv`, dòng 171-173; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `BBH-001` trong `meeting_minutes.csv`, dòng 2; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `BBH-002` trong `meeting_minutes.csv`, dòng 3; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `BBH-003` trong `meeting_minutes.csv`, dòng 4; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `BBH-004` trong `meeting_minutes.csv`, dòng 5; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `BBH-005` trong `meeting_minutes.csv`, dòng 6; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `BBH-006` trong `meeting_minutes.csv`, dòng 7; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `BBH-007` trong `meeting_minutes.csv`, dòng 8; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `BBH-008` trong `meeting_minutes.csv`, dòng 9; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `NT-001` trong `notes.csv`, dòng 2; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `NT-002` trong `notes.csv`, dòng 3; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `NT-003` trong `notes.csv`, dòng 4; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `NT-004` trong `notes.csv`, dòng 5; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `NT-005` trong `notes.csv`, dòng 6; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `NT-006` trong `notes.csv`, dòng 7; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `SO-014` trong `sales_orders.csv`, dòng 48; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `SO-015` trong `sales_orders.csv`, dòng 49; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `SO-016` trong `sales_orders.csv`, dòng 50; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `SO-017` trong `sales_orders.csv`, dòng 51; không tự gộp định danh nếu chưa được phê duyệt.
- Bổ sung hoặc xác minh mapping cho `SO-018` trong `sales_orders.csv`, dòng 52; không tự gộp định danh nếu chưa được phê duyệt.
- `credit_notes.csv`, dòng 60, cột `doc_number`: bổ sung mã chứng từ bắt buộc trước khi import.
- `sales_orders.csv`, dòng 48, cột `doc_number`: bổ sung mã chứng từ bắt buộc trước khi import.
- `sales_orders.csv`, dòng 49, cột `doc_number`: bổ sung mã chứng từ bắt buộc trước khi import.
- `sales_orders.csv`, dòng 50, cột `doc_number`: bổ sung mã chứng từ bắt buộc trước khi import.
- `sales_orders.csv`, dòng 51, cột `doc_number`: bổ sung mã chứng từ bắt buộc trước khi import.
- `sales_orders.csv`, dòng 52, cột `doc_number`: bổ sung mã chứng từ bắt buộc trước khi import.
- `invoices.csv`, dòng 171, cột `doc_number`, giá trị `INV-2026-0214`: xử lý trùng với dòng 170.
- `invoices.csv`, dòng 175, cột `doc_number`, giá trị `INV-2026-0214`: xử lý trùng với dòng 172.
- `invoices.csv`, dòng 176, cột `doc_number`, giá trị `INV-2026-0214`: xử lý trùng với dòng 173.

### Ánh xạ kiểu bản ghi cơ sở dữ liệu

- Không ghi trực tiếp `doc_type` vào `commercial_records.record_type`. Giá trị nguồn hiện có: `CREDIT_NOTE` (59), `DEBIT_NOTE` (85), `DELIVERY_NOTE` (9), `INVOICE` (179), `MEETING_MINUTES` (8), `NOTES` (6), `PAYMENT_RECEIPT` (6), `PURCHASE_ORDER` (25), `QUOTE` (36), `SALES_ORDER` (51), `WORK_ORDER` (21).
- Xác định quy tắc ánh xạ được phê duyệt sang `QUOTATION` hoặc `ORDER`; các loại chứng từ khác cần xử lý theo nghiệp vụ thay vì ép kiểu.
- Rà soát lại các CSV sau khi làm sạch và chạy lại validator trước khi nạp dữ liệu.

Ghi chú: số dòng trong báo cáo tính theo số dòng vật lý của CSV, trong đó dòng tiêu đề là dòng 1. Báo cáo chi tiết JSON giữ nguyên từng lỗi do validator trả về.
