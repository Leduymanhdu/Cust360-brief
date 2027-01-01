# Quy tắc tính toán dữ liệu thương mại

**Phiên bản:** 1.0  
**Trạng thái:** Bản đề xuất để leader chốt

## 1. Nguồn và phạm vi dữ liệu

- **ĐỀ XUẤT - chờ duyệt:** Nguồn tính duy nhất là `commercial_records`. Các CSV là dữ liệu nguồn để đối chiếu, không được cộng trực tiếp trong phép tính cho đến khi được làm sạch và ánh xạ vào bảng này.
- **ĐÃ XÁC MINH - `customer360-backend/app/models.py`, `customer360-backend/alembic/versions/0001_initial_schema.py`:** `CommercialRecord` có các cột `id`, `account_id`, `source_system`, `source_record_id`, `record_type`, `status`, `currency`, `total_amount`, `record_date`, `created_at`. Bảng không có `vat_amount`, `tax_amount`, `subtotal` hay cờ cho biết `total_amount` đã gồm VAT hay chưa.
- **ĐÃ XÁC MINH - `data_cleaning/reports/sample_validation_report.md`:** CSV dùng `doc_type`, không có `source_system` hoặc DB `record_type`; báo cáo yêu cầu ánh xạ `doc_type` trước khi nạp. Cả 485/485 dòng CSV trong báo cáo không hợp lệ theo validator mẫu.

## 2. Status theo nguồn

| `source_system` | `record_type` | Status được tính | Status bị loại / ghi chú |
|---|---|---|---|
| `ERP` | `ORDER` | `COMPLETED` - **ĐÃ XÁC MINH** trong `customer360-backend/database/customer360l.sql` (hai dòng dữ liệu mẫu). | Mọi status khác, gồm `PENDING`, `CANCELLED`, `CLOSED`, `ACTIVE` - **ĐỀ XUẤT - chờ duyệt** loại bằng `STATUS_NOT_ALLOWED`. |
| `SAP ERP` | `ORDER` | `CONFIRMED` - **ĐÃ XÁC MINH** trong `customer360-backend/tests/conftest.py` và `customer360-backend/app/services/db_seeder.py`. | Mọi status khác - **ĐỀ XUẤT - chờ duyệt** loại bằng `STATUS_NOT_ALLOWED`. |
| `SAP ERP` | `QUOTATION` | `APPROVED` - **ĐỀ XUẤT - chờ duyệt**; chưa thấy dòng nào có trạng thái này trong dữ liệu đã đọc. | `PENDING` có trong fixture của `tests/conftest.py` và `db_seeder.py`; theo allowlist đề xuất sẽ bị loại bằng `STATUS_NOT_ALLOWED`. Mọi status khác cũng bị loại. |
| Cặp `source_system` + `record_type` khác | Bất kỳ | Không có - **ĐỀ XUẤT - chờ duyệt**. | Bị loại bằng `UNKNOWN_SOURCE`, kể cả khi status có vẻ hợp lệ. |

- **ĐỀ XUẤT - chờ duyệt:** So sánh status sau khi `trim` khoảng trắng hai đầu và chuyển chữ hoa. Chỉ chuẩn hóa status; không tự chuẩn hóa hay gộp tên nguồn.
- **ĐÃ XÁC MINH - `customer360-backend/app/services/briefing_service.py`:** Phép cộng hiện hành chỉ xét status sau `upper()` và chấp nhận `CONFIRMED`, `COMPLETED`, `CLOSED`, `ACTIVE`; không `strip`, không phân nhóm theo `record_type`, và cộng bằng `float`. Do đó cách xử lý hiện tại khác allowlist đề xuất.
- **ĐÃ XÁC MINH - `data_cleaning/data/input_csv/quotes.csv`, `sales_orders.csv`, `purchase_orders.csv`:** Trạng thái CSV mẫu lần lượt là `Open` (36 dòng), `Confirmed` (51 dòng), `Sent` (25 dòng). CSV không có `source_system`, vì vậy không xác minh được ánh xạ các trạng thái này sang allowlist DB.
- **ĐÃ XÁC MINH - `customer360-backend/tests/conftest.py`, `customer360-backend/app/services/db_seeder.py`:** Dữ liệu mẫu có `SAP ERP / ORDER / CONFIRMED` và `SAP ERP / QUOTATION / PENDING`. Không thấy `CANCELLED` trong các dữ liệu được đối chiếu.

### Lý do loại

| Lý do | Quy tắc |
|---|---|
| `STATUS_NOT_ALLOWED` - **ĐỀ XUẤT - chờ duyệt** | Cặp nguồn/loại đã biết nhưng status sau chuẩn hóa không nằm trong allowlist của cặp đó. |
| `UNKNOWN_SOURCE` - **ĐỀ XUẤT - chờ duyệt** | Cặp `(source_system, record_type)` không có trong bảng status. Kiểm tra cặp nguồn trước status để lý do loại nhất quán. |

