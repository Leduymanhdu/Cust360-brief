# Quy trình ánh xạ và phê duyệt Crosswalk

## Vai trò và quyền hạn

- Người thực hiện ánh xạ được ghi tại `mapped_by`. Người này được tạo bản ghi
  mới hoặc chỉnh sửa nội dung ánh xạ khi `status` là `pending`. Người thực hiện
  không được tự đổi trạng thái sang `approved` hoặc `rejected`, cũng không được
  điền `approved_by` hay `approval_date`.
- Người phê duyệt được ghi tại `approved_by`, hiện là Tech Lead. Chỉ người phê
  duyệt mới được quyết định chuyển trạng thái sang `approved` hoặc `rejected`
  và điền `approval_date` theo định dạng `YYYY-MM-DD`.
- Nếu bản ghi bị từ chối cần sửa, người phê duyệt mở lại bản ghi về `pending`
  qua Pull Request và xóa thông tin phê duyệt cũ. Sau đó người thực hiện mới
  được chỉnh sửa nội dung và gửi lại để duyệt.

## Luồng làm việc qua Pull Request

1. Người thực hiện đối chiếu chứng từ trong `data/raw_csv/`, tạo hoặc cập nhật
   dòng trong `data/identity/crosswalk.csv` ở trạng thái `pending`.
2. Trong cùng Pull Request, người thực hiện bổ sung từng thay đổi vào
   `data/identity/crosswalk_audit_log.csv`. Pull Request cần nêu nguồn chứng từ,
   lý do ánh xạ và các điểm cần xác minh.
3. Người phê duyệt kiểm tra nguồn, tính duy nhất của `source_id` và `account_id`,
   cách tách `legal_name` với `trading_name`, ghi chú về tên trùng và các mục
   trong audit log. Người phê duyệt quyết định `approved` hoặc `rejected`, điền
   `approved_by` và ngày duyệt nếu chấp thuận.
4. Chỉ hợp nhất Pull Request sau khi người phê duyệt xác nhận. Lịch sử commit,
   nội dung thảo luận, người duyệt và thời điểm hợp nhất trong Git là Audit
   Trail có thể kiểm tra lại.

Không sửa trực tiếp trên nhánh chính. Audit log là nhật ký chỉ bổ sung; mỗi thay
đổi trường cần có một dòng riêng, không xóa hoặc ghi đè lịch sử đã hợp nhất.
`timestamp` dùng thời gian ISO 8601 có múi giờ; `old_value` để trống khi tạo
trường hoặc bản ghi mới.

## Quy tắc định danh và tên trùng

- Mỗi chứng từ nguồn chỉ được ánh xạ tới một `account_id`, và mỗi dòng phải có
  `source_id` cùng `account_id` riêng, không rỗng.
- Giữ nguyên mã tham chiếu ngắn như `QT-011`, `SO-009`, `INV-070`, `SN-001`,
  `ACC 01` và `ACC 03`. Khi số chứng từ bị lặp giữa các PDF hoặc bị thiếu, dùng
  tên tệp PDF làm `source_id` để phân biệt nguồn.
- Không tự động gộp chỉ vì `legal_name` giống nhau. Các bản ghi có tên như
  Harbor Supply Co., Cedar Peak Solutions hoặc Maple Trade Supplies vẫn giữ
  `account_id` riêng theo nguồn. Cặp `ACC 01` và `ACC 03` cùng có
  `legal_name` là Harbor Supply Co. nhưng đến từ hai tệp PDF riêng, vì vậy phải
  giữ cả hai mã và ghi rõ lý do trong `note`.
- Chỉ xem xét gộp sau khi có bằng chứng định danh đáng tin cậy và quyết định
  được người phê duyệt ghi nhận qua Pull Request. Không ghi phần đuôi nhiễu như
  `TAX` vào tên pháp nhân. Tên giao dịch, nếu có trong nguồn, được ghi riêng
  trong `trading_name`.

## Cấu trúc Audit Log

`crosswalk_audit_log.csv` dùng UTF-8 và có đúng các cột sau:

| Cột | Ý nghĩa |
| --- | --- |
| `timestamp` | Thời điểm thay đổi theo ISO 8601, có múi giờ |
| `source_id` | Mã định danh của bản ghi nguồn được thay đổi |
| `field_changed` | Tên trường được tạo hoặc cập nhật |
| `old_value` | Giá trị trước thay đổi, để trống khi tạo mới |
| `new_value` | Giá trị sau thay đổi |
| `changed_by` | Người thực hiện thay đổi |

File log đi kèm có các dòng mẫu: người thực hiện tạo hai mã tham chiếu riêng,
và Tech Lead chuyển một ánh xạ từ `pending` sang `approved`. Các thay đổi thực
tế phải được ghi vào log trong cùng Pull Request với thay đổi crosswalk.
