# Extracted Fact Contract v1

**Trạng thái:** Quy ước dùng chung cho KAN-80
**Áp dụng cho:** Backend, AI extraction và Frontend reviewer
**Phạm vi:** Dữ kiện trích từ PDF Crosswalk đã duyệt. Contract này chưa thay đổi database hoặc API hiện tại.

## 1. Nguyên tắc dữ liệu

1. Một `fact` là một đối tượng nghiệp vụ được tài liệu hỗ trợ, ví dụ một contact, một interaction, một commercial document hoặc một service issue. Các thuộc tính liên quan của cùng đối tượng nằm trong `value`.
2. Fact chỉ được đề xuất từ trang PDF mà backend xác định đủ điều kiện. GPT không được chọn Account, Crosswalk, PDF ID, `pdf_text_id` hoặc số trang.
3. Mỗi fact phải trỏ tới một `evidence_quote` nguyên văn có trong đúng trang nguồn. Backend xác minh quote trước khi ghi fact.
4. Không có thông tin trong tài liệu thì field dùng `null`. Không suy luận, bổ sung từ kiến thức ngoài hoặc tự chuyển trạng thái chứng từ.
5. GPT chỉ tạo fact đề xuất. Mọi fact mới có trạng thái `PENDING`; chỉ reviewer mới có thể duyệt hoặc từ chối.
6. Dữ liệu GPT ban đầu không bị ghi đè khi reviewer sửa. Giá trị reviewer chấp nhận và sự kiện review được lưu riêng.
7. `suggested_questions_and_gaps` không phải fact GPT. Backend dựng section này từ loại fact đã duyệt còn thiếu và quy tắc gap của ứng dụng.

## 2. Enum dùng chung

### `section_key`

```text
account_and_site
contacts_and_roles
recent_interactions
commercial_facts
service_issues
```

Section thứ sáu `suggested_questions_and_gaps` do backend tạo, không nằm trong output extraction.

### `fact_type` và section được phép

| `section_key` | `fact_type` | Ý nghĩa |
|---|---|---|
| `account_and_site` | `account_profile` | Tên, mã số thuế, ngành hoặc trạng thái được tài liệu nêu |
| `account_and_site` | `site` | Địa điểm/chi nhánh và địa chỉ được tài liệu nêu |
| `contacts_and_roles` | `contact` | Một người liên hệ cùng vai trò và thông tin liên hệ nếu có |
| `recent_interactions` | `interaction` | Một cuộc họp/cuộc gọi/email hoặc tương tác được ghi nhận |
| `commercial_facts` | `commercial_document` | Một báo giá, đơn hàng, hóa đơn hoặc chứng từ thương mại |
| `service_issues` | `service_issue` | Một ticket/yêu cầu/sự cố dịch vụ |

Không được trả cặp `section_key`/`fact_type` ngoài bảng.

### `review_status` (backend/database)

```text
PENDING
APPROVED
REJECTED
```

Đây không phải trường GPT trả về. `EDIT_AND_APPROVE` là hành động reviewer; trạng thái kết quả là `APPROVED`, đồng thời phải lưu giá trị ban đầu, giá trị đã sửa, actor, timestamp và lý do.

## 3. Hợp đồng JSON do GPT trả

GPT chỉ trả object dưới đây. Không thêm Markdown fence hoặc giải thích bên ngoài JSON.

```json
{
  "contract_version": "1.0",
  "facts": [
    {
      "section_key": "commercial_facts",
      "fact_type": "commercial_document",
      "value": {
        "document_type": "sales_order",
        "document_number": "SO-2026-0007",
        "document_date": "2026-10-10",
        "status": null,
        "amount_kind": "order_total",
        "amount": "1624.80",
        "currency": "USD",
        "tax_amount": "270.80",
        "tax_rate_percent": "20"
      },
      "evidence_quote": "Sales order number: SO-2026-0007 ... Order total (USD) 1,624.80",
      "confidence": 0.97
    }
  ]
}
```

### Field rules

