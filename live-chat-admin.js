/* H4SX Catalog Control — Admin Live Chat Inbox (Firebase RTDB) */
(() => {
  const QUICK_REPLIES = [
    'Salam! Ya ready stok 🔥 Proses biasa 1–25 minit.',
    'Sila hantar Order ID anda untuk admin semak ya.',
    'Boleh terus buat pesanan melalui website & upload resit DuitNow/TNG.',
    'Terima kasih boss! Pesanan anda sedang diproses sekarang.'
  ];

  let activeSid = '';
  let sessions = [];
  let bannedIps = {};
  let activeMsgRef = null;
  let started = false;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function fmtTime(ts) {
    try { return new Date(ts || Date.now()).toLocaleString('ms-MY', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }); }
    catch { return ''; }
  }
  function getDb() {
    return (typeof firebase !== 'undefined' && firebase.apps?.length) ? firebase.database() : null;
  }

  function updateBadge() {
    const badge = document.getElementById('livechat-unread-count');
    if (!badge) return;
    const total = sessions.reduce((sum, s) => sum + (Number(s.unreadForAdmin) || 0), 0);
    badge.textContent = String(total);
    badge.hidden = total <= 0;
  }

  function renderSessionList() {
    const box = document.getElementById('lc-admin-sessions');
    if (!box) return;
    if (!sessions.length) {
      box.innerHTML = '<div style="padding:18px;text-align:center;color:#64748b;font-size:13px;">Belum ada mesej Live Chat masuk.</div>';
      return;
    }
    box.innerHTML = sessions.map(s => {
      const unread = Number(s.unreadForAdmin) || 0;
      const isAct = s.id === activeSid;
      const isIpBanned = Boolean(s.ipHash && bannedIps[s.ipHash]);
      const badges = [];
      if (unread) badges.push(`<b style="background:#ef4444;color:#fff;padding:1px 7px;border-radius:999px;font-size:10px;">${unread}</b>`);
      if (isIpBanned) badges.push('<span style="background:#fee2e2;color:#b91c1c;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:800;">IP Diban</span>');
      else if (s.spamFlag) badges.push('<span style="background:#fef3c7;color:#b45309;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:800;">SPAM</span>');
      const statusPill = s.blocked
        ? '<span style="color:#dc2626;font-weight:800;">Disekat</span>'
        : (s.status === 'closed' ? '<span style="color:#64748b;">Tutup</span>' : '<span style="color:#059669;font-weight:800;">Aktif</span>');
      return `<button type="button" class="lc-admin-session${isAct ? ' active' : ''}" data-sid="${esc(s.id)}" style="width:100%;text-align:left;padding:11px 12px;border:1px solid ${isAct ? '#0ea5e9' : '#e2ecf5'};border-radius:12px;background:${isAct ? '#f0f9ff' : '#ffffff'};cursor:pointer;display:grid;gap:4px;margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-size:13px;color:#0a1f36;">${esc(s.buyerName || 'Pelawat')}</strong>
          <span style="font-size:11px;display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end;">${badges.join('')}${statusPill}</span>
        </div>
        ${s.context ? `<small style="color:#0284c7;font-weight:700;font-size:11px;">📌 ${esc(s.context)}</small>` : ''}
        <div style="font-size:12px;color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.lastMessage || '')}</div>
        <small style="color:#94a3b8;font-size:10px;">${esc(fmtTime(s.updatedAt))}</small>
      </button>`;
    }).join('');
  }

  function renderActiveHeader() {
    const db = getDb();
    const head = document.getElementById('lc-admin-head');
    if (!head || !activeSid) return;
    const s = sessions.find(x => x.id === activeSid) || { id: activeSid };
    const isIpBanned = Boolean(s.ipHash && bannedIps[s.ipHash]);
    head.innerHTML = `<div><strong style="font-size:14px;color:#0a1f36;">${esc(s.buyerName || 'Pelawat')}</strong>${s.context ? `<small style="display:block;color:#0284c7;font-weight:700;">📌 ${esc(s.context)}</small>` : ''}${s.ipHash ? `<small style="display:block;color:#64748b;font-size:10px;">ID Rangkaian: <code>${esc(s.ipHash.slice(0, 12))}</code>${isIpBanned ? ' • <b style="color:#dc2626;">IP Diban</b>' : ''}</small>` : ''}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="ghost" id="lc-admin-toggle-close">${s.status === 'closed' ? 'Buka Semula' : 'Tutup Sesi'}</button>
        <button type="button" class="ghost" id="lc-admin-toggle-block" style="color:${s.blocked ? '#059669' : '#dc2626'};">${s.blocked ? 'Nyahsekat' : 'Sekat'}</button>
        ${s.ipHash ? `<button type="button" class="ghost" id="lc-admin-toggle-ip-ban" style="color:${isIpBanned ? '#059669' : '#b91c1c'};border-color:${isIpBanned ? '#bbf7d0' : '#fecaca'};"><i class="fa-solid fa-ban"></i> ${isIpBanned ? 'Nyahban IP' : 'Ban IP'}</button>` : ''}
        <button type="button" class="ghost" id="lc-admin-delete" style="color:#dc2626;" title="Padam sesi ini"><i class="fa-solid fa-trash"></i></button>
      </div>`;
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
        if (!confirm('Ban IP pelanggan ini? Dia takkan boleh guna Live Chat lagi dan akan diarahkan ke WhatsApp.')) return;
        db.ref(`store/live_chat/banned_ips/${s.ipHash}`).set({ bannedAt: Date.now(), reason: 'spam', sid: activeSid });
        db.ref(`store/live_chat/sessions/${activeSid}`).update({ blocked: true, status: 'closed', spamFlag: true });
      }
    });
    document.getElementById('lc-admin-delete')?.addEventListener('click', () => {
      if (!db || !confirm('Padam sesi chat ini?')) return;
      db.ref(`store/live_chat/sessions/${activeSid}`).remove();
      db.ref(`store/live_chat/messages/${activeSid}`).remove();
      activeSid = '';
      const box = document.getElementById('lc-admin-messages');
      if (box) box.innerHTML = '<div style="padding:20px;color:#64748b;text-align:center;">Pilih sesi chat di sebelah kiri.</div>';
      head.innerHTML = '';
    });
  }

  function openSession(sid) {
    const db = getDb();
    if (!db || !sid) return;
    activeSid = sid;
    renderSessionList();
    renderActiveHeader();
    const s = sessions.find(x => x.id === sid);
    if (s?.unreadForAdmin) {
      db.ref(`store/live_chat/sessions/${sid}`).update({ unreadForAdmin: 0 }).catch(() => {});
    }
    if (activeMsgRef) activeMsgRef.off();
    activeMsgRef = db.ref(`store/live_chat/messages/${sid}`);
    activeMsgRef.limitToLast(100).on('value', snap => {
      const box = document.getElementById('lc-admin-messages');
      if (!box) return;
      const raw = snap.val() || {};
      const list = Object.values(raw).filter(m => m && m.text).sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
      box.innerHTML = list.length ? list.map(m => {
        const isAdm = m.sender === 'admin';
        return `<div style="align-self:${isAdm ? 'flex-end' : 'flex-start'};max-width:78%;background:${isAdm ? '#0ea5e9' : '#f1f5f9'};color:${isAdm ? '#fff' : '#0a1f36'};padding:9px 12px;border-radius:14px;font-size:13px;line-height:1.45;">
          <div style="white-space:pre-wrap;word-break:break-word;">${esc(m.text)}</div>
          <small style="display:block;margin-top:3px;font-size:10px;opacity:0.78;">${isAdm ? 'Admin' : 'Buyer'} • ${esc(fmtTime(m.createdAt))}</small>
        </div>`;
      }).join('') : '<div style="padding:18px;color:#64748b;text-align:center;">Tiada mesej lagi.</div>';
      box.scrollTop = box.scrollHeight;
    });
  }

  function sendAdminReply(text) {
    const db = getDb();
    const clean = String(text || '').trim().slice(0, 500);
    if (!db || !activeSid || !clean) return;
    const now = Date.now();
    const s = sessions.find(x => x.id === activeSid);
    db.ref(`store/live_chat/messages/${activeSid}`).push({ sender: 'admin', text: clean, createdAt: now });
    db.ref(`store/live_chat/sessions/${activeSid}`).update({
      lastMessage: clean,
      lastSender: 'admin',
      updatedAt: now,
      unreadForAdmin: 0,
      unreadForBuyer: (Number(s?.unreadForBuyer) || 0) + 1
    });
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
      if (s.id === activeSid) activeSid = '';
    });
    await db.ref().update(updates);
    if (!activeSid) {
      const box = document.getElementById('lc-admin-messages');
      if (box) box.innerHTML = '<div style="padding:20px;color:#64748b;text-align:center;">Pilih sesi chat di sebelah kiri.</div>';
      const head = document.getElementById('lc-admin-head');
      if (head) head.innerHTML = '';
    }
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
    const box = document.getElementById('lc-admin-messages');
    if (box) box.innerHTML = '<div style="padding:20px;color:#64748b;text-align:center;">Semua chat telah dipadam.</div>';
    const head = document.getElementById('lc-admin-head');
    if (head) head.innerHTML = '';
    alert('Semua chat pelanggan telah dipadam.');
  }

  function startInbox() {
    if (started) return;
    const db = getDb();
    if (!db) return;
    started = true;
    const quick = document.getElementById('lc-admin-quick');
    if (quick) {
      quick.innerHTML = QUICK_REPLIES.map(q => `<button type="button" class="ghost" style="font-size:11px;padding:5px 9px;" data-qr="${esc(q)}">${esc(q.slice(0, 32))}${q.length > 32 ? '…' : ''}</button>`).join('');
      quick.addEventListener('click', e => {
        const b = e.target.closest('[data-qr]');
        if (b) sendAdminReply(b.dataset.qr);
      });
    }
    document.getElementById('lc-admin-sessions')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-sid]');
      if (btn) openSession(btn.dataset.sid);
    });
    document.getElementById('lc-admin-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const input = document.getElementById('lc-admin-input');
      if (!input || !input.value.trim()) return;
      sendAdminReply(input.value);
      input.value = '';
    });
    document.getElementById('lc-admin-prune-old')?.addEventListener('click', pruneOldSessions);
    document.getElementById('lc-admin-delete-all')?.addEventListener('click', deleteAllSessions);

    db.ref('store/live_chat/banned_ips').on('value', snap => {
      bannedIps = snap.val() || {};
      renderSessionList();
      if (activeSid) renderActiveHeader();
    });
    db.ref('store/live_chat/sessions').on('value', snap => {
      const raw = snap.val() || {};
      sessions = Object.entries(raw)
        .map(([id, v]) => ({ id, ...(v || {}) }))
        .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
      updateBadge();
      renderSessionList();
      if (activeSid) renderActiveHeader();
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

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', waitForAuth);
  else waitForAuth();
})();