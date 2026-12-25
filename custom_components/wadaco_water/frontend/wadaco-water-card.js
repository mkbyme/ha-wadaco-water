/**
 * Wadaco Nước Sạch — thẻ hóa đơn và thẻ biểu đồ tiền nước.
 *
 * Được integration `wadaco_water` tự phục vụ và tự nạp vào frontend, không cần
 * khai báo resource thủ công. Dùng:
 *
 *   type: custom:wadaco-water-card          # hóa đơn
 *   entity: sensor.<ma_khach_hang>_meter_index
 *
 *   type: custom:wadaco-water-chart-card    # biểu đồ (cần apexcharts-card)
 *   entity: sensor.<ma_khach_hang>_meter_index
 */
const CARD_VERSION = "1.0.10";
const CARD_TAG = "wadaco-water-card";
const CHART_CARD_TAG = "wadaco-water-chart-card";

// Các thẻ HACS mà dashboard mẫu (charts/wadaco_dashboard.yaml) cần.
const DEPENDENCIES = [
  { tag: "tabbed-card", name: "tabbed-card", url: "https://github.com/kinghat/tabbed-card" },
  { tag: "apexcharts-card", name: "apexcharts-card", url: "https://github.com/RomRider/apexcharts-card" },
];
const DEPENDENCY_CHECK_DELAY_MS = 5000;
const PRICE_TABLE_URL = "https://cskh.wadaco.com.vn/tra-cuu-bang-gia-nuoc/";
// Bậc giá nước sinh hoạt (VNĐ/m³, chưa thuế/phí) dùng để tự tính tiền tạm tính
// khi không có cảm biến thành tiền. `limit` là m³ cộng dồn tối đa của bậc.
const DEFAULT_PRICE_TIERS = [
  { limit: 10, price: 8500 },
  { limit: 20, price: 9900 },
  { limit: 30, price: 16000 },
  { limit: null, price: 27000 },
];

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
        { name: "estimate_consumption_entity", selector: { entity: { domain: "sensor" } } },
        { name: "estimate_cost_entity", selector: { entity: { domain: "sensor" } } },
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
    const states = [
      this._config.entity, this._updateEntity, this._refreshEntity,
      this._config.estimate_consumption_entity, this._config.estimate_cost_entity,
    ].map((id) => id && hass.states[id]);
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
          ${this._renderEstimate(history[0])}
          ${history.length ? this._renderBill(history) : `<p class="empty">Không tìm thấy dữ liệu lịch sử hóa đơn nước.</p>`}
          <div class="note">
            * Lưu ý: tiền nước được tính theo đơn giá nước sạch hiện hành của Wadaco cho từng hạng mục sử dụng,
            cộng thuế GTGT, phí bảo vệ môi trường và phí dịch vụ thoát nước (nếu có).
            Xem <a href="${PRICE_TABLE_URL}" target="_blank" rel="noopener noreferrer">bảng giá nước</a>.
          </div>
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
    const change = (now, before) => {
      const base = Number(before || 0);
      if (!base) return "";
      const pct = Math.round(((Number(now || 0) - base) / base) * 100);
      if (!pct) return ` <span class="trend">= 0%</span>`;
      return ` <span class="trend ${pct > 0 ? "up" : "down"}" title="So với kỳ trước">${pct > 0 ? "▲" : "▼"} ${Math.abs(pct)}%</span>`;
    };
    const fee = (label, value) => `
      <tr><td colspan="2" class="muted">${label}</td><td colspan="2" class="num">${money(value)} đ</td></tr>`;

    return `
      <div class="period-nav">
        <button class="nav" data-step="1" ${this._index + 1 >= history.length ? "disabled" : ""} title="Kỳ trước" aria-label="Kỳ trước"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
        <div class="period">
          <div class="label">Kỳ hóa đơn</div>
          <div class="value">Tháng ${esc(current.period)}</div>
        </div>
        <button class="nav" data-step="-1" ${this._index === 0 ? "disabled" : ""} title="Kỳ sau" aria-label="Kỳ sau"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
      </div>
      <table>
        <tr>
          <td colspan="2"><b>Từ ngày:</b> ${esc(current.from_date)}</td>
          <td colspan="2" class="num"><b>Đến ngày:</b> ${esc(current.to_date)}</td>
        </tr>
        <tr>
          <td colspan="2"><b>Ngày ghi số:</b> ${esc(current.read_date)}</td>
          <td colspan="2" class="num small muted"><i>Ngày phát hành: ${esc(current.invoice_date)}</i></td>
        </tr>
        <tr class="sep">
          <td colspan="4"><b>Trạng thái:</b>
            <span class="${current.paid ? "paid" : "unpaid"}">${current.paid ? "Đã thanh toán" : "Chưa thanh toán"}</span>
          </td>
        </tr>

        <tr class="th sep">
          <th>Hạng mục chu kỳ</th><th class="num w22">Số cũ</th><th class="num w22">Số mới</th><th class="num w25">Tiêu thụ</th>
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
          <td colspan="2" class="num"><i>${previous ? `${money(previous.total_amount)} VNĐ` : "-"}</i>${previous ? change(current.total_amount, previous.total_amount) : ""}</td>
        </tr>
        <tr class="total">
          <td colspan="2">TỔNG TIỀN THANH TOÁN:</td>
          <td colspan="2" class="num">${money(current.total_amount)} VNĐ</td>
        </tr>
        ${current.total_amount_words ? `<tr><td colspan="4" class="words">(${esc(current.total_amount_words)})</td></tr>` : ""}
      </table>`;
  }

  _sensorNumber(entityId) {
    const stateObj = entityId && this._hass && this._hass.states[entityId];
    if (!stateObj) return null;
    const value = Number.parseFloat(stateObj.state);
    return Number.isFinite(value) ? value : null;
  }

  // Tự tính tiền từ lượng tiêu thụ: bậc giá + thuế GTGT/phí BVMT theo tỷ lệ của hóa đơn
  // gần nhất, cộng phần chênh lệch còn lại của hóa đơn đó (phí thoát nước...).
  _estimateCost(m3, latest) {
    const tiers = this._config.price_tiers || DEFAULT_PRICE_TIERS;
    let remaining = m3;
    let floor = 0;
    let beforeFees = 0;
    for (const tier of tiers) {
      if (remaining <= 0) break;
      const size = tier.limit == null ? remaining : Math.min(remaining, tier.limit - floor);
      beforeFees += size * tier.price;
      remaining -= size;
      floor = tier.limit;
    }
    if (!latest) return beforeFees;
    const pre = Number(latest.amount_before_fees || 0);
    const vat = Number(latest.vat || 0);
    const env = Number(latest.environment_fee || 0);
    const adjustment = pre ? Number(latest.total_amount || 0) - pre - vat - env : 0;
    const rates = Number(latest.vat_rate || 0) + Number(latest.environment_fee_rate || 0);
    return Math.max(beforeFees * (1 + rates / 100) + adjustment, 0);
  }

  _renderEstimate(latest) {
    const m3 = this._sensorNumber(this._config.estimate_consumption_entity);
    if (m3 === null) return "";
    const sensorCost = this._sensorNumber(this._config.estimate_cost_entity);
    const cost = sensorCost !== null ? sensorCost : this._estimateCost(m3, latest);
    const source = sensorCost !== null ? "theo cảm biến" : "tự tính theo bậc giá & phí kỳ gần nhất";
    return `
      <div class="estimate">
        <div class="estimate-title"><ha-icon icon="mdi:water-pump"></ha-icon> Tạm tính tháng này (cảm biến)</div>
        <table>
          <tr>
            <td class="muted">Tiêu thụ tạm tính:</td>
            <td class="num accent">${m3.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} m³</td>
          </tr>
          <tr>
            <td class="muted">Thành tiền tạm tính <span class="small">(${source})</span>:</td>
            <td class="num"><b>${money(cost)} VNĐ</b></td>
          </tr>
        </table>
        <div class="small muted"><i>Số liệu tham khảo từ cảm biến nhà bạn — hóa đơn Wadaco dựa trên chỉ số ghi tay hằng tháng.</i></div>
      </div>`;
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
  .trend { margin-left: 4px; font-weight: bold; color: var(--secondary-text-color); white-space: nowrap; }
  .trend.up { color: #f44336; }
  .trend.down { color: #4caf50; }
  .paid { color: #4caf50; font-weight: bold; }
  .unpaid { color: #ff9800; font-weight: bold; }
  .total { border-top: 1px solid #f44336; background-color: rgba(244, 67, 54, 0.05); color: #f44336; font-weight: bold; }
  .total td { padding: 10px 4px; font-size: 14px; }
  .total .num { font-size: 15px; }
  .words { text-align: right; font-size: 11px; font-style: italic; color: var(--secondary-text-color); }
  .note { margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--divider-color); font-size: 11px; font-style: italic; line-height: 1.4; color: var(--secondary-text-color); }
  .note a { color: var(--primary-color); }
  .period-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .period { text-align: center; }
  .period .label { font-size: 12px; color: var(--secondary-text-color); }
  .period .value { font-size: 16px; font-weight: bold; color: var(--primary-text-color); }
  button.nav {
    display: flex; align-items: center; justify-content: center; flex: none;
    width: 40px; height: 40px; padding: 0; border-radius: 50%; cursor: pointer;
    border: 1px solid var(--divider-color); background-color: rgba(127, 127, 127, 0.1);
    color: var(--primary-color); --mdc-icon-size: 28px;
    -webkit-tap-highlight-color: transparent;
  }
  button.nav:hover:not([disabled]) { background-color: rgba(127, 127, 127, 0.2); }
  button.nav:active:not([disabled]) { transform: scale(0.94); }
  button.nav[disabled] { opacity: 0.3; cursor: default; color: var(--secondary-text-color); }
  .estimate { margin-bottom: 10px; padding: 8px; border-radius: 6px; background-color: rgba(2, 136, 209, 0.08); }
  .estimate-title { font-weight: bold; font-size: 13px; color: var(--primary-text-color); margin-bottom: 4px; --mdc-icon-size: 18px; }
  .empty { text-align: center; color: var(--secondary-text-color); }
  .warning { margin-top: 10px; padding: 8px; font-size: 12px; border-radius: 6px; color: var(--primary-text-color); background-color: rgba(255, 152, 0, 0.15); }
  .warning a { color: var(--primary-color); }
  button.icon { border: none; background: none; padding: 0; cursor: pointer; color: var(--secondary-text-color); vertical-align: middle; --mdc-icon-size: 20px; }
  button.icon:hover:not([disabled]) { color: var(--primary-color); }
  button.icon[disabled] { opacity: 0.3; cursor: default; }
  button.spin ha-icon { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
`;

// Vẽ biểu đồ bằng apexcharts-card, cấu hình sinh sẵn từ attribute `history`.
const historyGenerator = (field) => `
  return (entity.attributes.history || []).map((item) => {
    const [month, year] = String(item.period).split('/');
    return [new Date(Number(year), Number(month) - 1, 1).getTime(), Number(item.${field}) || 0];
  }).sort((a, b) => a[0] - b[0]);
`;

class WadacoWaterChartCard extends HTMLElement {
  static getStubConfig(hass) {
    return WadacoWaterCard.getStubConfig(hass);
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", required: true, selector: { entity: { domain: "sensor" } } },
        { name: "title", selector: { text: {} } },
        { name: "graph_span", selector: { text: {} } },
      ],
    };
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("Cần khai báo entity, ví dụ: sensor.<ma_khach_hang>_meter_index");
    }
    this._config = {
      title: "Tiêu thụ & tiền nước theo tháng",
      graph_span: "12month",
      consumption_color: "var(--primary-color)",
      amount_color: "#ff9800",
      ...config,
    };
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._chart) this._chart.hass = hass;
  }

  getCardSize() {
    return 6;
  }

  _apexConfig() {
    const c = this._config;
    const series = (name, field, extra) => ({
      entity: c.entity,
      name,
      data_generator: historyGenerator(field),
      show: { in_header: "before_now" },
      ...extra,
    });
    return {
      type: "custom:apexcharts-card",
      graph_span: c.graph_span,
      span: { end: "month" },
      header: { show: true, title: c.title, show_states: true, colorize_states: true },
      yaxis: [
        { id: "m3", min: 0, decimals: 0 },
        { id: "vnd", min: 0, decimals: 0, opposite: true },
      ],
      series: [
        series("Khối lượng nước", "consumption_m3", {
          type: "column", unit: " m³", yaxis_id: "m3", color: c.consumption_color,
        }),
        series("Tổng tiền nước", "total_amount", {
          type: "line", unit: " VNĐ", yaxis_id: "vnd", color: c.amount_color, stroke_width: 3,
        }),
      ],
      apex_config: {
        markers: { size: 4 },
        xaxis: { labels: { format: "MM/yyyy" } },
        tooltip: { x: { format: "MM/yyyy" } },
      },
    };
  }

  async _build() {
    const build = (this._buildId = (this._buildId || 0) + 1);
    if (!customElements.get("apexcharts-card")) {
      await Promise.race([
        customElements.whenDefined("apexcharts-card"),
        new Promise((resolve) => setTimeout(resolve, DEPENDENCY_CHECK_DELAY_MS)),
      ]);
    }
    if (build !== this._buildId) return;

    this._chart = null;
    if (!customElements.get("apexcharts-card")) {
      const dep = DEPENDENCIES.find((d) => d.tag === "apexcharts-card");
      this.innerHTML = `
        <ha-card>
          <div style="padding: 16px; font-size: 13px; border-radius: 6px; background-color: rgba(255, 152, 0, 0.15);">
            Thẻ biểu đồ cần cài thêm qua HACS (Frontend):
            <a href="${dep.url}" target="_blank" rel="noreferrer" style="color: var(--primary-color);">${dep.name}</a>
          </div>
        </ha-card>`;
      return;
    }

    const chart = document.createElement("apexcharts-card");
    chart.setConfig(this._apexConfig());
    if (this._hass) chart.hass = this._hass;
    this._chart = chart;
    this.replaceChildren(chart);
  }
}

if (!customElements.get(CARD_TAG)) {
  customElements.define(CARD_TAG, WadacoWaterCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: CARD_TAG,
    name: "Wadaco Nước Sạch",
    description: "Hóa đơn tiền nước Wadaco (chỉ số, tiêu thụ, chi phí, trạng thái thanh toán).",
    preview: true,
    documentationURL: "https://github.com/mkbyme/ha-wadaco-water",
  });
}

if (!customElements.get(CHART_CARD_TAG)) {
  customElements.define(CHART_CARD_TAG, WadacoWaterChartCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: CHART_CARD_TAG,
    name: "Wadaco Nước Sạch — Biểu đồ",
    description: "Biểu đồ khối lượng nước (m³) và tiền nước (VNĐ) theo tháng. Cần apexcharts-card.",
    preview: true,
    documentationURL: "https://github.com/mkbyme/ha-wadaco-water",
  });
  console.info(`%c WADACO-WATER-CARD %c v${CARD_VERSION} `, "color: white; background: #0288d1; font-weight: 700;", "color: #0288d1; background: white; font-weight: 700;");
}
