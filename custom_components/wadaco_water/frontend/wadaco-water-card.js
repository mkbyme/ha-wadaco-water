/**
 * Wadaco Nước Sạch — thẻ hóa đơn tiền nước.
 *
 * Được integration `wadaco_water` tự phục vụ và tự nạp vào frontend, không cần
 * khai báo resource thủ công. Dùng:
 *
 *   type: custom:wadaco-water-card
 *   entity: sensor.<ma_khach_hang>_meter_index
 */
const CARD_VERSION = "1.0.5";
const CARD_TAG = "wadaco-water-card";

// Các thẻ HACS mà dashboard mẫu (charts/wadaco_dashboard.yaml) cần.
const DEPENDENCIES = [
  { tag: "tabbed-card", name: "tabbed-card", url: "https://github.com/kinghat/tabbed-card" },
  { tag: "apexcharts-card", name: "apexcharts-card", url: "https://github.com/RomRider/apexcharts-card" },
];
const DEPENDENCY_CHECK_DELAY_MS = 5000;

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

const money = (value) => Number(value || 0).toLocaleString("vi-VN", { maximumFractionDigits: 0 });

const formatTimestamp = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "-";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

class WadacoWaterCard extends HTMLElement {
  static getStubConfig(hass) {
    const entity = Object.keys(hass.states).find(
      (id) => id.startsWith("sensor.") && id.endsWith("_meter_index") && hass.states[id].attributes.history
    );
    return { entity: entity || "sensor.CUSTOMER_CODE_meter_index" };
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { domain: "sensor" } } },
        { name: "title", selector: { text: {} } },
        { name: "show_refresh", selector: { boolean: {} } },
        { name: "show_dependency_warning", selector: { boolean: {} } },
      ],
    };
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("Cần khai báo entity, ví dụ: sensor.<ma_khach_hang>_meter_index");
    }
    this._config = {
      title: "WADACO NƯỚC SẠCH",
      show_refresh: true,
      show_dependency_warning: true,
      ...config,
    };
    const prefix = this._config.entity.replace(/^sensor\./, "").replace(/_meter_index$/, "");
    this._customerCode = prefix;
    this._updateEntity = this._config.update_entity || `sensor.${prefix}_latest_update`;
    this._refreshEntity = this._config.refresh_entity || `button.${prefix}_refresh`;
    this._index = 0;
    this._lastStates = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const states = [this._config.entity, this._updateEntity, this._refreshEntity].map((id) => hass.states[id]);
    if (this._lastStates && states.every((s, i) => s === this._lastStates[i])) return;
    this._lastStates = states;
    this._checkDependencies();
    this._render();
  }

  getCardSize() {
    return 9;
  }

  _checkDependencies() {
    if (this._dependenciesChecked || !this._config.show_dependency_warning) return;
    this._dependenciesChecked = true;
    // Resource của HACS được nạp bất đồng bộ — chờ một lúc rồi mới kết luận là thiếu.
    setTimeout(() => {
      this._missing = DEPENDENCIES.filter((d) => !customElements.get(d.tag));
      if (this._missing.length) this._render();
    }, DEPENDENCY_CHECK_DELAY_MS);
  }

  _history() {
    const stateObj = this._hass && this._hass.states[this._config.entity];
    return (stateObj && stateObj.attributes.history) || [];
  }

  _render() {
    if (!this.shadowRoot || !this._config) return;
    const history = this._history();
    if (this._index >= history.length) this._index = Math.max(history.length - 1, 0);
    const stateObj = this._hass && this._hass.states[this._config.entity];
    const meterNo = (stateObj && stateObj.attributes.meter_no) || (history[0] && history[0].meter_no) || "-";
    const updateObj = this._hass && this._hass.states[this._updateEntity];
    const hasRefresh = this._config.show_refresh && this._hass && this._hass.states[this._refreshEntity];

    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card>
        <div class="receipt">
          <div class="head">
            <h3>${esc(this._config.title)}</h3>
            ${hasRefresh ? `<button class="icon refresh" title="Làm mới dữ liệu"><ha-icon icon="mdi:refresh"></ha-icon></button>` : ""}
            <div class="sub">
              Danh bộ: <b>${esc(this._customerCode)}</b> | ĐH: ${esc(meterNo)}
              | <i>Cập nhật: ${esc(formatTimestamp(updateObj && updateObj.state))}</i>
            </div>
          </div>
          ${history.length ? this._renderBill(history) : `<p class="empty">Không tìm thấy dữ liệu lịch sử hóa đơn nước.</p>`}
          ${this._renderMissing()}
        </div>
      </ha-card>`;

    const refresh = this.shadowRoot.querySelector(".refresh");
    if (refresh) refresh.addEventListener("click", () => this._refresh(refresh));
    this.shadowRoot.querySelectorAll("[data-step]").forEach((btn) =>
      btn.addEventListener("click", () => {
        this._index += Number(btn.dataset.step);
        this._render();
      })
    );
  }

  _renderBill(history) {
    const current = history[this._index];
    const previous = history[this._index + 1];
    const items = current.detail_items || [];
    const fee = (label, value) => `
      <tr><td colspan="2" class="muted">${label}</td><td colspan="2" class="num">${money(value)} đ</td></tr>`;

    return `
      <table>
        <tr>
          <td colspan="2">
            <button class="icon nav" data-step="1" ${this._index + 1 >= history.length ? "disabled" : ""} title="Kỳ trước"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
            <b>Kỳ hóa đơn:</b> Tháng ${esc(current.period)}
            <button class="icon nav" data-step="-1" ${this._index === 0 ? "disabled" : ""} title="Kỳ sau"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
          </td>
          <td colspan="2" class="num"><b>Ngày ghi số:</b> ${esc(current.read_date)}</td>
        </tr>
        <tr>
          <td colspan="2"><b>Từ ngày:</b> ${esc(current.from_date)}</td>
          <td colspan="2" class="num"><b>Đến ngày:</b> ${esc(current.to_date)}</td>
        </tr>
        <tr class="sep">
          <td colspan="2"><b>Trạng thái:</b>
            <span class="${current.paid ? "paid" : "unpaid"}">${current.paid ? "Đã thanh toán" : "Chưa thanh toán"}</span>
          </td>
          <td colspan="2" class="num small muted"><i>Ngày phát hành: ${esc(current.invoice_date)}</i></td>
        </tr>

        <tr class="th sep">
          <th>Hạng mục chu kỳ</th><th class="num w22">Số cũ</th><th class="num w22">Số mới</th><th class="num w25">Sản lượng</th>
        </tr>
        <tr class="dashed">
          <td><b>Kỳ ${esc(current.period)}</b></td>
          <td class="num">${esc(current.old_index)}</td>
          <td class="num">${esc(current.new_index)}</td>
          <td class="num accent">${esc(current.consumption_m3)} m³</td>
        </tr>
        <tr class="sep muted">
          <td>• Kỳ trước (${esc(previous ? previous.period : "-")})</td>
          <td class="num">${esc(previous ? previous.old_index : "-")}</td>
          <td class="num">${esc(previous ? previous.new_index : "-")}</td>
          <td class="num">${esc(previous ? previous.consumption_m3 : "-")} m³</td>
        </tr>

        <tr class="th">
          <td colspan="2">Chi tiết chi phí:</td><td colspan="2" class="num">Số tiền</td>
        </tr>
        ${items.map((item) => `
          <tr>
            <td colspan="2" class="muted">· ${esc(item.name)}: ${esc(item.quantity)} m³ × ${money(item.unit_price)}</td>
            <td colspan="2" class="num">${money(item.amount)} đ</td>
          </tr>`).join("")}
        ${fee("+ Tiền nước chưa thuế:", current.amount_before_fees)}
        ${fee(`+ Thuế GTGT (${esc(current.vat_rate)}%):`, current.vat)}
        ${fee(`+ Phí bảo vệ môi trường (${esc(current.environment_fee_rate)}%):`, current.environment_fee)}
        ${fee("+ Phí dịch vụ thoát nước:", current.wastewater_fee)}
        <tr class="dashed"><td colspan="4"></td></tr>
        <tr>
          <td colspan="2" class="muted">Tiền nước kỳ trước:</td>
          <td colspan="2" class="num"><i>${previous ? `${money(previous.total_amount)} VNĐ` : "-"}</i></td>
        </tr>
        <tr class="total">
          <td colspan="2">TỔNG TIỀN THANH TOÁN:</td>
          <td colspan="2" class="num">${money(current.total_amount)} VNĐ</td>
        </tr>
        ${current.total_amount_words ? `<tr><td colspan="4" class="words">(${esc(current.total_amount_words)})</td></tr>` : ""}
      </table>`;
  }

  _renderMissing() {
    if (!this._missing || !this._missing.length) return "";
    return `
      <div class="warning">
        Dashboard mẫu cần cài thêm qua HACS (Frontend):
        ${this._missing.map((d) => `<a href="${d.url}" target="_blank" rel="noreferrer">${d.name}</a>`).join(", ")}
      </div>`;
  }

  async _refresh(button) {
    button.disabled = true;
    button.classList.add("spin");
    try {
      await this._hass.callService("button", "press", { entity_id: this._refreshEntity });
    } finally {
      setTimeout(() => {
        button.disabled = false;
        button.classList.remove("spin");
      }, 2000);
    }
  }
}

const STYLES = `
  .receipt { margin: 12px; padding: 10px; border: 1px dashed #777; border-radius: 8px; }
  .head { position: relative; text-align: center; border-bottom: 1px dashed #777; padding-bottom: 10px; margin-bottom: 10px; }
  .head h3 { margin: 0; text-transform: uppercase; color: var(--primary-text-color); }
  .sub { font-size: 13px; color: var(--secondary-text-color); }
  .refresh { position: absolute; top: -4px; right: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; color: var(--primary-text-color); }
  td, th { padding: 4px; }
  th { text-align: left; }
  .num { text-align: right; }
  .w22 { width: 22%; } .w25 { width: 25%; }
  .muted { color: var(--secondary-text-color); }
  .small { font-size: 11px; }
  .sep { border-bottom: 1px solid var(--divider-color); }
  .sep td { padding-bottom: 10px; }
  .dashed { border-bottom: 1px dashed var(--divider-color); }
  .dashed td { padding-top: 8px; padding-bottom: 8px; }
  .th { font-weight: bold; background-color: rgba(127, 127, 127, 0.06); }
  .th td, .th th { padding-top: 8px; }
  .accent { color: var(--primary-color); font-weight: bold; }
  .paid { color: #4caf50; font-weight: bold; }
  .unpaid { color: #ff9800; font-weight: bold; }
  .total { border-top: 1px solid #f44336; background-color: rgba(244, 67, 54, 0.05); color: #f44336; font-weight: bold; }
  .total td { padding: 10px 4px; font-size: 14px; }
  .total .num { font-size: 15px; }
  .words { text-align: right; font-size: 11px; font-style: italic; color: var(--secondary-text-color); }
  .empty { text-align: center; color: var(--secondary-text-color); }
  .warning { margin-top: 10px; padding: 8px; font-size: 12px; border-radius: 6px; color: var(--primary-text-color); background-color: rgba(255, 152, 0, 0.15); }
  .warning a { color: var(--primary-color); }
  button.icon { border: none; background: none; padding: 0; cursor: pointer; color: var(--secondary-text-color); vertical-align: middle; --mdc-icon-size: 20px; }
  button.icon:hover:not([disabled]) { color: var(--primary-color); }
  button.icon[disabled] { opacity: 0.3; cursor: default; }
  button.spin ha-icon { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
`;

if (!customElements.get(CARD_TAG)) {
  customElements.define(CARD_TAG, WadacoWaterCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: CARD_TAG,
    name: "Wadaco Nước Sạch",
    description: "Hóa đơn tiền nước Wadaco (chỉ số, sản lượng, chi phí, trạng thái thanh toán).",
    preview: true,
    documentationURL: "https://github.com/mkbyme/ha-wadaco-water",
  });
  console.info(`%c WADACO-WATER-CARD %c v${CARD_VERSION} `, "color: white; background: #0288d1; font-weight: 700;", "color: #0288d1; background: white; font-weight: 700;");
}
