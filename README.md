[![hacs][hacs-badge]][hacs-repo]
[![Project Maintenance][maintenance-badge]][maintenance]

## Công cụ theo dõi nước sạch Wadaco cho HomeAssistant

Integration này lấy dữ liệu tiêu thụ nước và hóa đơn từ cổng chăm sóc khách hàng **Wadaco** (`cskh.wadaco.com.vn`) để hiển thị trực tiếp trên UI [Home Assistant](https://www.home-assistant.io), không cần đăng nhập lại trên web mỗi khi muốn xem chỉ số hoặc hóa đơn.

### Các tính năng

1. Thiết lập **một bước duy nhất** — mã chi nhánh + mã khách hàng + mật khẩu.
2. Theo dõi **nhiều mã khách hàng** đồng thời.
3. Lấy **lịch sử hóa đơn/chỉ số của năm hiện tại**.
4. **Chu kỳ cập nhật tùy chỉnh** từ 1 đến 48 giờ, mặc định **12 giờ** — cao hơn nhiều so với các integration điện (thường 3 giờ) vì chỉ số nước chỉ được nhân viên ghi tay **một lần mỗi tháng, thường vào ngày 4-6**, nên không cần lấy dữ liệu thường xuyên hơn.
5. Có thể đổi chu kỳ cập nhật sau khi cài đặt mà không cần xóa integration.
6. Có **nút nhấn "Làm mới dữ liệu"** (`button.{ma_khach_hang}_refresh`) để cập nhật ngay khi cần, không phải chờ chu kỳ.

### Sensors được tạo

Entity ID có dạng `sensor.{ma_khach_hang}_{key}` (viết thường).

| Sensor | Ý nghĩa | Đơn vị |
|---|---|---|
| `water_consumption` | Tiêu thụ nước của kỳ hóa đơn gần nhất | m³ |
| `meter_index` | Chỉ số đồng hồ nước mới nhất ★ | m³ |
| `bill_amount` | Số tiền hóa đơn nước gần nhất ★ | VNĐ |
| `payment_status` | Tình trạng thanh toán hóa đơn gần nhất | — |
| `from_date` | Ngày đầu kỳ hóa đơn gần nhất | — |
| `to_date` | Ngày chốt số (ghi số) gần nhất | — |
| `latest_update` | Thời điểm cập nhật dữ liệu lần cuối | — |

> ★ Sensor có **attributes mở rộng** — xem chi tiết bên dưới.

### Attributes mở rộng

**`water_consumption`**: `history` (tiêu thụ từng kỳ trong năm hiện tại, mỗi phần tử có đầy đủ các trường như `bill_amount` bên dưới).

**`meter_index`**: `old_index` (chỉ số đầu kỳ), `meter_no` (số serial đồng hồ), `history` (danh sách các kỳ trong năm hiện tại).

**`bill_amount`**: `period`, `invoice_no`, `invoice_series` (số ký hiệu hóa đơn), `meter_no`, `old_index`, `new_index`, `consumption_m3`, `from_date`, `to_date`, `read_date`, `invoice_date` (ngày lập hóa đơn), `detail_items` (chi tiết đơn giá theo từng bậc: `name`, `quantity`, `unit_price`, `amount`), `amount_before_fees` (tiền nước trước phí), `vat_rate`, `vat`, `environment_fee_rate`, `environment_fee` (phí bảo vệ môi trường), `wastewater_fee` (phí thoát nước), `total_amount`, `total_amount_words` (số tiền bằng chữ), `paid`, và `history` (toàn bộ hóa đơn trong năm hiện tại, mỗi phần tử có đầy đủ các trường trên) — đủ thông tin cơ bản để render lại một hóa đơn.

### Thẻ hóa đơn `custom:wadaco-water-card`

Integration **tự kèm** một thẻ Lovelace hiển thị hóa đơn tiền nước (kỳ hóa đơn, chỉ số cũ/mới, tiêu thụ, chi tiết đơn giá, thuế/phí, tổng tiền, trạng thái thanh toán), thay thế cho thẻ markdown vẽ tay bằng template. Thẻ được nạp tự động khi integration chạy — **không cần** thêm resource thủ công (sau khi cập nhật, tải lại trình duyệt nếu chưa thấy thẻ).

```yaml
type: custom:wadaco-water-card
entity: sensor.CUSTOMER_CODE_meter_index
```

| Tùy chọn | Mặc định | Ý nghĩa |
|---|---|---|
| `entity` | *(bắt buộc)* | Sensor `meter_index` của mã khách hàng |
| `title` | `WADACO NƯỚC SẠCH` | Tiêu đề thẻ |
| `show_refresh` | `true` | Hiện nút làm mới dữ liệu (nhấn `button.{ma_khach_hang}_refresh`) |
| `show_dependency_warning` | `true` | Cảnh báo nếu chưa cài `tabbed-card` / `apexcharts-card` |
| `update_entity` | `sensor.{ma_khach_hang}_latest_update` | Sensor thời điểm cập nhật |
| `refresh_entity` | `button.{ma_khach_hang}_refresh` | Nút làm mới dữ liệu |
| `estimate_consumption_entity` | *(không có)* | Sensor lượng nước tiêu thụ tháng này (m³) từ thiết bị đo của bạn — khai báo để bật phần **Tạm tính** |
| `estimate_cost_entity` | *(không có)* | Sensor thành tiền sau VAT (VNĐ); nếu bỏ trống thì thẻ tự tính |
| `price_tiers` | Bậc giá sinh hoạt 8.500 / 9.900 / 16.000 / 27.000 đ/m³ (mỗi bậc 10 m³) | Bậc giá dùng khi tự tính, dạng danh sách `{limit, price}` (`limit: null` cho bậc cuối) |

**Tạm tính từ cảm biến:** số liệu của Wadaco là chỉ số do nhân viên **ghi tay** mỗi tháng một lần. Nếu nhà bạn có cảm biến đo nước riêng, khai báo `estimate_consumption_entity` để thẻ hiện thêm khung **Tạm tính tháng này** (tiêu thụ + thành tiền). Thành tiền lấy từ `estimate_cost_entity` nếu có; nếu không, thẻ tự tính theo `price_tiers`, áp thuế GTGT/phí BVMT theo tỷ lệ của hóa đơn gần nhất và cộng các khoản chênh lệch khác của hóa đơn đó.

```yaml
type: custom:wadaco-water-card
entity: sensor.CUSTOMER_CODE_meter_index
estimate_consumption_entity: sensor.water_clean_inlet_tank_monthly_m3
estimate_cost_entity: sensor.water_cost_monthly_after_tax   # tùy chọn
```

Dùng nút **‹ ›** cạnh kỳ hóa đơn để xem lại các kỳ trước trong năm.

Dòng **Tiền nước kỳ trước** kèm theo mức tăng/giảm (%) của tổng tiền kỳ đang xem so với kỳ trước: **▲ đỏ** khi tăng, **▼ xanh** khi giảm.

### Thẻ biểu đồ `custom:wadaco-water-chart-card`

Biểu đồ kết hợp **khối lượng nước (m³, dạng cột)** và **tổng tiền nước (VNĐ, dạng đường)** theo tháng trên 2 trục, lấy từ attribute `history`. Thẻ dựng sẵn cấu hình [apexcharts-card](https://github.com/RomRider/apexcharts-card) nên chỉ cần khai báo entity (yêu cầu đã cài apexcharts-card).

```yaml
type: custom:wadaco-water-chart-card
entity: sensor.CUSTOMER_CODE_meter_index
```

| Tùy chọn | Mặc định | Ý nghĩa |
|---|---|---|
| `entity` | *(bắt buộc)* | Sensor `meter_index` của mã khách hàng |
| `title` | `Tiêu thụ & tiền nước theo tháng` | Tiêu đề biểu đồ |
| `graph_span` | `12month` | Khoảng thời gian hiển thị (cú pháp của apexcharts-card) |
| `consumption_color` | `var(--primary-color)` | Màu cột khối lượng nước |
| `amount_color` | `#ff9800` | Màu đường tiền nước |

### Dashboard mẫu (charts)

Thư mục [`charts/`](charts/) chứa một mẫu dashboard dạng YAML (`wadaco_dashboard.yaml`) gồm 2 tab: **Hóa đơn** (`wadaco-water-card`) và **Biểu đồ** (`wadaco-water-chart-card`), dựa trên attribute `history` của sensor `meter_index`.

**Phụ thuộc:** cài thêm qua **HACS → Frontend** trước khi dùng:
- [tabbed-card](https://github.com/kinghat/tabbed-card) — chia dashboard thành các tab.
- [apexcharts-card](https://github.com/RomRider/apexcharts-card) — vẽ biểu đồ tiêu thụ và tiền nước (dùng bởi `wadaco-water-chart-card`).

> HACS không hỗ trợ khai báo phụ thuộc giữa các repository, nên 2 thẻ trên phải cài thủ công. Nếu thiếu, thẻ `wadaco-water-card` sẽ hiện cảnh báo kèm đường dẫn cài đặt.

**Cách dùng:**
1. Mở dashboard cần thêm → **Chỉnh sửa** → **Thêm thẻ** → **Thủ công** (Manual).
2. Dán nội dung file [`charts/wadaco_dashboard.yaml`](charts/wadaco_dashboard.yaml) vào.
3. Thay tất cả `CUSTOMER_CODE` bằng mã khách hàng của bạn (trùng với phần `{ma_khach_hang}` trong entity ID, xem [Sensors được tạo](#sensors-được-tạo)).
4. Lưu lại.

| Thẻ hóa đơn chi tiết | Biểu đồ tiêu thụ & tiền nước theo tháng |
|---|---|
| ![Thẻ hóa đơn tiền nước](charts/bill.png) | ![Biểu đồ khối lượng nước và tiền nước theo tháng](charts/timeline.png) |

## Yêu cầu trước khi cài đặt

### Tài khoản trên cổng CSKH Wadaco

Vào [cskh.wadaco.com.vn](https://cskh.wadaco.com.vn/gcare-mainlogin/) và đăng nhập thử để lấy:
- **Mã khách hàng** (`customer_code`) — có trên hóa đơn nước hàng tháng.
- **Mật khẩu** tài khoản đã đăng ký.

> Mã chi nhánh quản lý (`org_code`) mặc định là **Wadaco** (`CN0181`) trong form thiết lập — chỉ cần đổi nếu tài khoản của bạn thuộc chi nhánh khác (chọn trong danh sách hoặc tự nhập).

## Cài đặt

### Cách 1: Thêm nhanh qua HACS (khuyến nghị)

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mkbyme&repository=ha-wadaco-water&category=integration)

Sau khi tải xong, **khởi động lại HomeAssistant**, rồi tiến hành [Thiết lập](#thiết-lập) phía dưới.

---

Hoặc thêm thủ công:
> HACS > Integrations > ⋮ > Custom repositories > `https://github.com/mkbyme/ha-wadaco-water` > Category: Integration

### Cách 2: Cài đặt thủ công qua Samba / SFTP

1. Tải phiên bản mới nhất từ [GitHub Releases](https://github.com/mkbyme/ha-wadaco-water/releases).
2. Sao chép thư mục `custom_components/wadaco_water` vào thư mục `custom_components` của HomeAssistant.

    ```
    └── configuration.yaml
    └── custom_components
        └── wadaco_water
            └── __init__.py
            └── sensor.py
            └── wadaco_water.py
            └── config_flow.py
            └── const.py
            └── types.py
            └── manifest.json
            └── frontend
                └── wadaco-water-card.js
            └── ...
    ```

3. Khởi động lại HomeAssistant.

## Thiết lập

[![Open your Home Assistant instance and start setting up a new integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=wadaco_water)

Hoặc tìm thủ công: **Settings > Devices & Services > Add Integration** → tìm `Wadaco Nước Sạch`.

Điền thông tin trong **một bước duy nhất**:
- **Mã chi nhánh**: mặc định **Wadaco** (`CN0181`) — chọn giá trị khác trong danh sách hoặc tự nhập nếu cần
- **Mã khách hàng**: mã khách hàng nước (ghi trên hóa đơn)
- **Mật khẩu**: mật khẩu tài khoản CSKH Wadaco
- **Chu kỳ cập nhật dữ liệu**: số giờ giữa các lần lấy dữ liệu (1–48, mặc định 12)

Sau khi xác nhận, các sensors sẽ xuất hiện trong phần Devices.

### Thay đổi chu kỳ cập nhật sau khi cài đặt

Vào **Settings → Devices & Services → Wadaco Nước Sạch → Configure** để chỉnh lại chu kỳ mà không cần xóa và cài lại integration.

[hacs]: https://github.com/custom-components/hacs
[hacs-badge]: https://img.shields.io/badge/HACS-custom-0468BF.svg?style=for-the-badge
[hacs-repo]: https://github.com/mkbyme/ha-wadaco-water
[maintenance-badge]: https://img.shields.io/badge/maintainer-%40mkbyme-F2994B?style=for-the-badge
[maintenance]: https://github.com/mkbyme