| Field | Bắt buộc | Quy tắc |
|---|---:|---|
| `contract_version` | Có | Đúng chuỗi `1.0` cho contract này |
| `facts` | Có | Mảng; được rỗng nếu trang không có fact phù hợp |
| `section_key` | Có | Enum ở mục 2 |
| `fact_type` | Có | Phải hợp lệ với `section_key` |
| `value` | Có | Object đúng định nghĩa của `fact_type`; field không có trong nguồn là `null` |
| `evidence_quote` | Có | Chuỗi không rỗng, tối đa 1000 ký tự, trích từ đúng trang được gửi |
| `confidence` | Có | JSON number từ `0` đến `1`; chỉ gợi ý reviewer, không tự duyệt |

Mỗi fact phải có tối thiểu một giá trị nghiệp vụ không null ngoài các trường định danh tùy chọn. Nếu trang không hỗ trợ fact nào, trả `facts: []`.

## 4. Định nghĩa `value` theo `fact_type`

Field không được nguồn nêu phải là `null`. Không bỏ field khỏi object để tránh mỗi model tạo shape khác nhau.

### `account_profile`

```json
{
  "legal_name": "Công ty TNHH Minh An Logistics",
  "tax_code": "0312345678",
  "industry": "Logistics và kho vận",
  "status": null
}
```

### `site`

```json
{
  "site_name": "Kho vận hành",
  "address": "Khu công nghiệp Bình Minh, tỉnh Long An"
}
```

### `contact`

```json
{
  "name": "Nguyễn An",
  "role": "Trưởng phòng vận hành",
  "email": "an.nguyen@example.invalid",
  "phone": null
}
```

### `interaction`

```json
{
  "interaction_date": "2026-11-12",
  "interaction_type": "online_meeting",
  "participants": ["Nguyễn An", "Lê Hoa"],
  "summary": "Rà soát tiến độ triển khai kho vận.",
  "follow_up": "Gửi kế hoạch đào tạo trước ngày 2026-11-20."
}
```

### `commercial_document`

```json
{
  "document_type": "quotation",
  "document_number": "DEMO-Q-0042",
  "document_date": "2026-11-15",
  "status": "SENT",
  "amount_kind": "quotation_total",
  "amount": "850000000.00",
  "currency": "VND",
  "tax_amount": null,
  "tax_rate_percent": null
}
```

`amount_kind` phân biệt `subtotal`, `tax`, `quotation_total`, `order_total`, `invoice_total` hoặc `other`. `amount` là số tiền đúng với `amount_kind`; không cộng các dòng, thuế hoặc nhiều chứng từ nếu nguồn không nêu tổng tương ứng. `status` giữ nguyên trạng thái ghi trên chứng từ, không tự đổi `SENT` thành `APPROVED` hoặc `CONFIRMED`.

### `service_issue`

```json
{
  "ticket_number": "DEMO-SVC-0042",
  "opened_date": "2026-11-18",
  "status": "OPEN",
  "description": "Đồng bộ dữ liệu tồn kho giữa hai kho bị trễ.",
  "resolution_date": null
}
```

## 5. Backend tự gắn, GPT không được trả

Backend lấy các giá trị sau từ query/context đã kiểm tra và gắn vào bản ghi lưu trữ:

```text
fact_id
extraction_run_id
account_id
crosswalk_id
source_pdf_upload_id
pdf_text_id
page_number
file_hash
review_status
created_at
reviewed_by
reviewed_at
```

`reviewed_by` và `reviewed_at` null cho đến khi có review. Không tin bất kỳ giá trị ID nào nếu model tự thêm vào output.

## 6. Chuẩn ngày, tiền và chuỗi

