/* ==========================================================================
   コートサイド・テラスカフェ お客さま用スクリプト
   GitHub Pages 単体動作モード ＆ Pythonサーバー同期モード 両対応ハイブリッド版
   ========================================================================== */

(function () {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const hasExplicitTable = params.has("table");
  const initialTable = Math.max(1, parseInt(params.get("table") || "1", 10) || 1);

  const state = {
    isServerMode: false,
    tableNumber: initialTable,
    needsTablePick: !hasExplicitTable,
    trackedSessionId: null,
    settings: Object.assign({}, window.CafeShared.DEFAULT_SETTINGS),
    menu: window.CafeShared.DEFAULT_MENU.slice(),
    tableState: null,
    baseAppUrl: window.CafeShared.getBaseAppUrl(),
    activeTab: "menu",
    activeCategory: "food",
    cart: [],
    modalItem: null,
    modalOption: "",
    modalQty: 1,
    largeText: localStorage.getItem("cafe_large_text") === "1",
  };

  function staticOrdersKey(tableNum) {
    return `cafe_static_orders_t${tableNum}`;
  }

  function loadStaticTableState(tableNum) {
    try {
      const raw = localStorage.getItem(staticOrdersKey(tableNum));
      const items = raw ? JSON.parse(raw) : [];
      const unpaidTotal = items.reduce((s, x) => s + x.subtotal, 0);
      const totalCount = items.reduce((s, x) => s + x.quantity, 0);
      return {
        table_number: tableNum,
        has_session: items.length > 0,
        session: {
          id: 1,
          table_number: tableNum,
          checkout_code: `T${String(tableNum).padStart(2, "0")}`,
          checkout_token: "",
          status: "active",
        },
        grouped_items: items,
        unpaid_total: unpaidTotal,
        paid_total: 0,
        total_count: totalCount,
        unpaid_count: totalCount,
        all_paid: false,
      };
    } catch (_) {
      return {
        table_number: tableNum,
        has_session: false,
        session: null,
        grouped_items: [],
        unpaid_total: 0,
        paid_total: 0,
        total_count: 0,
        unpaid_count: 0,
        all_paid: false,
      };
    }
  }

  function appendStaticOrder(tableNum, cartItems) {
    const cur = loadStaticTableState(tableNum).grouped_items;
    for (const ci of cartItems) {
      const found = cur.find(
        (x) => x.menu_item_id === ci.menu_item_id && x.selected_option === ci.selected_option
      );
      if (found) {
        found.quantity += ci.quantity;
        found.subtotal = found.unit_price * found.quantity;
      } else {
        cur.push({
          order_id: Date.now(),
          menu_item_id: ci.menu_item_id,
          item_name: ci.name,
          item_emoji: ci.emoji,
          unit_price: ci.price,
          selected_option: ci.selected_option || "",
          is_paid: false,
          order_status: "pending",
          quantity: ci.quantity,
          subtotal: ci.price * ci.quantity,
        });
      }
    }
    localStorage.setItem(staticOrdersKey(tableNum), JSON.stringify(cur));
    return loadStaticTableState(tableNum);
  }

  function clearStaticOrders(tableNum) {
    localStorage.removeItem(staticOrdersKey(tableNum));
    return loadStaticTableState(tableNum);
  }

  function formatYen(amount) {
    return "¥" + Number(amount || 0).toLocaleString("ja-JP");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.classList.add("hidden");
    }, 2600);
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
    if (!res.ok) throw new Error(data.error || "通信エラーが発生しました");
    return data;
  }

  function applyFontScale() {
    document.documentElement.classList.toggle("large-text", state.largeText);
    const btn = document.getElementById("fontToggleBtn");
    btn.setAttribute("aria-pressed", state.largeText ? "true" : "false");
    btn.textContent = state.largeText ? "🔍 標準サイズに戻す" : "🔍 文字を大きく";
  }

  function syncScreenVisibility() {
    document.getElementById("tablePickScreen").classList.toggle("hidden", !state.needsTablePick);
    document.getElementById("mainApp").classList.toggle("hidden", state.needsTablePick);
    document.getElementById("helpCallBox").classList.toggle("hidden", !state.isServerMode);
    document.getElementById("staticResetWrap").classList.toggle("hidden", state.isServerMode);
    updateCartBar();
  }

  function renderHeaderAndSettings() {
    const storeName = state.settings.store_name || "コートサイド・テラスカフェ";
    const welcome = state.settings.welcome_message || "テニスお疲れさまです🎾 ごゆっくりお過ごしください";
    const selfNotice =
      state.settings.self_service_notice ||
      "💧 お冷・お手拭きはカウンター横にご用意しております（ご自由にお取りください）";

    document.getElementById("headerTableBadge").textContent = `テーブル ${state.tableNumber}番`;
    document.getElementById("headerStoreName").textContent = storeName;
    document.getElementById("storeNameHeading").textContent = storeName;
    document.getElementById("storeSubtitle").textContent = state.settings.subtitle || "プレオープン営業中";
    document.getElementById("storeWelcomeMsg").textContent = welcome;
    document.getElementById("inlineWelcomeTitle").textContent = welcome;
    document.getElementById("selfServiceText").textContent = selfNotice;
    document.getElementById("modalSelfWaterReminder").textContent = selfNotice;

    const tableCount = parseInt(state.settings.table_count || "8", 10) || 8;
    const tGrid = document.getElementById("tableNumberGrid");
    tGrid.innerHTML = "";
    for (let i = 1; i <= tableCount; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "table-num-btn" + (i === state.tableNumber ? " selected" : "");
      b.textContent = `${i}番`;
      b.addEventListener("click", async () => {
        state.tableNumber = i;
        state.trackedSessionId = null;
        state.needsTablePick = false;
        window.history.replaceState({}, "", `?table=${i}`);
        renderHeaderAndSettings();
        syncScreenVisibility();
        if (state.isServerMode) {
          await pollTableState();
        } else {
          state.tableState = loadStaticTableState(state.tableNumber);
          renderTableState();
        }
      });
      tGrid.appendChild(b);
    }
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    ["menu", "history", "checkout"].forEach((t) => {
      document.getElementById(`tab-${t}`).classList.toggle("hidden", t !== tabName);
    });
    updateCartBar();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function syncCategoryButtons() {
    document.querySelectorAll(".cat-btn, .cat-all-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.cat === state.activeCategory);
    });
  }

  function renderMenu() {
    const container = document.getElementById("menuList");
    container.innerHTML = "";

    const items = state.menu.filter(
      (item) => state.activeCategory === "all" || item.category === state.activeCategory
    );

    if (items.length === 0) {
      container.innerHTML = `<div class="empty-state-box">このカテゴリのメニューはまだありません。</div>`;
      return;
    }

    items.forEach((item) => {
      const card = document.createElement("article");
      card.className = "menu-card" + (item.is_available ? "" : " sold-out");

      const badgeHtml = item.badge
        ? `<span class="menu-floating-badge">${escapeHtml(item.badge)}</span>`
        : "";
      const btnText = item.is_available ? "＋ 注文かごへ" : "ただいま品切れ中";

      const bgStyle = item.bg_theme
        ? `style="background: ${escapeHtml(item.bg_theme)};"`
        : "";

      const visualInner = item.image_url
        ? `<img class="menu-photo-img" src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" loading="lazy" />`
        : `<div class="menu-giant-icon-plate" aria-hidden="true">${escapeHtml(item.emoji || "🍽️")}</div>`;

      card.innerHTML = `
        <div class="menu-visual-banner" ${bgStyle}>
          ${visualInner}
          ${badgeHtml}
        </div>
        <div class="menu-card-body">
          <div>
            <h3 class="menu-name">${escapeHtml(item.name)}</h3>
            <p class="menu-desc">${escapeHtml(item.description || "")}</p>
          </div>
          <div class="menu-card-bottom">
            <div class="menu-price">${formatYen(item.price)} <small>税込</small></div>
            <button type="button" class="add-menu-btn" ${item.is_available ? "" : "disabled"}>
              ${btnText}
            </button>
          </div>
        </div>
      `;

      if (item.is_available) {
        card.querySelector(".add-menu-btn").addEventListener("click", () => {
          handleTapMenuItem(item);
        });
      }
      container.appendChild(card);
    });
  }

  function handleTapMenuItem(item) {
    const opts = Array.isArray(item.options) && item.options.length > 0 ? item.options : ["標準"];
    if (opts.length === 1 && (opts[0] === "標準" || opts[0] === "単品")) {
      addToCart(item, opts[0], 1);
      return;
    }

    state.modalItem = item;
    state.modalOption = opts[0];
    state.modalQty = 1;

    document.getElementById("optModalTitle").textContent = `${item.emoji || ""} ${item.name}`;
    document.getElementById("optModalPrice").textContent = `${formatYen(item.price)}（税込）`;
    document.getElementById("optQtyValue").textContent = "1";

    const photoWrap = document.getElementById("optModalPhotoWrap");
    const photoEl = document.getElementById("optModalPhoto");
    if (item.image_url) {
      photoEl.src = item.image_url;
      photoWrap.classList.remove("hidden");
    } else {
      photoWrap.classList.add("hidden");
    }

    renderOptionChoices(opts);
    document.getElementById("optionModal").classList.remove("hidden");
  }

  function renderOptionChoices(opts) {
    const list = document.getElementById("optChoicesList");
    list.innerHTML = "";
    opts.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "opt-choice-btn" + (opt === state.modalOption ? " selected" : "");
      btn.textContent = (opt === state.modalOption ? "● " : "○ ") + opt;
      btn.addEventListener("click", () => {
        state.modalOption = opt;
        renderOptionChoices(opts);
      });
      list.appendChild(btn);
    });
  }

  function addToCart(item, selectedOption, qty) {
    const normOpt = selectedOption === "標準" || selectedOption === "単品" ? "" : selectedOption;
    const existing = state.cart.find(
      (c) => c.menu_item_id === item.id && c.selected_option === normOpt
    );
    if (existing) {
      existing.quantity += qty;
    } else {
      state.cart.push({
        menu_item_id: item.id,
        name: item.name,
        emoji: item.emoji || "🍽️",
        price: item.price,
        quantity: qty,
        selected_option: normOpt,
      });
    }
    updateCartBar();
    showToast(`🛒「${item.name}」を注文かごに入れました`);
  }

  function updateCartBar() {
    const bar = document.getElementById("floatingCartBar");
    const totalQty = state.cart.reduce((sum, c) => sum + c.quantity, 0);
    const totalPrice = state.cart.reduce((sum, c) => sum + c.price * c.quantity, 0);

    const shouldShow = !state.needsTablePick && state.activeTab === "menu" && totalQty > 0;
    bar.classList.toggle("hidden", !shouldShow);

    document.getElementById("cartCountBadge").textContent = `${totalQty}品`;
    document.getElementById("cartTotalText").textContent = formatYen(totalPrice);
  }

  function renderCartModal() {
    const container = document.getElementById("cartItemsContainer");
    container.innerHTML = "";

    if (state.cart.length === 0) {
      document.getElementById("cartModal").classList.add("hidden");
      updateCartBar();
      return;
    }

    let total = 0;
    state.cart.forEach((c, idx) => {
      total += c.price * c.quantity;
      const row = document.createElement("div");
      row.className = "cart-row";
      row.innerHTML = `
        <div class="cart-row-info">
          <div class="cart-row-name">${escapeHtml(c.emoji)} ${escapeHtml(c.name)}</div>
          <div class="cart-row-opt">
            ${c.selected_option ? escapeHtml(c.selected_option) + " / " : ""}${formatYen(c.price)}
          </div>
        </div>
        <div class="cart-row-controls">
          <button type="button" class="mini-qty-btn" data-act="minus">−</button>
          <strong>${c.quantity}</strong>
          <button type="button" class="mini-qty-btn" data-act="plus">＋</button>
        </div>
      `;
      row.querySelector('[data-act="minus"]').addEventListener("click", () => {
        c.quantity -= 1;
        if (c.quantity <= 0) state.cart.splice(idx, 1);
        renderCartModal();
        updateCartBar();
      });
      row.querySelector('[data-act="plus"]').addEventListener("click", () => {
        c.quantity += 1;
        renderCartModal();
        updateCartBar();
      });
      container.appendChild(row);
    });

    document.getElementById("cartModalTotal").textContent = formatYen(total);
  }

  function renderTableState() {
    const ts = state.tableState;
    if (!ts) return;

    if (ts.session && ts.session.status === "active") {
      state.trackedSessionId = ts.session.id;
    }

    const histBadge = document.getElementById("historyCountBadge");
    histBadge.textContent = String(ts.total_count || 0);
    histBadge.classList.toggle("hidden", !ts.total_count);

    document.getElementById("histTableTotal").textContent = formatYen(ts.unpaid_total);

    const hasItems = ts.grouped_items && ts.grouped_items.length > 0;
    document.getElementById("historyEmptyBox").classList.toggle("hidden", hasItems);
    document.getElementById("historyContent").classList.toggle("hidden", !hasItems);

    if (hasItems) {
      const list = document.getElementById("tableHistoryList");
      list.innerHTML = "";
      ts.grouped_items.forEach((it) => {
        let statusLabel = state.isServerMode ? "調理待ち・お作り中 🍳" : "注文記録済み ✨";
        let statusClass = state.isServerMode ? "pending" : "served";
        if (it.is_paid) {
          statusLabel = "お会計済み ✅";
          statusClass = "paid";
        } else if (it.order_status === "served") {
          statusLabel = "お届け済み ✨";
          statusClass = "served";
        } else if (it.order_status === "preparing") {
          statusLabel = "ただいま調理中 🍳";
          statusClass = "preparing";
        }

        const optText = it.selected_option ? `<span>（${escapeHtml(it.selected_option)}）</span>` : "";
        const div = document.createElement("div");
        div.className = "history-item" + (it.is_paid ? " paid" : "");
        div.innerHTML = `
          <div class="hist-left">
            <div class="hist-name">${escapeHtml(it.item_emoji)} ${escapeHtml(it.item_name)} ×${it.quantity}</div>
            <div class="hist-meta">
              ${optText}
              <span class="status-tag ${statusClass}">${statusLabel}</span>
            </div>
          </div>
          <div class="hist-price">${formatYen(it.subtotal)}</div>
        `;
        list.appendChild(div);
      });
    }

    const paidBox = document.getElementById("paidCompleteBox");
    const emptyBox = document.getElementById("checkoutEmptyBox");
    const activeBox = document.getElementById("checkoutActiveBox");

    if (ts.all_paid) {
      paidBox.classList.remove("hidden");
      emptyBox.classList.add("hidden");
      activeBox.classList.add("hidden");
      document.getElementById("paidSummaryText").textContent =
        `テーブル${state.tableNumber} お支払い済み合計：${formatYen(ts.paid_total)}`;
      return;
    }

    if (!ts.has_session || ts.unpaid_total === 0) {
      paidBox.classList.add("hidden");
      emptyBox.classList.remove("hidden");
      activeBox.classList.add("hidden");
      return;
    }

    paidBox.classList.add("hidden");
    emptyBox.classList.add("hidden");
    activeBox.classList.remove("hidden");

    document.getElementById("qrTicketHeader").textContent =
      `テーブル ${state.tableNumber}番 お会計用QRコード`;

    // サーバーモードでもGitHub Pagesモードでも両方確実に読めるQR URLを生成！
    const billParam = window.CafeShared.encodeBillParam(
      state.tableNumber,
      ts.grouped_items,
      state.menu
    );
    let qrPayloadUrl = `${state.baseAppUrl}/staff.html?bill=${encodeURIComponent(billParam)}`;
    if (state.isServerMode && ts.session && ts.session.checkout_token) {
      qrPayloadUrl = `${state.baseAppUrl}/staff.html?checkout=${encodeURIComponent(
        ts.session.checkout_token
      )}&bill=${encodeURIComponent(billParam)}`;
    }

    const qrImg = document.getElementById("checkoutQrImg");
    if (qrImg.getAttribute("data-payload") !== qrPayloadUrl) {
      qrImg.src = window.QRGenerator.renderQrSvgDataUrl(qrPayloadUrl);
      qrImg.setAttribute("data-payload", qrPayloadUrl);
    }

    document.getElementById("checkoutShortCode").textContent =
      (ts.session && ts.session.checkout_code) || `T${String(state.tableNumber).padStart(2, "0")}`;
    document.getElementById("qrDisplayTotal").textContent = formatYen(ts.unpaid_total);

    const partialNotice = document.getElementById("partialPaidNotice");
    if (ts.paid_total > 0) {
      partialNotice.textContent = `✅ 一部お会計済み（${formatYen(ts.paid_total)}）を差し引いた残りの金額です`;
      partialNotice.classList.remove("hidden");
    } else {
      partialNotice.classList.add("hidden");
    }

    const breakdown = document.getElementById("qrItemsBreakdown");
    breakdown.innerHTML = "";
    ts.grouped_items
      .filter((i) => !i.is_paid)
      .forEach((it) => {
        const div = document.createElement("div");
        div.className = "qr-line-item";
        const opt = it.selected_option ? `（${it.selected_option}）` : "";
        div.innerHTML = `
          <span>${escapeHtml(it.item_emoji)} ${escapeHtml(it.item_name)}${escapeHtml(opt)} ×${it.quantity}</span>
          <strong>${formatYen(it.subtotal)}</strong>
        `;
        breakdown.appendChild(div);
      });
  }

  function bindEvents() {
    document.getElementById("fontToggleBtn").addEventListener("click", () => {
      state.largeText = !state.largeText;
      localStorage.setItem("cafe_large_text", state.largeText ? "1" : "0");
      applyFontScale();
    });

    document.getElementById("headerTableBtn").addEventListener("click", () => {
      state.needsTablePick = !state.needsTablePick;
      syncScreenVisibility();
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll("[data-goto-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.gotoTab));
    });

    document.querySelectorAll(".cat-btn, .cat-all-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeCategory = btn.dataset.cat;
        syncCategoryButtons();
        renderMenu();
      });
    });

    document.getElementById("closeOptModalBtn").addEventListener("click", () => {
      document.getElementById("optionModal").classList.add("hidden");
    });
    document.getElementById("optQtyMinus").addEventListener("click", () => {
      state.modalQty = Math.max(1, state.modalQty - 1);
      document.getElementById("optQtyValue").textContent = String(state.modalQty);
    });
    document.getElementById("optQtyPlus").addEventListener("click", () => {
      state.modalQty = Math.min(20, state.modalQty + 1);
      document.getElementById("optQtyValue").textContent = String(state.modalQty);
    });
    document.getElementById("confirmAddCartBtn").addEventListener("click", () => {
      if (state.modalItem) {
        addToCart(state.modalItem, state.modalOption, state.modalQty);
      }
      document.getElementById("optionModal").classList.add("hidden");
    });

    document.getElementById("openCartModalBtn").addEventListener("click", () => {
      renderCartModal();
      document.getElementById("cartModal").classList.remove("hidden");
    });
    document.getElementById("closeCartModalBtn").addEventListener("click", () => {
      document.getElementById("cartModal").classList.add("hidden");
    });

    document.querySelectorAll(".tag-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const input = document.getElementById("orderNoteInput");
        const cur = input.value.trim();
        input.value = cur ? `${cur} / ${chip.dataset.note}` : chip.dataset.note;
      });
    });

    document.getElementById("submitOrderBtn").addEventListener("click", async () => {
      if (state.cart.length === 0) return;
      const btn = document.getElementById("submitOrderBtn");
      btn.disabled = true;
      btn.textContent = "処理中...";
      try {
        const note = document.getElementById("orderNoteInput").value.trim();
        if (state.isServerMode) {
          const updatedTableState = await apiPost("./api/orders", {
            table_number: state.tableNumber,
            items: state.cart,
            note: note,
          });
          state.tableState = updatedTableState;
        } else {
          state.tableState = appendStaticOrder(state.tableNumber, state.cart);
        }
        state.cart = [];
        document.getElementById("orderNoteInput").value = "";
        document.getElementById("cartModal").classList.add("hidden");
        renderTableState();
        updateCartBar();
        document.getElementById("orderSuccessModal").classList.remove("hidden");
      } catch (err) {
        alert(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "✅ この内容で注文する";
      }
    });

    document.getElementById("successViewHistoryBtn").addEventListener("click", () => {
      document.getElementById("orderSuccessModal").classList.add("hidden");
      switchTab("checkout");
    });
    document.getElementById("successBackMenuBtn").addEventListener("click", () => {
      document.getElementById("orderSuccessModal").classList.add("hidden");
      switchTab("menu");
    });

    document.getElementById("staticClearOrdersBtn").addEventListener("click", () => {
      if (!confirm("お会計終了後にこのスマホの注文履歴をリセットしますか？")) return;
      state.tableState = clearStaticOrders(state.tableNumber);
      renderTableState();
      switchTab("menu");
      showToast("注文データをリセットしました");
    });

    document.getElementById("openCallModalBtn").addEventListener("click", () => {
      document.getElementById("callStaffModal").classList.remove("hidden");
    });
    document.getElementById("closeCallModalBtn").addEventListener("click", () => {
      document.getElementById("callStaffModal").classList.add("hidden");
    });
    document.querySelectorAll(".call-reason-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          if (state.isServerMode) {
            await apiPost("./api/customer/call", {
              table_number: state.tableNumber,
              reason: btn.dataset.reason,
              active: true,
            });
          }
          document.getElementById("callStaffModal").classList.add("hidden");
          showToast("🔔 スタッフへお知らせしました。お席でお待ちください😊");
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  async function pollTableState() {
    if (!state.isServerMode) return;
    try {
      const sidParam = state.trackedSessionId ? `&session_id=${state.trackedSessionId}` : "";
      const data = await apiGet(`./api/customer/state?table=${state.tableNumber}${sidParam}`);
      state.settings = data.settings || state.settings;
      state.menu = data.menu || state.menu;
      if (data.lan_origin) state.baseAppUrl = data.lan_origin;
      state.tableState = data.table_state;
      renderHeaderAndSettings();
      renderMenu();
      renderTableState();
    } catch (_) {}
  }

  async function init() {
    applyFontScale();
    bindEvents();
    syncCategoryButtons();

    // 1. まずPythonサーバーモードかGitHub Pages静的モードかを自動判定！
    try {
      const boot = await apiGet(`./api/bootstrap?table=${state.tableNumber}`);
      if (boot && boot.mode === "server") {
        state.isServerMode = true;
        state.settings = boot.settings || state.settings;
        state.menu = boot.menu || state.menu;
        if (boot.lan_origin) state.baseAppUrl = boot.lan_origin;
        state.tableState = boot.table_state;
      }
    } catch (_) {
      state.isServerMode = false;
      // GitHub Pagesモード：menu_data.json（＋ローカル保存カスタマイズ）を読み込む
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
      state.tableState = loadStaticTableState(state.tableNumber);
    }

    syncScreenVisibility();
    renderHeaderAndSettings();
    renderMenu();
    renderTableState();

    if (state.isServerMode) {
      setInterval(pollTableState, 3000);
    }
  }

  init();
})();
