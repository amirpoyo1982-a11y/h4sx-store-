/* H4SX Catalog Control — Custom Admin Live Chat Inbox (v3) */
(() => {
  const QUICK_REPLIES = [
    'Salam! Ya ready stok 🔥 Proses biasa 1–25 minit.',
    'Sila hantar Order ID anda untuk admin semak ya.',
    'Boleh terus buat pesanan melalui website & upload resit DuitNow/TNG.',
    'Terima kasih boss! Pesanan anda sedang diproses sekarang.'
  ];
  const LOGO_URL = 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
  const TYPING_TTL_MS = 5000;

  let activeSid = '';
  let sessions = [];
  let bannedIps = {};
  let activeMsgRef = null;
  let activeMsgList = [];
  let started = false;
  let activeFilter = 'all';
  let searchQuery = '';
  let prevUnreadBySid = new Map();
  let initialSessionsLoaded = false;
  let audioCtx = null;
  let lastTypingWrite = 0;
  let typingClearTimer = 0;
  let typingRefreshTimer = 0;
  let selectedImageData = '';
  let pendingReply = null;
  const REPLY_ADMIN_KEY = 'h4sx_lc_reply_admin_idx';
  const DEFAULT_ROSTER = [
    { name: 'Admin 1', role: 'Admin 1 • Rasmi', avatar: '' },
    { name: 'Admin 2', role: 'Admin 2 • Support', avatar: '' },
    { name: 'Admin 3', role: 'Admin 3 • Order', avatar: '' }
  ];
  let adminRoster = DEFAULT_ROSTER.map(a => ({ ...a }));
  let selectedReplyAdminIdx = 0;
  try {
    const savedIdx = Number(localStorage.getItem(REPLY_ADMIN_KEY));
    if (Number.isInteger(savedIdx) && savedIdx >= 0 && savedIdx <= 2) selectedReplyAdminIdx = savedIdx;
  } catch {}

  function getActiveReplyAdmin() {
    const idx = (selectedReplyAdminIdx >= 0 && selectedReplyAdminIdx < adminRoster.length) ? selectedReplyAdminIdx : 0;
    const item = adminRoster[idx] || DEFAULT_ROSTER[0];
    const name = String(item.name || `Admin ${idx + 1}`).trim().slice(0, 28) || `Admin ${idx + 1}`;
    const role = String(item.role || `Admin ${idx + 1} • Rasmi`).trim().slice(0, 32) || `Admin ${idx + 1} • Rasmi`;
    const avatar = /^https?:\/\//i.test(String(item.avatar || '').trim()) ? String(item.avatar).trim() : '';
    return { idx, name, role, avatar };
  }

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function linkify(v) {
    return esc(v).replace(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi, raw => {
      const clean = raw.replace(/[.,!?;:)\]]+$/, '');
      const trail = raw.slice(clean.length);
      const href = /^https?:\/\//i.test(clean) ? clean : ('https://' + clean);
      return `<a class="h4lca-link" href="${href}" target="_blank" rel="noopener noreferrer">${clean}</a>${trail}`;
    }).replace(/\n/g, '<br>');
  }  function fmtTime(ts) {
    try { return new Date(ts || Date.now()).toLocaleString('ms-MY', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }); }
    catch { return ''; }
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
  function replyLabel(reply, sessionObj) {
    return reply.sender === 'admin' ? 'Admin H4SX' : (sessionObj?.buyerName || 'Pelawat');
  }
  function ensureReplyBar() {
    let bar = document.getElementById('lc-admin-reply-bar');
    if (bar) return bar;
    const form = document.getElementById('lc-admin-form');
    if (!form || !form.parentElement) return null;
    bar = document.createElement('div');
    bar.id = 'lc-admin-reply-bar';
    bar.className = 'h4lca-reply-bar';
    bar.hidden = true;
    bar.innerHTML = `<div class="h4lca-reply-bar-copy"><strong id="lc-admin-reply-sender">Balas mesej</strong><span id="lc-admin-reply-text"></span></div><button type="button" class="h4lca-reply-bar-close" id="lc-admin-reply-cancel" aria-label="Batal balas">×</button>`;
    form.parentElement.insertBefore(bar, form);
    bar.querySelector('#lc-admin-reply-cancel')?.addEventListener('click', clearReplyTarget);
    return bar;
  }
  function clearReplyTarget() {
    pendingReply = null;
    const bar = document.getElementById('lc-admin-reply-bar');
    if (bar) bar.hidden = true;
  }
  function setReplyTarget(msg) {
    if (!msg) return;
    const clean = safeReplyMeta({ id: msg.id, sender: msg.sender, text: msg.text, hasImage: Boolean(msg.image) });
    if (!clean) return;
    pendingReply = clean;
    const s = sessions.find(x => x.id === activeSid);
    const bar = ensureReplyBar();
    if (bar) {
      bar.hidden = false;
      const senderEl = bar.querySelector('#lc-admin-reply-sender');
      const textEl = bar.querySelector('#lc-admin-reply-text');
      if (senderEl) senderEl.textContent = 'Balas ' + replyLabel(clean, s);
      if (textEl) textEl.textContent = clean.text || (clean.hasImage ? '📷 Gambar' : '');
    }
    document.getElementById('lc-admin-input')?.focus();
  }
  function jumpToMessage(targetId) {
    if (!targetId) return;
    const box = document.getElementById('lc-admin-messages');
    const el = box?.querySelector(`[data-msg-id="${CSS.escape ? CSS.escape(targetId) : targetId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('is-reply-target');
    void el.offsetWidth;
    el.classList.add('is-reply-target');
    setTimeout(() => el.classList.remove('is-reply-target'), 1400);
  }
  function bindSwipeToReply(container) {
    if (!container) return;
    container.querySelectorAll('.h4lca-msg').forEach(el => {
      const msgId = el.getAttribute('data-msg-id') || '';
      const msg = activeMsgList.find(m => m.id === msgId);
      if (!msg) return;
      el.querySelector('.h4lca-reply-btn')?.addEventListener('click', e => {
        e.stopPropagation();
        setReplyTarget(msg);
      });
      el.querySelector('.h4lca-quote')?.addEventListener('click', e => {
        e.stopPropagation();
        const tid = el.querySelector('.h4lca-quote')?.getAttribute('data-reply-id') || '';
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
  function messageContent(message, sessionObj) {
    const reply = safeReplyMeta(message?.replyTo);
    const quoteHtml = reply
      ? `<button type="button" class="h4lca-quote" data-reply-id="${esc(reply.id)}"><span class="h4lca-quote-sender">${esc(replyLabel(reply, sessionObj))}</span><span class="h4lca-quote-text">${esc(reply.text || (reply.hasImage ? '📷 Gambar' : ''))}</span></button>`
      : '';
    const text = message?.text ? `<div>${linkify(message.text)}</div>` : '';
    const image = safeImageData(message?.image);
    return quoteHtml + text + (image ? `<img class="h4lca-message-image" src="${image}" alt="Gambar dalam mesej" loading="lazy">` : '');
  }
  function clearSelectedImage() {
    selectedImageData = '';
    const preview = document.getElementById('lc-admin-attachment-preview');
    if (preview) { preview.hidden = true; preview.innerHTML = ''; }
  }
  function getInitial(name) {
    const clean = String(name || 'P').trim();
    return (clean[0] || 'P').toUpperCase();
  }
  function getDb() {
    return (typeof firebase !== 'undefined' && firebase.apps?.length) ? firebase.database() : null;
  }
  function isRecent(ts) {
    return Boolean(ts && (Date.now() - Number(ts)) < TYPING_TTL_MS);
  }

  function playChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      [660, 880].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.22);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.24);
      });
    } catch {}
  }

  function updateNotifBtn() {
    const btn = document.getElementById('lc-admin-notif-btn');
    if (!btn) return;
    const perm = (typeof Notification !== 'undefined') ? Notification.permission : 'unsupported';
    btn.classList.toggle('is-on', perm === 'granted');
    const span = btn.querySelector('span');
    if (!span) return;
    if (perm === 'granted') span.textContent = 'Notis: Aktif';
    else if (perm === 'denied') span.textContent = 'Notis: Disekat';
    else if (perm === 'unsupported') span.textContent = 'Notis: Bunyi';
    else span.textContent = 'Aktifkan Notis';
  }

  function notifyAdminNewMessage(session) {
    playChime();
    if (typeof showToast === 'function') {
      try { showToast(`💬 ${session.buyerName || 'Pelawat'}: ${String(session.lastMessage || 'Mesej baru').slice(0, 60)}`); } catch {}
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const options = {
          body: String(session.lastMessage || 'Mesej baru masuk').slice(0, 120),
          icon: LOGO_URL,
          tag: 'h4sx-lc-admin-' + session.id,
          data: { url: window.location.origin + '/catalog-control.htm?tab=livechat' }
      };
      navigator.serviceWorker?.ready
        .then(reg => reg.showNotification(`H4SX Live Chat — ${session.buyerName || 'Pelawat'}`, options))
        .catch(() => { try { new Notification(`H4SX Live Chat — ${session.buyerName || 'Pelawat'}`, options); } catch {} });
    }
  }

  function updateBadge() {
    const badge = document.getElementById('livechat-unread-count');
    if (!badge) return;
    const total = sessions.reduce((sum, s) => sum + (Number(s.unreadForAdmin) || 0), 0);
    badge.textContent = String(total);
    badge.hidden = total <= 0;
  }

  const ONLINE_TTL_MS = 65000;
  function sessionDisplayName(s) {
    return String(s?.buyerName || s?.name || 'Pelawat').trim() || 'Pelawat';
  }
  function sessionContextText(ctx) {
    if (!ctx) return '';
    if (typeof ctx === 'string') return ctx.trim();
    if (typeof ctx === 'object') return String(ctx.title || ctx.label || '').trim();
    return String(ctx).trim();
  }
  function isBuyerOnline(s) {
    if (!s || s.blocked || s.status === 'closed') return false;
    if (s.buyerOnline === false) return false;
    const seen = Number(s.buyerLastSeenAt || 0);
    return seen > 0 && (Date.now() - seen) < ONLINE_TTL_MS;
  }
  function buyerDotClass(s, isIpBanned) {
    if (s?.blocked || isIpBanned) return 'is-blocked';
    if (s?.status === 'closed') return 'is-closed';
    return isBuyerOnline(s) ? '' : 'is-offline';
  }

  function filteredSessions() {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter(s => {
      const isIpBanned = Boolean(s.ipHash && bannedIps[s.ipHash]);
      if (activeFilter === 'unread' && !(Number(s.unreadForAdmin) > 0)) return false;
      if (activeFilter === 'spam' && !(s.spamFlag || s.blocked || isIpBanned)) return false;
      if (activeFilter === 'closed' && s.status !== 'closed') return false;
      if (!q) return true;
      const hay = `${sessionDisplayName(s)} ${s.lastMessage || ''} ${sessionContextText(s.context)} ${s.id || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function renderSessionList() {
    const box = document.getElementById('lc-admin-sessions');
    if (!box) return;
    const list = filteredSessions();
    if (!list.length) {
      box.innerHTML = `<div class="h4lca-empty"><i class="fa-regular fa-comment-dots"></i><span>${sessions.length ? 'Tiada sesi sepadan dengan carian/penapis.' : 'Belum ada mesej Live Chat masuk.'}</span></div>`;
      return;
    }
    box.innerHTML = list.map(s => {
      const unread = Number(s.unreadForAdmin) || 0;
      const isAct = s.id === activeSid;
      const isIpBanned = Boolean(s.ipHash && bannedIps[s.ipHash]);
      const typing = isRecent(s.buyerTypingAt);
      const online = isBuyerOnline(s);
      const dotClass = buyerDotClass(s, isIpBanned);
      const name = sessionDisplayName(s);
      const ctxText = sessionContextText(s.context);
      const tags = [];
      if (unread) tags.push(`<span class="h4lca-pill unread">${unread} baru</span>`);
      if (typing) tags.push('<span class="h4lca-pill typing">menaip…</span>');
      if (s.awaitingAdminAccept === true || Number(s.pendingBuyerMsgs) >= 3) tags.push('<span class="h4lca-pill spam">Tunggu Accept</span>');
      if (isIpBanned) tags.push('<span class="h4lca-pill banned">IP Diban</span>');
      else if (s.spamFlag) tags.push('<span class="h4lca-pill spam">SPAM</span>');
      if (s.blocked && !isIpBanned) tags.push('<span class="h4lca-pill banned">Disekat</span>');
      else if (s.status === 'closed') tags.push('<span class="h4lca-pill closed">Tutup</span>');
      else if (!unread && !typing) tags.push(`<span class="h4lca-pill ${online ? 'open' : 'closed'}">${online ? 'Online' : 'Offline'}</span>`);

      return `<button type="button" class="h4lca-session${isAct ? ' active' : ''}" data-sid="${esc(s.id)}">
        <div class="h4lca-avatar">${esc(getInitial(name))}<span class="h4lca-avatar-dot ${dotClass}" title="${online ? 'Online di website' : 'Tidak aktif / offline'}"></span></div>
        <div class="h4lca-session-body">
          <div class="h4lca-session-row">
            <span class="h4lca-session-name">${esc(name)}</span>
            <span class="h4lca-session-time">${esc(fmtTime(s.updatedAt))}</span>
          </div>
          ${ctxText ? `<div class="h4lca-session-ctx">📌 ${esc(ctxText)}</div>` : ''}
          <div class="h4lca-session-preview">${typing ? 'Sedang menaip mesej…' : esc(s.lastMessage || '')}</div>
          <div class="h4lca-session-tags">${tags.join('')}</div>
        </div>
      </button>`;
    }).join('');
  }

  function renderActiveHeader() {
    const db = getDb();
    const head = document.getElementById('lc-admin-head');
    if (!head) return;
    if (!activeSid) {
      head.innerHTML = '<div class="h4lca-head-sub">Pilih sesi pelanggan di sebelah kiri untuk mula membalas.</div>';
      return;
    }
    const s = sessions.find(x => x.id === activeSid) || { id: activeSid };
    const isIpBanned = Boolean(s.ipHash && bannedIps[s.ipHash]);
    const typing = isRecent(s.buyerTypingAt);
    const online = isBuyerOnline(s);
    const name = sessionDisplayName(s);
    const ctxText = sessionContextText(s.context);
    const imageQuota = Number.isFinite(Number(s.imageQuota)) && Number(s.imageQuota) >= 3 ? Math.min(99, Math.floor(Number(s.imageQuota))) : 3;
    const buyerImageCount = Math.max(0, Number(s.buyerImageCount) || 0);
    const pendingMsgs = Math.max(0, Number(s.pendingBuyerMsgs) || 0);
    const needsAccept = s.awaitingAdminAccept === true || pendingMsgs >= 3;
    const dotClass = buyerDotClass(s, isIpBanned);
    head.innerHTML = `
      <div class="h4lca-head-left">
        <div class="h4lca-avatar">${esc(getInitial(name))}<span class="h4lca-avatar-dot ${dotClass}" title="${online ? 'Online di website' : 'Tidak aktif / offline'}"></span></div>
        <div>
          <div class="h4lca-head-title">${esc(name)}${typing ? ' <span class="h4lca-pill typing">menaip…</span>' : ''}</div>
          <div class="h4lca-head-sub">
            <span style="color:${online ? '#059669' : '#64748b'};font-weight:700;">${online ? '● Online' : '● Offline'}</span>
            ${ctxText ? `<span>📌 ${esc(ctxText)}</span>` : ''}
            ${s.ipHash ? `<span>ID: <code>${esc(s.ipHash.slice(0, 10))}</code>${isIpBanned ? ' • <b style="color:#b91c1c;">IP Diban</b>' : ''}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="h4lca-head-actions">
        ${pendingMsgs > 0 || needsAccept ? `<span class="h4lca-image-quota" style="${needsAccept ? 'background:#fef3c7;color:#92400e;border-color:#fcd34d;' : ''}">Had mesej ${pendingMsgs}/3</span>` : ''}
        ${needsAccept || pendingMsgs > 0 ? '<button type="button" class="h4lca-act-btn ok" id="lc-admin-accept-chat"><i class="fa-solid fa-check"></i> Terima Chat</button>' : ''}
        <span class="h4lca-image-quota">Gambar buyer ${buyerImageCount}/${imageQuota}</span>
        ${imageQuota < 99 ? '<button type="button" class="h4lca-act-btn" id="lc-admin-add-image-quota"><i class="fa-solid fa-plus"></i> Tambah 1 kuota gambar</button>' : ''}
        <button type="button" class="h4lca-act-btn ${s.status === 'closed' ? 'ok' : ''}" id="lc-admin-toggle-close"><i class="fa-solid ${s.status === 'closed' ? 'fa-lock-open' : 'fa-circle-check'}"></i> ${s.status === 'closed' ? 'Buka Semula' : 'Tutup Sesi'}</button>
        <button type="button" class="h4lca-act-btn ${s.blocked ? 'ok' : 'warn'}" id="lc-admin-toggle-block"><i class="fa-solid ${s.blocked ? 'fa-unlock' : 'fa-hand'}"></i> ${s.blocked ? 'Nyahsekat' : 'Sekat'}</button>
        ${s.ipHash ? `<button type="button" class="h4lca-act-btn ${isIpBanned ? 'ok' : 'danger'}" id="lc-admin-toggle-ip-ban"><i class="fa-solid fa-ban"></i> ${isIpBanned ? 'Nyahban IP' : 'Ban IP'}</button>` : ''}
        <button type="button" class="h4lca-act-btn danger" id="lc-admin-delete" title="Padam sesi ini"><i class="fa-solid fa-trash"></i></button>
      </div>`;
    document.getElementById('lc-admin-accept-chat')?.addEventListener('click', () => {
      db?.ref(`store/live_chat/sessions/${activeSid}`).update({
        id: activeSid,
        pendingBuyerMsgs: 0,
        awaitingAdminAccept: false,
        adminAcceptedAt: Date.now()
      }).then(() => notify('Chat diterima. Pelanggan boleh hantar mesej semula.')).catch(() => {});
    });
    document.getElementById('lc-admin-add-image-quota')?.addEventListener('click', async () => {
      if (!db) return;
      const button = document.getElementById('lc-admin-add-image-quota');
      button.disabled = true;
      try {
        const result = await db.ref(`store/live_chat/sessions/${activeSid}`).transaction(current => {
          if (!current) return;
          const currentQuota = Number.isFinite(Number(current.imageQuota)) && Number(current.imageQuota) >= 3 ? Math.min(99, Math.floor(Number(current.imageQuota))) : 3;
          if (currentQuota >= 99) return;
          return { ...current, imageQuota: currentQuota + 1 };
        });
        if (result.committed) notify('Kuota gambar buyer ditambah 1.');
      } catch (error) { notify(error?.message || 'Gagal tambah kuota gambar.', true); }
      finally { if (button.isConnected) button.disabled = false; }
    });
    document.getElementById('lc-admin-toggle-close')?.addEventListener('click', () => {
      db?.ref(`store/live_chat/sessions/${activeSid}`).update({ status: s.status === 'closed' ? 'open' : 'closed' });
    });
    document.getElementById('lc-admin-toggle-block')?.addEventListener('click', () => {
      db?.ref(`store/live_chat/sessions/${activeSid}`).update({ blocked: !s.blocked, status: !s.blocked ? 'closed' : 'open' });
    });
    document.getElementById('lc-admin-toggle-ip-ban')?.addEventListener('click', () => {
      if (!db || !s.ipHash) return;
      if (isIpBanned) {
        db.ref(`store/live_chat/banned_ips/${s.ipHash}`).remove();
        db.ref(`store/live_chat/sessions/${activeSid}`).update({ blocked: false, status: 'open' });
      } else {
        if (!confirm('Ban IP pelanggan ini? Dia takkan boleh guna Live Chat lagi dan akan diarahkan terus ke WhatsApp.')) return;
        db.ref(`store/live_chat/banned_ips/${s.ipHash}`).set({ bannedAt: Date.now(), reason: 'spam', sid: activeSid });
        db.ref(`store/live_chat/sessions/${activeSid}`).update({ blocked: true, status: 'closed', spamFlag: true });
      }
    });
    document.getElementById('lc-admin-delete')?.addEventListener('click', () => {
      if (!db || !confirm('Padam sesi chat ini?')) return;
      db.ref(`store/live_chat/sessions/${activeSid}`).remove();
      db.ref(`store/live_chat/messages/${activeSid}`).remove();
      activeSid = '';
      activeMsgList = [];
      renderActiveHeader();
      renderMessages();
    });
  }

  function renderMessages() {
    const box = document.getElementById('lc-admin-messages');
    if (!box) return;
    if (!activeSid) {
      box.innerHTML = '<div class="h4lca-empty"><i class="fa-regular fa-comments"></i><span>Pilih sesi chat di sebelah kiri untuk lihat perbualan.</span></div>';
      return;
    }
    const s = sessions.find(x => x.id === activeSid);
    const typing = Boolean(s && isRecent(s.buyerTypingAt));
    const buyerLastReadAt = Number(s?.buyerLastReadAt) || 0;
    const html = activeMsgList.length ? activeMsgList.map(m => {
      const isAdm = m.sender === 'admin';
      const msgId = esc(m.id || '');
      const isSeen = isAdm && buyerLastReadAt > 0 && Number(m.createdAt || 0) <= buyerLastReadAt;
      const tickHtml = isAdm
        ? (isSeen
            ? '<span class="h4lca-tick is-read" title="Dibaca pelawat">✓✓</span>'
            : '<span class="h4lca-tick is-sent" title="Dihantar">✓</span>')
        : '';
      return `<div class="h4lca-msg ${isAdm ? 'admin' : 'buyer'}" data-msg-id="${msgId}">
        <span class="h4lca-swipe-icon" aria-hidden="true"><i class="fa-solid fa-reply"></i></span>
        <div class="h4lca-msg-row">
          <div class="h4lca-bubble">${messageContent(m, s)}</div>
          <button type="button" class="h4lca-reply-btn" title="Balas mesej" aria-label="Balas mesej"><i class="fa-solid fa-reply"></i></button>
        </div>
        <span class="h4lca-meta">${isAdm ? `${esc(m.adminName || 'Admin H4SX')}${m.adminRole ? ` (${esc(m.adminRole)})` : ''}` : esc(sessionDisplayName(s))} • ${esc(fmtTime(m.createdAt))}${tickHtml}</span>
      </div>`;
    }).join('') : '<div class="h4lca-empty"><i class="fa-regular fa-envelope-open"></i><span>Tiada mesej lagi dalam sesi ini.</span></div>';

    const typingHtml = typing
      ? `<div class="h4lca-typing"><span>Pelanggan sedang menaip</span><span class="h4lca-typing-dots"><span></span><span></span><span></span></span></div>`
      : '';

    box.innerHTML = html + typingHtml;
    bindSwipeToReply(box);
    box.scrollTop = box.scrollHeight;
  }

  function openSession(sid) {
    const db = getDb();
    if (!db || !sid) return;
    activeSid = sid;
    clearReplyTarget();
    renderSessionList();
    renderActiveHeader();
    const s = sessions.find(x => x.id === sid);
    const now = Date.now();
    if (s && (s.unreadForAdmin || !Number(s.adminLastReadAt))) {
      db.ref(`store/live_chat/sessions/${sid}`).update({ unreadForAdmin: 0, adminLastReadAt: now }).catch(() => {});
    }
    if (activeMsgRef) activeMsgRef.off();
    activeMsgRef = db.ref(`store/live_chat/messages/${sid}`);
    activeMsgRef.limitToLast(100).on('value', snap => {
      const raw = snap.val() || {};
      activeMsgList = Object.entries(raw)
        .map(([id, m]) => ({ id, ...(m || {}) }))
        .filter(m => m && (m.text || m.image))
        .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
      const latestBuyerTs = activeMsgList.reduce((max, m) => m.sender !== 'admin' ? Math.max(max, Number(m.createdAt || 0)) : max, 0);
      const curSession = sessions.find(x => x.id === sid);
      if (latestBuyerTs > (Number(curSession?.adminLastReadAt) || 0) || curSession?.unreadForAdmin) {
        db.ref(`store/live_chat/sessions/${sid}`).update({ adminLastReadAt: Math.max(Date.now(), latestBuyerTs), unreadForAdmin: 0 }).catch(() => {});
      }
      renderMessages();
    });
  }

  function setAdminTyping(isTyping) {
    const db = getDb();
    if (!db || !activeSid) return;
    if (typingClearTimer) {
      clearTimeout(typingClearTimer);
      typingClearTimer = 0;
    }
    if (!isTyping) {
      lastTypingWrite = 0;
      db.ref(`store/live_chat/sessions/${activeSid}/adminTypingAt`).remove().catch(() => {});
      return;
    }
    const now = Date.now();
    if (now - lastTypingWrite >= 1800) {
      lastTypingWrite = now;
      db.ref(`store/live_chat/sessions/${activeSid}`).update({ adminTypingAt: now }).catch(() => {});
    }
    typingClearTimer = setTimeout(() => setAdminTyping(false), 3600);
  }

  function sendAdminReply(text, imageData = '') {
    const db = getDb();
    const clean = String(text || '').trim().slice(0, 500);
    const image = safeImageData(imageData);
    if (!db || !activeSid || (!clean && !image)) return;
    const now = Date.now();
    const s = sessions.find(x => x.id === activeSid);
    const replyTo = pendingReply ? { ...pendingReply } : null;
    const activeAdmin = getActiveReplyAdmin();
    setAdminTyping(false);
    db.ref(`store/live_chat/messages/${activeSid}`).push({
      sender: 'admin',
      text: clean,
      ...(image ? { image } : {}),
      ...(replyTo ? { replyTo } : {}),
      adminIdx: activeAdmin.idx,
      adminName: activeAdmin.name,
      adminRole: activeAdmin.role,
      ...(activeAdmin.avatar ? { adminAvatar: activeAdmin.avatar } : {}),
      createdAt: now
    });
    clearReplyTarget();
    const sessionUpdate = {
      id: activeSid,
      buyerName: sessionDisplayName(s),
      status: s?.status === 'closed' ? 'closed' : 'open',
      createdAt: Number(s?.createdAt) || now,
      lastMessage: clean || '📷 Gambar',
      lastSender: 'admin',
      lastAdminIdx: activeAdmin.idx,
      lastAdminName: activeAdmin.name,
      lastAdminRole: activeAdmin.role,
      lastAdminAvatar: activeAdmin.avatar || '',
      updatedAt: now,
      adminTypingAt: null,
      unreadForAdmin: 0,
      unreadForBuyer: (Number(s?.unreadForBuyer) || 0) + 1,
      pendingBuyerMsgs: 0,
      awaitingAdminAccept: false,
      adminAcceptedAt: now
    };
    if (s?.context) sessionUpdate.context = sessionContextText(s.context);
    db.ref(`store/live_chat/sessions/${activeSid}`).update(sessionUpdate).catch(() => {});
  }

  async function pruneOldSessions() {
    const db = getDb();
    if (!db) return;
    const days = Number(document.getElementById('lc-admin-prune-days')?.value || 30);
    const cutoff = Date.now() - days * 86400000;
    const oldList = sessions.filter(s => Number(s.updatedAt || s.createdAt || 0) < cutoff);
    if (!oldList.length) {
      alert(`Tiada chat yang lebih lama daripada ${days} hari.`);
      return;
    }
    if (!confirm(`Padam ${oldList.length} sesi chat yang lebih lama daripada ${days} hari? Senarai IP diban tidak akan disentuh.`)) return;
    const updates = {};
    oldList.forEach(s => {
      updates[`store/live_chat/sessions/${s.id}`] = null;
      updates[`store/live_chat/messages/${s.id}`] = null;
      if (s.id === activeSid) { activeSid = ''; activeMsgList = []; }
    });
    await db.ref().update(updates);
    renderActiveHeader();
    renderMessages();
    alert(`Berjaya padam ${oldList.length} sesi chat lama.`);
  }

  async function deleteAllSessions() {
    const db = getDb();
    if (!db) return;
    if (!sessions.length) {
      alert('Tiada sesi chat untuk dipadam.');
      return;
    }
    const typed = prompt(`Taip PADAM untuk padam SEMUA (${sessions.length}) sesi chat pelanggan. Senarai IP diban akan dikekalkan.`);
    if (String(typed || '').trim().toUpperCase() !== 'PADAM') return;
    await db.ref().update({
      'store/live_chat/sessions': null,
      'store/live_chat/messages': null
    });
    activeSid = '';
    activeMsgList = [];
    renderActiveHeader();
    renderMessages();
    alert('Semua chat pelanggan telah dipadam.');
  }

  function startInbox() {
    if (started) return;
    const db = getDb();
    if (!db) return;
    started = true;
    updateNotifBtn();

    const visBtn = document.getElementById('lc-admin-visibility-btn');
    let liveChatEnabled = true;
    function updateVisBtn() {
      if (!visBtn) return;
      if (liveChatEnabled) {
        visBtn.classList.remove('is-danger');
        visBtn.innerHTML = '<i class="fa-solid fa-eye"></i> <span>Chat Admin: ON</span>';
        visBtn.title = 'Klik untuk sorok tab Chat Admin (FAQ Pantas kekal dibuka)';
      } else {
        visBtn.classList.add('is-danger');
        visBtn.innerHTML = '<i class="fa-solid fa-eye-slash"></i> <span>Chat Admin: DISOROK</span>';
        visBtn.title = 'Klik untuk paparkan semula tab Chat Admin';
      }
    }
    if (visBtn) {
      updateVisBtn();
      db.ref('store/config/liveChatEnabled').on('value', snap => {
        const val = snap.val();
        liveChatEnabled = (val === null || val === undefined) ? true : val !== false;
        updateVisBtn();
      }, () => {});
      visBtn.addEventListener('click', () => {
        const nextVal = !liveChatEnabled;
        db.ref('store/config/liveChatEnabled').set(nextVal)
          .then(() => {
            if (typeof showToast === 'function') {
              showToast(nextVal
                ? 'Tab Chat Admin kini DIPAPARKAN semula kepada pelanggan.'
                : 'Tab Chat Admin kini DISOROK (FAQ Pantas kekal aktif untuk pelanggan).');
            }
          })
          .catch(() => {
            if (typeof showToast === 'function') showToast('Gagal kemas kini status Chat Admin.', true);
          });
      });
    }

    const adminCountSelect = document.getElementById('lc-admin-online-count');
    if (adminCountSelect) {
      db.ref('store/config/liveChatAdminCount').on('value', snap => {
        const count = Math.max(0, Math.min(99, Number(snap.val()) || 0));
        if (String(count) !== adminCountSelect.value) {
          const hasOpt = Array.from(adminCountSelect.options).some(opt => opt.value === String(count));
          adminCountSelect.value = hasOpt ? String(count) : '0';
        }
      }, () => {});
      adminCountSelect.addEventListener('change', () => {
        const nextCount = Math.max(0, Math.min(99, Number(adminCountSelect.value) || 0));
        db.ref('store/config/liveChatAdminCount').set(nextCount)
          .then(() => {
            if (typeof showToast === 'function') {
              showToast(nextCount > 0 ? `Bilangan admin aktif dikemas kini: ${nextCount}` : 'Status admin dikemas kini: 0 admin (Tiada layanan).');
            }
          })
          .catch(() => {
            if (typeof showToast === 'function') showToast('Gagal simpan bilangan admin aktif.', true);
          });
      });
    }

    const rosterGrid = document.getElementById('lc-admin-roster-grid');
    const rosterSaveBtn = document.getElementById('lc-admin-roster-save');
    const replyAsSelect = document.getElementById('lc-admin-reply-as');
    const replyAsAvatar = document.getElementById('lc-admin-reply-as-avatar');
    function normalizeRoster(raw) {
      const list = Array.isArray(raw) ? raw : [];
      return DEFAULT_ROSTER.map((def, i) => {
        const item = list[i] || {};
        const name = String(item.name || def.name).trim().slice(0, 28) || def.name;
        const role = String(item.role || def.role).trim().slice(0, 32) || def.role;
        const avatar = String(item.avatar || '').trim();
        return { name, role, avatar };
      });
    }
    function renderReplyAsSelector() {
      if (!replyAsSelect) return;
      replyAsSelect.innerHTML = adminRoster.map((a, i) =>
        `<option value="${i}">${esc(a.name)}${a.role ? ` — ${esc(a.role)}` : ''}</option>`
      ).join('');
      const idx = (selectedReplyAdminIdx >= 0 && selectedReplyAdminIdx < adminRoster.length) ? selectedReplyAdminIdx : 0;
      replyAsSelect.value = String(idx);
      const cur = getActiveReplyAdmin();
      if (replyAsAvatar) {
        replyAsAvatar.innerHTML = cur.avatar
          ? `<img src="${esc(cur.avatar)}" alt="${esc(cur.name)}" onerror="this.style.display='none'">`
          : `<span>${esc(getInitial(cur.name))}</span>`;
      }
    }
    if (replyAsSelect) {
      renderReplyAsSelector();
      replyAsSelect.addEventListener('change', () => {
        const nextIdx = Number(replyAsSelect.value);
        selectedReplyAdminIdx = Number.isInteger(nextIdx) && nextIdx >= 0 && nextIdx <= 2 ? nextIdx : 0;
        try { localStorage.setItem(REPLY_ADMIN_KEY, String(selectedReplyAdminIdx)); } catch {}
        renderReplyAsSelector();
      });
    }
    function renderRosterEditor() {
      if (!rosterGrid) return;
      rosterGrid.innerHTML = adminRoster.map((a, i) => {
        const preview = /^https?:\/\//i.test(a.avatar) ? a.avatar : '';
        const imgHtml = preview
          ? `<img src="${esc(preview)}" alt="${esc(a.name)}" onerror="this.style.display='none'">`
          : `<span>${i + 1}</span>`;
        return `<div class="h4lca-roster-card" data-idx="${i}">
          <div class="h4lca-roster-avatar">${imgHtml}</div>
          <div class="h4lca-roster-fields">
            <input type="text" class="h4lca-roster-name" data-idx="${i}" value="${esc(a.name)}" maxlength="28" placeholder="Admin ${i + 1}">
            <input type="text" class="h4lca-roster-role" data-idx="${i}" value="${esc(a.role || DEFAULT_ROSTER[i].role)}" maxlength="32" placeholder="Admin ${i + 1} • Rasmi">
            <input type="url" class="h4lca-roster-url" data-idx="${i}" value="${esc(a.avatar)}" placeholder="Tampal link gambar terus">
          </div>
        </div>`;
      }).join('');
      rosterGrid.querySelectorAll('.h4lca-roster-url').forEach(inp => {
        inp.addEventListener('input', () => {
          const i = Number(inp.dataset.idx);
          const url = inp.value.trim();
          const card = rosterGrid.querySelector(`.h4lca-roster-card[data-idx="${i}"] .h4lca-roster-avatar`);
          if (!card) return;
          card.innerHTML = /^https?:\/\//i.test(url)
            ? `<img src="${esc(url)}" alt="Admin ${i + 1}" onerror="this.style.display='none'">`
            : `<span>${i + 1}</span>`;
        });
      });
    }
    if (rosterGrid) {
      renderRosterEditor();
      db.ref('store/config/liveChatAdmins').on('value', snap => {
        adminRoster = normalizeRoster(snap.val());
        renderRosterEditor();
        renderReplyAsSelector();
      }, () => {});
      rosterSaveBtn?.addEventListener('click', () => {
        const next = [0, 1, 2].map(i => {
          const name = String(rosterGrid.querySelector(`.h4lca-roster-name[data-idx="${i}"]`)?.value || `Admin ${i + 1}`).trim().slice(0, 28) || `Admin ${i + 1}`;
          const role = String(rosterGrid.querySelector(`.h4lca-roster-role[data-idx="${i}"]`)?.value || DEFAULT_ROSTER[i].role).trim().slice(0, 32) || DEFAULT_ROSTER[i].role;
          const avatar = String(rosterGrid.querySelector(`.h4lca-roster-url[data-idx="${i}"]`)?.value || '').trim();
          return { name, role, avatar: /^https?:\/\//i.test(avatar) ? avatar : '' };
        });
        db.ref('store/config/liveChatAdmins').set(next)
          .then(() => {
            if (typeof showToast === 'function') showToast('Profil identiti & gambar admin Live Chat disimpan.');
          })
          .catch(() => {
            if (typeof showToast === 'function') showToast('Gagal simpan profil admin.', true);
          });
      });
    }

    document.getElementById('lc-admin-notif-btn')?.addEventListener('click', async () => {
      playChime();
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch {}
      }
      updateNotifBtn();
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        window.dispatchEvent(new CustomEvent('h4sx:notification-permission'));
      }
    });

    const quick = document.getElementById('lc-admin-quick');
    if (quick) {
      quick.innerHTML = QUICK_REPLIES.map(q => `<button type="button" class="h4lca-qr-btn" data-qr="${esc(q)}">${esc(q.slice(0, 34))}${q.length > 34 ? '…' : ''}</button>`).join('');
      quick.addEventListener('click', e => {
        const b = e.target.closest('[data-qr]');
        if (b) sendAdminReply(b.dataset.qr);
      });
    }

    document.getElementById('lc-admin-filters')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      activeFilter = btn.dataset.filter || 'all';
      document.querySelectorAll('#lc-admin-filters .h4lca-filter').forEach(el => el.classList.toggle('active', el === btn));
      renderSessionList();
    });

    document.getElementById('lc-admin-search')?.addEventListener('input', e => {
      searchQuery = e.target.value || '';
      renderSessionList();
    });

    document.getElementById('lc-admin-sessions')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-sid]');
      if (btn) openSession(btn.dataset.sid);
    });

    const input = document.getElementById('lc-admin-input');
    input?.addEventListener('input', () => {
      setAdminTyping(Boolean(input.value.trim()));
    });
    input?.addEventListener('blur', () => setAdminTyping(false));
    input?.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        input.closest('form')?.requestSubmit();
      }
    });

    const imageInput = document.getElementById('lc-admin-image-input');
    document.getElementById('lc-admin-attach-btn')?.addEventListener('click', () => imageInput?.click());
    imageInput?.addEventListener('change', async () => {
      const file = imageInput.files?.[0];
      imageInput.value = '';
      if (!file) return;
      const preview = document.getElementById('lc-admin-attachment-preview');
      try {
        if (!window.H4SXLiveChatMedia) throw new Error('Fungsi gambar belum siap. Muat semula halaman.');
        if (preview) { preview.hidden = false; preview.textContent = 'Sedang kecilkan gambar…'; }
        selectedImageData = await window.H4SXLiveChatMedia.compressImage(file);
        if (preview) preview.innerHTML = `<img src="${selectedImageData}" alt="Pratonton lampiran"><span>Gambar sedia dihantar</span><button type="button" id="lc-admin-remove-image" aria-label="Buang gambar">×</button>`;
        document.getElementById('lc-admin-remove-image')?.addEventListener('click', clearSelectedImage);
      } catch (error) {
        clearSelectedImage();
        if (preview) { preview.hidden = false; preview.textContent = error.message || 'Gambar gagal diproses.'; }
      }
    });

    document.getElementById('lc-admin-form')?.addEventListener('submit', e => {
      e.preventDefault();
      if (!input || (!input.value.trim() && !selectedImageData)) return;
      sendAdminReply(input.value, selectedImageData);
      input.value = '';
      clearSelectedImage();
    });

    document.getElementById('lc-admin-prune-old')?.addEventListener('click', pruneOldSessions);
    document.getElementById('lc-admin-delete-all')?.addEventListener('click', deleteAllSessions);

    // Keep typing & online/offline indicators expiring cleanly even if no DB write occurs
    if (!typingRefreshTimer) {
      let tick = 0;
      typingRefreshTimer = setInterval(() => {
        tick++;
        const hasTyping = sessions.some(s => s.buyerTypingAt);
        const shouldRefreshPresence = tick % 6 === 0 && sessions.some(s => s.buyerLastSeenAt);
        if (hasTyping || shouldRefreshPresence) {
          renderSessionList();
          if (activeSid) {
            renderActiveHeader();
            if (hasTyping) renderMessages();
          }
        }
      }, 2500);
    }

    db.ref('store/live_chat/banned_ips').on('value', snap => {
      bannedIps = snap.val() || {};
      renderSessionList();
      if (activeSid) renderActiveHeader();
    });

    db.ref('store/live_chat/sessions').on('value', snap => {
      const raw = snap.val() || {};
      const next = Object.entries(raw)
        .map(([id, v]) => ({ id, ...(v || {}) }))
        .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));

      if (initialSessionsLoaded) {
        next.forEach(s => {
          const prev = prevUnreadBySid.get(s.id) || 0;
          const cur = Number(s.unreadForAdmin) || 0;
          if (cur > prev && s.lastSender === 'buyer') {
            notifyAdminNewMessage(s);
          }
        });
      }
      prevUnreadBySid = new Map(next.map(s => [s.id, Number(s.unreadForAdmin) || 0]));
      initialSessionsLoaded = true;
      sessions = next;
      updateBadge();
      renderSessionList();
      if (activeSid) { renderActiveHeader(); renderMessages(); }
    });
  }

  function waitForAuth() {
    if (typeof firebase === 'undefined' || !firebase.auth) {
      setTimeout(waitForAuth, 800);
      return;
    }
    firebase.auth().onAuthStateChanged(user => {
      if (user && user.uid === 'LWRN6IDv4OV1PZd7Vldgp6F9pdH3') startInbox();
    });
  }

  async function openOrderChat({ orderId, customerName, itemName, liveChatSid } = {}) {
    const db = getDb();
    if (!db || !orderId) return;
    startInbox();
    document.querySelector('[data-tab="livechat"]')?.click();
    const safeOrder = String(orderId).trim();
    const safeName = String(customerName || 'Pelanggan').trim();
    const safeItem = String(itemName || '').trim();
    const ctxTitle = safeItem ? `${safeOrder} • ${safeItem}`.slice(0, 120) : safeOrder;
    let sid = /^lc_[a-zA-Z0-9_-]{6,64}$/.test(String(liveChatSid || '')) ? String(liveChatSid) : '';
    if (!sid) {
      const existing = sessions.find(s => sessionContextText(s.context).includes(safeOrder));
      sid = existing ? existing.id : ('lc_order_' + safeOrder.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48));
    }
    const existingSession = sessions.find(s => s.id === sid);
    const now = Date.now();
    if (!existingSession) {
      const newSession = {
        id: sid,
        buyerName: safeName,
        status: 'open',
        context: ctxTitle,
        lastMessage: '',
        createdAt: now,
        updatedAt: now,
        unreadForAdmin: 0,
        adminRequestedOpenAt: now
      };
      try {
        await db.ref(`store/live_chat/sessions/${sid}`).update(newSession);
      } catch (e) {}
      if (!sessions.some(s => s.id === sid)) {
        sessions = [newSession, ...sessions];
      }
    } else {
      db.ref(`store/live_chat/sessions/${sid}`).update({
        id: sid,
        buyerName: sessionDisplayName(existingSession) || safeName,
        status: existingSession.status === 'closed' ? 'closed' : 'open',
        context: sessionContextText(existingSession.context) || ctxTitle,
        createdAt: Number(existingSession.createdAt) || now,
        updatedAt: now,
        adminRequestedOpenAt: now
      }).catch(() => {});
    }
    openSession(sid);
    const input = document.getElementById('lc-admin-input');
    if (input) {
      if (!input.value.trim()) {
        input.value = `Hai ${safeName}! Admin H4SX sini pasal pesanan ${safeOrder}${safeItem ? ' (' + safeItem + ')' : ''}. Boleh balas sini untuk proses claim item ya 😊`;
      }
      setTimeout(() => { input.focus(); input.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 120);
    }
  }

  window.H4SXLiveChatAdmin = { openOrderChat };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', waitForAuth);
  else waitForAuth();
})();
