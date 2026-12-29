/* H4SX STORE OFFICIAL — Custom Live Chat Widget (Firebase RTDB Real-Time) */
(() => {
  if (window.H4SXLiveChat) return;

  const LOGO_URL = 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
  const AVATAR_URL = './assets/h4sx-livechat-logo-2027.jpg';
  const SID_KEY = 'h4sx_live_chat_sid';
  const NAME_KEY = 'h4sx_live_chat_name';
  const MAX_LEN = 300;
  const MIN_INTERVAL_MS = 2200;
  const GUEST_QUOTA_KEY = 'h4sx_lc_guest_quota_v1';
  const GUEST_MSG_LIMIT = 12;
  const GUEST_RESET_MS = 5 * 60 * 60 * 1000;
  let guestQuotaTimer = 0;

  let isOpen = false;
  let lastSentAt = 0;
  let sessionId = '';
  let sessionMeta = null;
  let messagesRef = null;
  let sessionRef = null;
  let boundDb = false;
  let unreadCount = 0;
  let lastSeenCount = 0;
  let contextDismissed = false;
  let currentContext = null;
  let clientIpHash = '';
  let ipHashPromise = null;
  let ipBanned = false;
  let ipBanRef = null;
  let recentSentTimes = [];
  let cooldownUntil = 0;
  let cooldownTimer = 0;
  let spamStrikes = 0;
  const TYPING_TTL_MS = 5000;
  let lastMsgList = [];
  let buyerTypingLast = 0;
  let buyerTypingTimer = 0;
  let typingRefreshTimer = 0;
  let lcAudioCtx = null;
  let toastTimer = 0;
  let selectedImageData = '';
  let pendingReply = null;
  let activeAdminCount = 0;
  let activeAdminProfiles = [];
  let isSending = false;
  let localPendingMsgs = [];
  let activeTab = 'chat';
  let faqQuery = '';
  let liveChatEnabled = true;
  let visConfigBound = false;
  let visConfigRetryTimer = 0;

  const FAQ_KEDAI = [
    {
      q: 'Berapa lama masa penghantaran?',
      a: 'Selepas pembayaran disahkan, pesanan biasanya diproses dalam 1–30 minit. Jika giliran ramai atau item perlukan semakan, proses boleh mengambil masa lebih lama. Masa balasan admin ikut status kedai yang dipaparkan di bahagian atas.'
    },
    {
      q: 'Adakah akaun selamat daripada hackback?',
      a: 'Kami utamakan proses yang telus. Semak maklumat pesanan dan hubungi admin jika perlukan pengesahan tambahan.'
    },
    {
      q: 'Apa kaedah pembayaran yang diterima?',
      a: 'Tekan Beli WhatsApp dahulu. Admin akan semak item dan beri arahan bayaran rasmi melalui DuitNow QR atau TNG eWallet.'
    },
    {
      q: 'Boleh beli beberapa item sekali gus?',
      a: 'Boleh! Tambah pelbagai item ke cart dan bayar sekali. Nota: Tier Gamepass hanya boleh dibeli 1x dalam satu akaun.'
    },
    {
      q: 'Bagaimana jika ada masalah selepas bayar?',
      a: 'Hubungi admin terus melalui WhatsApp bersama resit anda. Balasan dibuat mengikut waktu operasi dan giliran semasa.'
    }
  ];

  const FAQ_ULASAN = [
    {
      q: 'Macam mana nak hantar ulasan / review?',
      a: 'Pastikan pesanan sudah selesai, hubungi admin di WhatsApp untuk dapatkan kod review khas (tidak boleh dikongsi), masukkan kod di halaman Review, kemudian tulis dan hantar ulasan. Ulasan boleh dipaparkan terus sementara menunggu semakan moderator.'
    },
    {
      q: 'Boleh letak link, promosi atau jual akaun dalam review?',
      a: 'Tidak dibenarkan. Sebarang pautan (WhatsApp, Telegram, Discord, media sosial atau laman lain) serta jualan, trade atau promosi servis joki/akaun game akan dibuang oleh moderator. Promosi berulang boleh menyebabkan ban review.'
    },
    {
      q: 'Apa peraturan gambar, video & maklumat peribadi?',
      a: 'Gambar dan video dibenarkan jika berkaitan pengalaman pembelian. Dilarang berkongsi nombor telefon, alamat rumah, IC, bank, e-mel, password, OTP atau ID game. Kandungan 18+ dilarang sama sekali dan boleh dipadam kekal tanpa notis.'
    },
    {
      q: 'Adakah review negatif akan dipadam?',
      a: 'Tidak. Kritikan yang jujur dan sopan diterima. Review hanya diedit atau dipadam jika melanggar peraturan (pautan, promosi, maklumat peribadi, kata kesat, fitnah, spam atau 18+).'
    },
    {
      q: 'Macam mana nak lapor review yang melanggar syarat?',
      a: 'Buka halaman Review, cari ulasan berkenaan, tekan butang Lapor, tulis sebab laporan dan hantar. Butang Lapor tersedia pada ulasan yang belum disemak. Tindakan boleh termasuk edit/padam, amaran, ban review atau sekatan kekal.'
    }
  ];

  function resolveLiveAdmin(src) {
    const rawIdx = src && (src.adminIdx !== undefined ? src.adminIdx : src.lastAdminIdx);
    const hasIdx = rawIdx !== undefined && rawIdx !== null && rawIdx !== '' && Number.isInteger(Number(rawIdx));
    const idx = hasIdx ? Number(rawIdx) : -1;
    let live = null;
    if (Array.isArray(activeAdminProfiles) && activeAdminProfiles.length > 0) {
      if (idx >= 0 && activeAdminProfiles[idx]) {
        live = activeAdminProfiles[idx];
      } else {
        live = activeAdminProfiles[0] || null;
      }
    }
    const snapName = src ? String(src.adminName || src.lastAdminName || '').trim() : '';
    const snapRole = src ? String(src.adminRole || src.lastAdminRole || '').trim() : '';
    const snapAva = src ? String(src.adminAvatar || src.lastAdminAvatar || '').trim() : '';
    const liveName = live ? String(live.name || '').trim() : '';
    const liveRole = live ? String(live.role || '').trim() : '';
    const liveAva = live ? String(live.avatar || '').trim() : '';
    const name = liveName || snapName || 'Admin H4SX';
    const role = liveRole || snapRole || 'Admin 1 • Rasmi';
    const chosenAva = live ? (liveAva || snapAva) : snapAva;
    const avatar = /^https?:\/\//i.test(chosenAva) ? chosenAva : '';
    return { name, role, avatar };
  }

  function getConnectedAdmin() {
    const latestAdminMsg = [...lastMsgList].reverse().find(m => m && m.sender === 'admin' && (m.adminName || m.adminRole || m.adminAvatar || m.adminIdx !== undefined));
    if (latestAdminMsg) {
      const adm = resolveLiveAdmin(latestAdminMsg);
      return { connected: true, name: adm.name, role: adm.role, avatar: adm.avatar, source: 'reply' };
    }
    if (sessionMeta && (sessionMeta.lastAdminName || sessionMeta.lastAdminRole || sessionMeta.lastAdminAvatar || sessionMeta.lastAdminIdx !== undefined)) {
      const adm = resolveLiveAdmin(sessionMeta);
      return { connected: true, name: adm.name, role: adm.role, avatar: adm.avatar, source: 'session' };
    }
    if (activeAdminCount > 0 && activeAdminProfiles.length > 0) {
      const adm = resolveLiveAdmin({ adminIdx: 0 });
      return { connected: true, name: adm.name, role: adm.role, avatar: adm.avatar, source: 'roster' };
    }
    if (activeAdminCount > 0) {
      return { connected: true, name: 'Admin H4SX', role: 'Admin • Rasmi', avatar: '', source: 'default' };
    }
    return { connected: false, name: 'Tiada admin aktif', role: 'Tinggalkan mesej atau terus ke WhatsApp', avatar: '', source: 'offline' };
  }

  function renderFaqItemsHtml(items, query) {
    const q = String(query || '').trim().toLowerCase();
    const filtered = q ? items.filter(it => it.q.toLowerCase().includes(q) || it.a.toLowerCase().includes(q)) : items;
    if (!filtered.length) return '';
    return filtered.map((it, i) => `
      <details class="h4lc-faq-item"${!q && i === 0 ? ' open' : (q ? ' open' : '')}>
        <summary>${escapeText(it.q)}</summary>
        <div class="h4lc-faq-a">${escapeText(it.a)}</div>
      </details>
    `).join('');
  }

  function renderFaqPane() {
    const host = document.getElementById('h4lc-faq-results');
    if (!host) return;
    const kedaiHtml = renderFaqItemsHtml(FAQ_KEDAI, faqQuery);
    const ulasanHtml = renderFaqItemsHtml(FAQ_ULASAN, faqQuery);
    if (!kedaiHtml && !ulasanHtml) {
      host.innerHTML = `<div class="h4lc-faq-empty">Tiada FAQ sepadan dengan "<strong>${escapeText(faqQuery)}</strong>". Cuba kata kunci lain atau tanya admin terus.</div>`;
      return;
    }
    let out = '';
    if (kedaiHtml) {
      out += `<div class="h4lc-faq-group-title"><i class="fa-solid fa-store"></i> FAQ Kedai</div><div class="h4lc-faq-list">${kedaiHtml}</div>`;
    }
    if (ulasanHtml) {
      out += `<div class="h4lc-faq-group-title" style="margin-top:8px;"><i class="fa-solid fa-star"></i> FAQ Ulasan &amp; Review</div><div class="h4lc-faq-list">${ulasanHtml}</div>`;
    }
    host.innerHTML = out;
  }

  function switchTab(tab) {
    activeTab = (!liveChatEnabled || tab === 'faq') ? 'faq' : 'chat';
    const root = document.getElementById('h4lc-root');
    if (root) root.dataset.tab = activeTab;
    document.querySelectorAll('.h4lc-tab[data-tab-btn]').forEach(btn => {
      const isAct = btn.getAttribute('data-tab-btn') === activeTab;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    const faqPane = document.getElementById('h4lc-faq-pane');
    if (faqPane) faqPane.hidden = activeTab !== 'faq';
    if (activeTab === 'faq') {
      renderFaqPane();
    } else {
      const msgs = document.getElementById('h4lc-messages');
      if (msgs) msgs.scrollTop = msgs.scrollHeight;
    }
  }

  function randomId() {
    const arr = new Uint8Array(8);
    crypto.getRandomValues(arr);
    const hex = Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
    return 'lc_' + Date.now().toString(36) + '_' + hex;
  }

  function getSessionId() {
    if (sessionId) return sessionId;
    try {
      let stored = localStorage.getItem(SID_KEY) || '';
      if (!/^lc_[a-z0-9_]{8,48}$/i.test(stored)) {
        stored = randomId();
        localStorage.setItem(SID_KEY, stored);
      }
      sessionId = stored;
    } catch {
      sessionId = randomId();
    }
    return sessionId;
  }

  function getBuyerLabel() {
    try {
      const saved = localStorage.getItem(NAME_KEY);
      if (saved) return saved;
      const tail = getSessionId().slice(-4).toUpperCase();
      const label = 'Pelawat #' + tail;
      localStorage.setItem(NAME_KEY, label);
      return label;
    } catch {
      return 'Pelawat';
    }
  }

  function escapeText(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function formatTime(ts) {
    try {
      return new Date(ts || Date.now()).toLocaleTimeString('ms-MY', { hour: 'numeric', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  function getStoreStatusMode() {
    const statusEl = document.getElementById('bh-status');
    if (statusEl) {
      if (statusEl.classList.contains('is-closed')) return 'closed';
      if (statusEl.classList.contains('is-slow')) return 'slow';
      if (statusEl.classList.contains('is-open')) return 'open';
    }
    const text = String(document.getElementById('bh-status-text')?.textContent || '').toUpperCase();
    if (text.includes('CLOSED')) return 'closed';
    if (text.includes('GILIRAN') || text.includes('SLOW')) return 'slow';
    return 'open';
  }

  const RESTRICTED_MSG_LIMIT = 3;
  function isRestrictedStatusMode() {
    const mode = getStoreStatusMode();
    return mode === 'closed' || mode === 'slow';
  }
  function getPendingBuyerCount() {
    return Math.max(0, Number(sessionMeta?.pendingBuyerMsgs) || 0);
  }
  function isWaitingAdminAccept() {
    return isRestrictedStatusMode() && (sessionMeta?.awaitingAdminAccept === true || getPendingBuyerCount() >= RESTRICTED_MSG_LIMIT);
  }

  function detectContext() {
    const orderId = (typeof window.activeCustomerOrderId === 'string' && window.activeCustomerOrderId.trim())
      || new URLSearchParams(location.search).get('order')
      || '';
    if (orderId) {
      return { type: 'order', icon: '#', label: 'ORDER ID SEMASA', title: String(orderId).trim().slice(0, 60) };
    }
    const modal = document.getElementById('img-modal');
    if (modal && modal.classList.contains('show')) {
      const name = String(document.getElementById('modal-title')?.textContent || '').trim();
      const price = String(document.getElementById('modal-price')?.textContent || '').trim();
      if (name) {
        return {
          type: 'product',
          icon: 'R',
          label: 'TANYA TENTANG PRODUK',
          title: (price ? name + ' • ' + price : name).slice(0, 80)
        };
      }
    }
    return null;
  }

  function buildWhatsAppUrl() {
    const waNumber = (typeof window.WA_NUMBER === 'string' && window.WA_NUMBER.trim()) || '601164151096';
    const ctx = currentContext ? ` [${currentContext.title}]` : '';
    const msg = `Salam admin H4SX STORE, saya perlukan bantuan${ctx}.`;
    return `https://wa.me/${waNumber.replace(/[^\d]/g, '')}?text=${encodeURIComponent(msg)}`;
  }

  function getDb() {
    if (typeof window.realtimeDb !== 'undefined' && window.realtimeDb) return window.realtimeDb;
    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && typeof firebase.database === 'function') {
      return firebase.database();
    }
    return null;
  }

  function mountWidget() {
    if (document.getElementById('h4lc-root')) return;
    const root = document.createElement('div');
    root.id = 'h4lc-root';
    root.className = 'h4lc-root';
    root.dataset.status = 'open';
    root.dataset.tab = 'chat';
    root.innerHTML = `
      <div class="h4lc-backdrop" id="h4lc-backdrop"></div>
      <div class="h4lc-launcher-wrap">
        <div class="h4lc-tooltip"><i></i>Tanya Admin?</div>
        <button type="button" class="h4lc-launcher" id="h4lc-open-btn" aria-label="Buka Live Chat H4SX">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
          <span class="h4lc-unread" id="h4lc-unread" hidden>0</span>
          <span class="h4lc-launcher-dot"></span>
        </button>
      </div>
      <section class="h4lc-panel" role="dialog" aria-modal="false" aria-label="H4SX Support Hub">
        <header class="h4lc-head">
          <div class="h4lc-head-top">
            <div class="h4lc-head-left">
              <div class="h4lc-avatar">
                <img src="${AVATAR_URL}" alt="H4SX Store Official" decoding="async" />
                <span class="h4lc-avatar-dot"></span>
              </div>
              <div class="h4lc-head-copy">
                <strong>H4SX Support <span class="h4lc-admin-count-badge" id="h4lc-admin-count-badge"></span><span class="h4lc-admin-avatars" id="h4lc-admin-avatars" hidden></span></strong>
                <span class="h4lc-status-pill"><i></i><span id="h4lc-status-text">Online • Balas 1–5 minit</span></span>
              </div>
            </div>
            <div class="h4lc-head-actions">
              <button type="button" class="h4lc-icon-btn wa" id="h4lc-wa-btn" title="Teruskan ke WhatsApp" aria-label="WhatsApp">
                <i class="fa-brands fa-whatsapp"></i>
              </button>
              <button type="button" class="h4lc-icon-btn" id="h4lc-close-btn" title="Kecilkan" aria-label="Tutup">
                <i class="fa-solid fa-chevron-down"></i>
              </button>
            </div>
          </div>
          <div class="h4lc-conn-bar" id="h4lc-conn-bar">
            <div class="h4lc-conn-ava" id="h4lc-conn-ava"><span>A</span><span class="h4lc-conn-dot"></span></div>
            <div class="h4lc-conn-info">
              <div class="h4lc-conn-name" id="h4lc-conn-name">Admin H4SX</div>
              <div class="h4lc-conn-sub" id="h4lc-conn-sub">Terhubung • Admin • Rasmi</div>
            </div>
            <span class="h4lc-conn-pill" id="h4lc-conn-pill">0 Admin</span>
          </div>
          <div class="h4lc-tabs" role="tablist" aria-label="Menu Sokongan">
            <button type="button" class="h4lc-tab is-active" role="tab" aria-selected="true" data-tab-btn="chat"><i class="fa-solid fa-comments"></i> Chat Admin</button>
            <button type="button" class="h4lc-tab" role="tab" aria-selected="false" data-tab-btn="faq"><i class="fa-solid fa-circle-question"></i> FAQ Pantas</button>
          </div>
        </header>
        <div class="h4lc-faq-pane" id="h4lc-faq-pane" hidden>
          <div class="h4lc-faq-search-wrap">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input type="search" id="h4lc-faq-search" class="h4lc-faq-search" placeholder="Cari soalan kedai atau ulasan..." autocomplete="off">
          </div>
          <div id="h4lc-faq-results"></div>
          <div class="h4lc-faq-cta">
            <span>Masih ada soalan? Terus sembang dengan admin.</span>
            <button type="button" id="h4lc-faq-ask-btn"><i class="fa-solid fa-comment-dots"></i> Tanya Admin</button>
          </div>
        </div>
        <div class="h4lc-context" id="h4lc-context" hidden>
          <div class="h4lc-context-left">
            <div class="h4lc-context-ico" id="h4lc-ctx-ico">R</div>
            <div class="h4lc-context-copy">
              <small id="h4lc-ctx-label">TANYA TENTANG PRODUK</small>
              <strong id="h4lc-ctx-title"></strong>
            </div>
          </div>
          <button type="button" class="h4lc-context-x" id="h4lc-ctx-x" aria-label="Buang konteks">×</button>
        </div>
        <div class="h4lc-banner" id="h4lc-banner">
          <span id="h4lc-banner-text">Admin tengah layan giliran sekarang. Nak lebih pantas, tekan WhatsApp.</span>
          <button type="button" class="h4lc-banner-btn" id="h4lc-banner-wa">WhatsApp</button>
        </div>
        <div class="h4lc-body-wrap">
          <div class="h4lc-watermark" aria-hidden="true">
            <img src="${LOGO_URL}" alt="" loading="lazy" decoding="async" />
            <span>H4SX STORE OFFICIAL</span>
          </div>
          <div class="h4lc-messages" id="h4lc-messages">
            <div class="h4lc-date">Hari ini</div>
            <div class="h4lc-msg admin">
              <div class="h4lc-bubble">Hai! Ada soalan pasal stok, harga atau pesanan? Terus tanya dekat sini ya 👋</div>
              <span class="h4lc-meta">Admin H4SX • Rasmi</span>
            </div>
          </div>
        </div>
        <div class="h4lc-chips-wrap" id="h4lc-chips-wrap">
          <button type="button" class="h4lc-chips-toggle" id="h4lc-chips-toggle" aria-expanded="true" aria-controls="h4lc-chips" title="Tutup soalan pantas">
            <span>Soalan pantas</span>
            <i class="fa-solid fa-chevron-down" id="h4lc-chips-toggle-ic" aria-hidden="true"></i>
          </button>
          <div class="h4lc-chips" id="h4lc-chips">
            <button type="button" class="h4lc-chip" data-msg="Stok ada lagi?">Stok ada lagi?</button>
            <button type="button" class="h4lc-chip" data-msg="Berapa lama siap?">Berapa lama siap?</button>
            <button type="button" class="h4lc-chip" data-msg="Macam mana cara bayar?">Cara bayar?</button>
            <button type="button" class="h4lc-chip" data-msg="Boleh semak order saya?">Semak order saya</button>
          </div>
        </div>
        <div class="h4lc-image-quota" id="h4lc-image-quota" aria-live="polite">Gambar buyer: 0 / 3</div>
        <div class="h4lc-blocked-note" id="h4lc-blocked-note" hidden>Sesi chat ini telah ditutup atau disekat oleh admin.</div>
        <div class="h4lc-reply-bar" id="h4lc-reply-bar" hidden>
          <div class="h4lc-reply-bar-copy">
            <strong id="h4lc-reply-sender">Balas mesej</strong>
            <span id="h4lc-reply-text"></span>
          </div>
          <button type="button" class="h4lc-reply-bar-close" id="h4lc-reply-cancel" aria-label="Batal balas">×</button>
        </div>
        <div class="h4lc-attachment-preview" id="h4lc-attachment-preview" hidden></div>
        <form class="h4lc-form" id="h4lc-form">
          <div class="h4lc-input-wrap">
            <button type="button" class="h4lc-attach" id="h4lc-attach-btn" aria-label="Pilih gambar"><i class="fa-regular fa-image"></i></button>
            <input type="file" id="h4lc-image-input" accept="image/*" hidden>
            <input type="text" class="h4lc-input" id="h4lc-input" placeholder="Tulis mesej anda..." maxlength="${MAX_LEN}" autocomplete="off" />
          </div>
          <button type="submit" class="h4lc-send" id="h4lc-send" aria-label="Hantar mesej">
            <i class="fa-solid fa-paper-plane"></i>
          </button>
        </form>
        <div class="h4lc-foot">H4SX STORE OFFICIAL • Support Hub</div>
      </section>
    `;
    document.body.appendChild(root);

    const chipsWrap = document.getElementById('h4lc-chips-wrap');
    const chipsToggleBtn = document.getElementById('h4lc-chips-toggle');
    const chipsToggleIcon = document.getElementById('h4lc-chips-toggle-ic');
    const CHIPS_KEY = 'h4sx_lc_chips_collapsed';
    function applyChipsCollapsed(collapsed) {
      if (!chipsWrap || !chipsToggleBtn) return;
      chipsWrap.classList.toggle('is-collapsed', collapsed);
      chipsToggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      chipsToggleBtn.setAttribute('title', collapsed ? 'Buka soalan pantas' : 'Tutup soalan pantas');
      if (chipsToggleIcon) {
        chipsToggleIcon.className = collapsed ? 'fa-solid fa-chevron-up' : 'fa-solid fa-chevron-down';
      }
    }
    let chipsCollapsed = false;
    try { chipsCollapsed = localStorage.getItem(CHIPS_KEY) === '1'; } catch {}
    applyChipsCollapsed(chipsCollapsed);
    chipsToggleBtn?.addEventListener('click', () => {
      chipsCollapsed = !chipsCollapsed;
      try { localStorage.setItem(CHIPS_KEY, chipsCollapsed ? '1' : '0'); } catch {}
      applyChipsCollapsed(chipsCollapsed);
    });

    root.querySelectorAll('.h4lc-tab[data-tab-btn]').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab-btn') || 'chat'));
    });
    document.getElementById('h4lc-faq-search')?.addEventListener('input', e => {
      faqQuery = e.target.value || '';
      renderFaqPane();
    });
    document.getElementById('h4lc-faq-ask-btn')?.addEventListener('click', () => {
      switchTab('chat');
      document.getElementById('h4lc-input')?.focus();
    });
    renderFaqPane();

    document.getElementById('h4lc-open-btn').addEventListener('click', () => open());
    document.getElementById('h4lc-close-btn').addEventListener('click', () => close());
    const buyerInputEl = document.getElementById('h4lc-input');
    if (buyerInputEl) {
      buyerInputEl.addEventListener('input', () => setBuyerTyping(Boolean(buyerInputEl.value.trim())));
      buyerInputEl.addEventListener('blur', () => setBuyerTyping(false));
    }
    const imageInput = document.getElementById('h4lc-image-input');
    document.getElementById('h4lc-attach-btn')?.addEventListener('click', () => imageInput?.click());
    imageInput?.addEventListener('change', async () => {
      const file = imageInput.files?.[0];
      imageInput.value = '';
      if (!file) return;
      const preview = document.getElementById('h4lc-attachment-preview');
      try {
        const used = Math.max(0, Number(sessionMeta?.buyerImageCount) || 0);
        const quota = getImageQuota();
        if (used >= quota) throw new Error(`Had gambar penuh (${used} / ${quota}). Minta admin tambah kuota jika perlu.`);
        if (!window.H4SXLiveChatMedia) throw new Error('Fungsi gambar belum siap. Muat semula halaman.');
        if (preview) { preview.hidden = false; preview.textContent = 'Sedang kecilkan gambar…'; }
        selectedImageData = await window.H4SXLiveChatMedia.compressImage(file);
        if (preview) preview.innerHTML = `<img src="${selectedImageData}" alt="Pratonton lampiran"><span>Gambar sedia — boleh hantar terus tanpa teks</span><button type="button" id="h4lc-remove-image" aria-label="Buang gambar">×</button>`;
        if (buyerInputEl) buyerInputEl.placeholder = 'Kapsyen (pilihan) — atau terus tekan hantar';
        document.getElementById('h4lc-remove-image')?.addEventListener('click', clearSelectedImage);
      } catch (error) {
        clearSelectedImage();
        if (preview) { preview.hidden = false; preview.textContent = error.message || 'Gambar gagal diproses.'; }
      }
    });
    document.getElementById('h4lc-backdrop').addEventListener('click', () => close());
    document.getElementById('h4lc-reply-cancel')?.addEventListener('click', () => clearReplyTarget());
    document.getElementById('h4lc-wa-btn').addEventListener('click', () => window.open(buildWhatsAppUrl(), '_blank', 'noopener'));
    document.getElementById('h4lc-banner-wa').addEventListener('click', () => window.open(buildWhatsAppUrl(), '_blank', 'noopener'));
    document.getElementById('h4lc-ctx-x').addEventListener('click', () => {
      contextDismissed = true;
      currentContext = null;
      document.getElementById('h4lc-context').hidden = true;
    });
    document.getElementById('h4lc-chips').addEventListener('click', e => {
      const btn = e.target.closest('.h4lc-chip');
      if (!btn) return;
      sendMessage(btn.dataset.msg || btn.textContent.trim());
    });
    document.getElementById('h4lc-form').addEventListener('submit', async e => {
      e.preventDefault();
      if (isSending) return;
      const input = document.getElementById('h4lc-input');
      const text = String(input.value || '').trim();
      if (!text && !selectedImageData) return;
      const image = selectedImageData;
      const sent = await sendMessage(text, image);
      if (sent) {
        input.value = '';
        clearSelectedImage();
      }
    });

    syncStatus();
    setInterval(syncStatus, 5000);
  }

  function updateConnectedBar() {
    const bar = document.getElementById('h4lc-conn-bar');
    if (!bar) return;
    const info = getConnectedAdmin();
    const avaEl = document.getElementById('h4lc-conn-ava');
    const nameEl = document.getElementById('h4lc-conn-name');
    const subEl = document.getElementById('h4lc-conn-sub');
    const pillEl = document.getElementById('h4lc-conn-pill');
    const initial = String(info.name || 'A').trim().charAt(0).toUpperCase() || 'A';
    bar.classList.toggle('is-offline', !info.connected);
    if (avaEl) {
      avaEl.innerHTML = info.avatar
        ? `<img src="${escapeText(info.avatar)}" alt="${escapeText(info.name)}" onerror="this.style.display='none'"><span class="h4lc-conn-dot"></span>`
        : `<span>${escapeText(initial)}</span><span class="h4lc-conn-dot"></span>`;
    }
    if (nameEl) nameEl.textContent = info.name;
    if (subEl) {
      subEl.textContent = info.connected
        ? `${info.source === 'reply' || info.source === 'session' ? 'Terhubung' : 'Sedia membantu'} • ${info.role}`
        : info.role;
    }
    if (pillEl) {
      pillEl.classList.toggle('is-zero', activeAdminCount <= 0);
      pillEl.textContent = activeAdminCount > 0 ? `${activeAdminCount} Admin` : '0 Admin';
    }
  }

  function syncStatus() {
    const root = document.getElementById('h4lc-root');
    if (!root) return;
    const mode = getStoreStatusMode();
    root.dataset.status = mode;
    const textEl = document.getElementById('h4lc-status-text');
    const bannerEl = document.getElementById('h4lc-banner-text');
    const badgeEl = document.getElementById('h4lc-admin-count-badge');
    const avatarsEl = document.getElementById('h4lc-admin-avatars');
    const tooltipEl = root.querySelector('.h4lc-tooltip');
    if (badgeEl) {
      badgeEl.hidden = false;
      if (activeAdminCount > 0) {
        badgeEl.classList.remove('is-zero');
        badgeEl.innerHTML = `<i class="fa-solid fa-user-shield"></i> ${activeAdminCount} Admin`;
      } else {
        badgeEl.classList.add('is-zero');
        badgeEl.innerHTML = `<i class="fa-solid fa-user-slash"></i> 0 Admin • Tiada layanan`;
      }
    }
    if (avatarsEl) {
      const visible = activeAdminCount > 0
        ? activeAdminProfiles.slice(0, activeAdminCount).filter(a => a && /^https?:\/\//i.test(a.avatar || ''))
        : [];
      if (visible.length) {
        avatarsEl.hidden = false;
        avatarsEl.innerHTML = visible.map(a =>
          `<img class="h4lc-admin-avatar-chip" src="${escapeText(a.avatar)}" alt="${escapeText(a.name || 'Admin')}" title="${escapeText(a.name || 'Admin')} tersedia" loading="lazy">`
        ).join('');
      } else {
        avatarsEl.hidden = true;
        avatarsEl.innerHTML = '';
      }
    }
    if (mode === 'open') {
      if (textEl) textEl.textContent = 'Online • Balas 1–5 minit';
      if (tooltipEl) tooltipEl.innerHTML = '<i></i>Tanya Admin?';
    } else if (mode === 'slow') {
      if (textEl) textEl.textContent = 'Balasan ikut giliran';
      if (bannerEl) bannerEl.textContent = 'Admin tengah layan giliran sekarang. Nak lebih pantas, tekan WhatsApp.';
      if (tooltipEl) tooltipEl.innerHTML = '<i></i>Balasan ikut giliran';
    } else {
      if (textEl) textEl.textContent = 'Tutup • Admin tidak online';
      if (bannerEl) bannerEl.textContent = 'Kedai sedang tutup & admin tidak online sekarang. Tinggalkan mesej (dibalas bila buka) atau terus ke WhatsApp.';
      if (tooltipEl) tooltipEl.innerHTML = '<i></i>Admin offline';
    }
    updateConnectedBar();
    updateLockUI();
    updateImageQuotaUI();
  }

  function refreshContext() {
    if (contextDismissed) return;
    currentContext = detectContext();
    const bar = document.getElementById('h4lc-context');
    if (!bar) return;
    if (!currentContext) {
      bar.hidden = true;
      return;
    }
    document.getElementById('h4lc-ctx-ico').textContent = currentContext.icon;
    document.getElementById('h4lc-ctx-label').textContent = currentContext.label;
    document.getElementById('h4lc-ctx-title').textContent = currentContext.title;
    bar.hidden = false;
  }

  function isRecentTyping(ts) {
    return Boolean(ts && (Date.now() - Number(ts)) < TYPING_TTL_MS);
  }

  function playBuyerChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!lcAudioCtx) lcAudioCtx = new AC();
      if (lcAudioCtx.state === 'suspended') lcAudioCtx.resume().catch(() => {});
      const now = lcAudioCtx.currentTime;
      [587.33, 880].forEach((freq, idx) => {
        const osc = lcAudioCtx.createOscillator();
        const gain = lcAudioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.1 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.1 + 0.22);
        osc.connect(gain);
        gain.connect(lcAudioCtx.destination);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.24);
      });
    } catch {}
  }

  function showBuyerToast(text) {
    let el = document.getElementById('h4lc-toast');
    if (el) el.remove();
    el = document.createElement('div');
    el.id = 'h4lc-toast';
    el.className = 'h4lc-toast';
    el.innerHTML = `<img src="${AVATAR_URL}" alt="H4SX Store"><div><strong>Admin H4SX membalas</strong><span>${escapeText(String(text || '').slice(0, 90))}</span></div>`;
    el.addEventListener('click', () => {
      el.remove();
      open();
    });
    document.body.appendChild(el);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 6000);
  }

  function notifyBuyerReply(text) {
    playBuyerChime();
    if (!isOpen) showBuyerToast(text);
    if ((document.hidden || !isOpen) && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const options = {
          body: String(text || 'Anda menerima balasan baru').slice(0, 120),
          icon: AVATAR_URL,
          tag: 'h4sx-lc-buyer',
          data: { url: window.location.href }
      };
      navigator.serviceWorker?.ready
        .then(reg => reg.showNotification('Admin H4SX membalas', options))
        .catch(() => { try { new Notification('Admin H4SX membalas', options); } catch {} });
    }
  }

  function setBuyerTyping(isTyping) {
    if (!sessionRef || ipBanned || (sessionMeta && sessionMeta.blocked === true)) return;
    if (buyerTypingTimer) { clearTimeout(buyerTypingTimer); buyerTypingTimer = 0; }
    if (!isTyping) {
      buyerTypingLast = 0;
      sessionRef.child('buyerTypingAt').remove().catch(() => {});
      return;
    }
    const now = Date.now();
    if (now - buyerTypingLast >= 2000) {
      buyerTypingLast = now;
      sessionRef.update({ buyerTypingAt: now }).catch(() => {});
    }
    buyerTypingTimer = setTimeout(() => setBuyerTyping(false), 3600);
  }

  function linkifyText(rawText) {
    return escapeText(rawText).replace(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi, raw => {
      const clean = raw.replace(/[.,!?;:)\]]+$/, '');
      const trail = raw.slice(clean.length);
      const href = /^https?:\/\//i.test(clean) ? clean : ('https://' + clean);
      return `<a class="h4lc-link" href="${href}" target="_blank" rel="noopener noreferrer">${clean}</a>${trail}`;
    }).replace(/\n/g, '<br>');
  }

  function safeImageData(value) {
    const data = String(value || '');
    return data.length <= 520000 && /^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(data) ? data : '';
  }

  function safeReplyMeta(reply) {
    if (!reply || typeof reply !== 'object') return null;
    const id = String(reply.id || '').trim().slice(0, 80);
    const sender = reply.sender === 'admin' ? 'admin' : 'buyer';
    const text = String(reply.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const hasImage = Boolean(reply.hasImage);
    if (!text && !hasImage) return null;
    return { id, sender, text, hasImage };
  }

  function replyLabel(reply) {
    return reply.sender === 'admin' ? 'Admin H4SX' : 'Anda';
  }

  function clearReplyTarget() {
    pendingReply = null;
    const bar = document.getElementById('h4lc-reply-bar');
    if (bar) bar.hidden = true;
  }

  function setReplyTarget(msg) {
    if (!msg) return;
    const clean = safeReplyMeta({ id: msg.id, sender: msg.sender, text: msg.text, hasImage: Boolean(msg.image) });
    if (!clean) return;
    pendingReply = clean;
    const bar = document.getElementById('h4lc-reply-bar');
    if (bar) {
      bar.hidden = false;
      const senderEl = document.getElementById('h4lc-reply-sender');
      const textEl = document.getElementById('h4lc-reply-text');
      if (senderEl) senderEl.textContent = 'Balas ' + replyLabel(clean);
      if (textEl) textEl.textContent = clean.text || (clean.hasImage ? '📷 Gambar' : '');
    }
    document.getElementById('h4lc-input')?.focus();
  }

  function jumpToMessage(targetId) {
    if (!targetId) return;
    const host = document.getElementById('h4lc-messages');
    const el = host?.querySelector(`[data-msg-id="${CSS.escape ? CSS.escape(targetId) : targetId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('is-reply-target');
    void el.offsetWidth;
    el.classList.add('is-reply-target');
    setTimeout(() => el.classList.remove('is-reply-target'), 1400);
  }

  function bindSwipeToReply(container) {
    if (!container) return;
    container.querySelectorAll('.h4lc-msg[data-msg-id]').forEach(el => {
      const msgId = el.getAttribute('data-msg-id') || '';
      const msg = lastMsgList.find(m => m.id === msgId);
      if (!msg) return;
      el.querySelector('.h4lc-reply-btn')?.addEventListener('click', e => {
        e.stopPropagation();
        setReplyTarget(msg);
      });
      el.querySelector('.h4lc-quote')?.addEventListener('click', e => {
        e.stopPropagation();
        const tid = el.querySelector('.h4lc-quote')?.getAttribute('data-reply-id') || '';
        jumpToMessage(tid);
      });
      let startX = 0, startY = 0, dx = 0, tracking = false, fired = false;
      const onStart = e => {
        if (e.target.closest('button, a')) return;
        const pt = e.touches ? e.touches[0] : e;
        startX = pt.clientX; startY = pt.clientY; dx = 0; tracking = true; fired = false;
      };
      const onMove = e => {
        if (!tracking) return;
        const pt = e.touches ? e.touches[0] : e;
        const diffX = pt.clientX - startX;
        const diffY = Math.abs(pt.clientY - startY);
        if (diffY > 28 && Math.abs(diffX) < 18) { tracking = false; return; }
        if (diffX > 6) {
          dx = Math.min(64, diffX * 0.72);
          el.classList.add('is-swiping');
          el.style.transform = `translateX(${dx}px)`;
          const ready = dx >= 42;
          el.classList.toggle('is-reply-ready', ready);
          if (ready && !fired) { fired = true; navigator.vibrate?.(16); }
        }
      };
      const onEnd = () => {
        if (!tracking) return;
        tracking = false;
        el.classList.remove('is-swiping', 'is-reply-ready');
        el.style.transform = '';
        if (dx >= 42) setReplyTarget(msg);
        dx = 0;
      };
      el.addEventListener('touchstart', onStart, { passive: true });
      el.addEventListener('touchmove', onMove, { passive: true });
      el.addEventListener('touchend', onEnd);
      el.addEventListener('touchcancel', onEnd);
    });
  }

  function messageContent(message) {
    const reply = safeReplyMeta(message?.replyTo);
    const quoteHtml = reply
      ? `<button type="button" class="h4lc-quote" data-reply-id="${escapeText(reply.id)}"><span class="h4lc-quote-sender">${escapeText(replyLabel(reply))}</span><span class="h4lc-quote-text">${escapeText(reply.text || (reply.hasImage ? '📷 Gambar' : ''))}</span></button>`
      : '';
    const text = message?.text ? `<div>${linkifyText(message.text)}</div>` : '';
    const image = safeImageData(message?.image);
    return quoteHtml + text + (image ? `<img class="h4lc-message-image" src="${image}" alt="Gambar dalam mesej" loading="lazy">` : '');
  }

  function clearSelectedImage() {
    selectedImageData = '';
    const preview = document.getElementById('h4lc-attachment-preview');
    if (preview) { preview.hidden = true; preview.innerHTML = ''; }
    const input = document.getElementById('h4lc-input');
    if (input) input.placeholder = 'Tulis mesej anda...';
  }

  function setSendingState(sending) {
    isSending = Boolean(sending);
    const send = document.getElementById('h4lc-send');
    if (send) {
      send.classList.toggle('is-loading', isSending);
      send.setAttribute('aria-busy', isSending ? 'true' : 'false');
      send.innerHTML = isSending
        ? '<i class="fa-solid fa-spinner fa-spin"></i>'
        : '<i class="fa-solid fa-paper-plane"></i>';
    }
    updateLockUI();
  }

  function getImageQuota() {
    const quota = Number(sessionMeta?.imageQuota);
    return Number.isFinite(quota) && quota >= 3 ? Math.min(99, Math.floor(quota)) : 3;
  }

  function updateImageQuotaUI() {
    const used = Math.max(0, Number(sessionMeta?.buyerImageCount) || 0);
    const quota = getImageQuota();
    const label = document.getElementById('h4lc-image-quota');
    const attach = document.getElementById('h4lc-attach-btn');
    const restricted = isRestrictedStatusMode();
    const pendingMsgs = getPendingBuyerCount();
    const waiting = isWaitingAdminAccept();
    const blocked = Boolean(ipBanned || (sessionMeta && sessionMeta.blocked === true));
    const cooling = !blocked && Date.now() < cooldownUntil;
    if (label) {
      const imgText = used >= quota
        ? `Had gambar penuh (${used} / ${quota})`
        : `Gambar buyer: ${used} / ${quota} · baki ${quota - used}`;
      if (restricted) {
        const msgText = waiting
          ? `Had mesej: ${Math.min(RESTRICTED_MSG_LIMIT, Math.max(pendingMsgs, RESTRICTED_MSG_LIMIT))} / ${RESTRICTED_MSG_LIMIT} · tunggu admin`
          : `Had mesej: ${pendingMsgs} / ${RESTRICTED_MSG_LIMIT}`;
        label.textContent = `${msgText} • ${imgText}`;
      } else {
        label.textContent = used >= quota
          ? `Had gambar penuh (${used} / ${quota}). Minta admin tambah kuota jika perlu.`
          : imgText;
      }
    }
    if (attach) attach.disabled = blocked || cooling || waiting || isSending || used >= quota;
  }

  function shouldAutoOpenFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('chat') || params.has('livechat')) {
        const val = String(params.get('chat') || params.get('livechat') || '1').toLowerCase();
        if (val !== '0' && val !== 'false' && val !== 'off') return true;
      }
      const hash = String(window.location.hash || '').toLowerCase();
      return hash === '#chat' || hash === '#livechat';
    } catch { return false; }
  }
  function updateUnreadBadge() {
    const badge = document.getElementById('h4lc-unread');
    if (!badge) return;
    badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
    badge.hidden = unreadCount <= 0 || isOpen;
  }

  function renderMessages(list) {
    const host = document.getElementById('h4lc-messages');
    if (!host) return;
    lastMsgList = list;
    updateConnectedBar();
    const connAdmin = getConnectedAdmin();
    const welcomeName = connAdmin.connected ? connAdmin.name : 'Admin H4SX';
    const welcomeRole = connAdmin.connected ? connAdmin.role : 'Rasmi';
    const welcome = `
      <div class="h4lc-date">Hari ini</div>
      <div class="h4lc-msg admin">
        <div class="h4lc-bubble">Hai! Ada soalan pasal stok, harga atau pesanan? Terus tanya dekat sini ya 👋</div>
        <span class="h4lc-meta">${escapeText(welcomeName)} • ${escapeText(welcomeRole)}</span>
      </div>
    `;
    const adminLastReadAt = Number(sessionMeta?.adminLastReadAt) || 0;
    const combined = localPendingMsgs.length ? [...list, ...localPendingMsgs] : list;
    const html = combined.map(m => {
      const role = m.sender === 'admin' ? 'admin' : 'buyer';
      const msgId = escapeText(m.id || '');
      const extraCls = m._pending ? ' is-optimistic' : (m._failed ? ' is-failed' : '');
      const isSeen = role === 'buyer' && !m._pending && !m._failed && adminLastReadAt > 0 && Number(m.createdAt || 0) <= adminLastReadAt;
      let statusHtml = '';
      if (role === 'buyer') {
        if (m._pending) {
          statusHtml = '<span class="h4lc-status-lbl is-sending"><i class="fa-solid fa-clock"></i> Menghantar…</span>';
        } else if (m._failed) {
          statusHtml = '<span class="h4lc-status-lbl is-failed"><i class="fa-solid fa-circle-exclamation"></i> Gagal</span>';
        } else if (isSeen) {
          statusHtml = '<span class="h4lc-tick is-read" title="Dilihat admin">✓✓ Dilihat</span>';
        } else {
          statusHtml = '<span class="h4lc-tick is-sent" title="Dihantar">✓ Dihantar</span>';
        }
      }
      const liveAdm = role === 'admin' ? resolveLiveAdmin(m) : null;
      const admName = role === 'admin' ? liveAdm.name : '';
      const admRole = role === 'admin' ? liveAdm.role : '';
      const admAvaUrl = role === 'admin' ? liveAdm.avatar : '';
      const admInitial = admName ? admName.charAt(0).toUpperCase() : 'A';
      const adminHeadHtml = role === 'admin'
        ? `<div class="h4lc-msg-admin-head"><span class="h4lc-msg-admin-ava">${admAvaUrl ? `<img src="${escapeText(admAvaUrl)}" alt="${escapeText(admName)}" onerror="this.style.display='none'">` : escapeText(admInitial)}</span><span class="h4lc-msg-admin-name">${escapeText(admName)}</span><span class="h4lc-msg-admin-role">${escapeText(admRole)}</span></div>`
        : '';
      const meta = role === 'admin'
        ? `${escapeText(admName)} • ${formatTime(m.createdAt)}`
        : `${formatTime(m.createdAt)} ${statusHtml}`;
      return `<div class="h4lc-msg ${role}${extraCls}" data-msg-id="${msgId}">
        <span class="h4lc-swipe-icon" aria-hidden="true"><i class="fa-solid fa-reply"></i></span>
        ${adminHeadHtml}
        <div class="h4lc-msg-row">
          <div class="h4lc-bubble">${messageContent(m)}</div>
          <button type="button" class="h4lc-reply-btn" title="Balas mesej" aria-label="Balas mesej"><i class="fa-solid fa-reply"></i></button>
        </div>
        <span class="h4lc-meta">${meta}</span>
      </div>`;
    }).join('');
    const adminTyping = Boolean(sessionMeta && isRecentTyping(sessionMeta.adminTypingAt));
    const typingHtml = adminTyping
      ? `<div class="h4lc-typing" aria-live="polite"><div class="h4lc-typing-avatar"><img src="${AVATAR_URL}" alt=""></div><span>${escapeText(welcomeName)} sedang menaip</span><span class="h4lc-typing-dots"><span></span><span></span><span></span></span></div>`
      : '';
    host.innerHTML = welcome + html + typingHtml;
    bindSwipeToReply(host);
    host.scrollTop = host.scrollHeight;
  }

  function isSignedInUser() {
    try {
      if (window.H4SXCustomerAuth && typeof window.H4SXCustomerAuth.isCustomer === 'function' && window.H4SXCustomerAuth.isCustomer()) {
        return true;
      }
      if (typeof firebase !== 'undefined' && firebase.auth) {
        const u = firebase.auth().currentUser;
        if (u && !u.isAnonymous) return true;
      }
    } catch {}
    return false;
  }

  function readGuestQuota(now = Date.now()) {
    try {
      const raw = JSON.parse(localStorage.getItem(GUEST_QUOTA_KEY) || 'null');
      if (raw && typeof raw === 'object' && Number.isFinite(Number(raw.resetAt)) && now < Number(raw.resetAt)) {
        return { count: Math.max(0, Math.floor(Number(raw.count) || 0)), resetAt: Number(raw.resetAt) };
      }
    } catch {}
    return { count: 0, resetAt: now + GUEST_RESET_MS };
  }

  function writeGuestQuota(state) {
    try { localStorage.setItem(GUEST_QUOTA_KEY, JSON.stringify(state)); } catch {}
  }

  function incrementGuestQuota(now = Date.now()) {
    if (isSignedInUser()) return;
    const state = readGuestQuota(now);
    const next = { count: state.count + 1, resetAt: state.count === 0 ? now + GUEST_RESET_MS : state.resetAt };
    writeGuestQuota(next);
    updateLockUI();
  }

  function isGuestQuotaReached(now = Date.now()) {
    if (isSignedInUser()) return false;
    return readGuestQuota(now).count >= GUEST_MSG_LIMIT;
  }

  function formatRemainingMs(ms) {
    const totalMin = Math.max(1, Math.ceil(ms / 60000));
    const hrs = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    if (hrs > 0 && mins > 0) return `${hrs}j ${mins}m`;
    if (hrs > 0) return `${hrs}j`;
    return `${mins}m`;
  }

  function startGuestQuotaWatcher() {
    if (guestQuotaTimer) return;
    guestQuotaTimer = setInterval(() => {
      if (!isGuestQuotaReached()) {
        clearInterval(guestQuotaTimer);
        guestQuotaTimer = 0;
      }
      updateLockUI();
    }, 30000);
  }

  window.addEventListener('h4sx:customer-auth-changed', () => updateLockUI());

  function updateLockUI() {
    const blocked = Boolean(ipBanned || (sessionMeta && sessionMeta.blocked === true));
    const closed = Boolean(!blocked && sessionMeta && sessionMeta.status === 'closed');
    const cooling = !blocked && Date.now() < cooldownUntil;
    const waitingAccept = !blocked && !cooling && isWaitingAdminAccept();
    const guestLimited = !blocked && !cooling && !waitingAccept && isGuestQuotaReached();
    const note = document.getElementById('h4lc-blocked-note');
    const input = document.getElementById('h4lc-input');
    const send = document.getElementById('h4lc-send');
    const attach = document.getElementById('h4lc-attach-btn');
    const chips = document.querySelectorAll('#h4lc-chips .h4lc-chip');

    if (note) {
      note.classList.toggle('is-cooldown', cooling || waitingAccept || guestLimited);
      if (blocked) {
        note.hidden = false;
        note.innerHTML = `<span>${ipBanned ? 'Akses Live Chat telah disekat untuk rangkaian ini. Untuk urusan lanjut, sila terus ke WhatsApp.' : 'Akses Live Chat telah disekat oleh admin. Sila terus ke WhatsApp.'}</span><a class="h4lc-wa-direct" href="${escapeText(buildWhatsAppUrl())}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> Terus ke WhatsApp</a>`;
      } else if (cooling) {
        const secs = Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000));
        note.hidden = false;
        note.innerHTML = `<span>Laju sangat! Tunggu ${secs}s sebelum hantar lagi, atau terus ke WhatsApp.</span><a class="h4lc-wa-direct" href="${escapeText(buildWhatsAppUrl())}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>`;
      } else if (waitingAccept) {
        note.hidden = false;
        note.innerHTML = `<span>Had 3 mesej semasa kedai tutup / balasan ikut giliran telah dicapai. Sila tunggu admin terima (accept) atau balas dahulu untuk sambung chat.</span><a class="h4lc-wa-direct" href="${escapeText(buildWhatsAppUrl())}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>`;
      } else if (guestLimited) {
        const q = readGuestQuota();
        const remain = formatRemainingMs(Math.max(0, q.resetAt - Date.now()));
        startGuestQuotaWatcher();
        note.hidden = false;
        note.innerHTML = `<span>Had chat guest (` + GUEST_MSG_LIMIT + ` mesej / 5 jam) dah habis. Reset dalam <strong>` + remain + `</strong>, atau log masuk Google untuk teruskan chat.</span><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;"><button type="button" class="h4lc-wa-direct" style="border:0;cursor:pointer;background:#0284c7;color:#fff;" onclick="try{window.H4SXLiveChat?.close?.();}catch{}window.H4SXCustomerAuth?.openAccountTab?.();"><i class="fa-brands fa-google"></i> Log masuk Google</button><a class="h4lc-wa-direct" href="` + escapeText(buildWhatsAppUrl()) + `" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a></div>`;
      } else if (closed) {
        note.hidden = false;
        note.innerHTML = `<span>Sesi chat ini telah ditutup. Anda masih boleh terus ke WhatsApp jika perlu.</span><a class="h4lc-wa-direct" href="${escapeText(buildWhatsAppUrl())}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> Terus ke WhatsApp</a>`;
      } else {
        note.hidden = true;
        note.innerHTML = '';
      }
    }
    const lockInput = blocked || cooling || waitingAccept || guestLimited;
    const atImageQuota = Math.max(0, Number(sessionMeta?.buyerImageCount) || 0) >= getImageQuota();
    if (input) input.disabled = lockInput;
    if (send) send.disabled = lockInput || isSending;
    if (attach) attach.disabled = lockInput || atImageQuota || isSending;
    chips.forEach(btn => { btn.disabled = lockInput || isSending; });
  }

  function startCooldown(ms) {
    cooldownUntil = Date.now() + ms;
    updateLockUI();
    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = setInterval(() => {
      if (Date.now() >= cooldownUntil) {
        clearInterval(cooldownTimer);
        cooldownTimer = 0;
      }
      updateLockUI();
    }, 1000);
  }

  function ensureIpHash(db) {
    if (ipHashPromise) return ipHashPromise;
    ipHashPromise = fetch('/api/verify-turnstile?action=ip-hash', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        const h = String(data?.ipHash || '').trim();
        if (/^[a-f0-9]{16,64}$/i.test(h)) {
          clientIpHash = h;
          const activeDb = db || getDb();
          if (activeDb && !ipBanRef) {
            ipBanRef = activeDb.ref(`store/live_chat/banned_ips/${clientIpHash}`);
            ipBanRef.on('value', snap => {
              ipBanned = Boolean(snap.exists() && snap.val());
              updateLockUI();
            }, () => {});
          }
        }
        return clientIpHash;
      })
      .catch(() => '');
    return ipHashPromise;
  }

  let presenceTimer = 0;
  let presenceBound = false;
  function updateBuyerPresence(online) {
    if (!sessionRef || !sessionMeta || !sessionMeta.createdAt || ipBanned || sessionMeta.blocked === true) return;
    const sid = getSessionId();
    const now = Date.now();
    sessionRef.update({
      id: sid,
      buyerOnline: Boolean(online),
      buyerLastSeenAt: now
    }).catch(() => {});
  }
  function bindBuyerPresence() {
    if (presenceBound) return;
    presenceBound = true;
    const ping = () => updateBuyerPresence(!document.hidden);
    document.addEventListener('visibilitychange', ping);
    window.addEventListener('pagehide', () => updateBuyerPresence(false));
    window.addEventListener('beforeunload', () => updateBuyerPresence(false));
    presenceTimer = setInterval(() => {
      if (!document.hidden) updateBuyerPresence(true);
    }, 25000);
  }

  let buyerUid = '';
  let authPromise = null;

  function ensureBuyerAuth() {
    try {
      if (typeof location !== 'undefined' && /catalog-control/i.test(location.pathname || '')) {
        return Promise.resolve('');
      }
      if (typeof firebase === 'undefined' || typeof firebase.auth !== 'function' || !firebase.apps || !firebase.apps.length) {
        return Promise.resolve('');
      }
      const auth = firebase.auth();
      if (auth.currentUser && auth.currentUser.uid) {
        buyerUid = auth.currentUser.uid;
        return Promise.resolve(buyerUid);
      }
      if (!authPromise) {
        authPromise = new Promise(resolve => {
          let settled = false;
          const finish = uid => {
            if (settled) return;
            settled = true;
            buyerUid = uid || '';
            resolve(buyerUid);
          };
          const unsub = auth.onAuthStateChanged(user => {
            try { unsub(); } catch {}
            if (user && user.uid) {
              finish(user.uid);
            } else {
              let hadCustomerSession = false;
              try { hadCustomerSession = localStorage.getItem('h4sx_customer_logged_in') === '1'; } catch {}
              if (hadCustomerSession) {
                finish('');
                return;
              }
              auth.signInAnonymously()
                .then(cred => finish((cred && cred.user && cred.user.uid) || ''))
                .catch(() => { authPromise = null; finish(''); });
            }
          });
          setTimeout(() => {
            if (!settled) {
              try { unsub(); } catch {}
              if (auth.currentUser && auth.currentUser.uid) {
                finish(auth.currentUser.uid);
                return;
              }
              let hadCustomerSession = false;
              try { hadCustomerSession = localStorage.getItem('h4sx_customer_logged_in') === '1'; } catch {}
              if (hadCustomerSession) {
                finish('');
                return;
              }
              auth.signInAnonymously()
                .then(cred => finish((cred && cred.user && cred.user.uid) || ''))
                .catch(() => { authPromise = null; finish(''); });
            }
          }, 5000);
        });
      }
      return authPromise;
    } catch {
      return Promise.resolve('');
    }
  }

  function bindFirebase() {
    if (boundDb) return true;
    const db = getDb();
    if (!db) {
      setTimeout(bindFirebase, 1200);
      return false;
    }
    boundDb = true;
    ensureBuyerAuth().then(() => {
      attachLiveChatListeners(db);
    });
    return true;
  }

  function attachLiveChatListeners(db) {
    const sid = getSessionId();
    sessionRef = db.ref(`store/live_chat/sessions/${sid}`);
    messagesRef = db.ref(`store/live_chat/messages/${sid}`);
    ensureIpHash(db);
    bindBuyerPresence();

    db.ref('store/config/liveChatAdminCount').on('value', snap => {
      activeAdminCount = Math.max(0, Math.min(99, Number(snap.val()) || 0));
      syncStatus();
    }, () => {});
    db.ref('store/config/liveChatAdmins').on('value', snap => {
      const raw = snap.val();
      activeAdminProfiles = Array.isArray(raw) ? raw : [];
      syncStatus();
      renderMessages(lastMsgList);
    }, () => {});

    sessionRef.on('value', snap => {
      const hadCreated = Boolean(sessionMeta && sessionMeta.createdAt);
      sessionMeta = snap.val() || null;
      if (sessionMeta && sessionMeta.createdAt && !sessionMeta.buyerUid && buyerUid) {
        sessionRef.update({ buyerUid }).catch(() => {});
      }
      if (!hadCreated && sessionMeta && sessionMeta.createdAt) {
        updateBuyerPresence(!document.hidden);
        try {
          sessionRef.onDisconnect().update({
            buyerOnline: false,
            buyerLastSeenAt: firebase.database.ServerValue.TIMESTAMP
          }).catch(() => {});
        } catch {}
      }
      const reqOpenAt = Number(sessionMeta?.adminRequestedOpenAt || 0);
      if (reqOpenAt > 0 && (Date.now() - reqOpenAt) < 300000) {
        let lastHandled = 0;
        try { lastHandled = Number(localStorage.getItem('h4sx_lc_last_admin_open_at') || 0); } catch {}
        if (reqOpenAt > lastHandled) {
          try { localStorage.setItem('h4sx_lc_last_admin_open_at', String(reqOpenAt)); } catch {}
          if (!isOpen) {
            playBuyerChime();
            open();
          }
        }
      }
      updateLockUI();
      updateImageQuotaUI();
      if (isOpen) renderMessages(lastMsgList);
    }, () => {});

    if (!typingRefreshTimer) {
      typingRefreshTimer = setInterval(() => {
        if (isOpen && sessionMeta && sessionMeta.adminTypingAt) {
          renderMessages(lastMsgList);
        }
      }, 2500);
    }

    messagesRef.limitToLast(60).on('value', snap => {
      const raw = snap.val() || {};
      const list = Object.entries(raw)
        .map(([id, m]) => ({ id, ...(m || {}) }))
        .filter(m => m && (m.text || m.image))
        .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
      renderMessages(list);
      const adminMsgs = list.filter(m => m.sender === 'admin').length;
      if (adminMsgs > lastSeenCount && lastSeenCount > 0) {
        const latestAdmin = [...list].reverse().find(m => m.sender === 'admin');
        if (!isOpen) {
          unreadCount += (adminMsgs - lastSeenCount);
          updateUnreadBadge();
        }
        notifyBuyerReply(latestAdmin?.text || 'Anda menerima balasan baru.');
      }
      if (isOpen) {
        lastSeenCount = adminMsgs;
        unreadCount = 0;
        updateUnreadBadge();
        const latestAdminTs = list.reduce((max, m) => m.sender === 'admin' ? Math.max(max, Number(m.createdAt || 0)) : max, 0);
        if (sessionRef && sessionMeta && sessionMeta.createdAt && (sessionMeta.unreadForBuyer || latestAdminTs > (Number(sessionMeta.buyerLastReadAt) || 0))) {
          sessionRef.update({ id: sid, unreadForBuyer: 0, buyerLastReadAt: Math.max(Date.now(), latestAdminTs) }).catch(() => {});
        }
      } else if (lastSeenCount === 0) {
        lastSeenCount = adminMsgs;
      }
    }, () => {});

    return true;
  }

  async function sendMessage(rawText, imageData = '') {
    if (isSending) return false;
    const text = String(rawText || '').trim().slice(0, MAX_LEN);
    const image = safeImageData(imageData);
    if (!text && !image) return false;
    if (ipBanned || (sessionMeta && sessionMeta.blocked === true)) {
      updateLockUI();
      return false;
    }
    if (isWaitingAdminAccept()) {
      updateLockUI();
      updateImageQuotaUI();
      return false;
    }
    if (isGuestQuotaReached()) {
      updateLockUI();
      return false;
    }
    const now = Date.now();
    if (now < cooldownUntil) {
      updateLockUI();
      return false;
    }
    recentSentTimes = recentSentTimes.filter(t => now - t < 10000);
    if (recentSentTimes.length >= 5) {
      spamStrikes += 1;
      startCooldown(30000);
      if (spamStrikes >= 2 && sessionRef && sessionMeta) {
        sessionRef.update({ spamFlag: true, updatedAt: now }).catch(() => {});
      }
      return false;
    }
    if (now - lastSentAt < MIN_INTERVAL_MS) return false;
    lastSentAt = now;
    recentSentTimes.push(now);

    if (!bindFirebase()) {
      window.open(buildWhatsAppUrl(), '_blank', 'noopener');
      return false;
    }

    const tempId = 'tmp_' + now + '_' + Math.random().toString(36).slice(2, 6);
    const replyTo = pendingReply ? { ...pendingReply } : null;
    const optimisticMsg = {
      id: tempId,
      sender: 'buyer',
      text,
      ...(image ? { image } : {}),
      ...(replyTo ? { replyTo } : {}),
      createdAt: now,
      _pending: true
    };
    localPendingMsgs.push(optimisticMsg);
    renderMessages(lastMsgList);
    setSendingState(true);

    try {
      await ensureBuyerAuth();
      if (!clientIpHash) await ensureIpHash(getDb());
      if (ipBanned) {
        localPendingMsgs = localPendingMsgs.filter(m => m.id !== tempId);
        renderMessages(lastMsgList);
        updateLockUI();
        return false;
      }

      const sid = getSessionId();
      const ctxText = currentContext ? currentContext.title : (sessionMeta?.context || '');
      const restricted = isRestrictedStatusMode();
      const nextPending = restricted ? (getPendingBuyerCount() + 1) : 0;
      const sessionPatch = {
        id: sid,
        buyerName: getBuyerLabel(),
        lastMessage: text || '📷 Gambar',
        lastSender: 'buyer',
        updatedAt: now,
        status: 'open',
        unreadForAdmin: (Number(sessionMeta?.unreadForAdmin) || 0) + 1,
        context: ctxText
      };
      if (buyerUid && (!sessionMeta?.buyerUid || sessionMeta.buyerUid === buyerUid)) {
        sessionPatch.buyerUid = buyerUid;
      }
      if (restricted) {
        sessionPatch.pendingBuyerMsgs = nextPending;
        sessionPatch.awaitingAdminAccept = nextPending >= RESTRICTED_MSG_LIMIT;
      }
      if (clientIpHash) sessionPatch.ipHash = clientIpHash;
      if (spamStrikes >= 1) sessionPatch.spamFlag = true;
      if (!sessionMeta?.createdAt) sessionPatch.createdAt = now;

      if (image) {
        let atQuota = false;
        const quotaTx = await sessionRef.transaction(current => {
          const state = current || {};
          const quota = Number.isFinite(Number(state.imageQuota)) && Number(state.imageQuota) >= 3 ? Math.min(99, Math.floor(Number(state.imageQuota))) : 3;
          const used = Math.max(0, Number(state.buyerImageCount) || 0);
          if (used >= quota) { atQuota = true; return; }
          return { ...state, ...sessionPatch, imageQuota: quota, buyerImageCount: used + 1 };
        });
        if (!quotaTx.committed) {
          localPendingMsgs = localPendingMsgs.filter(m => m.id !== tempId);
          renderMessages(lastMsgList);
          if (atQuota) { sessionMeta = quotaTx.snapshot.val() || sessionMeta; updateImageQuotaUI(); }
          return false;
        }
      } else {
        await sessionRef.update(sessionPatch);
      }
      await messagesRef.push({
        sender: 'buyer',
        text,
        ...(image ? { image } : {}),
        ...(replyTo ? { replyTo } : {}),
        createdAt: now
      });
      incrementGuestQuota(now);
      localPendingMsgs = localPendingMsgs.filter(m => m.id !== tempId);
      clearReplyTarget();
      renderMessages(lastMsgList);
      return true;
    } catch (err) {
      if (image) sessionRef.transaction(current => current ? { ...current, buyerImageCount: Math.max(0, (Number(current.buyerImageCount) || 1) - 1) } : current).catch(() => {});
      const idx = localPendingMsgs.findIndex(m => m.id === tempId);
      if (idx !== -1) {
        localPendingMsgs[idx] = { ...localPendingMsgs[idx], _pending: false, _failed: true };
        renderMessages(lastMsgList);
        setTimeout(() => {
          localPendingMsgs = localPendingMsgs.filter(m => m.id !== tempId);
          renderMessages(lastMsgList);
        }, 5000);
      }
      const preview = document.getElementById('h4lc-attachment-preview');
      if (preview) { preview.hidden = false; preview.textContent = 'Mesej gagal dihantar. Sila cuba lagi.'; }
      console.warn('Live chat gagal hantar:', err?.message || err);
      return false;
    } finally {
      setSendingState(false);
    }
  }

  function applyVisibility() {
    const root = document.getElementById('h4lc-root');
    if (!root) return;
    root.hidden = false;
    root.style.display = '';
    root.classList.remove('is-hidden-by-admin');
    if (!liveChatEnabled) {
      document.getElementById('h4lc-toast')?.remove();
      root.classList.add('is-admin-chat-hidden');
      if (activeTab !== 'faq') switchTab('faq');
    } else {
      root.classList.remove('is-admin-chat-hidden');
    }
  }

  function bindVisibilityConfig(attempt) {
    if (visConfigBound) return;
    const tries = Number(attempt) || 0;
    const db = getDb();
    if (!db) {
      if (tries < 20) {
        clearTimeout(visConfigRetryTimer);
        visConfigRetryTimer = setTimeout(() => bindVisibilityConfig(tries + 1), 400);
      }
      return;
    }
    visConfigBound = true;
    db.ref('store/config/liveChatEnabled').on('value', snap => {
      const val = snap.val();
      liveChatEnabled = (val === null || val === undefined) ? true : val !== false;
      applyVisibility();
    }, () => {});
  }

  function open(initialTab) {
    mountWidget();
    applyVisibility();
    isOpen = true;
    if (liveChatEnabled) {
      unreadCount = 0;
      updateUnreadBadge();
      syncStatus();
      refreshContext();
      bindFirebase();
    }
    if (!liveChatEnabled) {
      switchTab('faq');
    } else if (initialTab === 'faq' || initialTab === 'chat') {
      switchTab(initialTab);
    }
    document.getElementById('h4lc-root')?.classList.add('is-open');
    document.getElementById('h4lc-toast')?.remove();
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    renderMessages(lastMsgList);
    if (activeTab === 'faq') {
      setTimeout(() => document.getElementById('h4lc-faq-search')?.focus(), 220);
    } else {
      setTimeout(() => document.getElementById('h4lc-input')?.focus(), 200);
    }
    if (sessionRef && sessionMeta && sessionMeta.createdAt) {
      const latestAdminTs = lastMsgList.reduce((max, m) => m.sender === 'admin' ? Math.max(max, Number(m.createdAt || 0)) : max, 0);
      sessionRef.update({
        id: getSessionId(),
        unreadForBuyer: 0,
        buyerLastReadAt: Math.max(Date.now(), latestAdminTs),
        buyerOnline: true,
        buyerLastSeenAt: Date.now()
      }).catch(() => {});
    }
  }

  function close() {
    isOpen = false;
    document.getElementById('h4lc-root')?.classList.remove('is-open');
  }

  function openFaq() {
    open('faq');
  }

  window.H4SXLiveChat = { open, openFaq, close, toggle: () => (isOpen ? close() : open()) };
  window.openAiHelper = () => open('chat');
  window.closeAiHelper = close;

  function initLiveChat() {
    mountWidget();
    applyVisibility();
    bindVisibilityConfig(0);
    if (shouldAutoOpenFromUrl()) {
      setTimeout(() => open(), 180);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLiveChat);
  } else {
    initLiveChat();
  }
})();