- Ngày: chuỗi `YYYY-MM-DD`; không rõ ngày hoặc chỉ có tháng/năm thì không tự tạo ngày đầy đủ, dùng `null` cho field ngày và giữ phần diễn đạt trong quote nếu cần.
- Số tiền: chuỗi decimal không có dấu phân tách hàng nghìn, ví dụ `"1624.80"`. Không dùng JSON float cho tiền.
- Currency: mã ISO 4217 viết hoa nếu nguồn nêu rõ, ví dụ `VND`, `USD`; không tự đoán currency từ quốc gia/tên công ty.
- Tỷ lệ phần trăm: chuỗi decimal không có `%`, ví dụ `"20"`.
- Chuỗi: giữ nguyên nghĩa và ngôn ngữ nguồn; không chuẩn hóa trạng thái sang một trạng thái khác nếu chưa có mapping được chốt.
- Danh sách participants: chỉ ghi người được nêu trong nguồn; không tự thêm người từ ngữ cảnh khác.

## 7. JSON hợp lệ và không hợp lệ

### Hợp lệ

```json
{
  "contract_version": "1.0",
  "facts": [
    {
      "section_key": "service_issues",
      "fact_type": "service_issue",
      "value": {
        "ticket_number": "DEMO-SVC-0042",
        "opened_date": "2026-11-18",
        "status": "OPEN",
        "description": "Đồng bộ dữ liệu tồn kho giữa hai kho bị trễ.",
        "resolution_date": null
      },
      "evidence_quote": "Mã yêu cầu dịch vụ: DEMO-SVC-0042; Ngày mở: 2026-11-18; Trạng thái: OPEN",
      "confidence": 0.94
    }
  ]
}
```

### Không hợp lệ: section/type không khớp

```json
{
  "section_key": "commercial_facts",
  "fact_type": "contact",
  "value": {},
  "evidence_quote": "...",
  "confidence": 0.8
}
```

### Không hợp lệ: quote không chứng minh giá trị và confidence ngoài miền

```json
{
  "section_key": "commercial_facts",
  "fact_type": "commercial_document",
  "value": {
    "document_type": "order",
    "document_number": "SO-1",
    "document_date": null,
    "status": "CONFIRMED",
    "amount_kind": "order_total",
    "amount": "999999.00",
    "currency": "VND",
    "tax_amount": null,
    "tax_rate_percent": null
  },
  "evidence_quote": "Customer name: Demo",
  "confidence": 1.4
}
```

Backend phải từ chối fact không khớp kiểu/enum, quote không có trong đúng trang hoặc confidence ngoài `[0, 1]`. Không lưu fact lỗi như `PENDING` hợp lệ.

## 8. Trách nhiệm mỗi thành phần

| Thành phần | Trách nhiệm |
|---|---|
| GPT | Trả `contract_version`, `facts`, field nghiệp vụ, `evidence_quote`, `confidence` |
| Backend | Chọn trang đủ điều kiện; xác minh Crosswalk/Account/page; validate quote/schema; gắn lineage; lưu `PENDING`; quản lý review/audit |
| Reviewer UI | Hiển thị fact, quote và nguồn; gửi hành động review; không tự kết luận fact hợp lệ |
| Briefing service | Chỉ đọc fact `APPROVED`; nhóm vào năm section; tạo section gap thứ sáu; gắn citations đến fact và trang |

## 9. Quy tắc citation và section

Mỗi fact được duyệt là một đơn vị nguồn có thể tạo citation. Citation phải truy được tối thiểu `fact_id`, `pdf_text_id`, `page_number`, file hash và Crosswalk đã duyệt. Section chỉ chứa citation number của các fact được đưa vào nội dung section đó.

Nếu một section không có fact `APPROVED`, nội dung phải nói dữ liệu phù hợp chưa có trong nguồn đã duyệt. Section `suggested_questions_and_gaps` được backend tạo từ loại fact còn thiếu; không được trình bày câu hỏi/gợi ý như sự thật trong PDF.

## 10. Versioning và thay đổi contract

- Contract hiện tại là `1.0`.
- Thay đổi enum, field bắt buộc, kiểu giá trị hoặc ý nghĩa field phải tăng contract version và cập nhật tài liệu, backend schema, AI prompt/schema, frontend type và test trong cùng nhóm thay đổi.
- Không đổi tên `section_key`, `fact_type` hoặc status riêng trong một component.
- PR thay đổi contract phải nêu migration/compatibility cần thiết và ví dụ JSON trước/sau.
