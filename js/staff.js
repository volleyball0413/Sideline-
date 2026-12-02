/* ==========================================================================
   スタッフ管理・QRレジ画面スクリプト
   ・食べた商品の組み合わせタップによる自動合計・個別/まとめ会計
   ・大きな商品写真のアップロード＆GitHub公開用 menu_data.json 書き出し
   ・GitHub Pages単体モード ＆ Pythonサーバー同期モード 両対応
   ========================================================================== */

(function () {
  "use strict";

  const CAT_LABELS = {
    food: "🍽️ フード",
    soft_drink: "🥤 ソフトドリンク",
    night_menu: "🌙 夜メニュー",
    alcohol: "🍺 アルコール",
  };

  const state = {
    isServerMode: false,
    activeTab: "register",
    menuFilterCat: "all",
    soundEnabled: true,
    showServed: false,
    settings: Object.assign({}, window.CafeShared.DEFAULT_SETTINGS),
    menu: window.CafeShared.DEFAULT_MENU.slice(),
    dashboard: null,
    baseAppUrl: window.CafeShared.getBaseAppUrl(),
    knownMaxOrderId: null,
    knownCallCount: 0,

    // レジ状態
    currentCheckout: null,
    selectedItemIds: new Set(),
    paymentMethod: "cash",
    mergeNextScan: false,

    // 写真クイック変更対象
    quickPhotoTargetItem: null,

    // カメラ状態
    mediaStream: null,
    scanLoopId: null,
  };

  function formatYen(n) {
    return "¥" + Number(n || 0).toLocaleString("ja-JP");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadStaticSales() {
    try {
      return JSON.parse(localStorage.getItem("cafe_static_sales_v3") || "[]");
    } catch (_) {
      return [];
    }
  }

  function appendStaticSale(record) {
    const list = loadStaticSales();
    list.unshift(record);
    localStorage.setItem("cafe_static_sales_v3", JSON.stringify(list.slice(0, 100)));
  }

  function saveLocalCustomMenuAndSettings() {
    localStorage.setItem("cafe_custom_menu_v3", JSON.stringify(state.menu));
    localStorage.setItem("cafe_custom_settings_v3", JSON.stringify(state.settings));
  }

  function playTone(type) {
    if (!state.soundEnabled && type !== "scan") return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;

      if (type === "scan") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1046.5, now);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
      } else {
        [659.25, 523.25].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + i * 0.22);
          gain.gain.setValueAtTime(0.2, now + i * 0.22);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.22 + 0.45);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now + i * 0.22);
          osc.stop(now + i * 0.22 + 0.46);
        });
      }
    } catch (_) {}
  }

  async function apiGet(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  }

  async function apiPost(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "通信エラー");
    return data;
  }

  function switchStaffTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll(".snav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.stab === tab);
    });
    ["orders", "register", "menu", "qrprint"].forEach((t) => {
      document.getElementById(`stab-${t}`).classList.toggle("hidden", t !== tab);
    });
    if (tab !== "register") {
      stopCameraScanner();
    }
    if (tab === "qrprint") {
      renderPrintableQrCards();
    }
  }

  function renderAllViews() {
    document.getElementById("staffStoreTitle").textContent =
      state.settings.store_name || "コートサイド・テラスカフェ";
    document.getElementById("staffModeLabel").textContent = state.isServerMode
      ? "🟢 リアルタイムサーバー同期中"
      : "🌐 GitHub Pages / QR直接読取モード";

    document.getElementById("staticModeKitchenInfo").classList.toggle("hidden", state.isServerMode);
    document.getElementById("activeTablesPanel").classList.toggle("hidden", !state.isServerMode);

    if (state.isServerMode && state.dashboard) {
      const { orders, tables, recent_payments, sales_summary } = state.dashboard;

      const unservedCount = orders.filter((o) => o.status !== "served").length;
      const pBadge = document.getElementById("pendingOrdersBadge");
      pBadge.textContent = String(unservedCount);
      pBadge.classList.toggle("hidden", unservedCount === 0);

      const callingTables = tables.filter((t) => t.occupied && t.session && t.session.staff_call);
      const callStrip = document.getElementById("staffCallStrip");
      callStrip.classList.toggle("hidden", callingTables.length === 0);
      callStrip.innerHTML = "";
      callingTables.forEach((t) => {
        const div = document.createElement("div");
        div.className = "call-alert-item";
        div.innerHTML = `
          <span>🔔 テーブル${t.table_number} からお呼び出し：${escapeHtml(t.session.staff_call_reason || "スタッフ呼び出し")}</span>
          <button type="button" class="action-btn">対応完了</button>
        `;
        div.querySelector("button").addEventListener("click", async () => {
          await apiPost("./api/staff/clear-call", { session_id: t.session.id });
          await refreshDashboard();
        });
        callStrip.appendChild(div);
      });

      renderOrdersBoard(orders);
      renderActiveTablesForRegister(tables);
      renderSalesAndSettings(sales_summary, recent_payments, state.settings);
      renderDemoQuickLinks(tables);
    } else {
      // Static Mode
      renderOrdersBoard([]);
      const sales = loadStaticSales();
      const byMethod = { cash: 0, qr_pay: 0, card: 0 };
      let total = 0;
      sales.forEach((s) => {
        total += s.total_amount;
        byMethod[s.payment_method] = (byMethod[s.payment_method] || 0) + s.total_amount;
      });
      renderSalesAndSettings(
        { total, count: sales.length, by_method: byMethod },
        sales,
        state.settings
      );
      renderDemoQuickLinks([]);
    }

    renderMenuManagement();
  }

  // タブ1: 注文ボード
  function renderOrdersBoard(orders) {
    const grid = document.getElementById("ordersGrid");
    grid.innerHTML = "";

    const visibleOrders = state.showServed
      ? orders
      : orders.filter((o) => o.status !== "served");

    if (visibleOrders.length === 0) {
      grid.innerHTML = `
        <div class="panel-card">
          <h3>✨ 未提供の注文はありません</h3>
          <p class="muted">
            ${
              state.isServerMode
                ? "お客さまがスマホから注文すると、ここにリアルタイムでカードが表示されます。"
                : "「💴 QRレジ」タブでお客さまのお会計QRコードを読み取ると、食べた商品一覧から個別・まとめ会計ができます。"
            }
          </p>
        </div>
      `;
      return;
    }

    visibleOrders.forEach((order) => {
      const card = document.createElement("div");
      card.className = `order-card status-${order.status}`;
      const timePart = (order.created_at || "").split(" ")[1] || "";
      const noteHtml = order.note
        ? `<div class="order-note-alert">⚠️ ご要望：${escapeHtml(order.note)}</div>`
        : "";

      const itemsLi = order.items
        .map((it) => {
          const opt = it.selected_option
            ? `<span class="order-opt-sub">・${escapeHtml(it.selected_option)}</span>`
            : "";
          return `
            <li>
              <div>${escapeHtml(it.item_emoji)} ${escapeHtml(it.item_name)} ${opt}</div>
              <span>×${it.quantity}</span>
            </li>
          `;
        })
        .join("");

      let actionsHtml = "";
      if (order.status === "pending") {
        actionsHtml = `
          <button type="button" class="btn-prep" data-next="preparing">🍳 調理中にする</button>
          <button type="button" class="btn-serve" data-next="served">✨ 提供済みにする</button>
        `;
      } else if (order.status === "preparing") {
        actionsHtml = `<button type="button" class="btn-serve" data-next="served">✨ 提供済みにする</button>`;
      } else {
        actionsHtml = `<button type="button" class="outline-btn" data-next="pending">↩ 未提供に戻す</button>`;
      }

      card.innerHTML = `
        <div>
          <div class="order-card-head">
            <span class="order-table-badge">テーブル ${order.table_number}番</span>
            <span class="order-time">注文時刻 ${escapeHtml(timePart)}</span>
          </div>
          ${noteHtml ? `<div class="mt-md">${noteHtml}</div>` : ""}
          <ul class="order-items-ul mt-md">${itemsLi}</ul>
        </div>
        <div class="order-card-actions">${actionsHtml}</div>
      `;

      card.querySelectorAll("[data-next]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await apiPost("./api/staff/order-status", {
            order_id: order.id,
            status: btn.dataset.next,
          });
          await refreshDashboard();
        });
      });
      grid.appendChild(card);
    });
  }

  // タブ2: ご利用中テーブル一覧（サーバー接続時）
  function renderActiveTablesForRegister(tables) {
    const container = document.getElementById("activeTablesRegList");
    container.innerHTML = "";

    const occupied = tables.filter((t) => t.occupied);
    if (occupied.length === 0) {
      container.innerHTML = `<p class="muted">現在お会計待ちのテーブルはありません。</p>`;
      return;
    }

    occupied.forEach((t) => {
      const box = document.createElement("div");
      box.className = "reg-table-box";
      const code = t.session.checkout_code;
      box.innerHTML = `
        <div class="reg-table-top">
          <div>
            <strong style="font-size:1.08rem;">🪑 テーブル ${t.table_number}番 (${escapeHtml(code)})</strong>
            <div class="muted">
              未会計 <strong>${t.unpaid_count}点（${formatYen(t.unpaid_total)}）</strong>
              ${t.paid_total > 0 ? ` / 会計済 ${formatYen(t.paid_total)}` : ""}
            </div>
          </div>
          <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
            <button type="button" class="scan-primary-btn" data-open-table>
              💴 商品一覧を開く →
            </button>
            <button type="button" class="outline-btn" data-reset-table>空席化</button>
          </div>
        </div>
      `;

      box.querySelector("[data-open-table]").addEventListener("click", () => {
        lookupAndOpenCheckout(t.session.checkout_token, false);
      });
      box.querySelector("[data-reset-table]").addEventListener("click", async () => {
        if (!confirm(`テーブル${t.table_number}を空席に戻しますか？`)) return;
        await apiPost("./api/staff/reset-table", { table_number: t.table_number });
        await refreshDashboard();
      });
      container.appendChild(box);
    });
  }

  // QRコード文字列（URL / billパラメータ / サーバートークン）を解析してレジ画面に展開！
  async function lookupAndOpenCheckout(rawInput, mergeIntoCurrent = false) {
    const str = (rawInput || "").trim();
    if (!str) return;

    let checkoutPayload = null;

    // 1. URLまたは文字列内に bill=... が含まれる場合、または t3_... 形式の場合
    let billValue = "";
    let serverToken = "";
    if (str.includes("bill=") || str.includes("checkout=")) {
      try {
        const qIndex = str.indexOf("?");
        const qs = new URLSearchParams(qIndex >= 0 ? str.slice(qIndex + 1) : str);
        billValue = qs.get("bill") || "";
        serverToken = qs.get("checkout") || "";
      } catch (_) {}
    } else if (/^t\d+_/.test(str)) {
      billValue = str;
    } else {
      serverToken = str;
    }

    if (state.isServerMode && serverToken) {
      try {
        const res = await apiGet(`./api/staff/checkout-lookup?code=${encodeURIComponent(serverToken)}`);
        if (res && res.found) checkoutPayload = res;
      } catch (_) {}
    }

    if (!checkoutPayload && billValue) {
      checkoutPayload = window.CafeShared.decodeBillParam(billValue, state.menu);
    }

    if (!checkoutPayload || !checkoutPayload.found) {
      alert(
        state.isServerMode
          ? `該当する会計データ「${str}」が見つかりませんでした。`
          : "QRコードから注文データを読み取れませんでした。お客さま画面の「💴 お会計QR」を読み取ってください。"
      );
      return;
    }

    playTone("scan");
    switchStaffTab("register");

    // 同じテーブルで別スマホのQRを合算読取する場合
    if (
      mergeIntoCurrent &&
      state.currentCheckout &&
      state.currentCheckout.is_static_bill &&
      checkoutPayload.is_static_bill
    ) {
      let maxId = state.currentCheckout.items.reduce((m, x) => Math.max(m, x.id), 0);
      checkoutPayload.items.forEach((it) => {
        it.id = ++maxId;
        state.currentCheckout.items.push(it);
      });
      recomputeStaticCheckoutTotals(state.currentCheckout);
      renderCheckoutWorkPanel(true);
      return;
    }

    state.currentCheckout = checkoutPayload;
    state.selectedItemIds = new Set();
    state.paymentMethod = "cash";

    document.getElementById("lastSubPaymentBanner").classList.add("hidden");
    document.getElementById("paymentDoneCard").classList.add("hidden");
    document.getElementById("checkoutPlaceholder").classList.add("hidden");
    document.getElementById("checkoutWorkPanel").classList.remove("hidden");

    renderCheckoutWorkPanel(true);
  }

  function recomputeStaticCheckoutTotals(chk) {
    const counts = new Map();
    chk.items.forEach((it) => {
      const k = `${it.menu_item_id}::${it.selected_option}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    const seen = new Map();
    let unpaidTotal = 0;
    let paidTotal = 0;
    let unpaidCount = 0;

    chk.items.forEach((it) => {
      const k = `${it.menu_item_id}::${it.selected_option}`;
      const c = (seen.get(k) || 0) + 1;
      seen.set(k, c);
      const tot = counts.get(k) || 1;
      it.unit_index = tot > 1 ? c : 0;
      it.unit_total = tot;
      if (it.is_paid) {
        paidTotal += it.unit_price;
      } else {
        unpaidTotal += it.unit_price;
        unpaidCount++;
      }
    });

    chk.unpaid_total = unpaidTotal;
    chk.paid_total = paidTotal;
    chk.unpaid_count = unpaidCount;
    chk.total_count = chk.items.length;
  }

  function renderCheckoutWorkPanel(resetReceivedInput = false) {
    const chk = state.currentCheckout;
    if (!chk) return;

    document.getElementById("regTableTitle").textContent =
      `🪑 テーブル ${chk.table_number}番（${chk.session.checkout_code}）のご注文一覧`;
    document.getElementById("regTableRemainSub").textContent =
      `未会計 残り ${chk.unpaid_count}点（${formatYen(chk.unpaid_total)}）`;

    const unpaidItems = chk.items.filter((i) => !i.is_paid);
    const paidItems = chk.items.filter((i) => i.is_paid);

    const list = document.getElementById("regItemsChecklist");
    list.innerHTML = "";

    let selectedSum = 0;
    const selectedNames = [];

    unpaidItems.forEach((it) => {
      const isSelected = state.selectedItemIds.has(it.id);
      if (isSelected) {
        selectedSum += it.unit_price;
        selectedNames.push(`${it.item_emoji}${it.item_name}`);
      }

      const seqBadge =
        it.unit_index > 0
          ? `<span class="pick-unit-seq">${it.unit_index}/${it.unit_total}個目</span>`
          : "";
      const optHtml = it.selected_option
        ? `<div class="pick-item-sub">オプション：${escapeHtml(it.selected_option)}</div>`
        : "";

      const card = document.createElement("div");
      card.className = "reg-pick-card" + (isSelected ? " is-selected" : "");
      card.innerHTML = `
        <div class="reg-pick-left">
          <span class="pick-indicator">✓</span>
          <div>
            <div class="pick-item-title">
              ${escapeHtml(it.item_emoji)} ${escapeHtml(it.item_name)} ${seqBadge}
            </div>
            ${optHtml}
          </div>
        </div>
        <div class="pick-price">${formatYen(it.unit_price)}</div>
      `;

      card.addEventListener("click", () => {
        if (state.selectedItemIds.has(it.id)) {
          state.selectedItemIds.delete(it.id);
        } else {
          state.selectedItemIds.add(it.id);
        }
        renderCheckoutWorkPanel(true);
      });

      list.appendChild(card);
    });

    const selCount = state.selectedItemIds.size;
    const isAllSelected = unpaidItems.length > 0 && selCount === unpaidItems.length;
    document.getElementById("regSelectedCountLabel").textContent = isAllSelected
      ? `選択中：${selCount}点（残りすべて選択・まとめ会計）`
      : `選択中：${selCount}点${selCount > 0 ? "（個別会計）" : ""}`;

    document.getElementById("regSelectedSummaryPills").textContent =
      selectedNames.length > 0
        ? selectedNames.join(" ＋ ")
        : "上のリストから、この方が食べた商品をタップして選んでください";

    document.getElementById("regSelectedTotal").textContent = formatYen(selectedSum);

    document.querySelectorAll(".pm-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.method === state.paymentMethod);
    });

    document.getElementById("cashCalcBox").classList.toggle("hidden", state.paymentMethod !== "cash");

    const recvInput = document.getElementById("receivedCashInput");
    if (resetReceivedInput) {
      recvInput.value = String(selectedSum);
    }
    updateCashChangeDisplay(selectedSum);

    const payBtn = document.getElementById("completePaymentBtn");
    payBtn.disabled = selCount === 0;
    payBtn.textContent =
      selCount > 0
        ? `✅ 選択した ${selCount}点（${formatYen(selectedSum)}）を会計完了にする`
        : "会計する商品をタップして選択してください";

    const paidSec = document.getElementById("alreadyPaidSection");
    const paidListEl = document.getElementById("alreadyPaidList");
    paidSec.classList.toggle("hidden", paidItems.length === 0);
    paidListEl.innerHTML = "";
    paidItems.forEach((it) => {
      const row = document.createElement("div");
      row.className = "paid-item-row";
      row.innerHTML = `
        <span>✅ 会計済：${escapeHtml(it.item_emoji)} ${escapeHtml(it.item_name)}</span>
        <span>${formatYen(it.unit_price)}</span>
      `;
      paidListEl.appendChild(row);
    });
  }

  function getSelectedTotal() {
    if (!state.currentCheckout) return 0;
    return state.currentCheckout.items
      .filter((i) => !i.is_paid && state.selectedItemIds.has(i.id))
      .reduce((s, i) => s + i.unit_price, 0);
  }

  function updateCashChangeDisplay(selectedSum) {
    const recv = parseInt(document.getElementById("receivedCashInput").value || "0", 10) || 0;
    const diff = recv - selectedSum;
    const disp = document.getElementById("changeAmountDisplay");
    if (diff < 0) {
      disp.textContent = `不足 ${formatYen(Math.abs(diff))}`;
      disp.style.color = "#dc2626";
    } else {
      disp.textContent = formatYen(diff);
      disp.style.color = "#15803d";
    }
  }

  // ==================== カメラQRスキャナー ====================
  let barcodeDetectorInstance = null;

  async function ensureQrDecoder() {
    if ("BarcodeDetector" in window) {
      try {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (formats.includes("qr_code")) {
          barcodeDetectorInstance = new window.BarcodeDetector({ formats: ["qr_code"] });
          return "native";
        }
      } catch (_) {}
    }
    if (window.jsQR) return "jsqr";
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js";
      s.onload = () => resolve(window.jsQR ? "jsqr" : null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
  }

  async function startCameraScanner(mergeMode = false) {
    state.mergeNextScan = mergeMode;
    const statusEl = document.getElementById("scannerStatusMsg");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      statusEl.textContent =
        "※ライブカメラが制限されています。「📸 写真撮影で読取」またはスマホ標準カメラをご利用ください。";
      return;
    }

    const engine = await ensureQrDecoder();
    if (!engine) {
      statusEl.textContent = "QR解析機能を準備できませんでした。";
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      state.mediaStream = stream;
      const video = document.getElementById("qrVideo");
      video.srcObject = stream;
      await video.play();

      document.getElementById("cameraViewportWrap").classList.remove("hidden");
      document.getElementById("startCameraBtn").classList.add("hidden");
      document.getElementById("stopCameraBtn").classList.remove("hidden");
      document.getElementById("scanGuideText").textContent = mergeMode
        ? "【合算読取】2台目のスマホのお会計QRをかざしてください"
        : "お客さまのお会計QRコードを枠内にかざしてください";

      const canvas = document.getElementById("qrDecodeCanvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      const tick = async () => {
        if (!state.mediaStream) return;
        if (video.readyState >= 2) {
          try {
            if (engine === "native" && barcodeDetectorInstance) {
              const codes = await barcodeDetectorInstance.detect(video);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                const raw = codes[0].rawValue;
                const doMerge = state.mergeNextScan;
                stopCameraScanner();
                statusEl.textContent = "✅ QRコードを読み取りました！";
                await lookupAndOpenCheckout(raw, doMerge);
                return;
              }
            } else if (window.jsQR) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const hit = window.jsQR(imgData.data, imgData.width, imgData.height);
              if (hit && hit.data) {
                const doMerge = state.mergeNextScan;
                stopCameraScanner();
                statusEl.textContent = "✅ QRコードを読み取りました！";
                await lookupAndOpenCheckout(hit.data, doMerge);
                return;
              }
            }
          } catch (_) {}
        }
        state.scanLoopId = setTimeout(tick, 220);
      };
      tick();
    } catch (err) {
      statusEl.textContent = `カメラを起動できませんでした（${err.message}）。`;
    }
  }

  function stopCameraScanner() {
    if (state.scanLoopId) {
      clearTimeout(state.scanLoopId);
      state.scanLoopId = null;
    }
    if (state.mediaStream) {
      state.mediaStream.getTracks().forEach((t) => t.stop());
      state.mediaStream = null;
    }
    document.getElementById("cameraViewportWrap").classList.add("hidden");
    document.getElementById("startCameraBtn").classList.remove("hidden");
    document.getElementById("stopCameraBtn").classList.add("hidden");
  }

  async function decodeQrFromImageFile(file) {
    const engine = await ensureQrDecoder();
    const bitmap = await createImageBitmap(file);

    if (engine === "native" && barcodeDetectorInstance) {
      const codes = await barcodeDetectorInstance.detect(bitmap);
      if (codes && codes.length > 0 && codes[0].rawValue) {
        await lookupAndOpenCheckout(codes[0].rawValue, state.mergeNextScan);
        return;
      }
    }
    if (window.jsQR) {
      const canvas = document.getElementById("qrDecodeCanvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const hit = window.jsQR(imgData.data, imgData.width, imgData.height);
      if (hit && hit.data) {
        await lookupAndOpenCheckout(hit.data, state.mergeNextScan);
        return;
      }
    }
    alert("写真からQRコードを認識できませんでした。明るい場所で正面から撮影してください。");
  }

  // ==================== タブ3: メニュー＆写真登録管理 ====================
  function renderMenuManagement() {
    const wrap = document.getElementById("staffMenuTable");
    wrap.innerHTML = "";

    const filtered = state.menu.filter(
      (m) => state.menuFilterCat === "all" || m.category === state.menuFilterCat
    );

    filtered.forEach((item) => {
      const row = document.createElement("div");
      row.className = "smenu-row" + (item.is_available ? "" : " unavailable");

      const thumbHtml = item.image_url
        ? `<img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" />`
        : `<span>${escapeHtml(item.emoji || "🍽️")}</span>`;

      const catLabel = CAT_LABELS[item.category] || item.category;

      row.innerHTML = `
        <div class="smenu-left">
          <div class="smenu-thumb">${thumbHtml}</div>
          <div>
            <div>
              <span class="smenu-cat-tag">${escapeHtml(catLabel)}</span>
              <strong>${escapeHtml(item.name)}</strong>
            </div>
            <div class="muted">${formatYen(item.price)} / ${escapeHtml((item.options || []).join("・"))}</div>
          </div>
        </div>
        <div class="smenu-actions">
          <button type="button" class="outline-btn" data-quick-photo>📷 写真</button>
          <button type="button" class="outline-btn" data-edit>✏️ 編集</button>
          <button type="button" class="avail-toggle-btn ${item.is_available ? "on" : "off"}" data-toggle>
            ${item.is_available ? "🟢 販売中" : "🔴 品切れ中"}
          </button>
        </div>
      `;

      row.querySelector("[data-quick-photo]").addEventListener("click", () => {
        state.quickPhotoTargetItem = item;
        document.getElementById("quickRowPhotoInput").click();
      });

      row.querySelector("[data-edit]").addEventListener("click", () => {
        openMenuEditModal(item);
      });

      row.querySelector("[data-toggle]").addEventListener("click", async () => {
        if (state.isServerMode) {
          const res = await apiPost("./api/staff/menu/toggle", {
            id: item.id,
            is_available: !item.is_available,
          });
          state.menu = res.menu;
        } else {
          item.is_available = !item.is_available;
          saveLocalCustomMenuAndSettings();
        }
        renderMenuManagement();
      });

      wrap.appendChild(row);
    });
  }

  function updateModalPhotoPreview(url) {
    const img = document.getElementById("editPhotoPreviewImg");
    const hint = document.getElementById("editPhotoEmptyHint");
    if (url) {
      img.src = url;
      img.classList.remove("hidden");
      hint.classList.add("hidden");
    } else {
      img.src = "";
      img.classList.add("hidden");
      hint.classList.remove("hidden");
    }
  }

  function openMenuEditModal(item) {
    document.getElementById("menuModalHeading").textContent = item
      ? "メニュー編集・写真設定"
      : "新メニュー追加";
    document.getElementById("editMenuId").value = item ? String(item.id) : "";
    document.getElementById("editMenuCategory").value = item ? item.category : "food";
    document.getElementById("editMenuName").value = item ? item.name : "";
    document.getElementById("editMenuPrice").value = item ? String(item.price) : "";
    document.getElementById("editMenuEmoji").value = item ? item.emoji : "🍽️";
    document.getElementById("editMenuBadge").value = item ? item.badge : "";
    document.getElementById("editMenuDesc").value = item ? item.description : "";
    document.getElementById("editMenuImageUrl").value = item ? item.image_url || "" : "";
    document.getElementById("editMenuOptions").value = item
      ? (item.options || ["標準"]).join(", ")
      : "標準";

    updateModalPhotoPreview(item ? item.image_url || "" : "");
    document.getElementById("deleteMenuBtn").classList.toggle("hidden", !item);
    document.getElementById("menuEditModal").classList.remove("hidden");
  }

  function exportMenuJsonFile() {
    const payload = {
      settings: state.settings,
      menu: state.menu,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "menu_data.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function renderSalesAndSettings(summary, payments, settings) {
    document.getElementById("salesTotalKpi").textContent =
      `${formatYen(summary.total)}（${summary.count}件）`;

    document.getElementById("salesBreakdownGrid").innerHTML = `
      <div class="sales-mini-box">💴 現金<br/><strong>${formatYen(summary.by_method.cash || 0)}</strong></div>
      <div class="sales-mini-box">📱 QR決済<br/><strong>${formatYen(summary.by_method.qr_pay || 0)}</strong></div>
      <div class="sales-mini-box">💳 カード等<br/><strong>${formatYen(summary.by_method.card || 0)}</strong></div>
    `;

    const pList = document.getElementById("recentPaymentsList");
    pList.innerHTML = "";
    if (!payments || payments.length === 0) {
      pList.innerHTML = `<p class="muted">本日の会計履歴はまだありません。</p>`;
    } else {
      payments.slice(0, 15).forEach((p) => {
        const div = document.createElement("div");
        div.className = "pay-hist-row";
        const t = (p.created_at || "").split(" ")[1] || p.created_at || "";
        div.innerHTML = `
          <span>${escapeHtml(t)} ${escapeHtml(p.scope_label)}</span>
          <strong>${formatYen(p.total_amount)}</strong>
        `;
        pList.appendChild(div);
      });
    }

    if (document.activeElement && document.activeElement.closest("#storeSettingsForm")) return;
    document.getElementById("setStoreName").value = settings.store_name || "";
    document.getElementById("setSubtitle").value = settings.subtitle || "";
    document.getElementById("setWelcomeMsg").value = settings.welcome_message || "";
    document.getElementById("setSelfNotice").value = settings.self_service_notice || "";
    document.getElementById("setTableCount").value = settings.table_count || "8";
  }

  // ==================== タブ4: 卓上QRコード印刷（純粋JS生成） ====================
  function renderPrintableQrCards() {
    const tableCount = parseInt(state.settings.table_count || "8", 10) || 8;
    const urlInput = document.getElementById("qrBaseUrlInput");
    if (!urlInput.value) {
      urlInput.value = state.baseAppUrl;
    }
    const baseUrl = (urlInput.value || state.baseAppUrl).replace(/\/$/, "");

    const grid = document.getElementById("printableQrGrid");
    grid.innerHTML = "";

    for (let i = 1; i <= tableCount; i++) {
      const customerUrl = `${baseUrl}/?table=${i}`;
      const qrDataUrl = window.QRGenerator.renderQrSvgDataUrl(customerUrl);
      const card = document.createElement("div");
      card.className = "print-qr-card";
      card.innerHTML = `
        <div class="print-store-name">🎾 ${escapeHtml(state.settings.store_name || "コートサイド・テラスカフェ")}</div>
        <div class="print-table-num">テーブル ${i}番</div>
        <img class="print-qr-img" src="${qrDataUrl}" alt="テーブル${i} QRコード" />
        <div class="print-howto">
          📱 カメラで読み取って<strong>すぐご注文</strong>できます<br/>
          お帰りは画面の<strong>「お会計QR」をレジへ</strong>お持ちください<br/>
          <small>（レジにて個別会計・まとめ会計どちらも承ります😊）</small>
        </div>
      `;
      grid.appendChild(card);
    }
  }

  function renderDemoQuickLinks(tables) {
    const row = document.getElementById("demoQuickLinks");
    row.innerHTML = "";

    const links = [
      { label: "📱 テーブル1 お客さまスマホ画面を開く", href: "./?table=1" },
      { label: "📱 テーブル2 お客さまスマホ画面を開く", href: "./?table=2" },
      { label: "📱 テーブル3 お客さまスマホ画面を開く", href: "./?table=3" },
    ];

    tables.forEach((t) => {
      if (t.occupied && t.table_number > 3) {
        links.push({
          label: `📱 ご利用中：テーブル${t.table_number} の画面`,
          href: `./?table=${t.table_number}`,
        });
      }
    });

    links.forEach((l) => {
      const a = document.createElement("a");
      a.className = "demo-link-pill";
      a.href = l.href;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = l.label;
      row.appendChild(a);
    });
  }

  async function triggerSampleDemo() {
    if (state.isServerMode) {
      const res = await apiPost("./api/demo/seed", { table_number: 3 });
      await refreshDashboard();
      await lookupAndOpenCheckout(String(res.table_number), false);
    } else {
      // GitHub Pages モードでもワンタップで7品のサンプル注文を展開！
      const sampleBill = "t3_1.2.1_5.2.1_10.1.0_14.2.0";
      await lookupAndOpenCheckout(sampleBill, false);
    }
  }

  async function refreshDashboard() {
    if (!state.isServerMode) return;
    try {
      const data = await apiGet("./api/staff/dashboard");
      if (data.lan_origin) state.baseAppUrl = data.lan_origin;
      state.settings = data.settings || state.settings;
      state.menu = data.menu || state.menu;

      const maxId = (data.orders || []).reduce((m, o) => Math.max(m, o.id), 0);
      const callCnt = (data.tables || []).filter(
        (t) => t.occupied && t.session && t.session.staff_call
      ).length;

      if (state.knownMaxOrderId !== null && maxId > state.knownMaxOrderId) {
        playTone("chime");
      } else if (callCnt > state.knownCallCount) {
        playTone("chime");
      }
      state.knownMaxOrderId = maxId;
      state.knownCallCount = callCnt;

      state.dashboard = data;
      renderAllViews();
    } catch (err) {
      console.error(err);
    }
  }

  function bindEvents() {
    document.querySelectorAll(".snav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchStaffTab(btn.dataset.stab));
    });

    document.getElementById("soundToggleBtn").addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      document.getElementById("soundToggleBtn").textContent = state.soundEnabled
        ? "🔔 通知音 ON"
        : "🔕 通知音 OFF";
      if (state.soundEnabled) playTone("scan");
    });

    document.getElementById("showServedCheck").addEventListener("change", (ev) => {
      state.showServed = ev.target.checked;
      renderAllViews();
    });

    document.getElementById("quickDemoSeedBtn").addEventListener("click", triggerSampleDemo);
    document.getElementById("regDemoBtn").addEventListener("click", triggerSampleDemo);

    // カメラ操作
    document.getElementById("startCameraBtn").addEventListener("click", () => startCameraScanner(false));
    document.getElementById("mergeScanBtn").addEventListener("click", () => {
      if (!state.currentCheckout) {
        startCameraScanner(false);
      } else {
        startCameraScanner(true);
      }
    });
    document.getElementById("stopCameraBtn").addEventListener("click", stopCameraScanner);
    document.getElementById("photoQrInput").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (file) {
        await decodeQrFromImageFile(file);
        ev.target.value = "";
      }
    });

    document.getElementById("manualCodeForm").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const val = document.getElementById("manualCodeInput").value.trim();
      if (val) lookupAndOpenCheckout(val, false);
    });

    // 個別選択クリア / 全選択
    document.getElementById("clearSelectionBtn").addEventListener("click", () => {
      if (!state.currentCheckout) return;
      state.selectedItemIds = new Set();
      renderCheckoutWorkPanel(true);
    });

    document.getElementById("selectAllUnpaidBtn").addEventListener("click", () => {
      if (!state.currentCheckout) return;
      state.selectedItemIds = new Set(
        state.currentCheckout.items.filter((i) => !i.is_paid).map((i) => i.id)
      );
      renderCheckoutWorkPanel(true);
    });

    document.querySelectorAll(".pm-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.paymentMethod = btn.dataset.method;
        renderCheckoutWorkPanel(false);
      });
    });

    document.querySelectorAll(".qcash-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sum = getSelectedTotal();
        const val = btn.dataset.cash === "exact" ? sum : parseInt(btn.dataset.cash, 10);
        document.getElementById("receivedCashInput").value = String(val);
        updateCashChangeDisplay(sum);
      });
    });

    document.getElementById("receivedCashInput").addEventListener("input", () => {
      updateCashChangeDisplay(getSelectedTotal());
    });

    // 会計完了ボタン（サーバーモード＆GitHub Pages静的モード両対応！）
    document.getElementById("completePaymentBtn").addEventListener("click", async () => {
      if (!state.currentCheckout || state.selectedItemIds.size === 0) return;
      const sum = getSelectedTotal();
      const recv =
        state.paymentMethod === "cash"
          ? parseInt(document.getElementById("receivedCashInput").value || "0", 10)
          : sum;

      if (state.paymentMethod === "cash" && recv < sum) {
        alert("お預かり金額が合計金額に足りていません");
        return;
      }

      try {
        let receipt;
        if (state.isServerMode && !state.currentCheckout.is_static_bill) {
          receipt = await apiPost("./api/staff/pay", {
            session_id: state.currentCheckout.session.id,
            item_ids: Array.from(state.selectedItemIds),
            payment_method: state.paymentMethod,
            received_amount: recv,
          });
          await refreshDashboard();
        } else {
          // サーバーレス（GitHub Pages）ローカル精算処理
          let paidCnt = 0;
          state.currentCheckout.items.forEach((it) => {
            if (!it.is_paid && state.selectedItemIds.has(it.id)) {
              it.is_paid = true;
              paidCnt++;
            }
          });
          recomputeStaticCheckoutTotals(state.currentCheckout);
          const rem = state.currentCheckout.unpaid_count;
          const change = state.paymentMethod === "cash" ? Math.max(0, recv - sum) : 0;
          const modeLabel = rem > 0 ? "個別会計" : "お会計";
          const nowTime = new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
          appendStaticSale({
            created_at: nowTime,
            scope_label: `テーブル${state.currentCheckout.table_number} ${modeLabel}（${paidCnt}点）`,
            total_amount: sum,
            payment_method: state.paymentMethod,
          });
          renderAllViews();

          receipt = {
            paid_item_count: paidCnt,
            total_amount: sum,
            received_amount: recv,
            change_amount: change,
            remaining_unpaid_items: rem,
            session_closed: rem === 0,
            updated_checkout: state.currentCheckout,
          };
        }

        playTone("scan");

        if (!receipt.session_closed && receipt.remaining_unpaid_items > 0) {
          state.currentCheckout = receipt.updated_checkout;
          state.selectedItemIds = new Set();

          const subBanner = document.getElementById("lastSubPaymentBanner");
          subBanner.innerHTML = `
            ✅ <strong>個別会計（${receipt.paid_item_count}点・${formatYen(receipt.total_amount)}）が完了しました！</strong>
            （お預かり ${formatYen(receipt.received_amount)} ／ <strong>お釣り ${formatYen(receipt.change_amount)}</strong>）<br/>
            👉 続けて次の方が食べた商品を下から選んで会計できます（残り ${receipt.remaining_unpaid_items}点）
          `;
          subBanner.classList.remove("hidden");
          renderCheckoutWorkPanel(true);
        } else {
          document.getElementById("lastSubPaymentBanner").classList.add("hidden");
          document.getElementById("checkoutWorkPanel").classList.add("hidden");
          const doneCard = document.getElementById("paymentDoneCard");
          doneCard.classList.remove("hidden");

          document.getElementById("doneTotal").textContent = formatYen(receipt.total_amount);
          document.getElementById("doneReceived").textContent = formatYen(receipt.received_amount);
          document.getElementById("doneChange").textContent = formatYen(receipt.change_amount);
          document.getElementById("doneRemainingNote").textContent =
            "✨ このテーブルのご注文はすべて精算完了しました！";

          state.currentCheckout = null;
          document.getElementById("manualCodeInput").value = "";
        }
      } catch (err) {
        alert(err.message);
      }
    });

    document.getElementById("nextCustomerRegBtn").addEventListener("click", () => {
      document.getElementById("paymentDoneCard").classList.add("hidden");
      document.getElementById("checkoutPlaceholder").classList.remove("hidden");
    });

    // メニューカテゴリ絞り込み
    document.querySelectorAll("#staffMenuCatFilter button").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.menuFilterCat = btn.dataset.scat;
        document.querySelectorAll("#staffMenuCatFilter button").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        renderMenuManagement();
      });
    });

    // クイック1タップ写真アップロード
    document.getElementById("quickRowPhotoInput").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      const target = state.quickPhotoTargetItem;
      ev.target.value = "";
      if (!file || !target) return;

      try {
        const dataUrl = await window.CafeShared.compressImageFile(file);
        if (state.isServerMode) {
          const res = await apiPost("./api/staff/menu/save", {
            id: target.id,
            category: target.category,
            name: target.name,
            price: target.price,
            emoji: target.emoji,
            badge: target.badge,
            description: target.description,
            image_url: dataUrl,
            options: target.options,
            is_available: target.is_available,
          });
          state.menu = res.menu;
        } else {
          target.image_url = dataUrl;
          saveLocalCustomMenuAndSettings();
        }
        renderMenuManagement();
      } catch (err) {
        alert(err.message);
      }
    });

    // モーダル内写真選択
    document.getElementById("editMenuPhotoFile").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      try {
        const dataUrl = await window.CafeShared.compressImageFile(file);
        document.getElementById("editMenuImageUrl").value = dataUrl;
        updateModalPhotoPreview(dataUrl);
      } catch (err) {
        alert(err.message);
      }
    });

    document.getElementById("editMenuImageUrl").addEventListener("input", (ev) => {
      updateModalPhotoPreview(ev.target.value.trim());
    });

    document.getElementById("clearMenuPhotoBtn").addEventListener("click", () => {
      document.getElementById("editMenuImageUrl").value = "";
      updateModalPhotoPreview("");
    });

    document.getElementById("openAddMenuBtn").addEventListener("click", () => openMenuEditModal(null));
    document.getElementById("closeMenuModalBtn").addEventListener("click", () => {
      document.getElementById("menuEditModal").classList.add("hidden");
    });

    document.getElementById("menuEditForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const idVal = document.getElementById("editMenuId").value;
      const payload = {
        id: idVal ? parseInt(idVal, 10) : null,
        category: document.getElementById("editMenuCategory").value,
        name: document.getElementById("editMenuName").value.trim(),
        price: parseInt(document.getElementById("editMenuPrice").value || "0", 10),
        emoji: document.getElementById("editMenuEmoji").value.trim() || "🍽️",
        badge: document.getElementById("editMenuBadge").value.trim(),
        description: document.getElementById("editMenuDesc").value.trim(),
        image_url: document.getElementById("editMenuImageUrl").value.trim(),
        options: document.getElementById("editMenuOptions").value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        is_available: true,
      };
      if (payload.options.length === 0) payload.options = ["標準"];

      if (state.isServerMode) {
        const res = await apiPost("./api/staff/menu/save", payload);
        state.menu = res.menu;
      } else {
        if (payload.id) {
          const idx = state.menu.findIndex((m) => m.id === payload.id);
          if (idx >= 0) state.menu[idx] = Object.assign({}, state.menu[idx], payload);
        } else {
          const nextId = state.menu.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
          payload.id = nextId;
          state.menu.push(payload);
        }
        saveLocalCustomMenuAndSettings();
      }
      document.getElementById("menuEditModal").classList.add("hidden");
      renderMenuManagement();
    });

    document.getElementById("deleteMenuBtn").addEventListener("click", async () => {
      const idVal = parseInt(document.getElementById("editMenuId").value || "0", 10);
      if (!idVal || !confirm("このメニューを削除しますか？")) return;
      if (state.isServerMode) {
        const res = await apiPost("./api/staff/menu/delete", { id: idVal });
        state.menu = res.menu;
      } else {
        state.menu = state.menu.filter((m) => m.id !== idVal);
        saveLocalCustomMenuAndSettings();
      }
      document.getElementById("menuEditModal").classList.add("hidden");
      renderMenuManagement();
    });

    document.getElementById("exportMenuJsonBtn").addEventListener("click", exportMenuJsonFile);

    document.getElementById("storeSettingsForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const updates = {
        store_name: document.getElementById("setStoreName").value.trim(),
        subtitle: document.getElementById("setSubtitle").value.trim(),
        welcome_message: document.getElementById("setWelcomeMsg").value.trim(),
        self_service_notice: document.getElementById("setSelfNotice").value.trim(),
        table_count: document.getElementById("setTableCount").value,
      };
      if (state.isServerMode) {
        const res = await apiPost("./api/staff/settings", updates);
        state.settings = res.settings;
      } else {
        state.settings = Object.assign({}, state.settings, updates);
        saveLocalCustomMenuAndSettings();
      }
      renderAllViews();
      alert("お店の設定を保存しました！");
    });

    document.getElementById("refreshQrCardsBtn").addEventListener("click", renderPrintableQrCards);
    document.getElementById("printQrCardsBtn").addEventListener("click", () => window.print());
  }

  async function init() {
    bindEvents();

    // サーバー接続かGitHub Pagesかを自動判定
    try {
      const data = await apiGet("./api/staff/dashboard");
      if (data && data.mode === "server") {
        state.isServerMode = true;
        state.dashboard = data;
        state.settings = data.settings || state.settings;
        state.menu = data.menu || state.menu;
        if (data.lan_origin) state.baseAppUrl = data.lan_origin;
        state.knownMaxOrderId = (data.orders || []).reduce((m, o) => Math.max(m, o.id), 0);
        switchStaffTab("orders");
      }
    } catch (_) {
      state.isServerMode = false;
      try {
        const mj = await apiGet("./menu_data.json");
        if (mj.settings) state.settings = Object.assign({}, state.settings, mj.settings);
        if (Array.isArray(mj.menu) && mj.menu.length > 0) state.menu = mj.menu;
      } catch (_e) {}

      const localCustomMenu = localStorage.getItem("cafe_custom_menu_v3");
      if (localCustomMenu) {
        try {
          state.menu = JSON.parse(localCustomMenu);
        } catch (_e) {}
      }
      const localCustomSettings = localStorage.getItem("cafe_custom_settings_v3");
      if (localCustomSettings) {
        try {
          state.settings = Object.assign({}, state.settings, JSON.parse(localCustomSettings));
        } catch (_e) {}
      }
      switchStaffTab("register");
    }

    renderAllViews();

    // URLに ?checkout=... または ?bill=... が付いている場合（スマホカメラでQRを直接読んだ時！）即座にレジ展開！
    const qs = new URLSearchParams(window.location.search);
    if (qs.get("checkout") || qs.get("bill")) {
      const fullSearch = window.location.search;
      window.history.replaceState({}, "", window.location.pathname);
      await lookupAndOpenCheckout(fullSearch, false);
    }

    if (state.isServerMode) {
      setInterval(refreshDashboard, 3000);
    }
  }

  init();
})();
