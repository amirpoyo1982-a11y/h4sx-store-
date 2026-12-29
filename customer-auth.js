(() => {
  'use strict';

  const ADMIN_UID = 'LWRN6IDv4OV1PZd7Vldgp6F9pdH3';
  const ACCESS_PREFIX = 'h4sx_customer_order_access_';
  const LOCAL_CACHE_KEY = 'h4sx_customer_orders_cache_v1';
  let currentCustomer = null;
  let boundAuth = false;
  let cachedOrders = [];
  let liveOrderMap = {};
  let customerOrdersRef = null;
  let statusListeners = {};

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

  function readLocalOrders(uid) {
    if (!uid) return [];
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_CACHE_KEY) || '{}');
      const list = raw && raw[uid];
      return Array.isArray(list) ? list : [];
    } catch { return []; }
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

  function showWebViewNotice() {
    const url = location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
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
        saveCustomerProfile(user);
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
      stopOrderListeners();
      await auth.signOut();
      currentCustomer = null;
      cachedOrders = [];
      liveOrderMap = {};
      renderUI();
      notify('Dah log keluar akaun pelanggan.');
    } catch {
      notify('Gagal log keluar. Cuba lagi.', true);
    }
  }

  function saveCustomerProfile(user) {
    if (!isCustomerUser(user)) return;
    const rtdb = getRtdb();
    if (!rtdb) return;
    rtdb.ref(`store/customers/${user.uid}/profile`).update({
      name: String(user.displayName || '').slice(0, 80),
      email: String(user.email || '').slice(0, 120),
      photoURL: String(user.photoURL || '').slice(0, 400),
      lastLoginAt: Date.now()
    }).catch(() => {});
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
      total: Number(publicOrder.total || 0),
      status: String(publicOrder.status || 'Menunggu Bayaran').slice(0, 60),
      createdAt: Number(publicOrder.createdAt || Date.now()),
      updatedAt: Date.now(),
      deliveryToken: deliveryToken ? String(deliveryToken).slice(0, 128) : ''
    };

    // Always update local cache immediately so it shows up even offline/before rule publish
    const existing = readLocalOrders(user.uid).filter(o => o && o.id !== id);
    const merged = [entry, ...existing].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    writeLocalOrders(user.uid, merged);
    if (!cachedOrders.some(o => o.id === id)) {
      cachedOrders = merged;
    } else {
      cachedOrders = cachedOrders.map(o => (o.id === id ? { ...o, ...entry } : o));
    }
    watchOrderStatus(id);
    renderOrderHistoryCard();

    // Sync to Firebase RTDB under store/customers/{uid}/orders/{orderId}
    const rtdb = getRtdb();
    if (rtdb) {
      rtdb.ref(`store/customers/${user.uid}/orders/${id}`).set(entry).catch(() => {});
    }
  }

  function stopOrderListeners() {
    if (customerOrdersRef) {
      try { customerOrdersRef.off(); } catch {}
      customerOrdersRef = null;
    }
    Object.values(statusListeners).forEach(ref => {
      try { ref.off(); } catch {}
    });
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
      if (!val || typeof val !== 'object') return;
      liveOrderMap[orderId] = val;
      renderOrderHistoryCard();
    }, () => {});
  }

  function startCustomerOrderListeners(user) {
    stopOrderListeners();
    cachedOrders = readLocalOrders(user.uid);
    cachedOrders.forEach(o => watchOrderStatus(o.id));
    renderOrderHistoryCard();

    const rtdb = getRtdb();
    if (!rtdb) return;
    customerOrdersRef = rtdb.ref(`store/customers/${user.uid}/orders`);
    customerOrdersRef.on('value', snap => {
      const raw = snap.val();
      const map = {};
      readLocalOrders(user.uid).forEach(o => { if (o && o.id) map[o.id] = o; });
      if (raw && typeof raw === 'object') {
        Object.entries(raw).forEach(([id, data]) => {
          if (data && typeof data === 'object') {
            map[id] = { ...(map[id] || {}), ...data, id };
          }
        });
      }
      cachedOrders = Object.values(map)
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        .slice(0, 30);
      writeLocalOrders(user.uid, cachedOrders);
      cachedOrders.slice(0, 12).forEach(o => watchOrderStatus(o.id));
      renderOrderHistoryCard();
    }, () => {
      // Rules not published yet — local cache remains active silently
      renderOrderHistoryCard();
    });
  }

  function openOrder(orderId) {
    const id = String(orderId || '').trim().toUpperCase();
    if (!id) return;
    const saved = cachedOrders.find(o => o.id === id);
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
      if (inp) { inp.value = id; inp.form?.requestSubmit?.(); }
    }
  }

  function statusMeta(rawStatus) {
    const s = String(rawStatus || 'Menunggu Bayaran').trim();
    const low = s.toLowerCase();
    if (/siap|selesai|complete|done|deliver|berjaya/.test(low)) {
      return { label: s, cls: 'is-done', step: 3, icon: 'fa-circle-check' };
    }
    if (/batal|cancel|reject|gagal|refund/.test(low)) {
      return { label: s, cls: 'is-cancel', step: 0, icon: 'fa-circle-xmark' };
    }
    if (/proses|process|sah|verify|paid|bayar/.test(low) && !/menunggu bayaran|awaiting|pending/.test(low)) {
      return { label: s, cls: 'is-process', step: 2, icon: 'fa-arrows-rotate' };
    }
    return { label: s, cls: 'is-wait', step: 1, icon: 'fa-clock' };
  }

  function formatShortDate(ts) {
    const n = Number(ts || 0);
    if (!n) return '';
    try {
      return new Date(n).toLocaleDateString('ms-MY', { day: 'numeric', month: 'short' });
    } catch { return ''; }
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
      const name = esc(currentCustomer.displayName || 'Pelanggan');
      const count = cachedOrders.length;
      const sub = count > 0 ? `${count} order tersimpan • Log keluar` : `${esc(currentCustomer.email || 'Akaun Google')} • Log keluar`;
      const ava = currentCustomer.photoURL
        ? `<img src="${esc(currentCustomer.photoURL)}" alt="" class="ca-nav-ava" referrerpolicy="no-referrer">`
        : `<i class="fa-solid fa-circle-user"></i>`;
      btn.innerHTML = `${ava}<span><strong>${name}</strong><small>${sub}</small></span>`;
      btn.onclick = () => {
        if (window.confirm('Log keluar akaun Google (' + (currentCustomer.email || 'pelanggan') + ')?')) signOut();
        if (typeof closeNavMore === 'function') closeNavMore();
      };
    } else {
      btn.innerHTML = `<i class="fa-brands fa-google ca-google-icon"></i><span><strong>Log masuk Google</strong><small>Simpan sejarah order &amp; proses</small></span>`;
      btn.onclick = () => {
        if (typeof closeNavMore === 'function') closeNavMore();
        signIn();
      };
    }
  }

  function renderOrderHistoryCard() {
    const body = document.querySelector('#order-history-modal .oh-body');
    if (!body) return;
    let card = document.getElementById('customer-auth-oh-card');
    if (!card) {
      card = document.createElement('div');
      card.id = 'customer-auth-oh-card';
      card.className = 'ca-oh-card';
      body.insertBefore(card, body.firstChild);
    }
    const auth = getAuth();
    if (isAdminUser(auth?.currentUser)) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    if (currentCustomer) {
      const name = esc(currentCustomer.displayName || 'Pelanggan');
      const email = esc(currentCustomer.email || '');
      const ava = currentCustomer.photoURL
        ? `<img src="${esc(currentCustomer.photoURL)}" alt="" referrerpolicy="no-referrer">`
        : `<i class="fa-solid fa-user"></i>`;

      let ordersHtml = '';
      if (cachedOrders.length) {
        ordersHtml = `<div class="ca-orders-list">
          <div class="ca-orders-title"><i class="fa-solid fa-box-archive"></i> Order &amp; Proses Saya (${cachedOrders.length})</div>
          ${cachedOrders.slice(0, 8).map(o => {
            const live = liveOrderMap[o.id];
            const id = esc(o.id);
            const title = esc(live ? extractItemName(live) : (o.itemName || 'Pesanan H4SX'));
            const totalNum = Number((live && live.total != null ? live.total : o.total) || 0);
            const totalTxt = totalNum > 0 ? `RM${totalNum.toFixed(2)}` : '';
            const dateTxt = formatShortDate((live && live.createdAt) || o.createdAt);
            const meta = statusMeta((live && live.status) || o.status);
            const progressBar = meta.step > 0
              ? `<span class="ca-order-steps" aria-hidden="true">
                  <i class="${meta.step >= 1 ? 'on' : ''}"></i>
                  <i class="${meta.step >= 2 ? 'on' : ''}"></i>
                  <i class="${meta.step >= 3 ? 'on' : ''}"></i>
                </span>`
              : '';
            return `<button type="button" class="ca-order-chip" onclick="window.H4SXCustomerAuth?.openOrder('${id}')">
              <span class="ca-order-chip-main">
                <strong>${title}</strong>
                <small>${id}${dateTxt ? ' • ' + esc(dateTxt) : ''}${totalTxt ? ' • ' + esc(totalTxt) : ''}</small>
                ${progressBar}
              </span>
              <span class="ca-order-chip-right">
                <span class="ca-order-chip-status ${meta.cls}"><i class="fa-solid ${meta.icon}" aria-hidden="true"></i>${esc(meta.label)}</span>
                <span class="ca-order-chip-cta">Lihat proses <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>
              </span>
            </button>`;
          }).join('')}
        </div>`;
      } else {
        ordersHtml = `<div class="ca-orders-empty">
          <i class="fa-regular fa-bag-shopping" aria-hidden="true"></i>
          <span>Belum ada order tersimpan bawah akaun ni. Lepas kau buat pesanan baru dalam keadaan log masuk, status &amp; proses dia terus muncul dekat sini.</span>
        </div>`;
      }

      card.className = 'ca-oh-card is-signed-in';
      card.innerHTML = `
        <div class="ca-oh-row">
          <div class="ca-oh-ava">${ava}</div>
          <div class="ca-oh-info">
            <strong>${name}</strong>
            <small>${email}</small>
          </div>
          <button type="button" class="ca-oh-logout" onclick="window.H4SXCustomerAuth?.signOut()">
            <i class="fa-solid fa-right-from-bracket"></i> Log keluar
          </button>
        </div>
        ${ordersHtml}
      `;
    } else {
      card.className = 'ca-oh-card';
      card.innerHTML = `
        <div class="ca-oh-row">
          <div class="ca-oh-badge"><i class="fa-brands fa-google"></i></div>
          <div class="ca-oh-info">
            <strong>Log masuk dengan Google <span class="ca-opt-pill">Pilihan</span></strong>
            <small>Semua sejarah order &amp; proses live terus tersimpan dalam akaun kau. Tetap boleh beli tanpa log masuk.</small>
          </div>
          <button type="button" class="ca-oh-login" onclick="window.H4SXCustomerAuth?.signIn()">
            <i class="fa-brands fa-google"></i> Masuk
          </button>
        </div>
      `;
    }
  }

  function renderUI() {
    renderNavButton();
    renderOrderHistoryCard();
  }

  function bindAuth() {
    if (boundAuth) return;
    const auth = getAuth();
    if (!auth || typeof auth.onAuthStateChanged !== 'function') {
      setTimeout(bindAuth, 400);
      return;
    }
    boundAuth = true;
    if (typeof auth.getRedirectResult === 'function') {
      auth.getRedirectResult().then(res => {
        if (res && isCustomerUser(res.user)) {
          saveCustomerProfile(res.user);
          notify('Berjaya log masuk sebagai ' + (res.user.displayName || res.user.email || 'Pelanggan') + '!');
        }
      }).catch(() => {});
    }
    auth.onAuthStateChanged(user => {
      currentCustomer = isCustomerUser(user) ? user : null;
      if (currentCustomer) {
        startCustomerOrderListeners(currentCustomer);
      } else {
        stopOrderListeners();
        cachedOrders = [];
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

  window.H4SXCustomerAuth = {
    signIn,
    signOut,
    recordOrder,
    openOrder,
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
