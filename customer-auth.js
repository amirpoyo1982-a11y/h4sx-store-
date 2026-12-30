(() => {
  'use strict';

  const ADMIN_UID = 'LWRN6IDv4OV1PZd7Vldgp6F9pdH3';
  const ACCESS_PREFIX = 'h4sx_customer_order_access_';
  const LOCAL_CACHE_KEY = 'h4sx_customer_orders_cache_v1';
  const LOCAL_PROFILE_KEY = 'h4sx_customer_account_profile_v1';
  const ORDER_PROFILE_KEY = 'h4sx_customer_order_profile';

  let currentCustomer = null;
  let boundAuth = false;
  let cachedOrders = [];
  let matchedHistoryOrders = [];
  let matchedHistorySeq = 0;
  let cachedProfile = { fullName: '', phone: '', username: '', birthday: '' };
  let liveOrderMap = {};
  let customerOrdersRef = null;
  let customerProfileRef = null;
  let vouchersRef = null;
  let cachedVouchers = [];
  let statusListeners = {};
  let activeModalTab = 'track'; // 'track' | 'account'

  function getAuth() {
    try {
      if (typeof orderAuth !== 'undefined' && orderAuth) return orderAuth;
      if (typeof firebase !== 'undefined' && firebase.auth) return firebase.auth();
    } catch {}
    return null;
  }

  function getRtdb() {
    try {
      if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length && firebase.database) {
        return firebase.database();
      }
    } catch {}
    return null;
  }

  function notify(msg, isError) {
    if (typeof toast === 'function') toast(msg, Boolean(isError));
    else console.log('[CustomerAuth]', msg);
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function isInAppWebView() {
    const ua = String(navigator.userAgent || '');
    return /(FBAN|FBAV|Instagram|Line\/|MicroMessenger|TikTok|BytedanceWebview|musical_ly|Snapchat|Twitter|wv\))/i.test(ua);
  }

  function isCustomerUser(user) {
    return Boolean(user && !user.isAnonymous && user.uid && user.uid !== ADMIN_UID);
  }

  function isAdminUser(user) {
    return Boolean(user && !user.isAnonymous && user.uid === ADMIN_UID);
  }

  function normalizePhone(raw) {
    const digits = String(raw || '').replace(/\D+/g, '');
    if (!digits) return '';
    if (digits.startsWith('60')) return digits.slice(0, 13);
    if (digits.startsWith('0')) return ('60' + digits.slice(1)).slice(0, 13);
    return digits.slice(0, 13);
  }

  function readLocalOrders(uid) {
    if (!uid) return [];
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_CACHE_KEY) || '{}');
      return Array.isArray(raw?.[uid]) ? raw[uid] : [];
    } catch { return []; }
  }

  function getCombinedOrders() {
    const map = {};
    matchedHistoryOrders.forEach(o => { if (o && o.id) map[o.id] = o; });
    cachedOrders.forEach(o => { if (o && o.id) map[o.id] = { ...(map[o.id] || {}), ...o }; });
    return Object.values(map).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  }

  function parseHistoryAmount(val) {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    const cleaned = String(val || '').replace(/[^\d.,]/g, '').replace(/,/g, '');
    const n = parseFloat(cleaned);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function parseHistoryTimestamp(val) {
    if (!val) return 0;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val.toDate === 'function') {
      const d = val.toDate();
      return d && !Number.isNaN(d.getTime()) ? d.getTime() : 0;
    }
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
  }

  async function syncMatchedHistory() {
    const user = currentCustomer;
    if (!user || typeof db === 'undefined' || !db) return;
    if (typeof phoneLookupId !== 'function' && typeof usernameLookupId !== 'function') return;

    const seq = ++matchedHistorySeq;
    const phone = cachedProfile.phone || '';
    const nameCandidates = Array.from(new Set([
      cachedProfile.username || '',
      cachedProfile.fullName || '',
      user.displayName || ''
    ].map(s => String(s || '').trim()).filter(Boolean)));

    try {
      const lookupIds = new Set();
      if (phone && typeof phoneLookupId === 'function') {
        const pid = await phoneLookupId(phone);
        if (pid) lookupIds.add(pid);
      }
      if (typeof usernameLookupId === 'function') {
        for (const cand of nameCandidates) {
          const uid = await usernameLookupId(cand);
          if (uid) lookupIds.add(uid);
        }
      }
      if (!lookupIds.size || seq !== matchedHistorySeq) {
        if (seq === matchedHistorySeq) {
          matchedHistoryOrders = [];
          renderModalTabs();
          renderAccountPanel();
        }
        return;
      }

      const codeSet = new Set();
      const lookupSnaps = await Promise.all(
        [...lookupIds].map(id => db.collection('order_lookups').doc(id).get().catch(() => null))
      );
      lookupSnaps.forEach(snap => {
        if (snap && snap.exists && Array.isArray(snap.data()?.orderCodes)) {
          snap.data().orderCodes.forEach(c => {
            const code = String(c || '').trim().toUpperCase();
            if (code) codeSet.add(code);
          });
        }
      });

      if (!codeSet.size || seq !== matchedHistorySeq) {
        if (seq === matchedHistorySeq) {
          matchedHistoryOrders = [];
          renderModalTabs();
          renderAccountPanel();
        }
        return;
      }

      const orderSnaps = await Promise.all(
        [...codeSet].slice(0, 30).map(code => db.collection('orders').doc(code).get().catch(() => null))
      );
      if (seq !== matchedHistorySeq) return;

      matchedHistoryOrders = orderSnaps
        .filter(snap => snap && snap.exists)
        .map(snap => {
          const d = snap.data() || {};
          return {
            id: String(snap.id || d.code || '').trim().toUpperCase(),
            itemName: String(d.item || d.product || d.title || 'Pesanan H4SX').slice(0, 120),
            total: parseHistoryAmount(d.total ?? d.price ?? d.amount ?? 0),
            status: String(d.status || 'Dalam proses').slice(0, 60),
            createdAt: parseHistoryTimestamp(d.purchasedAt || d.createdAt || d.updatedAt),
            phone: String(d.phoneMasked || d.phone || d.whatsapp || '').trim(),
            image: String(d.image || d.img || '').trim(),
            source: 'manual'
          };
        })
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

      renderNavButton();
      renderModalTabs();
      renderAccountPanel();
    } catch {
      // Ignore silent lookup errors
    }
  }

  function writeLocalOrders(uid, list) {
    if (!uid) return;
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_CACHE_KEY) || '{}');
      const safe = raw && typeof raw === 'object' ? raw : {};
      safe[uid] = list.slice(0, 30);
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(safe));
    } catch {}
  }

  function readLocalProfile(uid) {
    if (!uid) return { fullName: '', phone: '', username: '', birthday: '' };
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_PROFILE_KEY) || '{}');
      const p = raw?.[uid];
      if (p && typeof p === 'object') {
        return {
          fullName: String(p.fullName || '').trim(),
          phone: String(p.phone || '').trim(),
          username: String(p.username || '').trim(),
          birthday: String(p.birthday || '').trim()
        };
      }
    } catch {}
    return { fullName: '', phone: '', username: '', birthday: '' };
  }

  function writeLocalProfile(uid, profile) {
    if (!uid) return;
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_PROFILE_KEY) || '{}');
      const safe = raw && typeof raw === 'object' ? raw : {};
      safe[uid] = {
        fullName: String(profile.fullName || '').trim().slice(0, 80),
        phone: String(profile.phone || '').trim().slice(0, 20),
        username: String(profile.username || '').trim().slice(0, 60),
        birthday: String(profile.birthday || '').trim().slice(0, 20)
      };
      localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(safe));
      // Mirror into Buy Now checkout storage so forms pre-fill instantly
      if (safe[uid].fullName || safe[uid].phone) {
        localStorage.setItem(ORDER_PROFILE_KEY, JSON.stringify({
          name: safe[uid].fullName,
          phone: safe[uid].phone
        }));
      }
      if (safe[uid].phone) {
        localStorage.setItem('h4sx_last_phone', safe[uid].phone);
      }
    } catch {}
  }

  function getProfile() {
    if (!currentCustomer) return null;
    return {
      fullName: cachedProfile.fullName || currentCustomer.displayName || '',
      phone: cachedProfile.phone || '',
      username: cachedProfile.username || '',
      birthday: cachedProfile.birthday || '',
      email: currentCustomer.email || '',
      photoURL: currentCustomer.photoURL || ''
    };
  }

  function showWebViewNotice() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(location.href).catch(() => {});
    }
    notify('Google Login tak disokong dalam browser TikTok/WhatsApp/IG. Link dah disalin — buka dalam Chrome atau Safari ya.', true);
  }

  async function signIn() {
    const auth = getAuth();
    if (!auth || typeof firebase === 'undefined' || !firebase.auth?.GoogleAuthProvider) {
      notify('Sambungan log masuk Google belum sedia. Cuba refresh sekejap.', true);
      return null;
    }
    if (isAdminUser(auth.currentUser)) {
      notify('Kau tengah log masuk sebagai Admin. Log keluar admin dulu kalau nak uji akaun pelanggan.', true);
      return null;
    }
    if (isInAppWebView()) {
      showWebViewNotice();
      return null;
    }
    try {
      if (firebase.auth.Auth?.Persistence?.LOCAL && typeof auth.setPersistence === 'function') {
        await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
      }
    } catch {}
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      let cred = null;
      if (auth.currentUser && auth.currentUser.isAnonymous && typeof auth.currentUser.linkWithPopup === 'function') {
        try {
          cred = await auth.currentUser.linkWithPopup(provider);
        } catch (linkErr) {
          if (linkErr?.code === 'auth/credential-already-in-use' && linkErr?.credential) {
            cred = await auth.signInWithCredential(linkErr.credential);
          } else if (linkErr?.code === 'auth/popup-blocked') {
            await auth.signInWithRedirect(provider);
            return null;
          } else if (linkErr?.code === 'auth/email-already-in-use' || linkErr?.code === 'auth/account-exists-with-different-credential') {
            cred = await auth.signInWithPopup(provider);
          } else {
            throw linkErr;
          }
        }
      } else {
        try {
          cred = await auth.signInWithPopup(provider);
        } catch (popErr) {
          if (popErr?.code === 'auth/popup-blocked') {
            await auth.signInWithRedirect(provider);
            return null;
          }
          throw popErr;
        }
      }
      const user = cred?.user || auth.currentUser;
      if (isCustomerUser(user)) {
        saveBaseProfile(user);
        setModalTab('account');
        notify('Berjaya log masuk sebagai ' + (user.displayName || user.email || 'Pelanggan') + '!');
      }
      return user;
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null;
      if (code === 'auth/disallowed-useragent') { showWebViewNotice(); return null; }
      if (code === 'auth/unauthorized-domain') {
        notify('Domain belum didaftarkan dalam Firebase Authorized Domains.', true);
        return null;
      }
      console.warn('Google sign-in error:', code, err?.message || err);
      notify('Tak dapat log masuk Google sekarang. Sila cuba lagi.', true);
      return null;
    }
  }

  async function signOut() {
    const auth = getAuth();
    if (!auth) return;
    if (isAdminUser(auth.currentUser)) {
      notify('Sesi Admin tidak akan dilog keluar dari butang pelanggan.', true);
      return;
    }
    try {
      stopCustomerListeners();
      await auth.signOut();
      try { localStorage.removeItem('h4sx_customer_logged_in'); } catch {}
      currentCustomer = null;
      cachedOrders = [];
      matchedHistoryOrders = [];
      cachedProfile = { fullName: '', phone: '', username: '', birthday: '' };
      liveOrderMap = {};
      activeModalTab = 'track';
      renderUI();
      notify('Dah log keluar akaun pelanggan.');
    } catch {
      notify('Gagal log keluar. Cuba lagi.', true);
    }
  }

  function saveBaseProfile(user) {
    if (!isCustomerUser(user)) return;
    const rtdb = getRtdb();
    if (!rtdb) return;
    const now = Date.now();
    const creationTs = Date.parse(String(user.metadata?.creationTime || ''));
    const profRef = rtdb.ref(`store/customers/${user.uid}/profile`);
    profRef.once('value').then(snap => {
      const existing = snap.val() || {};
      const joinedAt = Number(existing.joinedAt) > 0
        ? Number(existing.joinedAt)
        : (Number.isFinite(creationTs) && creationTs > 0 ? creationTs : now);
      const loginCount = Math.max(0, Math.floor(Number(existing.loginCount || 0))) + 1;
      return profRef.update({
        name: String(user.displayName || '').slice(0, 80),
        email: String(user.email || '').slice(0, 120),
        photoURL: String(user.photoURL || '').slice(0, 400),
        joinedAt,
        lastLoginAt: now,
        loginCount
      });
    }).catch(() => {});
  }

  async function hashPhoneKey(rawPhone) {
    const digits = normalizePhoneDigits(rawPhone);
    if (!digits || digits.length < 9) return '';
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('h4sx-phone-v1:' + digits));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch {}
    return 'p_' + digits;
  }

  async function saveProfileForm(event) {
    if (event) event.preventDefault();
    if (!currentCustomer) return;
    const nameEl = document.getElementById('ca-profile-name');
    const phoneEl = document.getElementById('ca-profile-phone');
    const userEl = document.getElementById('ca-profile-username');
    const bdayEl = document.getElementById('ca-profile-birthday');
    const saveBtn = document.getElementById('ca-profile-save');

    const fullName = String(nameEl?.value || '').trim().slice(0, 80);
    const phoneRaw = String(phoneEl?.value || '').trim();
    const phone = normalizePhone(phoneRaw);
    const username = String(userEl?.value || '').trim().slice(0, 60);
    const birthday = String(bdayEl?.value || '').trim().slice(0, 20);
    const prevPhone = String(cachedProfile.phone || '').trim();

    if (phoneRaw && (phone.length < 9 || phone.length > 15)) {
      notify('Nombor WhatsApp tidak sah. Contoh: 01112345678', true);
      return;
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Menyimpan...';
    }
    try {
      const rtdb = getRtdb();
      const newPhoneKey = phone ? await hashPhoneKey(phone) : '';
      const oldPhoneKey = prevPhone ? await hashPhoneKey(prevPhone) : '';

      // Enforce 1 phone number = 1 account lock before saving profile
      if (rtdb && newPhoneKey) {
        const lockRef = rtdb.ref(`store/customer_phone_locks/${newPhoneKey}`);
        const lockSnap = await lockRef.once('value');
        const lockVal = lockSnap.val();
        if (lockVal && lockVal.uid && lockVal.uid !== currentCustomer.uid) {
          if (phoneEl) phoneEl.value = prevPhone;
          notify('Nombor telefon ini sudah didaftarkan pada akaun lain. Satu nombor hanya untuk satu akaun.', true);
          return;
        }
        try {
          await lockRef.set({ uid: currentCustomer.uid, updatedAt: Date.now() });
        } catch {
          if (phoneEl) phoneEl.value = prevPhone;
          notify('Nombor telefon ini sudah digunakan oleh akaun lain. Sila guna nombor sendiri.', true);
          return;
        }
      }

      cachedProfile = { fullName, phone, username, birthday };
      writeLocalProfile(currentCustomer.uid, cachedProfile);
      if (phoneEl && phone) phoneEl.value = phone;

      if (rtdb) {
        await rtdb.ref(`store/customers/${currentCustomer.uid}/profile`).update({
          fullName,
          phone,
          username,
          birthday,
          name: String(currentCustomer.displayName || '').slice(0, 80),
          email: String(currentCustomer.email || '').slice(0, 120),
          photoURL: String(currentCustomer.photoURL || '').slice(0, 400),
          updatedAt: Date.now()
        });
        if (oldPhoneKey && oldPhoneKey !== newPhoneKey) {
          const oldRef = rtdb.ref(`store/customer_phone_locks/${oldPhoneKey}`);
          const oldSnap = await oldRef.once('value');
          if (oldSnap.val()?.uid === currentCustomer.uid) {
            await oldRef.remove().catch(() => {});
          }
        }
      }

      // Sync into open Buy Now form, matched history, and personal voucher list
      applyProfileToOrderForm();
      syncMatchedHistory();
      renderAccountPanel();
      notify('Profil disimpan! Tekan Buy Now nanti terus auto-isi nama & nombor telefon.');
    } catch {
      notify('Gagal menyimpan profil ke pelayan. Sila cuba semula.', true);
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan';
      }
    }
  }

  function applyProfileToOrderForm() {
    const p = getProfile();
    if (!p) return;
    const nameInput = document.getElementById('customer-order-name');
    const phoneInput = document.getElementById('customer-order-phone');
    const usernameInput = document.getElementById('customer-order-username');
    if (nameInput && p.fullName && !nameInput.value.trim()) nameInput.value = p.fullName;
    if (phoneInput && p.phone && !phoneInput.value.trim()) phoneInput.value = p.phone;
    if (usernameInput && p.username && !usernameInput.value.trim()) usernameInput.value = p.username;
  }

  function extractItemName(publicOrder) {
    if (!publicOrder) return 'Pesanan H4SX';
    if (Array.isArray(publicOrder.items) && publicOrder.items[0]?.name) {
      const first = String(publicOrder.items[0].name);
      const extra = publicOrder.items.length > 1 ? ` (+${publicOrder.items.length - 1})` : '';
      return first + extra;
    }
    return String(publicOrder.itemName || publicOrder.product || 'Pesanan H4SX');
  }

  function recordOrder(orderId, publicOrder = {}, deliveryToken = '') {
    const id = String(orderId || '').trim().toUpperCase();
    if (!/^H4SX-[A-Z0-9-]{6,40}$/.test(id)) return;
    const user = currentCustomer;
    if (!isCustomerUser(user)) return;

    const entry = {
      id,
      itemName: extractItemName(publicOrder).slice(0, 120),
      image: String(publicOrder.image || publicOrder.items?.[0]?.image || publicOrder.items?.[0]?.img || '').trim().slice(0, 500),
      total: Number(publicOrder.total || 0),
      status: String(publicOrder.status || 'Menunggu Bayaran').slice(0, 60),
      customerEmail: String(user.email || '').trim().toLowerCase().slice(0, 120),
      ...(publicOrder.voucherCode ? {
        voucherCode: String(publicOrder.voucherCode).trim().toUpperCase().slice(0, 40),
        voucherDiscount: Number(publicOrder.voucherDiscount || 0),
        originalTotal: Number(publicOrder.originalTotal ?? publicOrder.total ?? 0)
      } : {}),
      createdAt: Number(publicOrder.createdAt || Date.now()),
      updatedAt: Date.now(),
      deliveryToken: deliveryToken ? String(deliveryToken).slice(0, 128) : ''
    };

    const existing = readLocalOrders(user.uid).filter(o => o && o.id !== id);
    const merged = [entry, ...existing].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    writeLocalOrders(user.uid, merged);
    cachedOrders = merged;
    watchOrderStatus(id);
    renderAccountPanel();

    const rtdb = getRtdb();
    if (rtdb) {
      rtdb.ref(`store/customers/${user.uid}/orders/${id}`).set(entry).catch(() => {});
    }
  }

  let cachedModeration = null;
  let moderationRef = null;

  function modEmailKey(email) {
    return String(email || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 120);
  }

  function getActiveModeration() {
    const m = cachedModeration;
    if (!m || !m.status) return null;
    if (m.expiresAt && Number(m.expiresAt) > 0 && Date.now() > Number(m.expiresAt)) return null;
    return m;
  }

  function isAccountBanned() {
    const m = getActiveModeration();
    return Boolean(m && (m.status === 'temp_ban' || m.status === 'perm_ban'));
  }

  function renderModerationBanner() {
    const m = getActiveModeration();
    if (!m) return '';
    const map = {
      warning: { title: 'Amaran Akaun', icon: 'fa-triangle-exclamation', cls: 'is-warn', bg: '#fffbeb', border: '#fcd34d', color: '#92400e' },
      mute: { title: 'Akaun Di-Mute', icon: 'fa-volume-xmark', cls: 'is-mute', bg: '#fff7ed', border: '#fdba74', color: '#9a3412' },
      temp_ban: { title: 'Akaun Disekat Sementara', icon: 'fa-ban', cls: 'is-ban', bg: '#fef2f2', border: '#fca5a5', color: '#991b1b' },
      perm_ban: { title: 'Akaun Disekat Kekal', icon: 'fa-gavel', cls: 'is-ban', bg: '#fef2f2', border: '#f87171', color: '#7f1d1d' }
    };
    const info = map[m.status];
    if (!info) return '';
    const expTxt = m.expiresAt && Number(m.expiresAt) > 0
      ? `<small style="display:block;margin-top:4px;opacity:.85;">Sehingga: ${esc(new Date(Number(m.expiresAt)).toLocaleString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</small>`
      : '';
    return `<div class="ca-mod-banner ${info.cls}" role="alert" style="padding:12px 14px;border-radius:14px;border:1px solid ${info.border};background:${info.bg};color:${info.color};display:flex;gap:10px;align-items:flex-start;">
      <i class="fa-solid ${info.icon}" style="font-size:17px;margin-top:2px;" aria-hidden="true"></i>
      <div style="min-width:0;font-size:12.5px;line-height:1.45;">
        <strong style="display:block;font-size:13px;">${info.title}</strong>
        <span>${esc(m.reason || 'Sila patuhi peraturan kedai.')}</span>
        ${expTxt}
      </div>
    </div>`;
  }

  function normalizePhoneDigits(val) {
    let digits = String(val || '').replace(/\D+/g, '');
    if (digits.startsWith('60') && digits.length >= 10) digits = '0' + digits.slice(2);
    return digits;
  }

  function getMyVouchers() {
    if (!currentCustomer || !Array.isArray(cachedVouchers)) return [];
    const now = Date.now();
    const myEmail = String(currentCustomer.email || '').trim().toLowerCase();
    const myPhone = normalizePhoneDigits(cachedProfile.phone || '');
    const myName = String(cachedProfile.fullName || currentCustomer.displayName || '').trim().toLowerCase();
    const myDisplayName = String(currentCustomer.displayName || '').trim().toLowerCase();
    return cachedVouchers.filter(v => {
      if (!v || !v.code) return false;
      const active = !(v.active === false || String(v.active).toLowerCase() === 'false');
      if (!active) return false;
      const expires = Date.parse(String(v.expiresAt || ''));
      if (Number.isFinite(expires) && now >= expires) return false;
      const limit = Math.max(0, Math.floor(Number(v.usageLimit || 0)));
      const used = Math.max(0, Math.floor(Number(v.usedCount || 0)));
      if (limit > 0 && used >= limit) return false;
      const tEmail = String(v.targetEmail || '').trim().toLowerCase();
      const tName = String(v.targetName || '').trim().toLowerCase();
      const tPhone = normalizePhoneDigits(v.targetPhone || '');
      const hasTarget = Boolean(tEmail || tName || tPhone);
      if (!hasTarget) return true;
      if (tEmail && myEmail && tEmail === myEmail) return true;
      if (tPhone && myPhone && (tPhone === myPhone || (tPhone.length >= 8 && myPhone.length >= 8 && myPhone.endsWith(tPhone.slice(-8))))) return true;
      if (tName && ((myName && tName === myName) || (myDisplayName && tName === myDisplayName))) return true;
      return false;
    }).map(v => {
      const hasTarget = Boolean(String(v.targetEmail || '').trim() || String(v.targetName || '').trim() || String(v.targetPhone || '').trim());
      return { ...v, isPersonal: hasTarget };
    });
  }

  function getUsedVoucherCodes() {
    const used = new Set();
    const list = [];
    if (Array.isArray(cachedOrders)) list.push(...cachedOrders);
    Object.values(liveOrderMap || {}).forEach(o => { if (o) list.push(o); });
    list.forEach(o => {
      if (!o || !o.voucherCode) return;
      const st = String(o.status || '').trim().toLowerCase();
      if (st === 'dibatalkan' || st === 'cancelled' || st === 'canceled') return;
      const code = String(o.voucherCode).trim().toUpperCase();
      if (code) used.add(code);
    });
    return Array.from(used);
  }

  function renderVouchersCard() {
    const mine = getMyVouchers();
    const body = mine.length
      ? `<div class="ca-voucher-list">${mine.map(v => {
          const code = String(v.code || '').trim().toUpperCase();
          const type = String(v.type || 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
          const discount = Number(v.discount || 0);
          const minSpend = Number(v.minSpend || 0);
          const discTxt = type === 'fixed' ? `Diskaun RM${discount.toFixed(2)}` : `Diskaun ${discount}%`;
          const minTxt = minSpend > 0 ? ` • Min RM${minSpend.toFixed(2)}` : '';
          const expTs = Date.parse(String(v.expiresAt || ''));
          const expTxt = Number.isFinite(expTs) ? ` • Sah sehingga ${esc(formatShortDate(expTs))}` : '';
          const noteTxt = String(v.note || '').trim();
          const badge = v.isPersonal
            ? `<span class="ca-voucher-badge is-personal">Khusus Untuk Anda</span>`
            : `<span class="ca-voucher-badge">Voucher Kedai</span>`;
          return `<div class="ca-voucher-item${v.isPersonal ? ' is-personal' : ''}">
            <div class="ca-voucher-info">
              <div class="ca-voucher-code-row">
                <strong>${esc(code)}</strong>
                ${badge}
              </div>
              <span class="ca-voucher-meta">${esc(discTxt + minTxt)}${expTxt}</span>
              ${noteTxt ? `<small class="ca-voucher-note">${esc(noteTxt)}</small>` : ''}
            </div>
            <button type="button" class="ca-voucher-copy" onclick="window.H4SXCustomerAuth?.copyVoucherCode('${esc(code)}')">
              <i class="fa-solid fa-copy" aria-hidden="true"></i> Salin
            </button>
          </div>`;
        }).join('')}</div>`
      : `<div class="ca-voucher-empty">Tiada voucher aktif buat masa ini. Jika admin tambah voucher guna email, nama atau no. telefon anda, ia akan terus muncul di sini.</div>`;
    return `<div class="ca-voucher-card" aria-label="Voucher Saya">
      <div class="ca-voucher-head">
        <strong><i class="fa-solid fa-tags" aria-hidden="true"></i> Voucher Saya</strong>
        <span class="ca-voucher-count">${mine.length}</span>
      </div>
      ${body}
    </div>`;
  }

  function stopCustomerListeners() {
    if (customerOrdersRef) { try { customerOrdersRef.off(); } catch {} customerOrdersRef = null; }
    if (customerProfileRef) { try { customerProfileRef.off(); } catch {} customerProfileRef = null; }
    if (moderationRef) { try { moderationRef.off(); } catch {} moderationRef = null; }
    if (vouchersRef) { try { vouchersRef.off(); } catch {} vouchersRef = null; }
    cachedModeration = null;
    cachedVouchers = [];
    Object.values(statusListeners).forEach(ref => { try { ref.off(); } catch {} });
    statusListeners = {};
  }

  function watchOrderStatus(orderId) {
    if (!orderId || statusListeners[orderId]) return;
    const rtdb = getRtdb();
    if (!rtdb) return;
    const ref = rtdb.ref(`store/customer_orders/${orderId}`);
    statusListeners[orderId] = ref;
    ref.on('value', snap => {
      const val = snap.val();
      if (val === null) {
        delete liveOrderMap[orderId];
        cachedOrders = cachedOrders.filter(o => o && o.id !== orderId);
        if (currentCustomer?.uid) {
          writeLocalOrders(currentCustomer.uid, cachedOrders);
          rtdb.ref(`store/customers/${currentCustomer.uid}/orders/${orderId}`).remove().catch(() => {});
        }
        renderNavButton();
        renderModalTabs();
        renderAccountPanel();
        return;
      }
      if (!val || typeof val !== 'object') return;
      liveOrderMap[orderId] = val;
      renderAccountPanel();
    }, () => {});
  }

  function startCustomerListeners(user) {
    stopCustomerListeners();
    cachedProfile = readLocalProfile(user.uid);
    cachedOrders = readLocalOrders(user.uid);
    cachedOrders.forEach(o => watchOrderStatus(o.id));
    renderUI();
    syncMatchedHistory();

    const rtdb = getRtdb();
    if (!rtdb) return;

    if (user.email) {
      moderationRef = rtdb.ref(`store/customer_moderation/${modEmailKey(user.email)}`);
      moderationRef.on('value', snap => {
        cachedModeration = snap.val() || null;
        renderAccountPanel();
      }, () => {});
    }

    vouchersRef = rtdb.ref('store/config/vouchers');
    vouchersRef.on('value', snap => {
      const raw = snap.val();
      cachedVouchers = Array.isArray(raw) ? raw.filter(Boolean) : (raw && typeof raw === 'object' ? Object.values(raw).filter(Boolean) : []);
      renderAccountPanel();
    }, () => {});

    customerProfileRef = rtdb.ref(`store/customers/${user.uid}/profile`);
    customerProfileRef.on('value', snap => {
      const p = snap.val();
      if (p && typeof p === 'object') {
        cachedProfile = {
          fullName: String(p.fullName || cachedProfile.fullName || '').trim(),
          phone: String(p.phone || cachedProfile.phone || '').trim(),
          username: String(p.username || cachedProfile.username || '').trim(),
          birthday: String(p.birthday || cachedProfile.birthday || '').trim()
        };
        writeLocalProfile(user.uid, cachedProfile);
        // Only update inputs if user isn't actively typing in them
        const nameEl = document.getElementById('ca-profile-name');
        const phoneEl = document.getElementById('ca-profile-phone');
        const userEl = document.getElementById('ca-profile-username');
        const bdayEl = document.getElementById('ca-profile-birthday');
        if (nameEl && document.activeElement !== nameEl) nameEl.value = cachedProfile.fullName || user.displayName || '';
        if (phoneEl && document.activeElement !== phoneEl) phoneEl.value = cachedProfile.phone || '';
        if (userEl && document.activeElement !== userEl) userEl.value = cachedProfile.username || '';
        if (bdayEl && document.activeElement !== bdayEl) bdayEl.value = cachedProfile.birthday || '';
      }
      syncMatchedHistory();
    }, () => {});

    customerOrdersRef = rtdb.ref(`store/customers/${user.uid}/orders`);
    customerOrdersRef.on('value', snap => {
      const raw = snap.val();
      const map = {};
      readLocalOrders(user.uid).forEach(o => { if (o && o.id) map[o.id] = o; });
      if (raw && typeof raw === 'object') {
        Object.entries(raw).forEach(([id, data]) => {
          if (data && typeof data === 'object') map[id] = { ...(map[id] || {}), ...data, id };
        });
      }
      cachedOrders = Object.values(map)
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        .slice(0, 30);
      writeLocalOrders(user.uid, cachedOrders);
      cachedOrders.slice(0, 12).forEach(o => watchOrderStatus(o.id));
      renderModalTabs();
      renderAccountPanel();
    }, () => {
      renderAccountPanel();
    });
  }

  let expandedOrderId = '';
  let activeOrderFilter = 'all';

  function setOrderFilter(filterKey) {
    activeOrderFilter = String(filterKey || 'all');
    renderAccountPanel();
  }

  function openExternalOrder(orderId) {
    const id = String(orderId || '').trim().toUpperCase();
    if (!id) return;
    const allOrders = getCombinedOrders();
    const saved = allOrders.find(o => o.id === id);
    if (saved && saved.deliveryToken) {
      try {
        if (!localStorage.getItem(ACCESS_PREFIX + id)) {
          localStorage.setItem(ACCESS_PREFIX + id, saved.deliveryToken);
        }
      } catch {}
    }
    if (typeof openCustomerOrderById === 'function') {
      openCustomerOrderById(id);
    } else {
      const inp = document.getElementById('order-search-code');
      if (inp) { inp.value = id; setModalTab('track'); inp.form?.requestSubmit?.(); }
    }
  }

  function openOrder(orderId) {
    const id = String(orderId || '').trim().toUpperCase();
    if (!id) return;
    expandedOrderId = expandedOrderId === id ? '' : id;
    renderAccountPanel();
  }

  function openAccountPage() {
    const els = ensureAccountPage();
    if (!els) return;
    document.getElementById('order-history-modal')?.classList.remove('show');
    renderAccountPanel();
    syncMatchedHistory();
    els.page.classList.add('is-open');
    els.page.setAttribute('aria-hidden', 'false');
    document.body.classList.add('ca-page-open');
  }

  function closeAccountPage() {
    const page = document.getElementById('ca-account-page');
    if (!page) return;
    page.classList.remove('is-open');
    page.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('ca-page-open');
  }

  function setModalTab(tab) {
    if (tab === 'account') {
      openAccountPage();
      return;
    }
    closeAccountPage();
    activeModalTab = 'track';
    const modal = document.getElementById('order-history-modal');
    if (modal) modal.dataset.ohTab = 'track';
  }

  function openAccountTab() {
    openAccountPage();
  }

  function statusMeta(rawStatus) {
    const s = String(rawStatus || 'Menunggu Pembayaran').trim();
    const low = s.toLowerCase();
    if (/siap|selesai|complete|done|deliver|berjaya/.test(low)) {
      return { label: s, cls: 'is-done', step: 3, stage: 4, fillPct: 100, icon: 'fa-circle-check', caption: 'Pesanan selesai · terima kasih membeli di H4SX!' };
    }
    if (/batal|cancel|reject|gagal|refund/.test(low)) {
      return { label: s, cls: 'is-cancel', step: 0, stage: 0, fillPct: 0, icon: 'fa-circle-xmark', caption: 'Pesanan dibatalkan · hubungi admin jika ada soalan.' };
    }
    if (/sedang diproses|processing|dalam proses|sudah dibayar|paid/.test(low)) {
      return { label: s, cls: 'is-process', step: 2, stage: 3, fillPct: 67, icon: 'fa-gear', caption: 'Pesanan sedang diproses oleh admin · sila tunggu sebentar.' };
    }
    if (/pengesahan|disahkan|verify|semak|diterima|received/.test(low)) {
      return { label: s, cls: 'is-process', step: 2, stage: 2, fillPct: 34, icon: 'fa-receipt', caption: 'Bukti diterima · admin sedang mengesahkan pembayaran anda.' };
    }
    return { label: s, cls: 'is-wait', step: 1, stage: 1, fillPct: 12, icon: 'fa-clock', caption: 'Menunggu bayaran · tekan untuk lihat langkah & sambung bayar.' };
  }

  function formatShortDate(ts) {
    const n = Number(ts || 0);
    if (!n) return '';
    try { return new Date(n).toLocaleDateString('ms-MY', { day: 'numeric', month: 'short' }); }
    catch { return ''; }
  }

  function formatFullDate(tsOrStr) {
    if (!tsOrStr) return '—';
    const d = typeof tsOrStr === 'number' ? new Date(tsOrStr) : new Date(tsOrStr);
    if (Number.isNaN(d.getTime())) return '—';
    try { return d.toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch { return '—'; }
  }

  function ensureAccountPage() {
    let page = document.getElementById('ca-account-page');
    if (!page) {
      page = document.createElement('div');
      page.id = 'ca-account-page';
      page.className = 'ca-account-page';
      page.setAttribute('aria-hidden', 'true');
      page.innerHTML = `
        <div class="ca-page-topbar">
          <div class="ca-page-topbar-inner">
            <button type="button" class="ca-page-back" id="ca-page-close-btn" aria-label="Tutup Akaun Saya">
              <i class="fa-solid fa-arrow-left" aria-hidden="true"></i><span>Kembali</span>
            </button>
            <strong class="ca-page-title"><i class="fa-solid fa-circle-user" aria-hidden="true"></i> Akaun Saya</strong>
            <button type="button" class="ca-page-track" id="ca-page-track-btn">
              <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><span>Semak Order</span>
            </button>
          </div>
        </div>
        <div class="ca-page-scroll">
          <div class="ca-page-container">
            <div id="ca-account-panel" class="ca-tab-panel"></div>
          </div>
        </div>
      `;
      document.body.appendChild(page);
      page.querySelector('#ca-page-close-btn')?.addEventListener('click', closeAccountPage);
      page.querySelector('#ca-page-track-btn')?.addEventListener('click', () => {
        closeAccountPage();
        if (typeof openOrderHistory === 'function') openOrderHistory();
        else document.getElementById('order-history-modal')?.classList.add('show');
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && page.classList.contains('is-open')) closeAccountPage();
      });
    }
    const panel = page.querySelector('#ca-account-panel');
    // Remove legacy merged tab bar / card inside #order-history-modal
    document.getElementById('ca-modal-tabs')?.remove();
    document.getElementById('customer-auth-oh-card')?.remove();
    const modal = document.getElementById('order-history-modal');
    if (modal) modal.dataset.ohTab = 'track';
    return { page, panel };
  }

  function ensureModalTabsAndPanel() {
    return ensureAccountPage();
  }

  function renderSemakAutoHistory() {
    const resEl = document.getElementById('order-search-result');
    if (!resEl || !resEl.parentNode) return;
    let box = document.getElementById('ca-oh-auto-history');
    const allOrders = currentCustomer ? getCombinedOrders() : [];
    const searchVal = String(document.getElementById('order-search-code')?.value || '').trim();
    if (!currentCustomer || !allOrders.length || searchVal) {
      if (box) box.hidden = true;
      const emptyEl = resEl.querySelector('.oh-empty');
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.id = 'ca-oh-auto-history';
      box.className = 'ca-oh-auto-history';
      resEl.parentNode.insertBefore(box, resEl.nextSibling);
    }
    const emptyEl = resEl.querySelector('.oh-empty');
    if (emptyEl) emptyEl.hidden = true;
    box.hidden = false;
    box.innerHTML = `
      <div class="ca-orders-title" style="margin-bottom:8px;"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> History Akaun Anda (${allOrders.length})</div>
      <div class="ca-orders-list">
        ${allOrders.slice(0, 24).map(o => {
          const live = liveOrderMap[o.id];
          const id = esc(o.id);
          const title = esc(live ? extractItemName(live) : (o.itemName || 'Pesanan H4SX'));
          const totalNum = Number((live && live.total != null ? live.total : o.total) || 0);
          const totalTxt = totalNum > 0 ? `RM${totalNum.toFixed(2)}` : '';
          const dateTxt = formatShortDate((live && live.createdAt) || o.createdAt);
          const meta = statusMeta((live && live.status) || o.status);
          return `<button type="button" class="ca-order-chip" onclick="const inp=document.getElementById('order-search-code');if(inp){inp.value='${id}';inp.form?.requestSubmit?.();}">
            <span class="ca-order-chip-main">
              <strong>${title}</strong>
              <small>${id}${dateTxt ? ' • ' + esc(dateTxt) : ''}${totalTxt ? ' • ' + esc(totalTxt) : ''}</small>
            </span>
            <span class="ca-order-chip-right">
              <span class="ca-order-chip-status ${meta.cls}"><i class="fa-solid ${meta.icon}" aria-hidden="true"></i>${esc(meta.label)}</span>
              <span class="ca-order-chip-cta">Semak <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>
            </span>
          </button>`;
        }).join('')}
      </div>
    `;
  }

  function renderModalTabs() {
    const modal = document.getElementById('order-history-modal');
    document.getElementById('ca-modal-tabs')?.remove();
    if (modal) modal.dataset.ohTab = 'track';
    renderSemakAutoHistory();
  }

  function renderAccountPanel() {
    const els = ensureModalTabsAndPanel();
    if (!els) return;
    const { panel } = els;
    const auth = getAuth();
    if (isAdminUser(auth?.currentUser)) {
      panel.innerHTML = '';
      return;
    }

    if (!currentCustomer) {
      panel.innerHTML = `
        <div class="ca-login-hero">
          <div class="ca-login-icon"><i class="fa-brands fa-google"></i></div>
          <h3>Akaun Pelanggan H4SX</h3>
          <p>Log masuk dengan Google (pilihan) untuk simpan profil nama &amp; nombor WhatsApp serta tengok semua order &amp; proses live dalam satu tempat.</p>
          <ul class="ca-login-perks">
            <li><i class="fa-solid fa-bolt"></i> Tekan <strong>Buy Now</strong> terus auto-isi nama &amp; no. telefon</li>
            <li><i class="fa-solid fa-box-archive"></i> Semua sejarah transaksi tersimpan bawah akaun</li>
            <li><i class="fa-solid fa-arrows-rotate"></i> Pantau proses order secara langsung bila-bila masa</li>
          </ul>
          <button type="button" class="ca-login-big-btn" onclick="window.H4SXCustomerAuth?.signIn()">
            <i class="fa-brands fa-google"></i> Teruskan dengan Google
          </button>
          <small class="ca-login-note">Tak wajib pun — guest tetap boleh beli macam biasa.</small>
        </div>
      `;
      return;
    }

    const prefName = esc(cachedProfile.fullName || currentCustomer.displayName || '');
    const prefPhone = esc(cachedProfile.phone || '');
    const prefUsername = esc(cachedProfile.username || '');
    const prefBirthday = esc(cachedProfile.birthday || '');

    const name = esc(cachedProfile.fullName || currentCustomer.displayName || 'Pelanggan');
    const handleTxt = prefUsername ? `@${prefUsername}` : esc(currentCustomer.email || '');
    const ava = currentCustomer.photoURL
      ? `<img src="${esc(currentCustomer.photoURL)}" alt="" referrerpolicy="no-referrer">`
      : `<i class="fa-solid fa-user"></i>`;

    const allOrders = getCombinedOrders();

    // Compute total spend (excluding cancelled/refunded orders)
    const totalSpend = allOrders.reduce((sum, o) => {
      const live = liveOrderMap[o.id];
      const meta = statusMeta((live && live.status) || o.status);
      if (meta.cls === 'is-cancel') return sum;
      const amt = Number((live && live.total != null ? live.total : o.total) || 0);
      return sum + (Number.isFinite(amt) && amt > 0 ? amt : 0);
    }, 0);
    const totalSpendTxt = `RM${totalSpend.toFixed(2)}`;
    const joinRaw = currentCustomer.metadata?.creationTime
      || (allOrders.length ? allOrders[allOrders.length - 1]?.createdAt : 0);
    const joinDateTxt = esc(formatFullDate(joinRaw));

    const tiers = [
      { name: 'Starter', icon: 'fa-seedling', min: 0 },
      { name: 'Bronze', icon: 'fa-medal', min: 20 },
      { name: 'Silver', icon: 'fa-award', min: 60 },
      { name: 'Gold', icon: 'fa-crown', min: 150 },
      { name: 'VIP', icon: 'fa-gem', min: 300 }
    ];
    let tierIdx = 0;
    for (let i = 0; i < tiers.length; i++) {
      if (totalSpend >= tiers[i].min) tierIdx = i;
    }
    const curTier = tiers[tierIdx];
    const nextTier = tiers[tierIdx + 1] || null;
    const tierPct = nextTier
      ? Math.max(0, Math.min(100, ((totalSpend - curTier.min) / (nextTier.min - curTier.min)) * 100))
      : 100;
    const tierRemain = nextTier ? Math.max(0, nextTier.min - totalSpend) : 0;
    const tierHint = nextTier
      ? `Belanja <strong>RM${tierRemain.toFixed(2)}</strong> lagi untuk naik ke ${nextTier.name}`
      : `Tahniah! Anda sudah capai tahap tertinggi (${curTier.name}).`;

    let ordersHtml = '';
    if (allOrders.length) {
      const categorize = (o) => {
        if (o.source === 'manual') return 'history';
        const live = liveOrderMap[o.id];
        const meta = statusMeta((live && live.status) || o.status);
        if (meta.cls === 'is-wait') return 'wait';
        if (meta.cls === 'is-process') return 'process';
        if (meta.cls === 'is-done') return 'done';
        return 'history';
      };
      const counts = { all: allOrders.length, wait: 0, process: 0, done: 0, history: 0 };
      allOrders.forEach(o => { counts[categorize(o)] += 1; });
      const filteredOrders = activeOrderFilter === 'all'
        ? allOrders
        : activeOrderFilter === 'history'
          ? allOrders.filter(o => {
              const cat = categorize(o);
              return cat === 'history' || cat === 'done';
            })
          : allOrders.filter(o => categorize(o) === activeOrderFilter);
      counts.history = allOrders.filter(o => {
        const cat = categorize(o);
        return cat === 'history' || cat === 'done';
      }).length;

      const filterDefs = [
        { key: 'all', label: 'Semua' },
        { key: 'wait', label: 'Menunggu Pembayaran' },
        { key: 'process', label: 'Sedang Diproses' },
        { key: 'done', label: 'Completed' },
        { key: 'history', label: 'History' }
      ];
      const filterBar = `<div class="ca-order-filters" role="tablist" aria-label="Tapis order">
        ${filterDefs.map(f => `<button type="button" role="tab" aria-selected="${activeOrderFilter === f.key}" class="ca-filter-pill${activeOrderFilter === f.key ? ' is-active' : ''}" onclick="window.H4SXCustomerAuth?.setOrderFilter('${f.key}')">${f.label} <span>${counts[f.key]}</span></button>`).join('')}
      </div>`;

      const listBody = filteredOrders.length
        ? filteredOrders.slice(0, 24).map(o => {
          const live = liveOrderMap[o.id];
          const id = esc(o.id);
          const title = esc(live ? extractItemName(live) : (o.itemName || 'Pesanan H4SX'));
          const totalNum = Number((live && live.total != null ? live.total : o.total) || 0);
          const totalTxt = totalNum > 0 ? `RM${totalNum.toFixed(2)}` : '—';
          const origNum = Number((live && live.originalTotal != null ? live.originalTotal : o.originalTotal) || 0);
          const voucherCode = String((live && live.voucherCode) || o.voucherCode || '').trim().toUpperCase();
          const voucherDisc = Number((live && live.voucherDiscount != null ? live.voucherDiscount : o.voucherDiscount) || 0);
          const dateTxt = formatShortDate((live && live.createdAt) || o.createdAt);
          const meta = statusMeta((live && live.status) || o.status);
          const isManual = o.source === 'manual';
          const isExpanded = expandedOrderId === o.id;
          const dateTimeTxt = (() => {
            const ts = (live && live.createdAt) || o.createdAt;
            if (!ts) return dateTxt || '—';
            try { return new Date(ts).toLocaleString('ms-MY', { day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
            catch { return dateTxt || '—'; }
          })();
          const phoneTxt = esc((live && live.phoneMasked) || o.phone || cachedProfile.phone || '—');
          const imgUrl = String(o.image || (live && (live.image || live.items?.[0]?.image || live.items?.[0]?.img)) || '').trim();
          const thumbHtml = /^https?:\/\//i.test(imgUrl)
            ? `<img class="ca-morder-thumb" src="${esc(imgUrl)}" alt="" loading="lazy">`
            : `<span class="ca-morder-thumb is-fallback"><i class="fa-solid fa-box" aria-hidden="true"></i></span>`;
          const voucherBadge = voucherCode
            ? `<span class="ca-morder-voucher"><i class="fa-solid fa-tags" aria-hidden="true"></i> ${esc(voucherCode)}${voucherDisc > 0 ? ` (−RM${voucherDisc.toFixed(2)})` : ''}</span>`
            : '';
          const stepDefs = [
            { idx: 1, label: 'Bayar', icon: 'fa-credit-card' },
            { idx: 2, label: 'Diterima', icon: 'fa-receipt' },
            { idx: 3, label: 'Diproses', icon: 'fa-gear' },
            { idx: 4, label: 'Selesai', icon: 'fa-check' }
          ];
          const trackerHtml = meta.cls === 'is-cancel'
            ? `<div class="ca-morder-tracker is-cancel"><div class="ca-morder-caption"><i class="fa-solid fa-circle-xmark" aria-hidden="true"></i> ${esc(meta.caption)}</div></div>`
            : `<div class="ca-morder-tracker">
                <div class="ca-morder-steps" aria-label="Proses pesanan">
                  <div class="ca-morder-track-bg"><span style="width:${meta.fillPct}%"></span></div>
                  ${stepDefs.map(s => {
                    const cls = meta.stage > s.idx ? 'is-done' : (meta.stage === s.idx ? (meta.stage === 4 ? 'is-done is-active' : 'is-active') : '');
                    return `<div class="ca-morder-step ${cls}">
                      <span class="ca-morder-node"><i class="fa-solid ${s.icon}" aria-hidden="true"></i></span>
                      <small>${s.label}</small>
                    </div>`;
                  }).join('')}
                </div>
                <div class="ca-morder-caption">${esc(meta.caption)}</div>
              </div>`;
          const adminNote = String((live && live.adminNote) || '').trim();
          const adminNoteHtml = adminNote
            ? `<div class="ca-morder-note">
                <div class="ca-morder-note-head">
                  <small><i class="fa-solid fa-user-shield" aria-hidden="true"></i> Nota daripada Admin</small>
                  <button type="button" class="ca-oid-copy" onclick="event.stopPropagation();navigator.clipboard?.writeText(${JSON.stringify(adminNote).replace(/"/g, '&quot;')});this.innerHTML='<i class=\\'fa-solid fa-check\\'></i> Disalin'"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copy</button>
                </div>
                <p>${esc(adminNote)}</p>
              </div>`
            : '';
          const liveActions = !isManual ? (() => {
            const btns = [];
            if (meta.cls === 'is-wait') {
              btns.push(`<button type="button" class="ca-morder-act is-primary" onclick="event.stopPropagation();window.H4SXCustomerAuth?.openExternalOrder('${id}')"><i class="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i> Sambung Bayar / Hantar Resit</button>`);
            } else if (meta.cls === 'is-done') {
              btns.push(`<button type="button" class="ca-morder-act is-primary" onclick="event.stopPropagation();window.H4SXCustomerAuth?.openExternalOrder('${id}')"><i class="fa-solid fa-receipt" aria-hidden="true"></i> Buka Resit / Serahan</button>`);
            }
            return btns.length ? `<div class="ca-morder-actions">${btns.join('')}</div>` : '';
          })() : '';
          const detailHtml = isExpanded
            ? `<div class="ca-order-inline-detail">
                <div class="ca-oid-row">
                  <span class="ca-oid-pill"><i class="fa-solid fa-hashtag" aria-hidden="true"></i> ${id}</span>
                  <button type="button" class="ca-oid-copy" onclick="event.stopPropagation();navigator.clipboard?.writeText('${id}');this.innerHTML='<i class=\\'fa-solid fa-check\\'></i> Disalin'">
                    <i class="fa-regular fa-copy" aria-hidden="true"></i> Copy ID
                  </button>
                </div>
                ${adminNoteHtml}
                <div class="ca-detail-grid">
                  <div class="ca-detail-box"><small><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> WhatsApp</small><strong>${phoneTxt}</strong></div>
                  <div class="ca-detail-box"><small><i class="fa-regular fa-calendar" aria-hidden="true"></i> Tarikh &amp; Masa</small><strong>${esc(dateTimeTxt)}</strong></div>
                  <div class="ca-detail-box is-total"><small><i class="fa-solid fa-wallet" aria-hidden="true"></i> ${voucherCode ? 'Jumlah Akhir' : 'Jumlah'}</small><strong>${totalTxt}${voucherCode && origNum > totalNum ? ` <span class="ca-morder-orig">RM${origNum.toFixed(2)}</span>` : ''}</strong></div>
                </div>
                ${liveActions}
              </div>`
            : '';
          return `<div class="ca-morder-card${isExpanded ? ' is-expanded' : ''}">
            <div role="button" tabindex="0" class="ca-morder-trigger" onclick="window.H4SXCustomerAuth?.openOrder('${id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window.H4SXCustomerAuth?.openOrder('${id}')}">
              <div class="ca-morder-head">
                <strong class="ca-morder-id">#${id}</strong>
                <span class="ca-order-chip-status ${meta.cls}"><i class="fa-solid ${meta.icon}" aria-hidden="true"></i>${esc(meta.label)}</span>
              </div>
              <div class="ca-morder-date">${esc(dateTimeTxt)}</div>
              <div class="ca-morder-item">
                ${thumbHtml}
                <div class="ca-morder-item-info">
                  <strong>${title}</strong>
                  ${voucherBadge}
                </div>
              </div>
              ${trackerHtml}
              <div class="ca-morder-foot">
                <span class="ca-morder-total-label">${voucherCode ? 'Jumlah Akhir' : 'Jumlah'}</span>
                <div class="ca-morder-foot-right">
                  ${voucherCode && origNum > totalNum ? `<span class="ca-morder-orig">RM${origNum.toFixed(2)}</span>` : ''}
                  <strong class="ca-morder-total-val">${totalTxt}</strong>
                  <span class="ca-order-chip-cta">${isExpanded ? 'Tutup' : 'Lihat proses'} <i class="fa-solid ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'}" aria-hidden="true"></i></span>
                </div>
              </div>
            </div>
            ${detailHtml}
          </div>`;
        }).join('')
        : `<div class="ca-orders-empty"><span>Tiada order dalam kategori ini.</span></div>`;

      ordersHtml = `<div class="ca-orders-list">
        <div class="ca-orders-title"><i class="fa-solid fa-box-archive"></i> Order &amp; Proses Saya (${allOrders.length})</div>
        ${filterBar}
        ${listBody}
      </div>`;
    } else {
      ordersHtml = `<div class="ca-orders-empty">
        <i class="fa-regular fa-bag-shopping" aria-hidden="true"></i>
        <span>Belum ada order tersimpan bawah akaun ni. Lepas buat pesanan baru dalam keadaan log masuk, status &amp; proses dia terus muncul dekat sini.</span>
      </div>`;
    }

    // Preserve active input focus/values if user is typing when live update arrives
    const activeId = document.activeElement?.id;
    const isEditingProfile = activeId && ['ca-profile-name', 'ca-profile-phone', 'ca-profile-username', 'ca-profile-birthday'].includes(activeId);
    const keepName = isEditingProfile ? document.getElementById('ca-profile-name')?.value : null;
    const keepPhone = isEditingProfile ? document.getElementById('ca-profile-phone')?.value : null;
    const keepUser = isEditingProfile ? document.getElementById('ca-profile-username')?.value : null;
    const keepBday = isEditingProfile ? document.getElementById('ca-profile-birthday')?.value : null;

    panel.innerHTML = `
      ${renderModerationBanner()}
      <div class="ca-oh-card is-signed-in ca-profile-hero">
        <div class="ca-oh-row">
          <div class="ca-oh-ava is-lg">${ava}</div>
          <div class="ca-oh-info">
            <strong>${name}</strong>
            <small>${handleTxt}</small>
            <span class="ca-tier-badge"><i class="fa-solid ${curTier.icon}" aria-hidden="true"></i> ${curTier.name}</span>
          </div>
        </div>
      </div>

      <div class="ca-account-stats is-centered" aria-label="Ringkasan akaun">
        <div class="ca-stat-box">
          <strong class="ca-stat-val">${allOrders.length}</strong>
          <span class="ca-stat-label">Order</span>
        </div>
        <div class="ca-stat-box">
          <strong class="ca-stat-val is-money">${totalSpendTxt}</strong>
          <span class="ca-stat-label">Jumlah Spend</span>
        </div>
        <div class="ca-stat-box">
          <strong class="ca-stat-val is-date">${joinDateTxt}</strong>
          <span class="ca-stat-label">Ahli Sejak</span>
        </div>
      </div>

      <div class="ca-tier-card" aria-label="Tahap ahli">
        <div class="ca-tier-labels">
          <span class="ca-tier-cur"><i class="fa-solid ${curTier.icon}" aria-hidden="true"></i> ${curTier.name}</span>
          ${nextTier ? `<span class="ca-tier-next"><i class="fa-solid ${nextTier.icon}" aria-hidden="true"></i> ${nextTier.name}</span>` : `<span class="ca-tier-next is-max">Maksimum</span>`}
        </div>
        <div class="ca-tier-bar" role="progressbar" aria-valuenow="${Math.round(tierPct)}" aria-valuemin="0" aria-valuemax="100">
          <span style="width:${tierPct.toFixed(1)}%"></span>
        </div>
        <small class="ca-tier-hint">${tierHint}</small>
      </div>

      <form class="ca-profile-card" onsubmit="window.H4SXCustomerAuth?.saveProfile(event)">
        <div class="ca-profile-head">
          <i class="fa-solid fa-pen-to-square"></i>
          <div>
            <strong>Maklumat Saya</strong>
            <small>Bila tekan <em>Buy Now</em>, nama &amp; nombor WhatsApp ni terus terisi.</small>
          </div>
        </div>
        <div class="ca-profile-grid">
          <label>
            <span>Nama penuh / panggilan</span>
            <input id="ca-profile-name" type="text" maxlength="80" value="${prefName}" placeholder="Contoh: Muhd Ahmad">
          </label>
          <label>
            <span>No. WhatsApp</span>
            <input id="ca-profile-phone" type="tel" maxlength="20" value="${prefPhone}" placeholder="Contoh: 01112345678">
          </label>
          <label>
            <span>Username Game <small>(pilihan)</small></span>
            <input id="ca-profile-username" type="text" maxlength="60" value="${prefUsername}" placeholder="Contoh: username Roblox">
          </label>
          <label>
            <span>Tarikh Lahir <small>(pilihan)</small></span>
            <input id="ca-profile-birthday" type="date" value="${prefBirthday}">
          </label>
        </div>
        <button id="ca-profile-save" type="submit" class="ca-profile-save-btn">
          <i class="fa-solid fa-floppy-disk"></i> Simpan
        </button>
      </form>

      ${renderVouchersCard()}

      <div class="ca-oh-card is-orders-card">
        ${ordersHtml}
      </div>

      <button type="button" class="ca-action-row is-logout" onclick="window.H4SXCustomerAuth?.signOut()">
        <i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i>
        <span>Log Keluar</span>
      </button>
    `;

    if (isEditingProfile) {
      if (keepName != null) document.getElementById('ca-profile-name').value = keepName;
      if (keepPhone != null) document.getElementById('ca-profile-phone').value = keepPhone;
      if (keepUser != null) document.getElementById('ca-profile-username').value = keepUser;
      if (keepBday != null) document.getElementById('ca-profile-birthday').value = keepBday;
      document.getElementById(activeId)?.focus();
    }
  }

  function renderNavButton() {
    const menu = document.getElementById('nav-more-menu');
    if (!menu) return;
    let btn = document.getElementById('customer-auth-nav-btn');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'customer-auth-nav-btn';
      btn.setAttribute('role', 'menuitem');
      const firstItem = menu.querySelector('button[role="menuitem"]');
      if (firstItem) menu.insertBefore(btn, firstItem);
      else menu.appendChild(btn);
    }
    const auth = getAuth();
    if (isAdminUser(auth?.currentUser)) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    if (currentCustomer) {
      const name = esc(cachedProfile.fullName || currentCustomer.displayName || 'Pelanggan');
      const totalCount = getCombinedOrders().length;
      const sub = totalCount > 0 ? `${totalCount} order • Profil & proses` : 'Urus profil & order saya';
      const ava = currentCustomer.photoURL
        ? `<img src="${esc(currentCustomer.photoURL)}" alt="" class="ca-nav-ava" referrerpolicy="no-referrer">`
        : `<i class="fa-solid fa-circle-user"></i>`;
      btn.innerHTML = `${ava}<span><strong>${name}</strong><small>${sub}</small></span>`;
      btn.onclick = () => {
        if (typeof closeNavMore === 'function') closeNavMore();
        openAccountTab();
      };
    } else {
      btn.innerHTML = `<i class="fa-brands fa-google ca-google-icon"></i><span><strong>Log masuk Google</strong><small>Profil pantas &amp; sejarah order</small></span>`;
      btn.onclick = () => {
        if (typeof closeNavMore === 'function') closeNavMore();
        openAccountTab();
      };
    }
  }

  function renderUI() {
    renderNavButton();
    renderModalTabs();
    renderAccountPanel();
  }

  function bindAuth() {
    if (boundAuth) return;
    const auth = getAuth();
    if (!auth || typeof auth.onAuthStateChanged !== 'function') {
      setTimeout(bindAuth, 400);
      return;
    }
    boundAuth = true;
    try {
      if (firebase?.auth?.Auth?.Persistence?.LOCAL && typeof auth.setPersistence === 'function') {
        auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
      }
    } catch {}
    if (typeof auth.getRedirectResult === 'function') {
      auth.getRedirectResult().then(res => {
        if (res && isCustomerUser(res.user)) {
          saveBaseProfile(res.user);
          setModalTab('account');
          notify('Berjaya log masuk sebagai ' + (res.user.displayName || res.user.email || 'Pelanggan') + '!');
        }
      }).catch(() => {});
    }
    auth.onAuthStateChanged(user => {
      console.info('[H4SX Auth]', user ? { uid: user.uid, anon: user.isAnonymous, email: user.email } : null);
      currentCustomer = isCustomerUser(user) ? user : null;
      if (currentCustomer) {
        try { localStorage.setItem('h4sx_customer_logged_in', '1'); } catch {}
        startCustomerListeners(currentCustomer);
      } else {
        if (isAdminUser(user)) {
          try { localStorage.removeItem('h4sx_customer_logged_in'); } catch {}
        }
        stopCustomerListeners();
        cachedOrders = [];
        matchedHistoryOrders = [];
        cachedProfile = { fullName: '', phone: '', username: '', birthday: '' };
        liveOrderMap = {};
      }
      renderUI();
      try {
        window.dispatchEvent(new CustomEvent('h4sx:customer-auth-changed', {
          detail: { user: currentCustomer }
        }));
      } catch {}
    });
  }

  document.addEventListener('click', (e) => {
    if (!isAccountBanned()) return;
    const btn = e.target && e.target.closest ? e.target.closest('button, a') : null;
    if (!btn) return;
    if (btn.closest('#ca-account-page') || btn.id === 'customer-auth-nav-btn') return;
    const oc = String(btn.getAttribute('onclick') || '');
    const cls = String(btn.className || '');
    const txt = String(btn.textContent || '').toLowerCase();
    const isBuy = /buyNow|openCheckout|startCheckout|submitOrder|confirmOrder|placeOrder/i.test(oc)
      || /\b(buy-btn|checkout-btn|order-submit|btn-buy)\b/i.test(cls)
      || /buy\s*now|beli\s*sekarang|teruskan\s*bayar|hantar\s*pesanan/i.test(txt);
    if (!isBuy) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    document.querySelectorAll('#product-modal, #checkout-modal, #order-history-modal, .modal.show').forEach(el => {
      el.classList.remove('show', 'open', 'active');
      if (el.id === 'product-modal' || el.id === 'checkout-modal') el.style.display = 'none';
    });
    if (typeof closeProductModal === 'function') { try { closeProductModal(); } catch {} }
    if (typeof closeCheckout === 'function') { try { closeCheckout(); } catch {} }
    openAccountPage();
  }, true);

  function copyVoucherCode(code) {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(clean).then(
        () => notify('Kod voucher ' + clean + ' berjaya dicopy!'),
        () => notify('Salin kod: ' + clean)
      );
      return;
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = clean;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      notify('Kod voucher ' + clean + ' berjaya dicopy!');
    } catch {
      notify('Salin kod: ' + clean);
    }
  }

  window.H4SXCustomerAuth = {
    signIn,
    signOut,
    saveProfile: saveProfileForm,
    getProfile,
    applyProfileToOrderForm,
    recordOrder,
    openOrder,
    openExternalOrder,
    setOrderFilter,
    copyVoucherCode,
    getMyVouchers,
    getUsedVoucherCodes,
    isBanned: isAccountBanned,
    setTab: setModalTab,
    openAccountTab,
    getUser: () => currentCustomer,
    isCustomer: () => Boolean(currentCustomer),
    refreshUI: renderUI
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { renderUI(); bindAuth(); });
  } else {
    renderUI();
    bindAuth();
  }
})();
