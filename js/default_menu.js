/* ==========================================================================
   初期メニュー＆店舗設定データ ＋ GitHub Pages用QR会計エンコーダ
   カテゴリ：フード(food) / ソフトドリンク(soft_drink) / 夜メニュー(night_menu) / アルコール(alcohol)
   ========================================================================== */

(function (global) {
  "use strict";

  const CATEGORIES = [
    { id: "all", label: "✨ すべて" },
    { id: "food", label: "🍽️ フード" },
    { id: "soft_drink", label: "🥤 ソフトドリンク" },
    { id: "night_menu", label: "🌙 夜メニュー" },
    { id: "alcohol", label: "🍺 アルコール" },
  ];

  const DEFAULT_SETTINGS = {
    store_name: "コートサイド・テラスカフェ",
    subtitle: "プレオープン営業中",
    welcome_message: "テニスお疲れさまです🎾 ごゆっくりお過ごしください",
    self_service_notice: "💧 お冷・お手拭きはカウンター横にご用意しております（ご自由にお取りください）",
    table_count: "8",
  };

  const DEFAULT_MENU = [
    // ==================== 🍽️ フード ====================
    {
      id: 1,
      category: "food",
      name: "ぷりぷり海老とアボカドの具だくさんサンド",
      description: "食べやすくカットしてお持ちします。ミニサラダ・季節のスープ付き。",
      price: 980,
      emoji: "🥪",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)",
      badge: "人気ランチ",
      options: ["標準（2カット）", "シェア用（4カット）"],
      is_available: true,
      sort_order: 1,
    },
    {
      id: 2,
      category: "food",
      name: "彩り野菜とグリルチキンのパワーサラダ",
      description: "テニス後のたんぱく質＆ビタミン補給に！全粒粉パン付き。",
      price: 1080,
      emoji: "🥗",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%)",
      badge: "ヘルシー人気",
      options: ["パン付き（標準）", "パンなし（サラダ増量）"],
      is_available: true,
      sort_order: 2,
    },
    {
      id: 3,
      category: "food",
      name: "完熟トマトとモッツァレラの生パスタ",
      description: "もちもち食感の生パスタにフレッシュバジルが香る定番プレート。",
      price: 1150,
      emoji: "🍝",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #ffedd5 0%, #fed7aa 100%)",
      badge: "",
      options: ["普通盛り", "少なめ（軽めご希望の方）"],
      is_available: true,
      sort_order: 3,
    },
    {
      id: 4,
      category: "food",
      name: "濃厚ベイクドチーズケーキ＆フルーツ添え",
      description: "甘さ控えめでさっぱりした味わい。運動後のご褒美デザートに。",
      price: 580,
      emoji: "🍰",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fce7f3 0%, #fbcfe8 100%)",
      badge: "手作りスイーツ",
      options: ["単品"],
      is_available: true,
      sort_order: 4,
    },

    // ==================== 🥤 ソフトドリンク ====================
    {
      id: 5,
      category: "soft_drink",
      name: "自家製はちみつレモンスカッシュ",
      description: "輪切りレモンたっぷり！クエン酸でテニス後の体に染みわたります。",
      price: 580,
      emoji: "🍋",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fef9c3 0%, #fef08a 100%)",
      badge: "テニス後人気No.1",
      options: ["氷ふつう", "氷たっぷり", "氷少なめ"],
      is_available: true,
      sort_order: 10,
    },
    {
      id: 6,
      category: "soft_drink",
      name: "フレッシュオレンジ＆グレープフルーツティー",
      description: "果汁と香り高いアールグレイを合わせた爽やかフルーツティー。",
      price: 620,
      emoji: "🍊",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #ffedd5 0%, #fdba74 100%)",
      badge: "ビタミン補給",
      options: ["氷ふつう", "氷たっぷり", "氷少なめ"],
      is_available: true,
      sort_order: 11,
    },
    {
      id: 7,
      category: "soft_drink",
      name: "深煎りスッキリ・アイスコーヒー",
      description: "ゴクゴク飲めるクリアな後味。挽きたて豆を急冷ドリップしています。",
      price: 480,
      emoji: "🧊",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)",
      badge: "",
      options: ["ブラック", "ガムシロップ・ミルク付き", "ミルクのみ付き", "氷少なめ"],
      is_available: true,
      sort_order: 12,
    },
    {
      id: 8,
      category: "soft_drink",
      name: "ハンドドリップ・ホットコーヒー",
      description: "おしゃべりのお供にぴったりの香り豊かな中深煎りブレンド。",
      price: 480,
      emoji: "☕",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #f5f5f4 0%, #e7e5e4 100%)",
      badge: "",
      options: ["ブラック", "ミルク・砂糖付き", "ミルクのみ付き"],
      is_available: true,
      sort_order: 13,
    },
    {
      id: 9,
      category: "soft_drink",
      name: "北海道ミルクのカフェラテ（アイス / ホット）",
      description: "濃厚エスプレッソにたっぷりミルクを合わせたやさしい味わい。",
      price: 550,
      emoji: "🥛",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fef3c7 0%, #e7e5e4 100%)",
      badge: "",
      options: ["アイス（氷ふつう）", "アイス（氷少なめ）", "ホット"],
      is_available: true,
      sort_order: 14,
    },

    // ==================== 🌙 夜メニュー ====================
    {
      id: 10,
      category: "night_menu",
      name: "特製ローストビーフ＆彩り前菜プレート",
      description: "しっとり仕上げたローストビーフと季節のデリ盛り合わせ。シェアにも最適！",
      price: 1380,
      emoji: "🥩",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)",
      badge: "夜の人気No.1",
      options: ["標準"],
      is_available: true,
      sort_order: 20,
    },
    {
      id: 11,
      category: "night_menu",
      name: "ぷりぷり海老のガーリックシュリンプ",
      description: "香ばしいガーリックオイルで焼き上げたお酒が進む一皿。バゲット添え。",
      price: 980,
      emoji: "🍤",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #ffedd5 0%, #fed7aa 100%)",
      badge: "おつまみに◎",
      options: ["標準"],
      is_available: true,
      sort_order: 21,
    },
    {
      id: 12,
      category: "night_menu",
      name: "4種チーズの焼きたてクリスピーピザ",
      description: "薄焼きサクサク生地！テーブルの皆さまでつまみやすい8カット提供。",
      price: 1280,
      emoji: "🍕",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fef3c7 0%, #fde047 100%)",
      badge: "シェアにおすすめ",
      options: ["はちみつ添え", "はちみつなし"],
      is_available: true,
      sort_order: 22,
    },
    {
      id: 13,
      category: "night_menu",
      name: "揚げたてポテト＆オニオンリング盛り",
      description: "ホクホクのハーブ塩ポテトとサクサクオニオンリングのバスケット。",
      price: 680,
      emoji: "🍟",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fef9c3 0%, #fde68a 100%)",
      badge: "",
      options: ["ケチャップ＆マヨ付き", "塩少なめ"],
      is_available: true,
      sort_order: 23,
    },

    // ==================== 🍺 アルコール ====================
    {
      id: 14,
      category: "alcohol",
      name: "キンキン生ビール（プレミアムモルツ）",
      description: "運動のあとの最高の一杯！冷えたグラスでお持ちします。",
      price: 650,
      emoji: "🍺",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fef08a 0%, #facc15 100%)",
      badge: "乾杯の定番",
      options: ["中ジョッキ"],
      is_available: true,
      sort_order: 30,
    },
    {
      id: 15,
      category: "alcohol",
      name: "自家製・瀬戸内生レモンサワー",
      description: "国産レモンを丸ごと絞った甘すぎない爽快サワー。",
      price: 580,
      emoji: "🍋",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #ecfccb 0%, #bef264 100%)",
      badge: "すっきり爽快",
      options: ["氷ふつう", "氷少なめ"],
      is_available: true,
      sort_order: 31,
    },
    {
      id: 16,
      category: "alcohol",
      name: "強炭酸ハイボール",
      description: "シュワッと爽快！お食事にもおつまみにもよく合います。",
      price: 550,
      emoji: "🥃",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fef3c7 0%, #fcd34d 100%)",
      badge: "",
      options: ["レモン入り", "レモンなし"],
      is_available: true,
      sort_order: 32,
    },
    {
      id: 17,
      category: "alcohol",
      name: "グラスワイン（赤 ／ 白 ／ スパークリング）",
      description: "フルーティーで飲みやすい厳選ワインをグラスでお気軽に。",
      price: 650,
      emoji: "🍷",
      image_url: "",
      bg_theme: "linear-gradient(135deg, #fce7f3 0%, #f9a8d4 100%)",
      badge: "女性に人気",
      options: ["スパークリング（泡）", "白ワイン（辛口すっきり）", "赤ワイン（ミディアム）"],
      is_available: true,
      sort_order: 33,
    },
  ];

  // サーバーレス（GitHub Pages）でもスマホ間で注文明細をQRコード経由で受け渡すコンパクトエンコーダ
  function encodeBillParam(tableNumber, groupedItems, menuCatalog) {
    const menuMap = new Map((menuCatalog || DEFAULT_MENU).map((m) => [Number(m.id), m]));
    const parts = [`t${tableNumber}`];

    for (const it of groupedItems) {
      if (it.is_paid) continue;
      const m = menuMap.get(Number(it.menu_item_id));
      const qty = Math.max(1, Number(it.quantity || 1));
      if (m && Number(m.price) === Number(it.unit_price)) {
        const opts = Array.isArray(m.options) ? m.options : [];
        const optIdx = Math.max(0, opts.indexOf(it.selected_option || ""));
        parts.push(`${m.id}.${qty}.${optIdx}`);
      } else {
        // カスタム品や価格変更品でも確実に渡せるフォールバック
        const safeName = encodeURIComponent((it.item_name || "商品").slice(0, 18));
        parts.push(`c.${it.unit_price}.${qty}.${safeName}`);
      }
    }
    return parts.join("_");
  }

  function decodeBillParam(billStr, menuCatalog) {
    if (!billStr || !billStr.startsWith("t")) return null;
    const menuMap = new Map((menuCatalog || DEFAULT_MENU).map((m) => [Number(m.id), m]));
    const tokens = billStr.split("_");
    const tableNumber = parseInt(tokens[0].slice(1), 10) || 1;
    const expandedItems = [];
    let nextId = 1;

    for (let i = 1; i < tokens.length; i++) {
      const seg = tokens[i];
      if (!seg) continue;
      const pieces = seg.split(".");
      if (pieces[0] === "c" && pieces.length >= 4) {
        const unitPrice = parseInt(pieces[1], 10) || 0;
        const qty = Math.max(1, parseInt(pieces[2], 10) || 1);
        const name = decodeURIComponent(pieces.slice(3).join("."));
        for (let q = 0; q < qty; q++) {
          expandedItems.push({
            id: nextId++,
            menu_item_id: 99900 + i,
            item_name: name,
            item_emoji: "🍽️",
            unit_price: unitPrice,
            selected_option: "",
            is_paid: false,
          });
        }
      } else {
        const menuId = parseInt(pieces[0], 10);
        const qty = Math.max(1, parseInt(pieces[1] || "1", 10) || 1);
        const optIdx = parseInt(pieces[2] || "0", 10) || 0;
        const m = menuMap.get(menuId);
        if (!m) continue;
        const optVal = Array.isArray(m.options) && m.options[optIdx] ? m.options[optIdx] : "";
        const cleanOpt = optVal === "標準" || optVal === "単品" ? "" : optVal;
        for (let q = 0; q < qty; q++) {
          expandedItems.push({
            id: nextId++,
            menu_item_id: m.id,
            item_name: m.name,
            item_emoji: m.emoji || "🍽️",
            unit_price: m.price,
            selected_option: cleanOpt,
            is_paid: false,
          });
        }
      }
    }

    // 複数個ある商品の「1/2個目」インデックス付与
    const counts = new Map();
    for (const it of expandedItems) {
      const k = `${it.menu_item_id}::${it.selected_option}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const seen = new Map();
    for (const it of expandedItems) {
      const k = `${it.menu_item_id}::${it.selected_option}`;
      const c = (seen.get(k) || 0) + 1;
      seen.set(k, c);
      const tot = counts.get(k) || 1;
      it.unit_index = tot > 1 ? c : 0;
      it.unit_total = tot;
    }

    const unpaidTotal = expandedItems.reduce((s, x) => s + x.unit_price, 0);
    return {
      found: true,
      is_static_bill: true,
      table_number: tableNumber,
      session: {
        id: Date.now(),
        table_number: tableNumber,
        checkout_code: `T${String(tableNumber).padStart(2, "0")}`,
        status: "active",
      },
      items: expandedItems,
      unpaid_total: unpaidTotal,
      paid_total: 0,
      unpaid_count: expandedItems.length,
      total_count: expandedItems.length,
    };
  }

  // 画像ファイルをリサイズ圧縮してData URL化するヘルパー（スマホ写真でも軽量保存！）
  function compressImageFile(file, maxWidth = 720, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("画像の読み込みに失敗しました"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("非対応の画像形式です"));
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function getBaseAppUrl() {
    const loc = window.location;
    // Remove index.html / staff.html / trailing filename to get clean folder URL (works on GitHub Pages `/repo-name`!)
    const pathDir = loc.pathname.replace(/\/(index\.html|staff\.html|staff\/?)$/, "").replace(/\/$/, "");
    return `${loc.origin}${pathDir}`;
  }

  global.CafeShared = {
    CATEGORIES,
    DEFAULT_SETTINGS,
    DEFAULT_MENU,
    encodeBillParam,
    decodeBillParam,
    compressImageFile,
    getBaseAppUrl,
  };
})(window);