## 3. `total_amount` và VAT

### CSV

- **ĐÃ XÁC MINH - `data_cleaning/data/input_csv/quotes.csv`, `sales_orders.csv`, `purchase_orders.csv`:** CSV có các cột `subtotal`, `tax_amount`, `total_amount`. Kiểm tra số học trên các dòng có đủ ba giá trị: quotes 36/36 và sales orders 46/46 thỏa `subtotal + tax_amount = total_amount`; purchase orders 17/17 thỏa quan hệ này. Điều này xác nhận các giá trị mẫu đang thể hiện tổng bằng subtotal cộng thuế, nhưng không đủ để kết luận chính sách nghiệp vụ của DB.
- **ĐÃ XÁC MINH - cùng các CSV:** 5/51 dòng sales order và 8/25 dòng purchase order thiếu `total_amount`. Báo cáo validation ghi cả ba bộ CSV là không hợp lệ; không nên dùng chúng làm nguồn tính trực tiếp.
- **ĐỀ XUẤT - chờ duyệt:** Nếu sau này tính VAT từ CSV, chỉ dùng `tax_amount` tường minh khi đã qua validation; không suy ra số thuế bằng phép trừ nếu thiếu trường hoặc không chắc ý nghĩa trường.

### Bảng `commercial_records`

- **ĐÃ XÁC MINH - `customer360-backend/app/models.py`, migration `0001_initial_schema.py`:** Bảng chỉ lưu `total_amount`, không lưu subtotal, thuế hoặc trạng thái VAT. Vì thế không thể xác nhận `total_amount` trong DB có gồm VAT hay không, cũng không đủ dữ liệu để tính `vat_amount`.
- **ĐỀ XUẤT - chờ duyệt:** Đặt `vat_amount: null` và `vat_status: "UNKNOWN"`; không tự cộng VAT và không suy ngược VAT từ `total_amount`.
- **ĐỀ XUẤT - chờ duyệt:** Trong fixture, `vat_amount` là `null` cho toàn bộ kết quả. Đây là giá trị chưa xác định chung, không phải số tiền VAT bằng 0.

## 4. Currency, phân nhóm và rounding

- **ĐÃ XÁC MINH - migration `customer360-backend/alembic/versions/0001_initial_schema.py` và `customer360-backend/app/models.py`:** DB giới hạn currency trong `VND`/`USD`; `total_amount` là `Numeric(20, 2)`.
- **ĐỀ XUẤT - chờ duyệt:** Tách tổng theo currency và `record_type`: `quotation_total` và `order_total`. Luôn trả cả VND và USD, kể cả khi tổng bằng không.
- **ĐỀ XUẤT - chờ duyệt:** Cộng bằng `Decimal`, dùng `ROUND_HALF_UP`, chỉ làm tròn sau khi cộng hết từng nhóm. VND làm tròn 0 chữ số lẻ; USD làm tròn 2 chữ số lẻ.
- **ĐÃ XÁC MINH - `customer360-backend/app/models.py`, migration `0001_initial_schema.py`:** Độ chính xác DB là hai chữ số lẻ cho mọi currency. Bởi vậy giá trị fixture USD `"10.125"` không thể được lưu nguyên vẹn trong schema hiện tại; ca đó kiểm tra quy tắc tính trên đầu vào Decimal tổng quát, không phải bản ghi DB có thể lưu nguyên trạng.
- **ĐỀ XUẤT - chờ duyệt:** Ví dụ kỳ vọng: VND `100.5` → `101`; USD `10.125` → `10.13`; VND `100.50 + 100.50` → `201` sau khi cộng rồi làm tròn.

## 5. Hình dạng kết quả đề xuất

**ĐỀ XUẤT - chờ duyệt:** Đây là contract cho calculator/QA, không phải response API hiện có. API briefing hiện lưu nội dung trong section `commercial_facts`; chưa có response calculator với các trường dưới đây.

```json
{
  "calculation_rules_version": "1.0",
  "totals": {
    "VND": {
      "quotation_total": "0",
      "order_total": "101"
    },
    "USD": {
      "quotation_total": "0.00",
      "order_total": "10.13"
    }
  },
  "vat_amount": null,
  "vat_status": "UNKNOWN",
  "included_records": ["<CommercialRecord.id>"],
  "excluded_records": [
    {
      "id": "<CommercialRecord.id>",
      "reason": "STATUS_NOT_ALLOWED"
    }
  ]
}
```

Số tiền được biểu diễn bằng chuỗi decimal; `included_records` chứa ID bản ghi được tính. `excluded_records` chứa ID và một trong các lý do loại đã nêu.