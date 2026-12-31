const firebaseConfig = {
  apiKey: 'AIzaSyBOkyPe2f1tHu9OQiwHHpgfJTYM-KM7cuU',
  authDomain: 'h4sx-6712c.firebaseapp.com',
  projectId: 'h4sx-6712c',
  databaseURL: 'https://h4sx-6712c-default-rtdb.asia-southeast1.firebasedatabase.app',
  storageBucket: 'h4sx-6712c.firebasestorage.app',
  messagingSenderId: '416803081247',
  appId: '1:416803081247:web:e201174233b953e539992a'
};
const ROOT = 'store';
const IMGBB_KEY_STORAGE = 'h4sx_imgbb_api_key';
const DRAFT_STORAGE_KEY = 'h4sx_catalog_drafts_v1';
const UNDO_STORAGE_KEY = 'h4sx_catalog_undo_v1';
const UNDO_LIMIT = 8;
const OPERATION_TIMEOUT_MS = 20000;
const GIST = {
  inventory: 'https://gist.githubusercontent.com/amirpoyo1982-a11y/5ed3872290715d7833e788c7b0014f79/raw/inventory.json',
  inventoryFallback: 'https://gist.githubusercontent.com/amirpoyo1982-a11y/9bcbef00866205608fb46fc7a0ef5235/raw/inventory.json',
  games: 'https://gist.githubusercontent.com/amirpoyo1982-a11y/92b41c9122c025c2536e68353a82ee0f/raw/games.json',
  gamesFallback: 'https://gist.githubusercontent.com/amirpoyo1982-a11y/9bcbef00866205608fb46fc7a0ef5235/raw/games.json',
  config: 'https://gist.githubusercontent.com/amirpoyo1982-a11y/5ed3872290715d7833e788c7b0014f79/raw/kedai.json'
};

firebase.initializeApp(firebaseConfig);
if (new URLSearchParams(location.search).get('embedded') === '1') document.body.classList.add('embedded-control');
const auth = firebase.auth();
const database = firebase.database();
const CATALOG_LAST_TAB_KEY = 'h4sx_catalog_last_tab';
const CATALOG_LAST_SCROLL_KEY = 'h4sx_catalog_last_scroll';
const CATALOG_ALLOWED_TABS = new Set(['products','games','promos','orders','livechat','security','logins','leaderboard','settings','drafts','health','migration']);
function readSavedCatalogTab() {
  try {
    const saved = localStorage.getItem(CATALOG_LAST_TAB_KEY) || '';
    return CATALOG_ALLOWED_TABS.has(saved) ? saved : '';
  } catch { return ''; }
}
function saveCatalogTab(tabName) {
  if (!CATALOG_ALLOWED_TABS.has(tabName)) return;
  try { localStorage.setItem(CATALOG_LAST_TAB_KEY, tabName); } catch {}
}
function readSavedCatalogScrollMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(CATALOG_LAST_SCROLL_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch { return {}; }
}
function getActiveCatalogTabName() {
  return document.querySelector('.tabs button.active')?.dataset.tab || readSavedCatalogTab() || 'products';
}
let isRestoringCatalogScroll = false;
function saveCatalogScroll(tabName) {
  if (isRestoringCatalogScroll) return;
  const tab = tabName || getActiveCatalogTabName();
  if (!CATALOG_ALLOWED_TABS.has(tab)) return;
  const y = Math.max(0, Math.round(window.scrollY || document.documentElement.scrollTop || 0));
  const map = readSavedCatalogScrollMap();
  map[tab] = y;
  try { localStorage.setItem(CATALOG_LAST_SCROLL_KEY, JSON.stringify(map)); } catch {}
}
function restoreCatalogScroll(tabName) {
  const tab = tabName || getActiveCatalogTabName();
  const map = readSavedCatalogScrollMap();
  const targetY = Number(map[tab] || 0);
  if (!(targetY > 0)) return;
  isRestoringCatalogScroll = true;
  const apply = () => window.scrollTo({ top: targetY, behavior: 'auto' });
  requestAnimationFrame(() => {
    apply();
    setTimeout(apply, 180);
    setTimeout(() => { apply(); isRestoringCatalogScroll = false; }, 520);
  });
}
const explicitCatalogTab = new URLSearchParams(location.search).get('tab') || '';
const requestedCatalogTab = (CATALOG_ALLOWED_TABS.has(explicitCatalogTab) ? explicitCatalogTab : '') || readSavedCatalogTab() || 'products';
let products = [];
let games = [];
let storeConfig = {};
let customerOrders = [];
let customerOrderClaims = {};
let customerOrderPrivate = {};
let customerOrderDeliveryCache = {};
let customerOrdersRenderTimer = 0;
let leaderboardConfig = { active:false, title:'Top Pelanggan H4SX', subtitle:'Terima kasih kepada pelanggan yang terus menyokong H4SX STORE.', defaultPeriod:'daily' };
let leaderboardEntries = [];
let leaderboardAdminPeriod = 'daily';
let knownCustomerOrderIds = new Set();
let knownCustomerClaimIds = new Set();
let customerOrdersReady = false;
let customerClaimsReady = false;
let orderQrFile = null;
let editorMode = 'product';
let editingKey = null;
let listenersStarted = false;
let toastTimer = null;
let productImageFile = null;
let gameImageFile = null;
let editingPromoCode = '';
let vouchers = [];
let editingVoucherCode = '';
let customerAccounts = [];
let phoneLocks = {};
let activeDraftId = '';
let undoInProgress = false;

const $ = selector => document.querySelector(selector);
const byId = id => document.getElementById(id);
const asArray = value => Array.isArray(value) ? value.filter(Boolean) : (value && typeof value === 'object' ? Object.values(value).filter(Boolean) : []);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));
const numberOrBlank = value => value === '' || value === null || value === undefined ? null : Number(value);
const deepClone = value => value === undefined ? null : JSON.parse(JSON.stringify(value));

function notify(message, bad = false) {
  const el = byId('toast');
  el.textContent = message;
  el.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3300);
}

function setBusy(button, busy, label = '') {
  if (!button) return;
  if (busy) {
    if (button.dataset.busy !== 'true') button.dataset.original = button.innerHTML;
    button.dataset.busy = 'true';
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> ' + (label || 'Tunggu...');
  } else {
    button.disabled = false;
    if (button.dataset.original) button.innerHTML = button.dataset.original;
    delete button.dataset.busy;
    button.removeAttribute('aria-busy');
  }
}

function withTimeout(operation, label = 'Operasi', timeout = OPERATION_TIMEOUT_MS) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label + ' mengambil masa terlalu lama. Semak internet dan cuba semula.')), timeout);
  });
  return Promise.race([Promise.resolve(operation), timeoutPromise]).finally(() => clearTimeout(timer));
}

async function fetchWithTimeout(url, options = {}, timeout = OPERATION_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, {...options, signal:controller.signal});
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Sambungan mengambil masa terlalu lama. Semak internet dan cuba semula.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function storeMetaUpdates() {
  return {
    'meta/updatedAt': firebase.database.ServerValue.TIMESTAMP,
    'meta/updatedBy': auth.currentUser?.email || 'admin'
  };
}

function readStoredList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch (error) { return []; }
}

function writeStoredList(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    if (key === UNDO_STORAGE_KEY && value.length > 2) localStorage.setItem(key, JSON.stringify(value.slice(-2)));
    else throw error;
  }
}

function updateUndoButton() {
  const button = byId('undo-last');
  if (!button) return;
  const history = readStoredList(UNDO_STORAGE_KEY);
  const latest = history.at(-1);
  button.disabled = !latest || undoInProgress;
  button.title = latest ? 'Batalkan: ' + latest.label : 'Tiada perubahan untuk dibatalkan';
  const label = button.querySelector('span');
  if (label) label.textContent = latest ? 'Undo: ' + latest.label : 'Undo';
}

function rememberUndo(path, before, label) {
  const history = readStoredList(UNDO_STORAGE_KEY);
  history.push({ id:Date.now() + '-' + Math.random().toString(36).slice(2, 7), path, before:deepClone(before), label, createdAt:new Date().toISOString() });
  try { writeStoredList(UNDO_STORAGE_KEY, history.slice(-UNDO_LIMIT)); }
  catch (error) { console.warn('Undo history tidak dapat disimpan pada browser.', error); }
  updateUndoButton();
}

async function undoLastChange() {
  const history = readStoredList(UNDO_STORAGE_KEY);
  const entry = history.at(-1);
  if (!entry || undoInProgress) return notify('Tiada perubahan untuk Undo.', true);
  if (!confirm('Batalkan perubahan terakhir: "' + entry.label + '"?')) return;
  const button = byId('undo-last');
  undoInProgress = true;
  setBusy(button, true, 'Undo...');
  try {
    if (entry.path === '') {
      await withTimeout(database.ref(ROOT).set(entry.before || {}), 'Undo Firebase', 35000);
    } else {
      const updates = {...storeMetaUpdates(), [entry.path]:entry.before};
      await withTimeout(database.ref(ROOT).update(updates), 'Undo Firebase');
    }
    history.pop();
    writeStoredList(UNDO_STORAGE_KEY, history);
    notify('Undo siap: ' + entry.label);
  } catch (error) { notify(error.message, true); }
  finally {
    undoInProgress = false;
    setBusy(button, false);
    updateUndoButton();
  }
}

async function saveStorePath(path, value, message, undoLabel = message || ('Ubah ' + path)) {
  if (!auth.currentUser) throw new Error('Sesi admin sudah tamat. Log masuk semula.');
  const before = (await withTimeout(database.ref(ROOT + '/' + path).once('value'), 'Sediakan Undo')).val();
  const updates = {...storeMetaUpdates(), [path]:value};
  await withTimeout(database.ref(ROOT).update(updates), 'Simpan Firebase');
  rememberUndo(path, before, undoLabel.replace(/[.!]+$/, ''));
  if (message) notify(message);
}

async function replaceStoreRoot(value, label, message) {
  if (!auth.currentUser) throw new Error('Sesi admin sudah tamat. Log masuk semula.');
  const before = (await withTimeout(database.ref(ROOT).once('value'), 'Sediakan Undo')).val() || {};
  await withTimeout(database.ref(ROOT).set(value), label, 35000);
  rememberUndo('', before, label);
  if (message) notify(message);
}

function startListeners() {
  if (listenersStarted) return;
  listenersStarted = true;
  database.ref(ROOT + '/inventory').on('value', snapshot => {
    products = asArray(snapshot.val());
    renderProducts();
    renderPromos();
    byId('product-count').textContent = products.length;
    markSynced();
  }, realtimeError);
  database.ref(ROOT + '/games').on('value', snapshot => {
    games = asArray(snapshot.val());
    renderGames();
    refreshClassificationOptions();
    byId('game-count').textContent = games.length;
    markSynced();
  }, realtimeError);
  database.ref(ROOT + '/config').on('value', snapshot => {
    storeConfig = snapshot.val() || {};
    writeConfigEditor();
    markSynced();
  }, realtimeError);
  database.ref(ROOT + '/config/customerLeaderboard').on('value', snapshot => {
    const value = snapshot.val() || {};
    leaderboardConfig = { ...leaderboardConfig, ...(value.config || {}) };
    leaderboardEntries = Object.entries(value.entries || {}).map(([id, entry]) => ({ id, ...(entry || {}) }));
    renderLeaderboardAdmin();
    markSynced();
  }, realtimeError);
  database.ref(ROOT + '/config/vouchers').on('value', snapshot => {
    const raw = snapshot.val();
    vouchers = Array.isArray(raw) ? raw.filter(Boolean) : (raw && typeof raw === 'object' ? Object.values(raw).filter(Boolean) : []);
    renderVouchers();
    markSynced();
  }, realtimeError);
  database.ref(ROOT + '/customers').on('value', snapshot => {
    const val = snapshot.val() || {};
    customerAccounts = Object.entries(val).map(([uid, data]) => {
      const p = data?.profile || {};
      const orderCount = data?.orders && typeof data.orders === 'object' ? Object.keys(data.orders).length : 0;
      return {
        uid,
        fullName: String(p.fullName || '').trim(),
        name: String(p.name || '').trim(),
        email: String(p.email || '').trim(),
        phone: String(p.phone || '').trim(),
        username: String(p.username || '').trim(),
        birthday: String(p.birthday || '').trim(),
        photoURL: String(p.photoURL || '').trim(),
        joinedAt: Number(p.joinedAt || 0),
        lastLoginAt: Number(p.lastLoginAt || 0),
        updatedAt: Number(p.updatedAt || 0),
        loginCount: Number(p.loginCount || 0),
        orderCount
      };
    }).sort((a, b) => (b.lastLoginAt || b.updatedAt || b.joinedAt || 0) - (a.lastLoginAt || a.updatedAt || a.joinedAt || 0));
    renderLogins();
    markSynced();
  }, realtimeError);
  database.ref(ROOT + '/customer_phone_locks').on('value', snapshot => {
    phoneLocks = snapshot.val() || {};
    renderLogins();
    markSynced();
  }, realtimeError);
  database.ref(ROOT + '/customer_orders').on('value', snapshot => {
    const value = snapshot.val() || {};
    const nextOrders = Object.entries(value).map(([key, order]) => ({...(order || {}), id:order?.id || key}));
    const nextIds = new Set(nextOrders.map(order => String(order.id)));
    const newOrderIds = customerOrdersReady ? [...nextIds].filter(id => !knownCustomerOrderIds.has(id)) : [];
    customerOrders = nextOrders;
    knownCustomerOrderIds = nextIds;
    if (!customerOrdersReady) customerOrdersReady = true;
    scheduleCustomerOrdersRender();
    markSynced();
    if (newOrderIds.length) {
      speakNewCustomerOrder(newOrderIds.length);
      notify(newOrderIds.length > 1 ? newOrderIds.length + ' order baru masuk!' : 'Order baru masuk: ' + newOrderIds[0]);
    }
  }, realtimeError);
  database.ref(ROOT + '/customer_payment_claims').on('value', snapshot => {
    const nextClaims = snapshot.val() || {};
    const nextClaimIds = new Set(Object.keys(nextClaims));
    const newlyPaidIds = customerClaimsReady ? [...nextClaimIds].filter(id => !knownCustomerClaimIds.has(id)) : [];
    customerOrderClaims = nextClaims;
    knownCustomerClaimIds = nextClaimIds;
    if (!customerClaimsReady) customerClaimsReady = true;
    scheduleCustomerOrdersRender();
    if (newlyPaidIds.length) {
      const paidOrders = newlyPaidIds.map(id => customerOrders.find(order => String(order.id) === String(id))).filter(Boolean);
      if (paidOrders.length) announceNewCustomerOrders(paidOrders);
    }
  }, realtimeError);
  database.ref('customer_order_private').on('value', snapshot => {
    customerOrderPrivate = snapshot.val() || {};
    scheduleCustomerOrdersRender();
  }, realtimeError);
}

function stopListeners() {
  database.ref(ROOT + '/inventory').off();
  database.ref(ROOT + '/games').off();
  database.ref(ROOT + '/config').off();
  database.ref(ROOT + '/config/vouchers').off();
  database.ref(ROOT + '/config/customerLeaderboard').off();
  database.ref(ROOT + '/customers').off();
  database.ref(ROOT + '/customer_phone_locks').off();
  database.ref(ROOT + '/customer_orders').off();
  database.ref(ROOT + '/customer_payment_claims').off();
  database.ref('customer_order_private').off();
  listenersStarted = false;
  customerOrdersReady = false;
  customerClaimsReady = false;
  knownCustomerOrderIds = new Set();
  knownCustomerClaimIds = new Set();
}

function realtimeError(error) {
  byId('sync-status').textContent = 'Sync gagal';
  notify('Firebase: ' + error.message, true);
}

function markSynced() {
  byId('sync-status').textContent = 'Live • ' + new Date().toLocaleTimeString('ms-MY', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
}

const ADMIN_ORDER_VAPID_PUBLIC_KEY = 'BJRR_FSYHvTWIVO_9ZDoQLcUMCoN7VW7VQ_MBsdXl0dR33V3Pg09gXxr1LxmJaqKnA8iShSUvVOEZZGp7GZ5wK8';
async function syncCatalogAdminPushSubscription(force = false) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  const user = auth.currentUser;
  if (!user?.getIdToken) return false;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const padding = '='.repeat((4 - ADMIN_ORDER_VAPID_PUBLIC_KEY.length % 4) % 4);
      const raw = atob((ADMIN_ORDER_VAPID_PUBLIC_KEY + padding).replace(/-/g, '+').replace(/_/g, '/'));
      const key = Uint8Array.from(raw, ch => ch.charCodeAt(0));
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }
    if (!sub) return false;
    const syncTag = user.uid + '::' + sub.endpoint;
    if (!force && localStorage.getItem('h4sx_admin_order_push_synced_v2') === syncTag) return true;
    const response = await fetch('/api/review-submit?notifyOrder=1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await user.getIdToken() },
      body: JSON.stringify({ action: 'admin-push-subscribe', subscription: sub.toJSON() })
    });
    if (!response.ok) throw new Error('Server tak dapat simpan langganan notis admin.');
    localStorage.setItem('h4sx_admin_order_push_synced_v2', syncTag);
    return true;
  } catch (error) {
    console.warn('Admin order push subscribe gagal:', error?.message || error);
    return false;
  }
}

window.addEventListener('h4sx:notification-permission', () => {
  syncCatalogAdminPushSubscription(true).then(ok => notify(ok ? 'Notis admin pesanan dah diaktifkan.' : 'Notis live chat aktif; push pesanan gagal disambungkan.', !ok));
});

auth.onAuthStateChanged(user => {
  const isAdminSession = Boolean(user && !user.isAnonymous && user.uid === 'LWRN6IDv4OV1PZd7Vldgp6F9pdH3');
  byId('login-view').hidden = isAdminSession;
  byId('control-view').hidden = !isAdminSession;
  if (isAdminSession) {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') syncCatalogAdminPushSubscription(false);
    startListeners();
    renderDrafts();
    updateUndoButton();
    requestAnimationFrame(() => activateCatalogTab(requestedCatalogTab));
  } else {
    stopListeners();
  }
});

byId('undo-last').addEventListener('click', undoLastChange);
byId('copy-admin-uid').addEventListener('click', async () => {
  const uid = auth.currentUser?.uid;
  if (!uid) return notify('Log masuk dahulu untuk melihat UID.', true);
  try { await navigator.clipboard.writeText(uid); notify('UID admin disalin: ' + uid); }
  catch (error) { notify('UID admin: ' + uid); }
});

byId('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  byId('login-error').textContent = '';
  setBusy(button, true, 'Log masuk...');
  try {
    await withTimeout(auth.signInWithEmailAndPassword(byId('login-email').value.trim(), byId('login-password').value), 'Log masuk Firebase');
  } catch (error) {
    byId('login-error').textContent = error.code === 'auth/invalid-credential' ? 'Email atau password tak betul.' : error.message;
  } finally { setBusy(button, false); }
});
byId('logout-btn').addEventListener('click', () => {
  if (!window.confirm('Log keluar admin Kawalan Katalog? Tekan Batal untuk kekal log masuk.')) return;
  return auth.signOut();
});

try { byId('imgbb-api-key').value = localStorage.getItem(IMGBB_KEY_STORAGE) || ''; } catch (error) {}
byId('save-imgbb-key').addEventListener('click', () => {
  const key = byId('imgbb-api-key').value.trim();
  if (!key) return notify('Masukkan API key ImgBB dahulu.', true);
  try { localStorage.setItem(IMGBB_KEY_STORAGE, key); }
  catch (error) { return notify('Browser gagal menyimpan API key.', true); }
  notify('API key ImgBB disimpan dalam browser ini.');
});
byId('toggle-imgbb-key').addEventListener('click', event => {
  const input = byId('imgbb-api-key');
  input.type = input.type === 'password' ? 'text' : 'password';
  event.currentTarget.querySelector('i').className = input.type === 'password' ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash';
});

function setImagePreview(kind, file = null, url = '') {
  const preview = byId(kind === 'product' ? 'p-image-preview' : 'g-image-preview');
  if (!preview) return;
  if (file) {
    const objectUrl = URL.createObjectURL(file);
    preview.innerHTML = '<img src="' + objectUrl + '" alt="Preview upload">';
    preview.querySelector('img').addEventListener('load', () => URL.revokeObjectURL(objectUrl), {once:true});
    return;
  }
  if (url) {
    preview.innerHTML = '<img src="' + escapeHtml(url) + '" alt="Preview gambar">';
    return;
  }
  preview.innerHTML = '<i class="fa-solid fa-image"></i><span>' + (kind === 'product' ? 'Pilih gambar produk' : 'Pilih cover game') + '</span>';
}

function selectUploadFile(kind, file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) return notify('Sila pilih fail gambar.', true);
  if (file.size > 32 * 1024 * 1024) return notify('Gambar melebihi had 32MB ImgBB.', true);
  if (kind === 'product') productImageFile = file; else gameImageFile = file;
  setImagePreview(kind, file);
  byId(kind === 'product' ? 'p-upload-status' : 'g-upload-status').textContent = file.name + ' • ' + (file.size / 1024 / 1024).toFixed(2) + 'MB';
}

byId('p-image-preview').addEventListener('click', () => byId('p-image-file').click());
byId('g-image-preview').addEventListener('click', () => byId('g-image-file').click());
byId('p-image-file').addEventListener('change', event => selectUploadFile('product', event.target.files?.[0]));
byId('g-image-file').addEventListener('change', event => selectUploadFile('game', event.target.files?.[0]));
byId('p-img').addEventListener('change', event => setImagePreview('product', null, event.target.value.trim()));
byId('g-img').addEventListener('change', event => setImagePreview('game', null, event.target.value.trim()));
byId('p-upload-imgbb').addEventListener('click', event => uploadImgBB('product', event.currentTarget));
byId('g-upload-imgbb').addEventListener('click', event => uploadImgBB('game', event.currentTarget));

function clearEditorImage(kind) {
  const isProduct = kind === 'product';
  if (isProduct) productImageFile = null; else gameImageFile = null;
  byId(isProduct ? 'p-image-file' : 'g-image-file').value = '';
  byId(isProduct ? 'p-img' : 'g-img').value = '';
  byId(isProduct ? 'p-upload-status' : 'g-upload-status').textContent = 'Gambar dibuang daripada borang. Tekan Simpan untuk sahkan.';
  setImagePreview(kind);
  notify('Gambar dibuang daripada borang.');
}

byId('p-remove-image').addEventListener('click', () => clearEditorImage('product'));
byId('g-remove-image').addEventListener('click', () => clearEditorImage('game'));

let productExtraImages = [];
function renderProductExtraImages() {
  const list = byId('p-extra-img-list');
  if (!list) return;
  if (!productExtraImages.length) {
    list.innerHTML = '<div class="slider-gallery-empty">Belum ada gambar tambahan. Gambar utama di atas digunakan seperti biasa.</div>';
    return;
  }
  list.innerHTML = productExtraImages.map((url, idx) =>
    '<div class="slider-gallery-item">' +
      '<img src="' + escapeHtml(url) + '" alt="Slide ' + (idx + 2) + '">' +
      '<div class="slider-gallery-meta"><strong>Slide #' + (idx + 2) + '</strong><small>' + escapeHtml(url) + '</small></div>' +
      '<div class="slider-gallery-actions">' +
        '<button type="button" data-slide-move="-1" data-slide-idx="' + idx + '"' + (idx === 0 ? ' disabled' : '') + ' title="Naikkan urutan"><i class="fa-solid fa-arrow-up"></i></button>' +
        '<button type="button" data-slide-move="1" data-slide-idx="' + idx + '"' + (idx === productExtraImages.length - 1 ? ' disabled' : '') + ' title="Turunkan urutan"><i class="fa-solid fa-arrow-down"></i></button>' +
        '<button type="button" class="danger" data-slide-del="' + idx + '" title="Padam gambar"><i class="fa-solid fa-trash"></i></button>' +
      '</div>' +
    '</div>'
  ).join('');
}
byId('p-extra-img-add')?.addEventListener('click', () => {
  const input = byId('p-extra-img-url');
  const status = byId('p-extra-img-status');
  const url = String(input?.value || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    if (status) status.textContent = 'Masukkan URL gambar yang sah (https://...).';
    return notify('URL gambar tambahan mesti bermula dengan https://', true);
  }
  if (!productExtraImages.includes(url)) productExtraImages.push(url);
  if (input) input.value = '';
  if (status) status.textContent = productExtraImages.length + ' gambar tambahan ditambah.';
  renderProductExtraImages();
});
byId('p-extra-img-list')?.addEventListener('click', event => {
  const delBtn = event.target.closest('[data-slide-del]');
  if (delBtn) {
    const idx = Number(delBtn.dataset.slideDel);
    if (Number.isInteger(idx) && idx >= 0 && idx < productExtraImages.length) {
      productExtraImages.splice(idx, 1);
      renderProductExtraImages();
    }
    return;
  }
  const moveBtn = event.target.closest('[data-slide-move]');
  if (moveBtn) {
    const idx = Number(moveBtn.dataset.slideIdx);
    const delta = Number(moveBtn.dataset.slideMove);
    const target = idx + delta;
    if (Number.isInteger(idx) && target >= 0 && target < productExtraImages.length) {
      const [moved] = productExtraImages.splice(idx, 1);
      productExtraImages.splice(target, 0, moved);
      renderProductExtraImages();
    }
  }
});
byId('p-extra-img-file')?.addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  let savedKey = '';
  try { savedKey = localStorage.getItem(IMGBB_KEY_STORAGE) || ''; } catch (e) {}
  const key = byId('imgbb-api-key')?.value?.trim() || savedKey;
  const status = byId('p-extra-img-status');
  if (!key) return notify('Simpan API key ImgBB di bahagian Tetapan dahulu.', true);
  if (status) status.textContent = 'Uploading gambar tambahan ke ImgBB...';
  try {
    const form = new FormData();
    form.append('image', file, file.name);
    form.append('name', file.name.replace(/\.[^.]+$/, '').slice(0, 100));
    const response = await fetchWithTimeout('https://api.imgbb.com/1/upload?key=' + encodeURIComponent(key), { method:'POST', body:form }, 45000);
    const result = await response.json();
    if (!response.ok || !result.success || !result.data?.url) throw new Error(result?.error?.message || 'ImgBB upload gagal.');
    const imageUrl = result.data.display_url || result.data.url;
    if (!productExtraImages.includes(imageUrl)) productExtraImages.push(imageUrl);
    renderProductExtraImages();
    if (status) status.textContent = 'Berjaya ditambah • ' + productExtraImages.length + ' gambar tambahan.';
    notify('Gambar tambahan berjaya diupload!');
  } catch (error) {
    if (status) status.textContent = 'Upload gagal. Cuba semula.';
    notify(error.message || 'Upload gagal.', true);
  }
});

document.querySelectorAll('.image-upload-box').forEach(box => {
  const kind = box.dataset.uploadFor;
  const input = byId(kind === 'product' ? 'p-image-file' : 'g-image-file');
  box.addEventListener('click', event => {
    if (event.target.closest('button') || event.target.closest('.image-upload-preview')) return;
    input.click();
  });
  ['dragenter', 'dragover'].forEach(type => box.addEventListener(type, event => {
    event.preventDefault();
    box.classList.add('dragging');
  }));
  ['dragleave', 'drop'].forEach(type => box.addEventListener(type, event => {
    event.preventDefault();
    box.classList.remove('dragging');
  }));
  box.addEventListener('drop', event => selectUploadFile(kind, event.dataTransfer?.files?.[0]));
});

document.addEventListener('paste', event => {
  if (byId('editor-modal').hidden) return;
  const imageItem = Array.from(event.clipboardData?.items || []).find(item => item.type.startsWith('image/'));
  if (!imageItem) return;
  const file = imageItem.getAsFile();
  if (!file) return;
  event.preventDefault();
  selectUploadFile(editorMode, file);
  notify('Gambar daripada clipboard diterima. Tekan Upload ImgBB untuk jadikan link.');
});

function readConsultation(item = {}) {
  const source = item.consultation ?? item.konsultasi ?? item.consult;
  const enabled = source === true || String(source).toLowerCase() === 'true' || (source && typeof source === 'object' && !Array.isArray(source));
  const raw = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  return {
    enabled,
    whatsapp: raw.whatsapp || item.whatsapp || item.phone || '',
    buttonText: raw.buttonText || raw.button_text || item.consultationButton || '',
    message: raw.message || raw.text || item.consultationMessage || ''
  };
}

function syncProductConsultation() {
  const enabled = byId('p-consultation').checked;
  byId('p-consultation-fields').hidden = !enabled;
  byId('p-price-field').hidden = enabled;
  byId('p-original-price-field').hidden = enabled;
  if (byId('p-profit-calc')) byId('p-profit-calc').hidden = enabled;
  byId('p-price').required = !enabled;
  if (enabled) {
    byId('p-price').value = '';
    byId('p-original-price').value = '';
    if (!byId('p-badge').value.trim()) byId('p-badge').value = 'Konsultasi';
  }
}

function normalizePromoterPhone(value) {
  const raw = String(value || '').trim();
  if (!/^\+?[\d\s().-]+$/.test(raw)) return '';
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '60' + digits.slice(1);
  return /^\d{8,15}$/.test(digits) ? digits : '';
}

function syncProductPromoter() {
  const enabled = byId('p-promoted').checked;
  byId('p-promoter-fields').hidden = !enabled;
  byId('p-promoted-by').required = enabled;
  byId('p-promoter-phone').required = enabled;
}

function syncGameConsultation() {
  const enabled = byId('g-consultation').checked;
  byId('g-consultation-fields').hidden = !enabled;
  if (enabled) {
    if (!byId('g-name').value.trim()) byId('g-name').value = 'Konsultasi WhatsApp';
    if (!byId('g-badge').value.trim()) byId('g-badge').value = 'Konsultasi';
  }
}

function syncGamePurchaseNotice() {
  byId('g-purchase-notice-fields').hidden = !byId('g-purchase-notice').checked;
}

byId('p-consultation').addEventListener('change', syncProductConsultation);
byId('p-promoted').addEventListener('change', syncProductPromoter);
byId('g-consultation').addEventListener('change', syncGameConsultation);
byId('g-purchase-notice').addEventListener('change', syncGamePurchaseNotice);

async function uploadImgBB(kind, button) {
  const file = kind === 'product' ? productImageFile : gameImageFile;
  let savedKey = '';
  try { savedKey = localStorage.getItem(IMGBB_KEY_STORAGE) || ''; } catch (error) {}
  const key = byId('imgbb-api-key').value.trim() || savedKey;
  const status = byId(kind === 'product' ? 'p-upload-status' : 'g-upload-status');
  if (!key) return notify('Simpan API key ImgBB di bahagian Tetapan dahulu.', true);
  if (!file) return notify('Pilih gambar dahulu.', true);
  setBusy(button, true, 'Uploading...');
  status.textContent = 'Menghantar gambar ke ImgBB...';
  try {
    const form = new FormData();
    form.append('image', file, file.name);
    form.append('name', file.name.replace(/\.[^.]+$/, '').slice(0, 100));
    const response = await fetchWithTimeout('https://api.imgbb.com/1/upload?key=' + encodeURIComponent(key), {method:'POST', body:form}, 45000);
    const result = await response.json();
    if (!response.ok || !result.success || !result.data?.url) throw new Error(result?.error?.message || 'ImgBB upload gagal.');
    const imageUrl = result.data.display_url || result.data.url;
    byId(kind === 'product' ? 'p-img' : 'g-img').value = imageUrl;
    setImagePreview(kind, null, imageUrl);
    status.textContent = 'Siap • ' + imageUrl;
    notify('Gambar berjaya diupload dan URL sudah dimasukkan.');
  } catch (error) {
    status.textContent = 'Upload gagal. Cuba semula.';
    notify(error.message, true);
  } finally { setBusy(button, false); }
}

document.querySelectorAll('.tabs button').forEach(button => button.addEventListener('click', () => {
  const prevTab = document.querySelector('.tabs button.active')?.dataset.tab;
  const nextTab = button.dataset.tab;
  if (prevTab && prevTab !== nextTab) saveCatalogScroll(prevTab);
  document.querySelectorAll('.tabs button').forEach(item => item.classList.toggle('active', item === button));
  document.querySelectorAll('.panel').forEach(panel => panel.classList.toggle('active', panel.dataset.panel === nextTab));
  if (nextTab) {
    saveCatalogTab(nextTab);
    restoreCatalogScroll(nextTab);
  }
}));

function activateCatalogTab(tabName) {
  const name = CATALOG_ALLOWED_TABS.has(tabName) ? tabName : (readSavedCatalogTab() || 'products');
  document.querySelector('.tabs button[data-tab="' + name + '"]')?.click();
  restoreCatalogScroll(name);
}

let catalogScrollTimer = 0;
window.addEventListener('scroll', () => {
  if (catalogScrollTimer || isRestoringCatalogScroll) return;
  catalogScrollTimer = setTimeout(() => {
    catalogScrollTimer = 0;
    saveCatalogScroll();
  }, 120);
}, { passive: true });
window.addEventListener('pagehide', () => saveCatalogScroll());
window.addEventListener('beforeunload', () => saveCatalogScroll());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveCatalogScroll();
});
window.addEventListener('message', event => {
  if (event.origin !== location.origin) return;
  if (event.data?.type === 'h4sx:catalog-tab' && event.data?.tab) {
    activateCatalogTab(String(event.data.tab));
  }
});

function leaderboardPeriodLabel(period) {
  return ({ daily:'Harian', weekly:'Mingguan', monthly:'Bulanan' })[period] || period;
}
function leaderboardAdminMoney(value) {
  return new Intl.NumberFormat('ms-MY', { style:'currency', currency:'MYR', minimumFractionDigits:2 }).format(Math.max(0, Number(value || 0)));
}
function syncLeaderboardAdminSettings() {
  byId('leaderboard-enabled').checked = leaderboardConfig.active === true || String(leaderboardConfig.active).toLowerCase() === 'true';
  byId('leaderboard-admin-title').value = leaderboardConfig.title || 'Top Pelanggan H4SX';
  byId('leaderboard-admin-subtitle').value = leaderboardConfig.subtitle || 'Terima kasih kepada pelanggan yang terus menyokong H4SX STORE.';
  byId('leaderboard-default-period').value = ['daily','weekly','monthly'].includes(leaderboardConfig.defaultPeriod) ? leaderboardConfig.defaultPeriod : 'daily';
}
function renderLeaderboardAdmin() {
  syncLeaderboardAdminSettings();
  document.querySelectorAll('[data-admin-leaderboard-period]').forEach(button => button.classList.toggle('active', button.dataset.adminLeaderboardPeriod === leaderboardAdminPeriod));
  const rows = leaderboardEntries
    .filter(entry => String(entry.period) === leaderboardAdminPeriod)
    .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0) || String(a.name || '').localeCompare(String(b.name || '')));
  byId('leaderboard-admin-list').innerHTML = rows.length ? rows.map((entry, index) =>
    '<article class="leaderboard-admin-row' + (entry.active === false ? ' is-hidden' : '') + '"><div class="leaderboard-admin-rank">#' + (index + 1) + '</div><div class="leaderboard-admin-copy"><strong>' + escapeHtml(entry.name || 'Tanpa nama') + '</strong><span>' + leaderboardPeriodLabel(entry.period) + (entry.active === false ? ' • Disorok daripada pelanggan' : ' • Dipaparkan') + '</span></div><div class="leaderboard-admin-amount">' + leaderboardAdminMoney(entry.amount) + '</div><div class="leaderboard-admin-actions"><button type="button" class="visibility' + (entry.active === false ? ' is-hidden' : '') + '" data-leaderboard-action="visibility" data-id="' + escapeHtml(entry.id) + '" title="' + (entry.active === false ? 'Unhide pelanggan' : 'Hide pelanggan') + '" aria-label="' + (entry.active === false ? 'Unhide ' : 'Hide ') + escapeHtml(entry.name || 'pelanggan') + '"><i class="fa-solid ' + (entry.active === false ? 'fa-eye' : 'fa-eye-slash') + '"></i></button><button type="button" data-leaderboard-action="edit" data-id="' + escapeHtml(entry.id) + '" title="Edit"><i class="fa-solid fa-pen"></i></button><button type="button" class="danger" data-leaderboard-action="delete" data-id="' + escapeHtml(entry.id) + '" title="Padam"><i class="fa-solid fa-trash"></i></button></div></article>'
  ).join('') : '<div class="empty">Belum ada ranking ' + leaderboardPeriodLabel(leaderboardAdminPeriod).toLowerCase() + '.</div>';
}
function resetLeaderboardEntryForm() {
  byId('leaderboard-entry-form').reset();
  byId('leaderboard-entry-id').value = '';
  byId('leaderboard-entry-period').value = leaderboardAdminPeriod;
  byId('cancel-leaderboard-edit').hidden = true;
  byId('save-leaderboard-entry').innerHTML = '<i class="fa-solid fa-plus"></i> Tambah ranking';
}
function editLeaderboardEntry(id) {
  const entry = leaderboardEntries.find(item => item.id === id);
  if (!entry) return notify('Rekod leaderboard tidak dijumpai.', true);
  byId('leaderboard-entry-id').value = entry.id;
  byId('leaderboard-entry-name').value = entry.name || '';
  byId('leaderboard-entry-amount').value = Number(entry.amount || 0);
  byId('leaderboard-entry-period').value = entry.period || 'daily';
  byId('cancel-leaderboard-edit').hidden = false;
  byId('save-leaderboard-entry').innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan perubahan';
  byId('leaderboard-entry-name').focus();
}

byId('save-leaderboard-settings').addEventListener('click', async event => {
  const button = event.currentTarget;
  const value = {
    active: byId('leaderboard-enabled').checked,
    title: byId('leaderboard-admin-title').value.trim() || 'Top Pelanggan H4SX',
    subtitle: byId('leaderboard-admin-subtitle').value.trim() || 'Terima kasih kepada pelanggan yang terus menyokong H4SX STORE.',
    defaultPeriod: byId('leaderboard-default-period').value,
    updatedAt: firebase.database.ServerValue.TIMESTAMP
  };
  setBusy(button, true, 'Menyimpan...');
  try { await saveStorePath('config/customerLeaderboard/config', value, 'Tetapan leaderboard disimpan.', 'Ubah tetapan leaderboard'); }
  catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

byId('leaderboard-entry-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  const id = byId('leaderboard-entry-id').value.trim() || database.ref(ROOT + '/config/customerLeaderboard/entries').push().key;
  const name = byId('leaderboard-entry-name').value.trim();
  const amount = Number(byId('leaderboard-entry-amount').value);
  const period = byId('leaderboard-entry-period').value;
  if (!name) return notify('Masukkan nama pelanggan.', true);
  if (!Number.isFinite(amount) || amount < 0) return notify('Jumlah spend tidak sah.', true);
  if (!['daily','weekly','monthly'].includes(period)) return notify('Tempoh leaderboard tidak sah.', true);
  const previous = leaderboardEntries.find(entry => entry.id === id);
  const value = { name:name.slice(0,60), amount:Math.round(amount * 100) / 100, period, active:previous ? previous.active !== false : true, createdAt:previous?.createdAt || firebase.database.ServerValue.TIMESTAMP, updatedAt:firebase.database.ServerValue.TIMESTAMP };
  let saved = false;
  setBusy(button, true, previous ? 'Menyimpan...' : 'Menambah...');
  try {
    await saveStorePath('config/customerLeaderboard/entries/' + id, value, previous ? 'Ranking dikemas kini.' : 'Pelanggan ditambah ke leaderboard.', previous ? 'Edit ranking ' + name : 'Tambah ranking ' + name);
    leaderboardAdminPeriod = period;
    saved = true;
  } catch (error) { notify(error.message, true); }
  finally {
    setBusy(button, false);
    if (saved) resetLeaderboardEntryForm();
  }
});

byId('cancel-leaderboard-edit').addEventListener('click', resetLeaderboardEntryForm);
document.querySelectorAll('[data-admin-leaderboard-period]').forEach(button => button.addEventListener('click', () => {
  leaderboardAdminPeriod = button.dataset.adminLeaderboardPeriod;
  resetLeaderboardEntryForm();
  renderLeaderboardAdmin();
}));
byId('leaderboard-admin-list').addEventListener('click', async event => {
  const button = event.target.closest('[data-leaderboard-action]');
  if (!button) return;
  const id = button.dataset.id;
  if (button.dataset.leaderboardAction === 'edit') return editLeaderboardEntry(id);
  const entry = leaderboardEntries.find(item => item.id === id);
  if (button.dataset.leaderboardAction === 'visibility' && entry) {
    const nextActive = entry.active === false;
    setBusy(button, true, '');
    try {
      await saveStorePath('config/customerLeaderboard/entries/' + id + '/active', nextActive, nextActive ? 'Pelanggan dipaparkan semula.' : 'Pelanggan disorok daripada leaderboard.', (nextActive ? 'Unhide ' : 'Hide ') + entry.name);
    } catch (error) { notify(error.message, true); }
    finally { setBusy(button, false); }
    return;
  }
  if (button.dataset.leaderboardAction !== 'delete' || !entry || !confirm('Padam ' + entry.name + ' daripada leaderboard?')) return;
  setBusy(button, true, '');
  try {
    await saveStorePath('config/customerLeaderboard/entries/' + id, null, 'Rekod leaderboard dipadam.', 'Padam ranking ' + entry.name);
    if (byId('leaderboard-entry-id').value === id) resetLeaderboardEntryForm();
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

function isAdminCatalogItemVisible(item = {}) {
  return item.active !== false && String(item.active).toLowerCase() !== 'false' && item.hidden !== true && String(item.hidden).toLowerCase() !== 'true';
}

function renderProducts() {
  const q = byId('product-search').value.trim().toLowerCase();
  const filtered = products.map((item, index) => ({ item, index })).filter(({ item }) => [item.id,item.name,item.game,item.gameGroup,item.platform,item.subcategory].join(' ').toLowerCase().includes(q));
  byId('product-list').innerHTML = filtered.length ? filtered.map(({ item, index }) => {
    const image = item.poster || item.image || item.img || item.thumbnail || '';
    const media = image && !/\.(mp4|webm|mov)(\?|#|$)/i.test(image)
      ? '<img src="' + escapeHtml(image) + '" alt="" loading="lazy">'
      : '<span class="item-placeholder"><i class="fa-solid fa-box"></i></span>';
    const position = {top:'Atas', middle:'Tengah', bottom:'Bawah'}[item.displayPosition] || 'Tengah';
    const pin = item.pinned === true || String(item.pinned).toLowerCase() === 'true' ? ' • <b><i class="fa-solid fa-thumbtack"></i> Pin</b>' : '';
    const visible = isAdminCatalogItemVisible(item);
    return '<article class="item-row' + (visible ? '' : ' is-hidden-item') + '">' + media + '<div class="item-copy"><strong>' + escapeHtml(item.name || 'Tanpa nama') + '</strong><span>#' + escapeHtml(item.id) + ' • ' + escapeHtml(item.game || item.gameGroup || '-') + ' • <b>RM' + Number(item.price || 0).toFixed(2) + '</b> • Stok ' + escapeHtml(item.stock ?? '-') + ' • Posisi ' + position + pin + '</span><span class="visibility-state' + (visible ? '' : ' off') + '">' + (visible ? 'DIPAPARKAN' : 'DISEMBUNYIKAN') + '</span></div><div class="row-actions"><button class="visibility-action" data-action="toggle-product-visibility" data-index="' + index + '" title="' + (visible ? 'Sembunyikan produk' : 'Paparkan produk') + '"><i class="fa-solid ' + (visible ? 'fa-eye-slash' : 'fa-eye') + '"></i></button><button data-action="edit-product" data-index="' + index + '" title="Edit"><i class="fa-solid fa-pen"></i></button><button data-action="duplicate-product" data-index="' + index + '" title="Duplicate"><i class="fa-solid fa-copy"></i></button><button class="danger" data-action="delete-product" data-index="' + index + '" title="Padam"><i class="fa-solid fa-trash"></i></button></div></article>';
  }).join('') : '<div class="empty">Belum ada produk.</div>';
}

const ADMIN_GAME_EMOJI_PRESETS = {
  cube:'roblox-cube', fruit:'game-fruit', fishing:'game-fishing', home:'home', trophy:'customers'
};
function adminGameEmojiChoice(name, choice) {
  if (choice !== 'auto') return choice;
  if (/blox\s*fruits?/i.test(name)) return 'fruit';
  if (/fish\s*it/i.test(name)) return 'fishing';
  if (/brookhaven/i.test(name)) return 'home';
  if (/robux|roblox/i.test(name)) return 'cube';
  return 'none';
}
function adminGameEmojiImages(value) {
  const url = String(value || '').trim();
  if (!/^https:\/\/[^\s]+$/i.test(url)) return [];
  const emoji = url.match(/^https:\/\/(?:www\.)?emoji\.gg\/emoji\/([a-z0-9-]+)\/?(?:[?#].*)?$/i)
    || url.match(/^https:\/\/cdn3\.emoji\.gg\/emojis\/([a-z0-9-]+)\.(?:gif|png|webp)(?:[?#].*)?$/i);
  return emoji ? ['/api/emoji?name=' + encodeURIComponent(emoji[1])] : [url];
}
function loadAdminEmojiPreview(preview, label, urls) {
  const image = preview.querySelector('img');
  const status = preview.querySelector('small');
  preview.querySelector('strong').textContent = label;
  image.onload = null;
  image.onerror = null;
  image.hidden = true;
  image.removeAttribute('src');
  if (!urls.length) {
    status.textContent = 'Tiada emoji dipilih';
    return;
  }
  let index = 0;
  image.onload = () => { image.hidden = false; status.textContent = 'Contoh paparan'; };
  image.onerror = () => {
    index += 1;
    if (index < urls.length) image.src = urls[index];
    else { image.hidden = true; status.textContent = 'Emoji gagal dimuat. Semak pautan gambar.'; }
  };
  status.textContent = 'Memuatkan preview emoji...';
  image.src = urls[index];
}
function syncProductEmojiPreview(field) {
  const isName = field === 'name';
  const inputId = isName ? 'p-name-emoji' : 'p-subcategory-emoji';
  const previewId = isName ? 'p-name-emoji-preview' : 'p-subcategory-emoji-preview';
  const labelId = isName ? 'p-name' : 'p-subcategory';
  loadAdminEmojiPreview(byId(previewId), byId(labelId).value.trim() || (isName ? 'Nama produk' : 'Subcategory'), adminGameEmojiImages(byId(inputId).value));
}
const ADMIN_PRODUCT_BADGE_EMOJIS = ["badgeEmoji","stockEmoji","promoEmoji","videoEmoji","updatedEmoji","pinEmoji"];
function emojiInputId(key, prefix = 'p') { return prefix + '-' + key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()); }
function syncBadgeEmojiPreview(mode = 'product') {
  if (mode === 'game') {
    loadAdminEmojiPreview(byId('g-badge-emoji-preview'), byId('g-badge').value.trim() || 'Badge game', adminGameEmojiImages(byId('g-badge-emoji').value));
    return;
  }
  const labels = { badgeEmoji:byId('p-badge').value.trim() || 'Badge utama', stockEmoji:'Ready Stock / Habis', promoEmoji:'Promo', videoEmoji:'Video', updatedEmoji:'Tarikh kemas kini', pinEmoji:'PIN' };
  ADMIN_PRODUCT_BADGE_EMOJIS.forEach(key => {
    const id = emojiInputId(key);
    loadAdminEmojiPreview(byId(id + '-preview'), labels[key], adminGameEmojiImages(byId(id).value));
  });
}
function syncGameNameEmojiPreview() {
  const choice = byId('g-name-emoji').value;
  byId('g-name-emoji-url-wrap').hidden = choice !== 'custom';
  const preview = byId('g-name-emoji-preview');
  const name = byId('g-name').value.trim() || 'Nama game';
  const resolved = adminGameEmojiChoice(name, choice);
  const preset = ADMIN_GAME_EMOJI_PRESETS[resolved];
  const urls = preset ? ['assets/animated-nav/' + preset + '.webp']
    : (resolved === 'custom' ? adminGameEmojiImages(byId('g-name-emoji-url').value) : []);
  loadAdminEmojiPreview(preview, name, urls);
}
function renderGames() {
  const q = byId('game-search').value.trim().toLowerCase();
  const filtered = games.map((item, index) => ({ item, index })).filter(({ item }) => [item.name,item.platform,item.badge].join(' ').toLowerCase().includes(q));
  byId('game-list').innerHTML = filtered.length ? filtered.map(({ item, index }) => {
    const image = item.poster || item.image || item.img || '';
    const media = image && !/\.(mp4|webm|mov)(\?|#|$)/i.test(image)
      ? '<img src="' + escapeHtml(image) + '" alt="" loading="lazy">'
      : '<span class="item-placeholder"><i class="fa-solid fa-gamepad"></i></span>';
    const visible = isAdminCatalogItemVisible(item);
    return '<article class="item-row' + (visible ? '' : ' is-hidden-item') + '">' + media + '<div class="item-copy"><strong>' + escapeHtml(item.name || 'Tanpa nama') + '</strong><span>' + escapeHtml(item.platform || '-') + (item.badge ? ' • ' + escapeHtml(item.badge) : '') + (item.oos ? ' • <b>Soon</b>' : '') + '</span><span class="visibility-state' + (visible ? '' : ' off') + '">' + (visible ? 'DIPAPARKAN' : 'DISEMBUNYIKAN') + '</span></div><div class="row-actions"><button class="visibility-action" data-action="toggle-game-visibility" data-index="' + index + '" title="' + (visible ? 'Sembunyikan game' : 'Paparkan game') + '"><i class="fa-solid ' + (visible ? 'fa-eye-slash' : 'fa-eye') + '"></i></button><button data-action="edit-game" data-index="' + index + '" title="Edit"><i class="fa-solid fa-pen"></i></button><button data-action="duplicate-game" data-index="' + index + '" title="Duplicate"><i class="fa-solid fa-copy"></i></button><button class="danger" data-action="delete-game" data-index="' + index + '" title="Padam"><i class="fa-solid fa-trash"></i></button></div></article>';
  }).join('') : '<div class="empty">Belum ada game.</div>';
}

function promoSources(item) {
  if (Array.isArray(item?.promoCodes) && item.promoCodes.length) return item.promoCodes;
  const code = item?.promoCode || item?.discountCode || item?.code;
  if (!code) return [];
  return [{
    code,
    discount: item.promoDiscount ?? item.discount,
    type: item.promoType ?? item.type,
    usageLimit: item.promoUsageLimit ?? item.promoLimit ?? item.usageLimit,
    promoStartsAt: item.promoStartsAt ?? item.promoStartAt,
    promoExpiresAt: item.promoExpiresAt,
    promoDurationMinutes: item.promoDurationMinutes,
    promoRequirePhone: item.promoRequirePhone,
    active: item.promoActive
  }];
}

function promoGroups() {
  const map = new Map();
  products.forEach((product, productIndex) => promoSources(product).forEach(source => {
    const code = String(source?.code || source?.promoCode || '').trim().toUpperCase();
    if (!code) return;
    const merged = { ...product, ...source, code };
    if (!map.has(code)) map.set(code, { code, config: merged, targetIndices: [], targets: [] });
    const group = map.get(code);
    group.targetIndices.push(productIndex);
    group.targets.push({
      productIndex,
      variantIds: Array.isArray(source?.variantIds) ? source.variantIds.map(value => String(value)).filter(Boolean) : []
    });
  }));
  return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
}

function promoProductVariants(product) {
  const source = Array.isArray(product?.variants) ? product.variants : (Array.isArray(product?.types) ? product.types : []);
  return source.filter(Boolean).map((variant, index) => ({
    id: String(variant.id ?? variant.value ?? variant.name ?? index),
    name: String(variant.name ?? variant.label ?? ('Pilihan ' + (index + 1)))
  }));
}

function promoTargetKey(productIndex, variantId = '') {
  return String(productIndex) + '::' + String(variantId || '');
}

function promoTargetValue(productIndex, variantId = '') {
  return JSON.stringify({ productIndex, variantId: String(variantId || '') });
}

function parsePromoTarget(value) {
  try {
    const parsed = JSON.parse(value);
    const productIndex = Number(parsed.productIndex);
    if (!Number.isInteger(productIndex) || !products[productIndex]) return null;
    return { productIndex, variantId: String(parsed.variantId || '') };
  } catch (error) {
    return null;
  }
}

function promoDateValue(value) {
  const timestamp = Date.parse(String(value || ''));
  if (!Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp - new Date(timestamp).getTimezoneOffset() * 60000);
  return date.toISOString().slice(0, 16);
}

function promoRedeemLink(code) {
  const url = new URL('index.htm', location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('promo', String(code || '').trim().toUpperCase());
  url.searchParams.set('redeem', '1');
  return url.toString();
}

async function copyTextValue(value) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch (error) {}
  }
  const input = document.createElement('textarea');
  input.value = value;
  input.setAttribute('readonly', '');
  input.style.position = 'fixed';
  input.style.opacity = '0';
  document.body.appendChild(input);
  input.select();
  const copied = document.execCommand('copy');
  input.remove();
  if (!copied) throw new Error('Browser tidak membenarkan copy automatik.');
}

function renderPromos() {
  const list = byId('promo-list');
  if (!list) return;
  const groups = promoGroups();
  list.innerHTML = groups.length ? groups.map(group => {
    const config = group.config;
    const amount = Number(config.discount ?? config.promoDiscount ?? 0);
    const type = String(config.type ?? config.promoType ?? 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
    const limit = Math.max(1, Number(config.usageLimit ?? config.promoUsageLimit ?? config.promoLimit ?? 1));
    const starts = Date.parse(String(config.promoStartsAt ?? config.promoStartAt ?? ''));
    const expires = Date.parse(String(config.promoExpiresAt || ''));
    const active = !(config.active === false || config.promoActive === false || String(config.active).toLowerCase() === 'false');
    const now = Date.now();
    const status = !active ? 'Tidak aktif' : (Number.isFinite(starts) && now < starts ? 'Belum mula' : (Number.isFinite(expires) && now >= expires ? 'Tamat' : 'Aktif'));
    const targetNames = group.targets.map(target => {
      const product = products[target.productIndex];
      const productName = product?.name || ('#' + product?.id);
      if (!target.variantIds.length) return productName + ' (semua variant)';
      const variants = promoProductVariants(product);
      const names = target.variantIds.map(id => variants.find(variant => variant.id === id)?.name || id);
      return productName + ' (' + names.join(', ') + ')';
    }).join(', ');
    const encoded = encodeURIComponent(group.code);
    return '<article class="item-row promo-row"><span class="item-placeholder"><i class="fa-solid fa-ticket"></i></span><div class="item-copy"><strong>' + escapeHtml(group.code) + '<em class="promo-status' + (status === 'Aktif' ? '' : ' off') + '">' + status + '</em></strong><span>' + (type === 'fixed' ? 'RM' + amount.toFixed(2) : amount + '%') + ' • Had ' + limit + ' orang • ' + group.targets.length + ' sasaran</span><span>' + escapeHtml(targetNames) + '</span></div><div class="row-actions"><button class="publish" data-action="copy-promo-link" data-code="' + encoded + '" title="Copy link auto redeem"><i class="fa-solid fa-link"></i></button><button data-action="edit-promo" data-code="' + encoded + '" title="Edit"><i class="fa-solid fa-pen"></i></button><button class="danger" data-action="delete-promo" data-code="' + encoded + '" title="Padam"><i class="fa-solid fa-trash"></i></button></div></article>';
  }).join('') : '<div class="empty">Belum ada promo code. Tekan “Promo baru” untuk buat satu.</div>';
}

function openPromoEditor(code = '') {
  const group = code ? promoGroups().find(item => item.code === code) : null;
  const config = group?.config || {};
  editingPromoCode = group?.code || '';
  byId('promo-title').textContent = group ? 'Edit ' + group.code : 'Promo baru';
  byId('promo-code').value = group?.code || '';
  byId('promo-type').value = String(config.type ?? config.promoType ?? 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
  byId('promo-discount').value = config.discount ?? config.promoDiscount ?? '';
  byId('promo-limit').value = config.usageLimit ?? config.promoUsageLimit ?? config.promoLimit ?? 1;
  byId('promo-starts').value = promoDateValue(config.promoStartsAt ?? config.promoStartAt);
  byId('promo-expires').value = promoDateValue(config.promoExpiresAt);
  byId('promo-duration').value = config.promoDurationMinutes ?? config.durationMinutes ?? '';
  byId('promo-active').checked = !(config.active === false || config.promoActive === false || String(config.active).toLowerCase() === 'false');
  byId('promo-phone').checked = config.promoRequirePhone === true || String(config.promoRequirePhone).toLowerCase() === 'true';
  const selected = new Set();
  (group?.targets || []).forEach(target => {
    if (target.variantIds.length) target.variantIds.forEach(variantId => selected.add(promoTargetKey(target.productIndex, variantId)));
    else selected.add(promoTargetKey(target.productIndex));
  });
  byId('promo-products').innerHTML = products.map((product, index) => {
    const variants = promoProductVariants(product);
    const allKey = promoTargetKey(index);
    const allOption = '<option value="' + escapeHtml(promoTargetValue(index)) + '"' + (selected.has(allKey) ? ' selected' : '') + '>#' + escapeHtml(product.id) + ' — ' + escapeHtml(product.name || 'Tanpa nama') + (variants.length ? ' — SEMUA VARIANT' : '') + '</option>';
    const variantOptions = variants.map(variant => {
      const key = promoTargetKey(index, variant.id);
      return '<option value="' + escapeHtml(promoTargetValue(index, variant.id)) + '"' + (selected.has(key) ? ' selected' : '') + '>　↳ ' + escapeHtml(variant.name) + ' sahaja</option>';
    }).join('');
    return allOption + variantOptions;
  }).join('');
  byId('promo-modal').hidden = false;
}

function closePromoEditor() {
  byId('promo-modal').hidden = true;
  editingPromoCode = '';
}

function clearLegacyPromo(item, code) {
  const directCode = String(item.promoCode || item.discountCode || item.code || '').trim().toUpperCase();
  if (directCode !== code) return;
  ['promoCode','discountCode','promoDiscount','discount','promoUsageLimit','promoLimit','usageLimit','promoExpiresAt','promoStartsAt','promoStartAt','promoDurationMinutes','promoRequirePhone','promoActive'].forEach(key => delete item[key]);
}

async function removePromo(code) {
  const next = JSON.parse(JSON.stringify(products));
  next.forEach(item => {
    if (Array.isArray(item.promoCodes)) {
      item.promoCodes = item.promoCodes.filter(entry => String(entry?.code || entry?.promoCode || '').trim().toUpperCase() !== code);
      if (!item.promoCodes.length) delete item.promoCodes;
    }
    clearLegacyPromo(item, code);
  });
  await saveArray('inventory', next, 'Promo ' + code + ' dipadam.');
}

async function runButtonOperation(button, label, operation) {
  setBusy(button, true, label);
  try {
    await operation();
  } catch (error) {
    notify(error?.message || 'Operasi gagal. Cuba semula.', true);
  } finally {
    setBusy(button, false);
  }
}

function debounceRender(fn, delay = 140) {
  let timer = 0;
  return () => { clearTimeout(timer); timer = setTimeout(fn, delay); };
}
byId('product-search').addEventListener('input', debounceRender(renderProducts));
byId('game-search').addEventListener('input', debounceRender(renderGames));
byId('new-product').addEventListener('click', () => openProductEditor());
byId('new-game').addEventListener('click', () => openGameEditor());
byId('new-promo').addEventListener('click', () => openPromoEditor());
byId('new-voucher')?.addEventListener('click', () => openVoucherEditor());
byId('voucher-close')?.addEventListener('click', closeVoucherEditor);
byId('voucher-cancel')?.addEventListener('click', closeVoucherEditor);
byId('voucher-modal')?.addEventListener('click', event => { if (event.target === byId('voucher-modal')) closeVoucherEditor(); });
byId('promo-close').addEventListener('click', closePromoEditor);
byId('promo-cancel').addEventListener('click', closePromoEditor);
byId('promo-modal').addEventListener('click', event => { if (event.target === byId('promo-modal')) closePromoEditor(); });
byId('promo-select-all').addEventListener('click', () => Array.from(byId('promo-products').options).forEach(option => { option.selected = true; }));
byId('promo-clear-all').addEventListener('click', () => Array.from(byId('promo-products').options).forEach(option => { option.selected = false; }));

byId('promo-form').addEventListener('submit', async event => {
  event.preventDefault();
  const code = byId('promo-code').value.trim().toUpperCase().replace(/\s+/g, '');
  const discount = Number(byId('promo-discount').value);
  const type = byId('promo-type').value;
  const selectedTargets = Array.from(byId('promo-products').selectedOptions).map(option => parsePromoTarget(option.value)).filter(Boolean);
  if (!code) return notify('Masukkan kod promo.', true);
  if (!selectedTargets.length) return notify('Pilih sekurang-kurangnya satu produk atau variant.', true);
  if (!Number.isFinite(discount) || discount <= 0 || (type === 'percent' && discount > 100)) return notify('Nilai diskaun tidak sah.', true);
  const startsValue = byId('promo-starts').value;
  const expiresValue = byId('promo-expires').value;
  const startsAt = startsValue ? new Date(startsValue).toISOString() : '';
  const expiresAt = expiresValue ? new Date(expiresValue).toISOString() : '';
  if (startsAt && expiresAt && Date.parse(expiresAt) <= Date.parse(startsAt)) return notify('Waktu tamat mesti selepas waktu mula.', true);
  if (!editingPromoCode && promoGroups().some(group => group.code === code)) return notify('Kod promo ini sudah ada. Tekan ikon pensel untuk edit.', true);
  const promo = compact({ code, type, discount, usageLimit:Math.max(1, Math.floor(Number(byId('promo-limit').value) || 1)), active:byId('promo-active').checked, promoStartsAt:startsAt, promoExpiresAt:expiresAt, promoDurationMinutes:numberOrBlank(byId('promo-duration').value), promoRequirePhone:byId('promo-phone').checked });
  const next = JSON.parse(JSON.stringify(products));
  const oldCode = editingPromoCode || code;
  next.forEach(item => {
    if (Array.isArray(item.promoCodes)) item.promoCodes = item.promoCodes.filter(entry => String(entry?.code || entry?.promoCode || '').trim().toUpperCase() !== oldCode && String(entry?.code || entry?.promoCode || '').trim().toUpperCase() !== code);
    clearLegacyPromo(item, oldCode);
  });
  const targetScopes = new Map();
  selectedTargets.forEach(target => {
    if (!targetScopes.has(target.productIndex)) targetScopes.set(target.productIndex, new Set());
    const scope = targetScopes.get(target.productIndex);
    if (!target.variantId) { scope.clear(); scope.add(''); }
    else if (!scope.has('')) scope.add(target.variantId);
  });
  targetScopes.forEach((variantSet, index) => {
    const item = next[index];
    if (!item) return;
    item.promoCodes = Array.isArray(item.promoCodes) ? item.promoCodes : [];
    const variantIds = Array.from(variantSet).filter(Boolean);
    item.promoCodes.push(compact({ ...promo, variantIds: variantIds.length ? variantIds : null }));
    item.promoActive = true;
  });
  const button = event.submitter;
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveArray('inventory', next, 'Promo ' + code + ' disimpan realtime.');
    closePromoEditor();
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

function voucherStatus(voucher) {
  const active = !(voucher?.active === false || String(voucher?.active).toLowerCase() === 'false');
  if (!active) return 'Tidak aktif';
  const now = Date.now();
  const starts = Date.parse(String(voucher?.startsAt || ''));
  const expires = Date.parse(String(voucher?.expiresAt || ''));
  if (Number.isFinite(starts) && now < starts) return 'Belum mula';
  if (Number.isFinite(expires) && now >= expires) return 'Tamat';
  return 'Aktif';
}

function renderVouchers() {
  const list = byId('voucher-list');
  if (!list) return;
  list.innerHTML = vouchers.length ? vouchers.map(voucher => {
    const code = String(voucher?.code || '').trim().toUpperCase();
    const type = String(voucher?.type || 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
    const discount = Number(voucher?.discount || 0);
    const minSpend = Number(voucher?.minSpend || 0);
    const limit = Math.max(0, Math.floor(Number(voucher?.usageLimit || 0)));
    const used = Math.max(0, Math.floor(Number(voucher?.usedCount || 0)));
    const status = voucherStatus(voucher);
    const active = status === 'Aktif' || status === 'Belum mula';
    const note = String(voucher?.note || '').trim();
    const tEmail = String(voucher?.targetEmail || '').trim();
    const tName = String(voucher?.targetName || '').trim();
    const tPhone = String(voucher?.targetPhone || '').trim();
    const targets = [tEmail, tName, tPhone].filter(Boolean);
    const encoded = encodeURIComponent(code);
    const meta = (type === 'fixed' ? 'RM' + discount.toFixed(2) : discount + '%') + ' • ' + (minSpend > 0 ? 'Min RM' + minSpend.toFixed(2) : 'Tiada min belanja') + ' • ' + (limit > 0 ? 'Had ' + used + '/' + limit : 'Tanpa had');
    const targetLine = targets.length ? '<span><i class="fa-solid fa-user-tag"></i> Khusus: ' + escapeHtml(targets.join(' / ')) + '</span>' : '<span><i class="fa-solid fa-globe"></i> Semua buyer</span>';
    return '<article class="item-row promo-row"><span class="item-placeholder"><i class="fa-solid fa-tags"></i></span><div class="item-copy"><strong>' + escapeHtml(code) + '<em class="promo-status' + (status === 'Aktif' ? '' : ' off') + '">' + status + '</em></strong><span>' + escapeHtml(meta) + '</span>' + targetLine + (note ? '<span>' + escapeHtml(note) + '</span>' : '') + '</div><div class="row-actions"><button class="publish" data-action="copy-voucher" data-code="' + encoded + '" title="Copy kod voucher"><i class="fa-solid fa-copy"></i></button><button data-action="toggle-voucher" data-code="' + encoded + '" title="' + (active ? 'Nyahaktif' : 'Aktifkan') + '"><i class="fa-solid fa-' + (active ? 'eye' : 'eye-slash') + '"></i></button><button data-action="edit-voucher" data-code="' + encoded + '" title="Edit"><i class="fa-solid fa-pen"></i></button><button class="danger" data-action="delete-voucher" data-code="' + encoded + '" title="Padam"><i class="fa-solid fa-trash"></i></button></div></article>';
  }).join('') : '<div class="empty">Belum ada voucher. Tekan “Voucher baru” untuk tambah.</div>';
}

function openVoucherEditor(code = '') {
  const voucher = code ? vouchers.find(item => String(item?.code || '').trim().toUpperCase() === code) : null;
  editingVoucherCode = voucher ? String(voucher.code || '').trim().toUpperCase() : '';
  byId('voucher-title').textContent = voucher ? 'Edit ' + editingVoucherCode : 'Voucher baru';
  byId('voucher-code').value = editingVoucherCode;
  byId('voucher-type').value = String(voucher?.type || 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
  byId('voucher-discount').value = voucher?.discount ?? '';
  byId('voucher-min-spend').value = voucher?.minSpend ?? 0;
  byId('voucher-limit').value = voucher?.usageLimit ?? 0;
  byId('voucher-starts').value = promoDateValue(voucher?.startsAt);
  byId('voucher-expires').value = promoDateValue(voucher?.expiresAt);
  byId('voucher-note').value = voucher?.note || '';
  if (byId('voucher-target-email')) byId('voucher-target-email').value = voucher?.targetEmail || '';
  if (byId('voucher-target-name')) byId('voucher-target-name').value = voucher?.targetName || '';
  if (byId('voucher-target-phone')) byId('voucher-target-phone').value = voucher?.targetPhone || '';
  byId('voucher-active').checked = !(voucher?.active === false || String(voucher?.active).toLowerCase() === 'false');
  byId('voucher-modal').hidden = false;
}

function closeVoucherEditor() {
  const modal = byId('voucher-modal');
  if (modal) modal.hidden = true;
  editingVoucherCode = '';
}

function normalizeLoginPhone(val) {
  let digits = String(val || '').replace(/\D+/g, '');
  if (digits.startsWith('60') && digits.length >= 10) digits = '0' + digits.slice(2);
  return digits;
}

async function hashLoginPhoneKey(rawPhone) {
  const digits = normalizeLoginPhone(rawPhone);
  if (!digits || digits.length < 9) return '';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('h4sx-phone-v1:' + digits));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  return 'p_' + digits;
}

function formatLoginDateTime(value) {
  const ts = Number(value);
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  try {
    return new Date(ts).toLocaleString('ms-MY', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch { return '—'; }
}

function renderLogins() {
  const list = byId('logins-list');
  if (!list) return;
  const countBadge = byId('login-user-count');
  const total = customerAccounts.length;
  const withPhone = customerAccounts.filter(c => Boolean(String(c.phone || '').trim())).length;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const loginToday = customerAccounts.filter(c => Number(c.lastLoginAt || 0) >= todayStart.getTime()).length;
  const lockCount = Object.keys(phoneLocks || {}).length;
  if (byId('login-stat-total')) byId('login-stat-total').textContent = String(total);
  if (byId('login-stat-phone')) byId('login-stat-phone').textContent = String(withPhone);
  if (byId('login-stat-today')) byId('login-stat-today').textContent = String(loginToday);
  if (byId('login-stat-locks')) byId('login-stat-locks').textContent = String(lockCount);
  if (countBadge) {
    countBadge.textContent = String(total);
    countBadge.hidden = total <= 0;
  }

  const q = String(byId('logins-search')?.value || '').trim().toLowerCase();
  const rows = customerAccounts.filter(c => {
    if (!q) return true;
    return [c.uid, c.fullName, c.name, c.email, c.phone, c.username].some(v => String(v || '').toLowerCase().includes(q));
  });

  list.innerHTML = rows.length ? rows.map(c => {
    const displayName = c.fullName || c.name || 'Tanpa nama';
    const googleSub = c.fullName && c.name && c.fullName !== c.name ? ' (Google: ' + c.name + ')' : '';
    const avatar = c.photoURL
      ? '<img src="' + escapeHtml(c.photoURL) + '" alt="" style="width:42px;height:42px;border-radius:12px;object-fit:cover;flex:0 0 42px;" referrerpolicy="no-referrer">'
      : '<span class="item-placeholder"><i class="fa-solid fa-user"></i></span>';
    const phoneTxt = c.phone ? c.phone : 'Belum isi';
    const joinedTxt = formatLoginDateTime(c.joinedAt || c.updatedAt || c.lastLoginAt);
    const lastTxt = formatLoginDateTime(c.lastLoginAt || c.updatedAt);
    const loginsTxt = Math.max(1, Math.floor(Number(c.loginCount || 1))) + '× login';
    const extras = [
      c.username ? 'Game: @' + c.username : '',
      c.birthday ? 'Lahir: ' + c.birthday : '',
      loginsTxt,
      c.orderCount ? c.orderCount + ' order' : ''
    ].filter(Boolean).join(' • ');
    const unlockBtn = c.phone
      ? '<button class="danger" data-action="unlock-phone" data-phone="' + encodeURIComponent(c.phone) + '" data-uid="' + escapeHtml(c.uid) + '" title="Lepas kunci nombor telefon"><i class="fa-solid fa-unlock-keyhole"></i></button>'
      : '';
    return '<article class="item-row promo-row">' + avatar +
      '<div class="item-copy">' +
      '<strong>' + escapeHtml(displayName + googleSub) + '<em class="promo-status' + (c.phone ? '' : ' off') + '">' + (c.phone ? 'No. Disimpan' : 'Tiada No.') + '</em></strong>' +
      '<span><i class="fa-regular fa-envelope"></i> ' + escapeHtml(c.email || 'Tiada email') + ' &nbsp;•&nbsp; <i class="fa-brands fa-whatsapp"></i> ' + escapeHtml(phoneTxt) + '</span>' +
      '<span><i class="fa-regular fa-calendar-plus"></i> Join: ' + escapeHtml(joinedTxt) + ' &nbsp;•&nbsp; <i class="fa-regular fa-clock"></i> Terakhir: ' + escapeHtml(lastTxt) + '</span>' +
      '<span>' + escapeHtml(extras) + '</span>' +
      '</div>' +
      '<div class="row-actions">' +
      '<button data-action="copy-uid" data-uid="' + escapeHtml(c.uid) + '" title="Copy UID"><i class="fa-solid fa-copy"></i></button>' +
      unlockBtn +
      '</div></article>';
  }).join('') : '<div class="empty">' + (q ? 'Tiada akaun sepadan dengan carian.' : 'Belum ada akaun pelanggan yang log masuk.') + '</div>';
}

async function releasePhoneLock(rawPhone, ownerUid = '') {
  if (!auth.currentUser) throw new Error('Sesi admin sudah tamat. Log masuk semula.');
  const normalized = normalizeLoginPhone(rawPhone);
  if (!normalized || normalized.length < 9) throw new Error('Masukkan nombor telefon yang sah (contoh: 0123456789).');
  const key = await hashLoginPhoneKey(normalized);
  if (!key) throw new Error('Gagal menjana kunci nombor.');
  const lockRef = database.ref(ROOT + '/customer_phone_locks/' + key);
  const lockSnap = await withTimeout(lockRef.once('value'), 'Semak kunci nombor');
  const lockVal = lockSnap.val();
  const targetUid = ownerUid || lockVal?.uid || customerAccounts.find(c => normalizeLoginPhone(c.phone) === normalized)?.uid || '';
  if (!lockVal && !targetUid) {
    throw new Error('Nombor ' + normalized + ' tiada dalam senarai kunci aktif.');
  }
  if (lockVal) {
    await withTimeout(lockRef.remove(), 'Lepas kunci nombor');
  }
  if (targetUid) {
    await withTimeout(database.ref(ROOT + '/customers/' + targetUid + '/profile/phone').remove(), 'Buang nombor dari akaun lama').catch(() => {});
  }
  notify('Kunci nombor ' + normalized + ' berjaya dilepaskan! Buyer boleh daftar pada akaun baharu.');
}

byId('logins-search')?.addEventListener('input', debounceRender(renderLogins));
byId('refresh-logins')?.addEventListener('click', async event => {
  const btn = event.currentTarget;
  await runButtonOperation(btn, 'Memuat...', async () => {
    const [custSnap, lockSnap] = await Promise.all([
      withTimeout(database.ref(ROOT + '/customers').once('value'), 'Muat akaun buyer'),
      withTimeout(database.ref(ROOT + '/customer_phone_locks').once('value'), 'Muat kunci nombor')
    ]);
    const custVal = custSnap.val() || {};
    customerAccounts = Object.entries(custVal).map(([uid, data]) => {
      const p = data?.profile || {};
      const orderCount = data?.orders && typeof data.orders === 'object' ? Object.keys(data.orders).length : 0;
      return {
        uid,
        fullName: String(p.fullName || '').trim(),
        name: String(p.name || '').trim(),
        email: String(p.email || '').trim(),
        phone: String(p.phone || '').trim(),
        username: String(p.username || '').trim(),
        birthday: String(p.birthday || '').trim(),
        photoURL: String(p.photoURL || '').trim(),
        joinedAt: Number(p.joinedAt || 0),
        lastLoginAt: Number(p.lastLoginAt || 0),
        updatedAt: Number(p.updatedAt || 0),
        loginCount: Number(p.loginCount || 0),
        orderCount
      };
    }).sort((a, b) => (b.lastLoginAt || b.updatedAt || b.joinedAt || 0) - (a.lastLoginAt || a.updatedAt || a.joinedAt || 0));
    phoneLocks = lockSnap.val() || {};
    renderLogins();
    notify('Sejarah log masuk dikemas kini.');
  });
});
byId('unlock-phone-btn')?.addEventListener('click', async event => {
  const input = byId('unlock-phone-input');
  const raw = String(input?.value || '').trim();
  if (!raw) return notify('Masukkan nombor telefon yang hendak dilepaskan.', true);
  if (!confirm('Lepaskan kunci nombor telefon "' + raw + '"?')) return;
  await runButtonOperation(event.currentTarget, 'Membuka...', async () => {
    await releasePhoneLock(raw);
    if (input) input.value = '';
  });
});

async function saveVouchers(nextList, message) {
  await saveStorePath('config/vouchers', nextList, message);
}

byId('voucher-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const code = byId('voucher-code').value.trim().toUpperCase().replace(/\s+/g, '');
  const type = byId('voucher-type').value === 'fixed' ? 'fixed' : 'percent';
  const discount = Number(byId('voucher-discount').value);
  const minSpend = Math.max(0, Number(byId('voucher-min-spend').value) || 0);
  const usageLimit = Math.max(0, Math.floor(Number(byId('voucher-limit').value) || 0));
  const startsValue = byId('voucher-starts').value;
  const expiresValue = byId('voucher-expires').value;
  const startsAt = startsValue ? new Date(startsValue).toISOString() : '';
  const expiresAt = expiresValue ? new Date(expiresValue).toISOString() : '';
  const note = byId('voucher-note').value.trim().slice(0, 120);
  const targetEmail = (byId('voucher-target-email')?.value || '').trim().toLowerCase().slice(0, 120);
  const targetName = (byId('voucher-target-name')?.value || '').trim().slice(0, 80);
  const targetPhone = (byId('voucher-target-phone')?.value || '').trim().slice(0, 24);
  const active = byId('voucher-active').checked;
  if (!code) return notify('Masukkan kod voucher.', true);
  if (!Number.isFinite(discount) || discount <= 0 || (type === 'percent' && discount > 100)) return notify('Nilai diskaun voucher tidak sah.', true);
  if (startsAt && expiresAt && Date.parse(expiresAt) <= Date.parse(startsAt)) return notify('Waktu tamat mesti selepas waktu mula.', true);
  const existingDuplicate = vouchers.some(item => {
    const c = String(item?.code || '').trim().toUpperCase();
    return c === code && c !== editingVoucherCode;
  });
  if (existingDuplicate) return notify('Kod voucher ini sudah ada. Tekan ikon pensel untuk edit.', true);
  const existing = editingVoucherCode ? vouchers.find(item => String(item?.code || '').trim().toUpperCase() === editingVoucherCode) : null;
  const entry = compact({
    code,
    type,
    discount,
    minSpend,
    usageLimit,
    usedCount: Math.max(0, Math.floor(Number(existing?.usedCount || 0))),
    active,
    startsAt,
    expiresAt,
    note,
    targetEmail,
    targetName,
    targetPhone,
    updatedAt: Date.now()
  });
  const next = vouchers.filter(item => {
    const c = String(item?.code || '').trim().toUpperCase();
    return c !== editingVoucherCode && c !== code;
  });
  next.unshift(entry);
  const button = event.submitter;
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveVouchers(next, 'Voucher ' + code + ' disimpan realtime.');
    closeVoucherEditor();
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

document.addEventListener('click', async event => {
  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;
  const index = Number(actionButton.dataset.index);
  const action = actionButton.dataset.action;
  if (action.endsWith('-draft')) {
    const draft = readDrafts().find(item => item.id === actionButton.dataset.draftId);
    if (!draft) return notify('Draft tidak dijumpai.', true);
    if (action === 'preview-draft') return showItemPreview(draft.mode, draft.item);
    if (action === 'edit-draft') {
      const targetIndex = draftTargetIndex(draft);
      return draft.mode === 'game'
        ? openGameEditor(draft.item, targetIndex >= 0 ? targetIndex : null, draft.id)
        : openProductEditor(draft.item, targetIndex >= 0 ? targetIndex : null, draft.id);
    }
    if (action === 'publish-draft') return publishDraft(draft, actionButton);
    if (action === 'delete-draft' && confirm('Buang draft "' + (draft.item?.name || '') + '"?')) {
      writeDrafts(readDrafts().filter(item => item.id !== draft.id));
      notify('Draft dibuang.');
    }
    return;
  }
  if (action === 'copy-promo-link') {
    const code = decodeURIComponent(actionButton.dataset.code || '');
    try {
      await copyTextValue(promoRedeemLink(code));
      notify('Link auto redeem ' + code + ' sudah dicopy.');
    } catch (error) { notify(error.message, true); }
    return;
  }
  if (action === 'edit-promo') return openPromoEditor(decodeURIComponent(actionButton.dataset.code || ''));
  if (action === 'delete-promo') {
    const code = decodeURIComponent(actionButton.dataset.code || '');
    if (confirm('Padam promo "' + code + '" daripada semua produk?')) {
      await runButtonOperation(actionButton, 'Memadam...', () => removePromo(code));
    }
    return;
  }
  if (action === 'copy-voucher') {
    const code = decodeURIComponent(actionButton.dataset.code || '');
    try {
      await copyTextValue(code);
      notify('Kod voucher ' + code + ' sudah dicopy.');
    } catch (error) { notify(error.message, true); }
    return;
  }
  if (action === 'toggle-voucher') {
    const code = decodeURIComponent(actionButton.dataset.code || '');
    const next = vouchers.map(item => String(item?.code || '').trim().toUpperCase() === code ? { ...item, active: item.active === false, updatedAt: Date.now() } : item);
    const target = next.find(item => String(item?.code || '').trim().toUpperCase() === code);
    if (!target) return notify('Voucher tidak dijumpai.', true);
    await runButtonOperation(actionButton, '...', () => saveVouchers(next, target.active ? 'Voucher ' + code + ' diaktifkan.' : 'Voucher ' + code + ' dinyahaktifkan.'));
    return;
  }
  if (action === 'edit-voucher') return openVoucherEditor(decodeURIComponent(actionButton.dataset.code || ''));
  if (action === 'copy-uid') {
    const uid = String(actionButton.dataset.uid || '').trim();
    try {
      await copyTextValue(uid);
      notify('UID ' + uid + ' sudah dicopy.');
    } catch (error) { notify(error.message, true); }
    return;
  }
  if (action === 'unlock-phone') {
    const rawPhone = decodeURIComponent(actionButton.dataset.phone || '');
    const uid = String(actionButton.dataset.uid || '').trim();
    if (confirm('Lepaskan kunci nombor telefon "' + rawPhone + '" supaya boleh didaftarkan pada akaun baharu?')) {
      await runButtonOperation(actionButton, 'Membuka...', () => releasePhoneLock(rawPhone, uid));
    }
    return;
  }
  if (action === 'delete-voucher') {
    const code = decodeURIComponent(actionButton.dataset.code || '');
    if (confirm('Padam voucher "' + code + '"?')) {
      const next = vouchers.filter(item => String(item?.code || '').trim().toUpperCase() !== code);
      await runButtonOperation(actionButton, 'Memadam...', () => saveVouchers(next, 'Voucher ' + code + ' dipadam.'));
    }
    return;
  }
  if (action === 'edit-product') return openProductEditor(products[index], index);
  if (action === 'toggle-product-visibility') {
    if (!products[index]) return notify('Produk tidak dijumpai.', true);
    const next = JSON.parse(JSON.stringify(products));
    next[index].active = !isAdminCatalogItemVisible(products[index]);
    if (next[index].active) delete next[index].hidden;
    await runButtonOperation(actionButton, '...', () => saveArray('inventory', next, next[index].active ? 'Produk dipaparkan semula.' : 'Produk disembunyikan daripada pelanggan.'));
    return;
  }
  if (action === 'duplicate-product') {
    if (!products[index]) return notify('Produk tidak dijumpai. Tunggu sync selesai dan cuba semula.', true);
    const copy = JSON.parse(JSON.stringify(products[index]));
    copy.id = nextProductId();
    copy.name = (copy.name || 'Produk') + ' Copy';
    return openProductEditor(copy, null);
  }
  if (action === 'delete-product' && confirm('Padam produk "' + (products[index]?.name || '') + '"?')) {
    const next = products.filter((_, i) => i !== index);
    await runButtonOperation(actionButton, 'Memadam...', () => saveArray('inventory', next, 'Produk dipadam.'));
    return;
  }
  if (action === 'edit-game') return openGameEditor(games[index], index);
  if (action === 'toggle-game-visibility') {
    if (!games[index]) return notify('Game tidak dijumpai.', true);
    const next = JSON.parse(JSON.stringify(games));
    next[index].active = !isAdminCatalogItemVisible(games[index]);
    if (next[index].active) delete next[index].hidden;
    await runButtonOperation(actionButton, '...', () => saveArray('games', next, next[index].active ? 'Game dipaparkan semula.' : 'Game dan produknya disembunyikan daripada pelanggan.'));
    return;
  }
  if (action === 'duplicate-game') {
    if (!games[index]) return notify('Game tidak dijumpai. Tunggu sync selesai dan cuba semula.', true);
    const copy = JSON.parse(JSON.stringify(games[index]));
    copy.name = (copy.name || 'Game') + ' Copy';
    return openGameEditor(copy, null);
  }
  if (action === 'delete-game' && confirm('Padam game "' + (games[index]?.name || '') + '"?')) {
    const next = games.filter((_, i) => i !== index);
    await runButtonOperation(actionButton, 'Memadam...', () => saveArray('games', next, 'Game dipadam.'));
  }
});

function nextProductId() {
  const used = new Set(products.map(item => Number(item.id)).filter(Number.isFinite));
  let id = 1;
  while (used.has(id)) id++;
  return id;
}

function readDrafts() { return readStoredList(DRAFT_STORAGE_KEY); }

function writeDrafts(drafts) {
  writeStoredList(DRAFT_STORAGE_KEY, drafts.slice(-30));
  renderDrafts();
}

function draftTargetIndex(draft) {
  if (draft.mode === 'product') {
    return products.findIndex(item => String(item.id) === String(draft.targetKey));
  }
  return games.findIndex(item => String(item.name || '').toLowerCase() === String(draft.targetKey || '').toLowerCase());
}

function renderDrafts() {
  const drafts = readDrafts().sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  const list = byId('draft-list');
  if (byId('draft-count')) byId('draft-count').textContent = drafts.length;
  if (!list) return;
  list.innerHTML = drafts.length ? drafts.map(draft => {
    const item = draft.item || {};
    const image = item.img || item.image || item.poster || '';
    const media = image && !/\.(mp4|webm|mov)(\?|#|$)/i.test(image)
      ? '<img src="' + escapeHtml(image) + '" alt="" loading="lazy">'
      : '<span class="item-placeholder"><i class="fa-solid ' + (draft.mode === 'game' ? 'fa-gamepad' : 'fa-box') + '"></i></span>';
    const date = new Date(draft.savedAt).toLocaleString('ms-MY', {day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
    return '<article class="item-row draft-row">' + media + '<div class="item-copy"><strong>' + escapeHtml(item.name || 'Draft tanpa nama') + '</strong><span>' + (draft.mode === 'game' ? 'Game' : 'Produk') + ' • Disimpan ' + escapeHtml(date) + '</span></div><div class="row-actions"><button data-action="preview-draft" data-draft-id="' + escapeHtml(draft.id) + '" title="Preview"><i class="fa-solid fa-eye"></i></button><button data-action="edit-draft" data-draft-id="' + escapeHtml(draft.id) + '" title="Edit"><i class="fa-solid fa-pen"></i></button><button class="publish" data-action="publish-draft" data-draft-id="' + escapeHtml(draft.id) + '" title="Publish"><i class="fa-solid fa-cloud-arrow-up"></i></button><button class="danger" data-action="delete-draft" data-draft-id="' + escapeHtml(draft.id) + '" title="Buang"><i class="fa-solid fa-trash"></i></button></div></article>';
  }).join('') : '<div class="empty">Belum ada draft. Buka editor produk atau game, kemudian tekan “Simpan Draft”.</div>';
}

function collectEditorPayload() {
  let extra;
  try { extra = JSON.parse(byId('extra-json').value || '{}'); }
  catch (error) { throw new Error('Field tambahan bukan JSON yang sah.'); }
  if (!extra || Array.isArray(extra) || typeof extra !== 'object') throw new Error('Field tambahan mesti object JSON.');
  if (editorMode === 'product') {
    const rawId = byId('p-id').value.trim();
    const id = /^\d+$/.test(rawId) ? Number(rawId) : rawId;
    if (id === '') throw new Error('ID produk diperlukan.');
    const duplicate = products.some((item, index) => index !== editingKey && String(item.id) === String(id));
    if (duplicate) throw new Error('ID produk sudah digunakan.');
    const isConsultation = byId('p-consultation').checked;
    const isPromoted = byId('p-promoted').checked;
    const promotedBy = byId('p-promoted-by').value.trim();
    const promoterPhone = byId('p-promoter-phone').value.trim();
    if (isPromoted && !promotedBy) throw new Error('Nama promoter diperlukan.');
    if (isPromoted && !normalizePromoterPhone(promoterPhone)) throw new Error('Nombor WhatsApp promoter tidak sah. Masukkan nombor telefon 8 hingga 15 digit.');
    const nameEmoji = byId('p-name-emoji').value.trim();
    const subcategoryEmoji = byId('p-subcategory-emoji').value.trim();
    const badgeEmojiValues = Object.fromEntries(ADMIN_PRODUCT_BADGE_EMOJIS.map(key => [key, byId(emojiInputId(key)).value.trim()]));
    if (nameEmoji && !adminGameEmojiImages(nameEmoji).length) throw new Error('URL emoji nama produk mesti HTTPS.');
    if (subcategoryEmoji && !adminGameEmojiImages(subcategoryEmoji).length) throw new Error('URL emoji subcategory mesti HTTPS.');
    if (Object.values(badgeEmojiValues).some(url => url && !adminGameEmojiImages(url).length)) throw new Error('URL emoji badge mesti HTTPS.');
    const cleanExtraImages = productExtraImages.map(u => String(u || '').trim()).filter(u => /^https?:\/\//i.test(u));
    const item = compact({ ...extra, id, name:byId('p-name').value.trim(), nameEmoji, subcategoryEmoji, ...badgeEmojiValues, game:byId('p-game').value.trim(), platform:byId('p-platform').value.trim(), subcategory:byId('p-subcategory').value.trim(), price:isConsultation ? null : numberOrBlank(byId('p-price').value), originalPrice:isConsultation ? null : numberOrBlank(byId('p-original-price').value), stock:numberOrBlank(byId('p-stock').value), sold:numberOrBlank(byId('p-sold').value), promoLabel:byId('p-badge').value.trim(), img:byId('p-img').value.trim(), images:cleanExtraImages.length ? cleanExtraImages : null, desc:byId('p-desc').value.trim(), active:byId('p-active').checked, pinned:byId('p-pinned').checked, displayPosition:byId('p-display-position').value, robloxUsernameLookup:byId('p-roblox-lookup').checked, promoted:isPromoted, promotedBy:promotedBy || null, promoterPhone:promoterPhone || null, consultation:isConsultation, whatsapp:isConsultation ? byId('p-whatsapp').value.trim() : null, consultationButton:isConsultation ? byId('p-consultation-button').value.trim() : null, consultationMessage:isConsultation ? byId('p-consultation-message').value.trim() : null, updatedAt:new Date().toISOString() });
    if (!item.name || !item.game) throw new Error('Nama produk dan game diperlukan.');
    if (!isConsultation && (!Number.isFinite(item.price) || item.price < 0)) throw new Error('Harga produk tidak sah.');
    return { mode:'product', item, index:editingKey, targetKey:editingKey === null ? '' : String(products[editingKey]?.id ?? '') };
  }
  const name = byId('g-name').value.trim();
  if (!name) throw new Error('Nama game diperlukan.');
  const duplicate = games.some((item, index) => index !== editingKey && String(item.name).toLowerCase() === name.toLowerCase());
  if (duplicate) throw new Error('Nama game sudah digunakan.');
  const isConsultation = byId('g-consultation').checked;
  const purchaseNoticeEnabled = byId('g-purchase-notice').checked;
  const purchaseNoticeTitle = byId('g-purchase-notice-title').value.trim();
  const purchaseNoticeBody = byId('g-purchase-notice-body').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n');
  if (purchaseNoticeEnabled && !purchaseNoticeBody) throw new Error('Isi sekurang-kurangnya satu baris untuk notis pembelian.');
  const nameEmojiChoice = byId('g-name-emoji').value;
  const nameEmoji = nameEmojiChoice === 'custom' ? byId('g-name-emoji-url').value.trim() : nameEmojiChoice;
  if (nameEmojiChoice === 'custom' && !/^https:\/\/[^\s]+$/i.test(nameEmoji)) throw new Error('Masukkan URL HTTPS emoji yang sah.');
  const badgeEmoji = byId('g-badge-emoji').value.trim();
  if (badgeEmoji && !adminGameEmojiImages(badgeEmoji).length) throw new Error('URL emoji badge game mesti HTTPS.');
  const item = compact({ ...extra, name, nameEmoji, badgeEmoji, platform:byId('g-platform').value.trim(), badge:byId('g-badge').value.trim(), oos:byId('g-oos').checked, active:byId('g-active').checked, showRobloxUsername:byId('g-show-roblox-username').checked, img:byId('g-img').value.trim(), purchaseNoticeEnabled, purchaseNoticeTitle:purchaseNoticeEnabled ? (purchaseNoticeTitle || 'Semak sebelum membuat pesanan') : null, purchaseNoticeBody:purchaseNoticeEnabled ? purchaseNoticeBody : null, consultation:isConsultation, whatsapp:isConsultation ? byId('g-whatsapp').value.trim() : null, consultationButton:isConsultation ? byId('g-consultation-button').value.trim() : null, consultationMessage:isConsultation ? byId('g-consultation-message').value.trim() : null, updatedAt:new Date().toISOString() });
  return { mode:'game', item, index:editingKey, targetKey:editingKey === null ? '' : String(games[editingKey]?.name ?? '') };
}

function uniqueTextOptions(values) {
  const seen = new Set();
  return values.map(value => String(value || '').trim()).filter(value => {
    const key = value.toLocaleLowerCase();
    if (!value || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function fillChoicePicker(id, values, placeholder) {
  const picker = byId(id);
  if (!picker) return;
  picker.innerHTML = '<option value="">' + escapeHtml(placeholder) + '</option>' + uniqueTextOptions(values).map(value => '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + '</option>').join('');
}

function selectPickerValue(id, value) {
  const picker = byId(id);
  if (!picker) return;
  const wanted = String(value || '').trim().toLocaleLowerCase();
  const option = Array.from(picker.options).find(item => item.value.trim().toLocaleLowerCase() === wanted);
  picker.value = option?.value || '';
}

function selectedProductGame() {
  const selected = byId('p-game').value.trim().toLocaleLowerCase();
  return games.find(game => String(game.name || '').trim().toLocaleLowerCase() === selected) || null;
}

function refreshClassificationOptions() {
  const gameNames = games.map(game => game.name);
  const platforms = games.map(game => game.platform);
  fillChoicePicker('p-game-picker', gameNames, 'Pilih game...');
  fillChoicePicker('g-name-picker', gameNames, 'Pilih game...');
  fillChoicePicker('p-platform-picker', platforms, 'Pilih platform...');
  fillChoicePicker('g-platform-picker', platforms, 'Pilih platform...');
  syncClassificationPickers();
}

function syncClassificationPickers() {
  selectPickerValue('p-game-picker', byId('p-game').value);
  selectPickerValue('p-platform-picker', byId('p-platform').value);
  selectPickerValue('g-name-picker', byId('g-name').value);
  selectPickerValue('g-platform-picker', byId('g-platform').value);
}

function syncPlatformFromProductGame() {
  const selectedGame = selectedProductGame();
  const detectedPlatform = String(selectedGame?.platform || '').trim();
  if (detectedPlatform) {
    byId('p-platform').value = detectedPlatform;
    selectPickerValue('p-platform-picker', detectedPlatform);
  }
}

byId('p-game').addEventListener('input', () => {
  selectPickerValue('p-game-picker', byId('p-game').value);
  syncPlatformFromProductGame();
});
byId('p-platform').addEventListener('input', () => selectPickerValue('p-platform-picker', byId('p-platform').value));
byId('g-name').addEventListener('input', () => { selectPickerValue('g-name-picker', byId('g-name').value); syncGameNameEmojiPreview(); });
byId('g-name-emoji').addEventListener('change', syncGameNameEmojiPreview);
byId('g-name-emoji-url').addEventListener('input', syncGameNameEmojiPreview);
byId('g-badge-emoji').addEventListener('input', () => syncBadgeEmojiPreview('game'));
byId('g-badge').addEventListener('input', () => syncBadgeEmojiPreview('game'));
ADMIN_PRODUCT_BADGE_EMOJIS.forEach(key => byId(emojiInputId(key)).addEventListener('input', () => syncBadgeEmojiPreview('product')));
byId('p-badge').addEventListener('input', () => syncBadgeEmojiPreview('product'));
  [['p-name-emoji','name'],['p-name','name'],['p-subcategory-emoji','subcategory'],['p-subcategory','subcategory']].forEach(([id, field]) => {
    byId(id).addEventListener('input', () => syncProductEmojiPreview(field));
  });
byId('g-platform').addEventListener('input', () => selectPickerValue('g-platform-picker', byId('g-platform').value));
byId('p-game-picker').addEventListener('change', event => {
  if (!event.currentTarget.value) return;
  byId('p-game').value = event.currentTarget.value;
  syncPlatformFromProductGame();
});
byId('p-platform-picker').addEventListener('change', event => {
  if (event.currentTarget.value) byId('p-platform').value = event.currentTarget.value;
});
byId('g-name-picker').addEventListener('change', event => {
  if (event.currentTarget.value) byId('g-name').value = event.currentTarget.value;
  syncGameNameEmojiPreview();
});
byId('g-platform-picker').addEventListener('change', event => {
  if (event.currentTarget.value) byId('g-platform').value = event.currentTarget.value;
});

function setEditorMode(mode) {
  const productActive = mode === 'product';
  const productFields = byId('product-fields');
  const gameFields = byId('game-fields');
  productFields.hidden = !productActive;
  gameFields.hidden = productActive;
  productFields.querySelectorAll('input,select,textarea,button').forEach(control => { control.disabled = !productActive; });
  gameFields.querySelectorAll('input,select,textarea,button').forEach(control => { control.disabled = productActive; });
}

function advanceAdminPreviewEmoji(image) {
  const next = image.dataset.fallbackPng || image.dataset.fallbackWebp;
  if (image.dataset.fallbackPng) image.dataset.fallbackPng = '';
  else image.dataset.fallbackWebp = '';
  if (next) image.src = next;
  else image.hidden = true;
}
function adminPreviewEmojiHTML(value) {
  const urls = adminGameEmojiImages(value);
  if (!urls.length) return '';
  return '<img class="inline-name-emoji" src="' + escapeHtml(urls[0]) + '" data-fallback-png="' + escapeHtml(urls[1] || '') + '" data-fallback-webp="' + escapeHtml(urls[2] || '') + '" alt="" onerror="advanceAdminPreviewEmoji(this)">';
}
function showItemPreview(mode, item) {
  const image = item.img || item.image || item.poster || '';
  const isVideo = /\.(mp4|webm|mov)(\?|#|$)/i.test(image);
  const media = image ? (isVideo ? '<video src="' + escapeHtml(image) + '" controls muted></video>' : '<img src="' + escapeHtml(image) + '" alt="">') : '<div class="preview-empty"><i class="fa-solid fa-image"></i><span>Tiada gambar</span></div>';
  byId('preview-title').textContent = item.name || (mode === 'game' ? 'Preview game' : 'Preview produk');
  const nameEmoji = adminPreviewEmojiHTML(item.nameEmoji);
  const subcategoryEmoji = mode === 'product' ? adminPreviewEmojiHTML(item.subcategoryEmoji) : '';
  byId('preview-content').innerHTML = '<article class="draft-preview">' + media + '<div><span class="preview-type">' + (mode === 'game' ? 'GAME' : 'PRODUK') + '</span><h3>' + nameEmoji + escapeHtml(item.name || 'Tanpa nama') + '</h3>' + (mode === 'product' ? '<strong>RM' + Number(item.price || 0).toFixed(2) + '</strong><small>Stok: ' + escapeHtml(item.stock ?? '-') + ' • ' + subcategoryEmoji + escapeHtml(item.subcategory || item.game || '-') + '</small>' : '<small>' + escapeHtml(item.platform || '-') + (item.oos ? ' • Soon' : '') + '</small>') + '<p>' + escapeHtml(item.desc || item.description || 'Tiada penerangan.') + '</p></div></article><details class="preview-json"><summary>Lihat data JSON</summary><pre>' + escapeHtml(JSON.stringify(item, null, 2)) + '</pre></details>';
  byId('preview-modal').hidden = false;
}

function saveCurrentDraft() {
  try {
    const payload = collectEditorPayload();
    const drafts = readDrafts();
    const existing = activeDraftId ? drafts.find(draft => draft.id === activeDraftId) : null;
    const record = { id:existing?.id || (Date.now() + '-' + Math.random().toString(36).slice(2, 8)), mode:payload.mode, targetKey:existing?.targetKey || payload.targetKey, item:payload.item, savedAt:new Date().toISOString() };
    const next = existing ? drafts.map(draft => draft.id === record.id ? record : draft) : [...drafts, record];
    activeDraftId = record.id;
    writeDrafts(next);
    notify('Draft disimpan. Website belum berubah.');
  } catch (error) { notify(error.message, true); }
}

function productPricePoints(item = {}) {
  const points = [];
  const base = Number(item.price);
  const source = Array.isArray(item.variants) ? item.variants : (Array.isArray(item.types) ? item.types : []);
  source.forEach((variant, index) => {
    const price = Number(variant?.price);
    if (!Number.isFinite(price) || price < 0) return;
    const id = String(variant?.id ?? variant?.name ?? index).trim().toLowerCase();
    points.push({ key:'variant:' + id, name:String(variant?.name || variant?.label || ('Variant ' + (index + 1))), price });
  });
  if (!points.length && Number.isFinite(base) && base >= 0) points.push({ key:'base', name:'', price:base });
  return points;
}

function detectProductPriceDrops(previous, next) {
  if (!previous || !next) return [];
  const before = new Map(productPricePoints(previous).map(point => [point.key, point]));
  return productPricePoints(next).map(point => {
    const old = before.get(point.key);
    return old && old.price - point.price >= 0.01
      ? { variantKey:point.key, variantName:point.name, oldPrice:old.price, newPrice:point.price }
      : null;
  }).filter(Boolean);
}

async function publishPriceDropAlerts(item, drops) {
  if (!auth.currentUser) return;
  const now = Date.now();
  const productId = String(item.id);
  const currentPrices = new Map(productPricePoints(item).map(point => [point.key, point.price]));
  const ref = database.ref(ROOT + '/config/priceDropAlert');
  await withTimeout(ref.transaction(current => {
    const source = current && typeof current === 'object' ? current : {};
    let entries = Array.isArray(source.entries) ? source.entries.filter(Boolean) : [];
    if (!entries.length && source.productId && Number(source.oldPrice) > Number(source.newPrice)) {
      entries = [{ productId:String(source.productId), productName:String(source.productName || ''),
        variantKey:String(source.variantKey || (source.variantName ? 'variant:' + String(source.variantName).toLowerCase() : 'base')),
        variantName:String(source.variantName || ''), oldPrice:Number(source.oldPrice), newPrice:Number(source.newPrice),
        updatedAt:Number(source.updatedAt || now), expiresAt:Number(source.expiresAt || 0) }];
    }
    entries = entries.filter(entry => entry && Number(entry.oldPrice) > Number(entry.newPrice) && (!entry.expiresAt || Number(entry.expiresAt) > now));
    entries = entries.filter(entry => {
      if (String(entry.productId) !== productId) return true;
      if (drops.some(drop => drop.variantKey === String(entry.variantKey || 'base'))) return true;
      const currentPrice = currentPrices.get(String(entry.variantKey || 'base'));
      return currentPrice !== undefined && currentPrice < Number(entry.oldPrice) && Math.abs(currentPrice - Number(entry.newPrice)) < 0.01;
    });
    for (const drop of drops) {
      const key = productId + ':' + drop.variantKey;
      const existing = entries.find(entry => String(entry.productId) + ':' + String(entry.variantKey || 'base') === key);
      entries = entries.filter(entry => String(entry.productId) + ':' + String(entry.variantKey || 'base') !== key);
      entries.push({ productId, productName:String(item.name || 'Produk H4SX'), variantKey:drop.variantKey,
        variantName:String(drop.variantName || ''), oldPrice:Math.round((existing ? Math.max(Number(existing.oldPrice), drop.oldPrice) : drop.oldPrice) * 100) / 100,
        newPrice:Math.round(drop.newPrice * 100) / 100, updatedAt:now,
        expiresAt:now + (3 * 24 * 60 * 60 * 1000) });
    }
    entries.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    entries = entries.slice(0, 30);
    if (!drops.length && entries.length === (Array.isArray(source.entries) ? source.entries.filter(Boolean).length : (source.productId ? 1 : 0))) return;
    return { active:entries.length > 0, entries, updatedAt:now, updatedBy:auth.currentUser.email || 'admin' };
  }), 'Simpan Price Drop Alert');
}

async function publishPayload(payload, message) {
  if (payload.mode === 'product') {
    const next = [...products];
    const previous = payload.index === null || payload.index < 0 ? null : products[payload.index];
    const drops = detectProductPriceDrops(previous, payload.item);
    const baseDrop = drops.find(drop => drop.variantKey === 'base');
    if (baseDrop && !productPricePoints(payload.item).some(point => point.key !== 'base') && !(Number(payload.item.originalPrice) > baseDrop.newPrice)) payload.item.originalPrice = baseDrop.oldPrice;
    if (payload.index === null || payload.index < 0) next.push(payload.item); else next[payload.index] = payload.item;
    await saveArray('inventory', next, message || 'Produk dipublish ke website.');
    try {
      await publishPriceDropAlerts(payload.item, drops);
      if (drops.length) notify(drops.length + ' harga turun dikesan — dipaparkan selama 3 hari.');
    } catch (error) { notify('Produk disimpan, tetapi notis harga turun gagal: ' + error.message, true); }
  } else {
    const next = [...games];
    if (payload.index === null || payload.index < 0) next.push(payload.item); else next[payload.index] = payload.item;
    await saveArray('games', next, message || 'Game dipublish ke website.');
  }
}

async function publishDraft(draft, button) {
  const index = draftTargetIndex(draft);
  if (index < 0 && draft.targetKey) {
    if (!confirm('Item asal draft ini tidak dijumpai. Publish sebagai item baru?')) return;
  }
  const payload = { mode:draft.mode, item:draft.item, index:index >= 0 ? index : null };
  if (draft.mode === 'product' && payload.index === null && products.some(item => String(item.id) === String(draft.item.id))) return notify('ID produk draft sudah digunakan.', true);
  if (draft.mode === 'game' && payload.index === null && games.some(item => String(item.name).toLowerCase() === String(draft.item.name).toLowerCase())) return notify('Nama game draft sudah digunakan.', true);
  await runButtonOperation(button, 'Publish...', async () => {
    await publishPayload(payload, (draft.mode === 'game' ? 'Game' : 'Produk') + ' draft dipublish ke website.');
    writeDrafts(readDrafts().filter(item => item.id !== draft.id));
  });
}

byId('p-next-id').addEventListener('click', () => {
  const id = nextProductId();
  byId('p-id').value = id;
  notify('ID kosong #' + id + ' sudah dipilih.');
});

function openProductEditor(item = {}, index = null, draftId = '') {
  editorMode = 'product'; editingKey = index;
  activeDraftId = draftId;
  byId('editor-kicker').textContent = index === null ? 'PRODUK BARU' : 'EDIT PRODUK';
  byId('editor-title').textContent = item.name || 'Produk baru';
  setEditorMode('product');
  refreshClassificationOptions();
  byId('p-id').value = item.id ?? nextProductId(); byId('p-name').value = item.name || '';
  byId('p-game').value = item.game || item.gameGroup || '';
  byId('p-platform').value = item.platform || '';
  if (!byId('p-platform').value) syncPlatformFromProductGame();
  syncClassificationPickers();
  byId('p-subcategory').value = item.subcategory || ''; byId('p-badge').value = item.promoLabel || item.badge || '';
  byId('p-name-emoji').value = item.nameEmoji || '';
  byId('p-subcategory-emoji').value = item.subcategoryEmoji || '';
  ADMIN_PRODUCT_BADGE_EMOJIS.forEach(key => { byId(emojiInputId(key)).value = item[key] || ''; });
  syncBadgeEmojiPreview('product');
  syncProductEmojiPreview('name');
  syncProductEmojiPreview('subcategory');
  byId('p-display-position').value = ['top','middle','bottom'].includes(item.displayPosition) ? item.displayPosition : 'middle';
  byId('p-pinned').checked = item.pinned === true || String(item.pinned).toLowerCase() === 'true';
  byId('p-active').checked = isAdminCatalogItemVisible(item);
  byId('p-price').value = item.price ?? ''; byId('p-original-price').value = item.originalPrice ?? '';
  if (typeof resetProductProfitCalc === 'function') resetProductProfitCalc();
  byId('p-stock').value = item.stock ?? ''; byId('p-sold').value = item.sold ?? '';
  byId('p-roblox-lookup').checked = item.robloxUsernameLookup === true || String(item.robloxUsernameLookup).toLowerCase() === 'true';
  byId('p-promoted').checked = !(item.promoted === false || String(item.promoted).trim().toLowerCase() === 'false') && Boolean(item.promotedBy || item.promoterPhone);
  byId('p-promoted-by').value = item.promotedBy || '';
  byId('p-promoter-phone').value = item.promoterPhone || '';
  syncProductPromoter();
  byId('p-img').value = item.img || item.image || item.video || ''; byId('p-desc').value = item.desc || item.description || '';
  const consultation = readConsultation(item);
  byId('p-consultation').checked = consultation.enabled;
  byId('p-whatsapp').value = consultation.whatsapp;
  byId('p-consultation-button').value = consultation.buttonText;
  byId('p-consultation-message').value = consultation.message;
  syncProductConsultation();
  productImageFile = null;
  byId('p-image-file').value = '';
  setImagePreview('product', null, byId('p-img').value);
  byId('p-upload-status').textContent = 'PNG, JPG, WEBP atau GIF.';
  productExtraImages = Array.isArray(item.images) ? item.images.map(u => String(u || '').trim()).filter(u => /^https?:\/\//i.test(u)) : [];
  if (typeof renderProductExtraImages === 'function') renderProductExtraImages();
  const known = ['id','name','nameEmoji','subcategoryEmoji',...ADMIN_PRODUCT_BADGE_EMOJIS,'game','gameGroup','platform','subcategory','promoLabel','badge','price','originalPrice','stock','sold','img','image','images','video','desc','description','active','hidden','consultation','konsultasi','consult','whatsapp','phone','consultationButton','consultationMessage','robloxUsernameLookup','promoted','promotedBy','promoterPhone','pinned','displayPosition'];
  byId('extra-json').value = JSON.stringify(Object.fromEntries(Object.entries(item).filter(([key]) => !known.includes(key))), null, 2);
  if (typeof renderProfitVariants === 'function') renderProfitVariants(false);
  byId('editor-modal').hidden = false;
}

function openGameEditor(item = {}, index = null, draftId = '') {
  editorMode = 'game'; editingKey = index;
  activeDraftId = draftId;
  byId('editor-kicker').textContent = index === null ? 'GAME BARU' : 'EDIT GAME';
  byId('editor-title').textContent = item.name || 'Game baru';
  setEditorMode('game');
  refreshClassificationOptions();
  byId('g-name').value = item.name || ''; byId('g-platform').value = item.platform || '';
  const savedEmoji = String(item.nameEmoji || 'auto');
  byId('g-name-emoji').value = /^https:\/\//i.test(savedEmoji) ? 'custom' : savedEmoji;
  if (!byId('g-name-emoji').value) byId('g-name-emoji').value = 'auto';
  byId('g-name-emoji-url').value = /^https:\/\//i.test(savedEmoji) ? savedEmoji : '';
  syncGameNameEmojiPreview();
  syncClassificationPickers();
  byId('g-badge').value = item.badge || item.badgeTitle || ''; byId('g-oos').checked = item.oos === true;
  byId('g-badge-emoji').value = item.badgeEmoji || '';
  syncBadgeEmojiPreview('game');
  byId('g-active').checked = isAdminCatalogItemVisible(item);
  byId('g-show-roblox-username').checked = item.showRobloxUsername !== false && String(item.showRobloxUsername).toLowerCase() !== 'false';
  byId('g-img').value = item.img || item.image || item.video || '';
  const hasPurchaseNoticeSetting = Object.prototype.hasOwnProperty.call(item, 'purchaseNoticeEnabled');
  const useBrookhavenDefault = !hasPurchaseNoticeSetting && String(item.name || '').trim().toLowerCase() === 'brookhaven';
  byId('g-purchase-notice').checked = useBrookhavenDefault || item.purchaseNoticeEnabled === true || String(item.purchaseNoticeEnabled).toLowerCase() === 'true';
  byId('g-purchase-notice-title').value = item.purchaseNoticeTitle || (useBrookhavenDefault ? 'Semak sebelum membuat pesanan' : '');
  byId('g-purchase-notice-body').value = item.purchaseNoticeBody || (useBrookhavenDefault ? 'Setiap gamepass hanya boleh dimiliki sekali bagi satu akaun Roblox.\nSemak username dan profil penerima sebelum meneruskan pesanan.\nGamepass yang telah dihantar ke akaun pilihan tidak boleh dipindahkan atau dibayar balik.' : '');
  syncGamePurchaseNotice();
  const consultation = readConsultation(item);
  byId('g-consultation').checked = consultation.enabled;
  byId('g-whatsapp').value = consultation.whatsapp;
  byId('g-consultation-button').value = consultation.buttonText;
  byId('g-consultation-message').value = consultation.message;
  syncGameConsultation();
  gameImageFile = null;
  byId('g-image-file').value = '';
  setImagePreview('game', null, byId('g-img').value);
  byId('g-upload-status').textContent = 'PNG, JPG, WEBP atau GIF.';
  const known = ['name','nameEmoji','badgeEmoji','platform','badge','badgeTitle','oos','active','hidden','showRobloxUsername','img','image','video','purchaseNoticeEnabled','purchaseNoticeTitle','purchaseNoticeBody','consultation','konsultasi','consult','whatsapp','phone','consultationButton','consultationMessage'];
  byId('extra-json').value = JSON.stringify(Object.fromEntries(Object.entries(item).filter(([key]) => !known.includes(key))), null, 2);
  byId('editor-modal').hidden = false;
}

function closeEditor() { byId('editor-modal').hidden = true; editingKey = null; activeDraftId = ''; }
byId('editor-close').addEventListener('click', closeEditor);
byId('editor-cancel').addEventListener('click', closeEditor);
byId('editor-modal').addEventListener('click', event => { if (event.target === byId('editor-modal')) closeEditor(); });

byId('editor-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  setBusy(button, true, 'Publish...');
  try {
    const payload = collectEditorPayload();
    await publishPayload(payload);
    if (activeDraftId) writeDrafts(readDrafts().filter(draft => draft.id !== activeDraftId));
    closeEditor();
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

byId('editor-save-draft').addEventListener('click', saveCurrentDraft);
byId('editor-preview').addEventListener('click', () => {
  try {
    const payload = collectEditorPayload();
    showItemPreview(payload.mode, payload.item);
  } catch (error) { notify(error.message, true); }
});
byId('preview-close').addEventListener('click', () => { byId('preview-modal').hidden = true; });
byId('preview-ok').addEventListener('click', () => { byId('preview-modal').hidden = true; });
byId('preview-modal').addEventListener('click', event => { if (event.target === byId('preview-modal')) byId('preview-modal').hidden = true; });

byId('clear-drafts').addEventListener('click', () => {
  if (!readDrafts().length) return notify('Tiada draft untuk dibuang.', true);
  if (!confirm('Buang semua draft pada browser ini?')) return;
  writeDrafts([]);
  notify('Semua draft dibuang.');
});

function compact(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== '' && value !== null && value !== undefined));
}

function normalizeAdminWhatsAppLink(value) {
  const raw = String(value || '').trim();
  const linkMatch = raw.match(/https?:\/\/(?:www\.)?wa\.me\/([a-z0-9._-]+)/i);
  if (linkMatch) return 'https://wa.me/' + linkMatch[1];
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '60' + digits.slice(1);
  if (/^\d{8,15}$/.test(digits)) return 'https://wa.me/' + digits;
  const target = raw.replace(/^@/, '');
  return /^[a-z0-9._-]{3,64}$/i.test(target) ? 'https://wa.me/' + target : '';
}

async function saveArray(path, value, message) {
  await saveStorePath(path, value, message);
}

function writeConfigEditor() {
  byId('config-editor').value = JSON.stringify(storeConfig, null, 2);
  byId('main-whatsapp-number').value = storeConfig.whatsapp_link || storeConfig.whatsappLink || storeConfig.whatsapp_number || storeConfig.whatsappNumber || storeConfig.contact?.whatsapp || storeConfig.support?.whatsapp || '';
  byId('quick-open').checked = storeConfig.bukakedai !== false && String(storeConfig.bukakedai).toLowerCase() !== 'false';
  byId('quick-maintenance').checked = storeConfig.maintenance === true || String(storeConfig.maintenance).toLowerCase() === 'true';
  byId('quick-store-closed-notice').checked = storeConfig.store_closed_notice_visible !== false && String(storeConfig.store_closed_notice_visible).toLowerCase() !== 'false';
  const statusModeEl = byId('quick-status-mode');
  if (statusModeEl) {
    const rawMode = String(storeConfig.store_status_mode || 'auto').trim().toLowerCase();
    statusModeEl.value = ['auto','open','slow','closed'].includes(rawMode) ? rawMode : 'auto';
  }
  byId('quick-review-maintenance').checked = storeConfig.review_maintenance === true || String(storeConfig.review_maintenance).toLowerCase() === 'true';
  byId('quick-review-closed-notice').checked = storeConfig.review_closed_notice_visible !== false && String(storeConfig.review_closed_notice_visible).toLowerCase() !== 'false';
  byId('quick-reviews-area').checked = storeConfig.reviews_section_visible !== false && String(storeConfig.reviews_section_visible).toLowerCase() !== 'false';
  byId('quick-banner').checked = storeConfig.promo_banner_active === true || String(storeConfig.promo_banner_active).toLowerCase() === 'true';
  byId('quick-spotlight').checked = storeConfig.product_spotlight_enabled !== false && String(storeConfig.product_spotlight_enabled).toLowerCase() !== 'false';
  if (byId('quick-hide-review-times')) byId('quick-hide-review-times').checked = storeConfig.hide_review_times === true || String(storeConfig.hide_review_times).toLowerCase() === 'true';
  if (byId('quick-animated-brand')) byId('quick-animated-brand').checked = storeConfig.animated_brand_enabled !== false && String(storeConfig.animated_brand_enabled).toLowerCase() !== 'false';
  if (byId('tutorial-video-url')) byId('tutorial-video-url').value = storeConfig.tutorialVideoUrl || '';
  if (byId('tutorial-video-url-pc')) byId('tutorial-video-url-pc').value = storeConfig.tutorialVideoUrlPc || '';
  if (byId('hero-video-enabled')) byId('hero-video-enabled').checked = storeConfig.heroVideoEnabled !== false && String(storeConfig.heroVideoEnabled).toLowerCase() !== 'false';
  if (byId('hero-video-url')) byId('hero-video-url').value = storeConfig.heroVideoUrl || '';
  if (byId('hero-video-tag')) byId('hero-video-tag').value = storeConfig.heroVideoTag || '';
  if (byId('status-emoji-open')) byId('status-emoji-open').value = storeConfig.statusEmojiOpen || '';
  if (byId('status-emoji-slow')) byId('status-emoji-slow').value = storeConfig.statusEmojiSlow || '';
  if (byId('status-emoji-closed')) byId('status-emoji-closed').value = storeConfig.statusEmojiClosed || '';
  const websiteTheme = storeConfig.websiteTheme && typeof storeConfig.websiteTheme === 'object' ? storeConfig.websiteTheme : {};
  byId('market-logo-image').value = websiteTheme.logoImage || '';
  byId('market-logo-scale').value = Math.min(300, Math.max(100, Number(websiteTheme.logoScale) || 100));
  syncMarketLogoScale();
  showMarketLogoPreview();
  byId('market-primary-color').value = /^#[0-9a-f]{6}$/i.test(websiteTheme.primaryColor || '') ? websiteTheme.primaryColor : '#0ea5e9';
  byId('market-secondary-color').value = /^#[0-9a-f]{6}$/i.test(websiteTheme.secondaryColor || '') ? websiteTheme.secondaryColor : '#7c3aed';
  byId('market-accent-color').value = /^#[0-9a-f]{6}$/i.test(websiteTheme.accentColor || '') ? websiteTheme.accentColor : '#10b981';
  const announcement = storeConfig.announcement && typeof storeConfig.announcement === 'object' && !Array.isArray(storeConfig.announcement) ? storeConfig.announcement : {};
  byId('announcement-active').checked = announcement.active === true || String(announcement.active ?? storeConfig.announcement_active).toLowerCase() === 'true';
  byId('announcement-id').value = announcement.id ?? storeConfig.announcement_id ?? '';
  byId('announcement-kicker').value = announcement.kicker ?? announcement.subtitle ?? storeConfig.announcement_subtitle ?? 'MAKLUMAN H4SX';
  byId('announcement-title').value = announcement.title ?? storeConfig.announcement_title ?? '';
  byId('announcement-message').value = announcement.message ?? storeConfig.announcement_message ?? '';
  byId('announcement-image').value = announcement.image ?? storeConfig.announcement_image ?? '';
  byId('announcement-icon').value = announcement.icon ?? storeConfig.announcement_icon ?? 'fa-bullhorn';
  byId('announcement-button-text').value = announcement.buttonText ?? storeConfig.announcement_button_text ?? 'Saya faham';
  byId('announcement-button-link').value = announcement.buttonLink ?? storeConfig.announcement_button_link ?? '';
  byId('announcement-cooldown').value = String(announcement.cooldownDays ?? announcement.cooldown_days ?? storeConfig.announcement_cooldown_days ?? 3);
  if (!byId('announcement-cooldown').value) byId('announcement-cooldown').value = '3';
  const showDontShow = announcement.showDontShow ?? storeConfig.announcement_show_dont_show;
  byId('announcement-show-dont-show').checked = showDontShow === undefined || (showDontShow !== false && String(showDontShow).toLowerCase() !== 'false');
  byId('announcement-new-tab').checked = announcement.openNewTab === true || String(announcement.openNewTab ?? storeConfig.announcement_open_new_tab).toLowerCase() === 'true';
  const orderFlow = storeConfig.order_flow || storeConfig.orderFlow || {};
  byId('order-flow-enabled').checked = orderFlow.enabled === true || String(orderFlow.enabled).toLowerCase() === 'true';
  byId('order-flow-recipient').value = orderFlow.recipient || orderFlow.accountName || '';
  byId('order-flow-instructions').value = orderFlow.instructions || '';
  byId('order-flow-qr-url').value = orderFlow.qrImage || orderFlow.qr_image || orderFlow.qrUrl || '';
  setOrderQrPreview(byId('order-flow-qr-url').value);
}

byId('announcement-new-id').addEventListener('click', () => {
  const now = new Date();
  const stamp = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('')
    + '-' + [String(now.getHours()).padStart(2, '0'), String(now.getMinutes()).padStart(2, '0')].join('');
  byId('announcement-id').value = 'announcement-' + stamp;
});

function showMarketLogoPreview() {
  const preview = byId('market-logo-preview');
  const logoUrl = byId('market-logo-image').value.trim();
  preview.onerror = () => { preview.onerror = null; preview.src = 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png'; };
  preview.src = /^https:\/\//i.test(logoUrl) ? logoUrl : 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
}
function syncMarketLogoScale() {
  const scale = Math.min(300, Math.max(100, Number(byId('market-logo-scale').value) || 100));
  byId('market-logo-scale-value').textContent = scale + '%';
  byId('market-logo-preview').style.setProperty('--market-logo-preview-scale', String(scale / 100));
}
byId('market-logo-image').addEventListener('change', showMarketLogoPreview);
byId('market-logo-scale').addEventListener('input', syncMarketLogoScale);
function openThemePreview(mode = 'desktop') {
  const modal = byId('theme-preview-modal');
  const screen = byId('theme-preview-screen');
  const logo = byId('theme-preview-logo');
  const image = byId('theme-preview-image');
  const logoUrl = byId('market-logo-image').value.trim();
  const imageUrl = byId('announcement-image').value.trim();
  screen.classList.toggle('is-mobile', mode === 'mobile');
  screen.style.setProperty('--preview-primary', byId('market-primary-color').value);
  screen.style.setProperty('--preview-secondary', byId('market-secondary-color').value);
  screen.style.setProperty('--preview-accent', byId('market-accent-color').value);
  logo.src = /^https:\/\//i.test(logoUrl) ? logoUrl : 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
  logo.style.transform = 'scale(' + (Math.min(300, Math.max(100, Number(byId('market-logo-scale').value) || 100)) / 100) + ')';
  const hasImage = /^https:\/\//i.test(imageUrl);
  if (hasImage) image.src = imageUrl;
  else image.removeAttribute('src');
  byId('theme-preview-image-wrap').hidden = !hasImage;
  byId('theme-preview-kicker').textContent = (byId('announcement-active').checked ? '' : 'BELUM AKTIF · ') + (byId('announcement-kicker').value.trim() || 'MAKLUMAT H4SX');
  byId('theme-preview-announcement-title').textContent = byId('announcement-title').value.trim() || 'Tajuk announcement';
  const message = byId('announcement-message').value.trim();
  const text = new DOMParser().parseFromString(message, 'text/html').body.textContent?.trim();
  byId('theme-preview-message').textContent = text || 'Mesej announcement akan dipaparkan di sini.';
  byId('theme-preview-button').textContent = byId('announcement-button-text').value.trim() || 'Saya faham';
  modal.hidden = false;
  byId('theme-preview-close').focus();
}
function closeThemePreview() { byId('theme-preview-modal').hidden = true; }
document.querySelectorAll('[data-theme-preview]').forEach(button => button.addEventListener('click', () => openThemePreview(button.dataset.themePreview)));
document.querySelectorAll('[data-theme-preview-switch]').forEach(button => button.addEventListener('click', () => openThemePreview(button.dataset.themePreviewSwitch)));
byId('theme-preview-close').addEventListener('click', closeThemePreview);
byId('theme-preview-modal').addEventListener('click', event => { if (event.target === event.currentTarget) closeThemePreview(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !byId('theme-preview-modal').hidden) closeThemePreview(); });
byId('market-logo-upload').addEventListener('click', async event => {
  const button = event.currentTarget;
  const file = byId('market-logo-file').files?.[0];
  let savedKey = '';
  try { savedKey = localStorage.getItem(IMGBB_KEY_STORAGE) || ''; } catch (error) {}
  const key = byId('imgbb-api-key').value.trim() || savedKey;
  if (!key) return notify('Simpan API key ImgBB di bahagian Tetapan dahulu.', true);
  if (!file || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) return notify('Pilih fail gambar logo yang sah.', true);
  if (file.size > 32 * 1024 * 1024) return notify('Gambar logo melebihi had 32MB.', true);
  setBusy(button, true, 'Uploading...');
  try {
    const form = new FormData();
    form.append('image', file, file.name);
    form.append('name', 'h4sx-market-logo');
    const response = await fetchWithTimeout('https://api.imgbb.com/1/upload?key=' + encodeURIComponent(key), {method:'POST', body:form}, 45000);
    const result = await response.json();
    if (!response.ok || !result.success || !result.data?.url) throw new Error(result?.error?.message || 'Upload logo gagal.');
    byId('market-logo-image').value = result.data.display_url || result.data.url;
    showMarketLogoPreview();
    notify('Logo berjaya diupload. Tekan Simpan identiti market untuk paparkan di website.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

byId('save-market-theme').addEventListener('click', async event => {
  const button = event.currentTarget;
  const logoImage = byId('market-logo-image').value.trim();
  if (logoImage && !/^https:\/\//i.test(logoImage)) return notify('URL logo market mesti bermula dengan https://', true);
  const value = {
    ...(storeConfig.websiteTheme && typeof storeConfig.websiteTheme === 'object' ? storeConfig.websiteTheme : {}),
    logoImage,
    logoScale: Number(byId('market-logo-scale').value) || 100,
    primaryColor: byId('market-primary-color').value,
    secondaryColor: byId('market-secondary-color').value,
    accentColor: byId('market-accent-color').value
  };
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveStorePath('config/websiteTheme', value, 'Logo dan warna market sudah disimpan.');
    const current = JSON.parse(byId('config-editor').value || '{}');
    current.websiteTheme = value;
    byId('config-editor').value = JSON.stringify(current, null, 2);
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

byId('save-announcement').addEventListener('click', async event => {
  const button = event.currentTarget;
  const value = {
    active: byId('announcement-active').checked,
    id: byId('announcement-id').value.trim(),
    kicker: byId('announcement-kicker').value.trim(),
    title: byId('announcement-title').value.trim(),
    message: byId('announcement-message').value.trim(),
    image: byId('announcement-image').value.trim(),
    icon: byId('announcement-icon').value.trim() || 'fa-bullhorn',
    buttonText: byId('announcement-button-text').value.trim() || 'Saya faham',
    buttonLink: byId('announcement-button-link').value.trim(),
    cooldownDays: Number(byId('announcement-cooldown').value) || 3,
    showDontShow: byId('announcement-show-dont-show').checked,
    openNewTab: byId('announcement-new-tab').checked
  };
  if (value.active && !value.id) return notify('Masukkan ID banner atau tekan “ID baru”.', true);
  if (value.active && !value.title) return notify('Masukkan tajuk announcement.', true);
  if (value.image && !/^https:\/\//i.test(value.image)) return notify('URL gambar mesti bermula dengan https://', true);
  if (value.buttonLink && !/^https?:\/\//i.test(value.buttonLink)) return notify('Link butang mesti bermula dengan http:// atau https://', true);
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveStorePath('config/announcement', value, value.active ? 'Announcement banner sudah aktif.' : 'Announcement banner sudah disimpan sebagai tidak aktif.');
    const current = JSON.parse(byId('config-editor').value || '{}');
    current.announcement = value;
    byId('config-editor').value = JSON.stringify(current, null, 2);
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

['quick-open','quick-maintenance','quick-store-closed-notice','quick-status-mode','quick-review-maintenance','quick-review-closed-notice','quick-reviews-area','quick-banner','quick-spotlight','quick-hide-review-times','quick-animated-brand'].forEach(id => byId(id)?.addEventListener('change', () => {
  try {
    const current = JSON.parse(byId('config-editor').value || '{}');
    current.bukakedai = byId('quick-open').checked;
    current.maintenance = byId('quick-maintenance').checked;
    current.store_closed_notice_visible = byId('quick-store-closed-notice').checked;
    if (byId('quick-status-mode')) current.store_status_mode = byId('quick-status-mode').value || 'auto';
    current.review_maintenance = byId('quick-review-maintenance').checked;
    current.review_closed_notice_visible = byId('quick-review-closed-notice').checked;
    current.reviews_section_visible = byId('quick-reviews-area').checked;
    current.promo_banner_active = byId('quick-banner').checked;
    current.product_spotlight_enabled = byId('quick-spotlight').checked;
    if (byId('quick-hide-review-times')) current.hide_review_times = byId('quick-hide-review-times').checked;
    if (byId('quick-animated-brand')) current.animated_brand_enabled = byId('quick-animated-brand').checked;
    byId('config-editor').value = JSON.stringify(current, null, 2);
  } catch (error) { notify('Betulkan JSON dahulu sebelum guna quick toggle.', true); }
}));

byId('save-main-whatsapp').addEventListener('click', async event => {
  const button = event.currentTarget;
  const link = normalizeAdminWhatsAppLink(byId('main-whatsapp-number').value);
  if (!link) { notify('Masukkan nombor atau link WhatsApp yang sah.', true); return; }
  byId('main-whatsapp-number').value = link;
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveStorePath('config/whatsapp_link', link, 'Link WhatsApp seluruh website sudah ditukar.');
    const current = JSON.parse(byId('config-editor').value || '{}');
    current.whatsapp_link = link;
    byId('config-editor').value = JSON.stringify(current, null, 2);
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

byId('save-tutorial-video')?.addEventListener('click', async event => {
  const button = event.currentTarget;
  const rawMobile = String(byId('tutorial-video-url')?.value || '').trim();
  const rawPc = String(byId('tutorial-video-url-pc')?.value || '').trim();
  if ((rawMobile && !/^https?:\/\//i.test(rawMobile)) || (rawPc && !/^https?:\/\//i.test(rawPc))) {
    notify('Masukkan link yang sah (bermula dengan https://).', true);
    return;
  }
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveStorePath('config/tutorialVideoUrl', rawMobile, '');
    await saveStorePath('config/tutorialVideoUrlPc', rawPc, 'Link video tutorial Phone & PC/Laptop disimpan & terus aktif di website.');
    const current = JSON.parse(byId('config-editor').value || '{}');
    current.tutorialVideoUrl = rawMobile;
    current.tutorialVideoUrlPc = rawPc;
    byId('config-editor').value = JSON.stringify(current, null, 2);
  } catch (error) { notify(error.message || 'Gagal simpan link tutorial.', true); }
  finally { setBusy(button, false); }
});

byId('save-hero-video')?.addEventListener('click', async event => {
  const button = event.currentTarget;
  const enabled = Boolean(byId('hero-video-enabled')?.checked);
  const rawUrl = String(byId('hero-video-url')?.value || '').trim();
  const rawTag = String(byId('hero-video-tag')?.value || '').trim().slice(0, 40);
  if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
    notify('Masukkan link video yang sah (bermula dengan https://).', true);
    return;
  }
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveStorePath('config/heroVideoEnabled', enabled, '');
    await saveStorePath('config/heroVideoUrl', rawUrl, '');
    await saveStorePath('config/heroVideoTag', rawTag, enabled ? 'Video hero dikemas kini & diaktifkan!' : 'Video hero dimatikan (OFF) di halaman utama.');
    const current = JSON.parse(byId('config-editor').value || '{}');
    current.heroVideoEnabled = enabled;
    current.heroVideoUrl = rawUrl;
    current.heroVideoTag = rawTag;
    byId('config-editor').value = JSON.stringify(current, null, 2);
  } catch (error) { notify(error.message || 'Gagal simpan tetapan video hero.', true); }
  finally { setBusy(button, false); }
});

/* Pusat Kawalan Admin (All-in-One) — suis langsung & pintasan satu jalan */
(function initAllInOneAdminHub() {
  const bindToggle = (id, path, labelOn, labelOff, transformWrite, transformRead) => {
    const el = byId(id);
    if (!el || typeof database === 'undefined') return;
    const ref = database.ref('store/' + path);
    ref.on('value', snap => {
      const val = snap.val();
      el.checked = transformRead ? transformRead(val) : (val === null || val === undefined ? true : val !== false);
    }, () => {});
    el.addEventListener('change', async () => {
      const next = Boolean(el.checked);
      el.disabled = true;
      try {
        const payload = transformWrite ? transformWrite(next) : next;
        await withTimeout(ref.set(payload), labelOn);
        notify(next ? labelOn : labelOff);
      } catch (err) {
        el.checked = !next;
        notify(err?.message || 'Gagal simpan tetapan.', true);
      } finally {
        el.disabled = false;
      }
    });
  };
  const metaWrap = enabled => ({
    enabled,
    updatedAt: firebase.database.ServerValue.TIMESTAMP,
    updatedBy: auth.currentUser?.email || 'admin'
  });
  const metaRead = v => v === null || v === undefined ? true : v === false ? false : v === true ? true : v?.enabled !== false;

  bindToggle('aio-customer-hub', 'config/customerHub', 'Halaman Pelanggan dipaparkan (ON).', 'Halaman Pelanggan disembunyikan (OFF).', metaWrap, metaRead);
  bindToggle('aio-website-intro', 'config/websiteIntro', 'Intro Website dihidupkan (ON).', 'Intro Website dimatikan (OFF).', metaWrap, metaRead);
  bindToggle('aio-image-slider', 'config/imageSliderEnabled', 'Image Slider diaktifkan (ON).', 'Image Slider dimatikan (OFF).');
  bindToggle('aio-livechat-admin', 'config/liveChatEnabled', 'Tab Chat Admin dipaparkan semula (ON).', 'Tab Chat Admin disorok (FAQ Pantas kekal aktif).');

  document.querySelectorAll('[data-aio-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-aio-tab');
      if (tab && typeof activateCatalogTab === 'function') activateCatalogTab(tab);
    });
  });

  document.querySelectorAll('[data-aio-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-aio-jump');
      const p = (window.parent && window.parent !== window) ? window.parent : null;
      if (p) {
        try {
          if (typeof p.closeCatalogControl === 'function') p.closeCatalogControl();
          if (key === 'popup' && typeof p.openPurchasePopupAdmin === 'function') return p.openPurchasePopupAdmin();
          if (key === 'reviewShowcase' && typeof p.openAdminProfile === 'function') return p.openAdminProfile();
          if (key === 'flashDrop' && typeof p.openFlashDropAdmin === 'function') return p.openFlashDropAdmin();
          if (key === 'addHistory' && typeof p.openAdminHistoryFromProfile === 'function') return p.openAdminHistoryFromProfile();
          if (key === 'sessions' && p.H4SXAdminSessions?.open) return p.H4SXAdminSessions.open();
        } catch {}
      }
      notify('Buka Kawalan Katalog melalui Alt+K di halaman utama untuk akses pantas modal ini.');
    });
  });
})();

byId('save-status-emoji')?.addEventListener('click', async event => {
  const button = event.currentTarget;
  const openVal = String(byId('status-emoji-open')?.value || '').trim();
  const slowVal = String(byId('status-emoji-slow')?.value || '').trim();
  const closedVal = String(byId('status-emoji-closed')?.value || '').trim();
  const isValidVal = v => !v || /^(?:https?:\/\/|\/|assets\/)/i.test(v) || v.length <= 16;
  if (!isValidVal(openVal) || !isValidVal(slowVal) || !isValidVal(closedVal)) {
    notify('Masukkan emoji ringkas atau pautan gambar/GIF yang sah (bermula dengan https:// atau assets/).', true);
    return;
  }
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveStorePath('config/statusEmojiOpen', openVal, '');
    await saveStorePath('config/statusEmojiSlow', slowVal, '');
    await saveStorePath('config/statusEmojiClosed', closedVal, 'Emoji Status Kedai (Open / Slow / Closed) disimpan & terus aktif!');
    const current = JSON.parse(byId('config-editor').value || '{}');
    current.statusEmojiOpen = openVal;
    current.statusEmojiSlow = slowVal;
    current.statusEmojiClosed = closedVal;
    byId('config-editor').value = JSON.stringify(current, null, 2);
  } catch (error) { notify(error.message || 'Gagal simpan emoji status kedai.', true); }
  finally { setBusy(button, false); }
});

byId('save-config').addEventListener('click', async event => {
  const button = event.currentTarget;
  let value;
  try { value = JSON.parse(byId('config-editor').value || '{}'); }
  catch (error) { notify('JSON tetapan tidak sah: ' + error.message, true); return; }
  if (!value || Array.isArray(value) || typeof value !== 'object') { notify('Tetapan mesti object JSON.', true); return; }
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveStorePath('config', value, 'Tetapan kedai disimpan realtime.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

function setOrderQrPreview(url = '', file = null) {
  const preview = byId('order-flow-qr-preview');
  if (!preview) return;
  if (file) {
    const objectUrl = URL.createObjectURL(file);
    preview.innerHTML = '<img src="' + objectUrl + '" alt="Preview QR pembayaran">';
    preview.querySelector('img').addEventListener('load', () => URL.revokeObjectURL(objectUrl), {once:true});
  } else if (url) {
    preview.innerHTML = '<img src="' + escapeHtml(url) + '" alt="QR pembayaran">';
  } else {
    preview.innerHTML = '<i class="fa-solid fa-qrcode"></i><span>Preview QR</span>';
  }
}

byId('order-flow-pick-qr').addEventListener('click', () => byId('order-flow-qr-file').click());
byId('order-flow-qr-file').addEventListener('change', event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) return notify('Pilih fail gambar QR yang sah.', true);
  if (file.size > 32 * 1024 * 1024) return notify('Gambar QR melebihi had 32MB.', true);
  orderQrFile = file;
  setOrderQrPreview('', file);
});
byId('order-flow-qr-url').addEventListener('change', event => setOrderQrPreview(event.target.value.trim()));

byId('order-flow-upload-qr').addEventListener('click', async event => {
  const button = event.currentTarget;
  let savedKey = '';
  try { savedKey = localStorage.getItem(IMGBB_KEY_STORAGE) || ''; } catch (error) {}
  const key = byId('imgbb-api-key').value.trim() || savedKey;
  if (!key) return notify('Simpan API key ImgBB di bahagian Tetapan dahulu.', true);
  if (!orderQrFile) return notify('Pilih gambar QR dahulu.', true);
  setBusy(button, true, 'Uploading...');
  try {
    const form = new FormData();
    form.append('image', orderQrFile, orderQrFile.name);
    form.append('name', 'h4sx-payment-qr');
    const response = await fetchWithTimeout('https://api.imgbb.com/1/upload?key=' + encodeURIComponent(key), {method:'POST', body:form}, 45000);
    const result = await response.json();
    if (!response.ok || !result.success || !result.data?.url) throw new Error(result?.error?.message || 'Upload QR gagal.');
    const imageUrl = result.data.display_url || result.data.url;
    byId('order-flow-qr-url').value = imageUrl;
    setOrderQrPreview(imageUrl);
    notify('QR berjaya diupload. Tekan Simpan Tetapan Order.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

byId('save-order-flow').addEventListener('click', async event => {
  const button = event.currentTarget;
  const value = {
    enabled: byId('order-flow-enabled').checked,
    recipient: byId('order-flow-recipient').value.trim(),
    instructions: byId('order-flow-instructions').value.trim(),
    qrImage: byId('order-flow-qr-url').value.trim()
  };
  if (value.enabled && !value.qrImage) return notify('Masukkan atau upload gambar QR sebelum aktifkan feature.', true);
  if (value.qrImage && !validMediaUrl(value.qrImage)) return notify('URL gambar QR tidak sah.', true);
  setBusy(button, true, 'Menyimpan...');
  try {
    await saveStorePath('config/order_flow', value, value.enabled ? 'Pesanan pelanggan sudah diaktifkan.' : 'Pesanan pelanggan sudah ditutup.');
    const current = JSON.parse(byId('config-editor').value || '{}');
    current.order_flow = value;
    byId('config-editor').value = JSON.stringify(current, null, 2);
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

const CUSTOMER_ORDER_STATUS_LIST = ['Menunggu Pembayaran','Menunggu Pengesahan','Pesanan anda sedang disahkan','Sudah Dibayar','Sedang Diproses','Completed','Dibatalkan'];
const CUSTOMER_ORDER_SOUND_KEY = 'h4sx_customer_order_sound_enabled';

function customerOrderSoundEnabled() {
  try { return localStorage.getItem(CUSTOMER_ORDER_SOUND_KEY) !== 'false'; }
  catch (error) { return true; }
}

function syncCustomerOrderSoundButton() {
  const button = byId('customer-order-sound-toggle');
  if (!button) return;
  const enabled = customerOrderSoundEnabled();
  button.classList.toggle('is-off', !enabled);
  button.querySelector('i').className = enabled ? 'fa-solid fa-volume-high' : 'fa-solid fa-volume-xmark';
  button.querySelector('span').textContent = enabled ? 'Bunyi ON' : 'Bunyi OFF';
}

function speakNewCustomerOrder(count = 1, force = false) {
  if (!force && !customerOrderSoundEnabled()) return;
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    if (force) notify('Browser ini tidak menyokong suara notification.', true);
    return;
  }
  const text = count > 1 ? count + ' order baru masuk' : 'Order baru masuk';
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ms-MY';
  utterance.rate = 0.92;
  utterance.pitch = 1.05;
  utterance.volume = 1;
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find(item => /^ms[-_]/i.test(item.lang))
    || voices.find(item => /^id[-_]/i.test(item.lang))
    || voices.find(item => /^en[-_]/i.test(item.lang));
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function announceNewCustomerOrders(orders) {
  const count = orders.length;
  if (!customerOrderSoundEnabled()) return notify(count > 1 ? count + ' pelanggan dah bayar!' : 'Pelanggan dah bayar: ' + orders[0].id);
  speakCustomerPayment(count);
  notify(count > 1 ? count + ' pelanggan dah bayar!' : 'Pelanggan dah bayar: ' + orders[0].id);
}

function speakCustomerPayment(count = 1) {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
  const utterance = new SpeechSynthesisUtterance(count > 1 ? count + ' pelanggan dah bayar' : 'Pelanggan dah bayar');
  utterance.lang = 'ms-MY';
  utterance.rate = 0.92;
  utterance.pitch = 1.05;
  utterance.volume = 1;
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find(item => /^ms[-_]/i.test(item.lang)) || voices.find(item => /^id[-_]/i.test(item.lang)) || voices.find(item => /^en[-_]/i.test(item.lang));
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function effectiveAdminOrderStatus(order) {
  return order.status === 'Menunggu Pembayaran' && customerOrderClaims[order.id] ? 'Menunggu Pengesahan' : order.status;
}

function formatAdminOrderDate(value) {
  const date = new Date(Number(value || 0));
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('ms-MY', {day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
}

function generateDeliveryAccessToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function deliveryBytesFromHex(value) {
  const hex = String(value || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw new Error('Kod akses serahan tidak sah.');
  return new Uint8Array(hex.match(/.{2}/g).map(pair => parseInt(pair, 16)));
}

function deliveryBytesToBase64(bytes) {
  let binary = '';
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function deliveryBytesFromBase64(value) {
  return Uint8Array.from(atob(String(value || '')), char => char.charCodeAt(0));
}

async function encryptOrderDelivery(data, token) {
  const key = await crypto.subtle.importKey('raw', deliveryBytesFromHex(token), {name:'AES-GCM'}, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, new TextEncoder().encode(JSON.stringify(data)));
  return {v:1, iv:deliveryBytesToBase64(iv), data:deliveryBytesToBase64(new Uint8Array(encrypted))};
}

async function decryptOrderDelivery(cipher, token) {
  const key = await crypto.subtle.importKey('raw', deliveryBytesFromHex(token), {name:'AES-GCM'}, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:deliveryBytesFromBase64(cipher.iv)}, key, deliveryBytesFromBase64(cipher.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

function scheduleCustomerOrdersRender() {
  if (customerOrdersRenderTimer) return;
  customerOrdersRenderTimer = setTimeout(() => {
    customerOrdersRenderTimer = 0;
    renderCustomerOrders();
  }, 80);
}

let customerOrderQuickFilter = 'all';
const expandedCompletedOrders = new Set();

function matchesOrderQuickFilter(status, pill) {
  if (!pill || pill === 'all') return true;
  if (pill === 'waiting') return ['Menunggu Pembayaran', 'Menunggu Pengesahan', 'Pesanan anda sedang disahkan'].includes(status);
  if (pill === 'active') return ['Sudah Dibayar', 'Sedang Diproses'].includes(status);
  if (pill === 'completed') return status === 'Completed';
  return true;
}

function renderCustomerOrders() {
  const list = byId('customer-orders-list');
  if (!list) return;
  const query = byId('customer-order-search')?.value.trim().toLowerCase() || '';
  const filter = byId('customer-order-filter')?.value || '';
  const sorted = [...customerOrders].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

  const pillCounts = { all: sorted.length, waiting: 0, active: 0, completed: 0 };
  sorted.forEach(order => {
    const st = effectiveAdminOrderStatus(order);
    if (matchesOrderQuickFilter(st, 'waiting')) pillCounts.waiting++;
    if (matchesOrderQuickFilter(st, 'active')) pillCounts.active++;
    if (matchesOrderQuickFilter(st, 'completed')) pillCounts.completed++;
  });
  Object.entries(pillCounts).forEach(([key, count]) => {
    const el = byId('order-pill-count-' + key);
    if (el) el.textContent = count;
  });
  const pillWrap = byId('customer-order-quick-filters');
  if (pillWrap) {
    pillWrap.querySelectorAll('[data-order-pill]').forEach(btn => {
      btn.classList.toggle('active', !filter && btn.dataset.orderPill === customerOrderQuickFilter);
    });
  }

  const filtered = sorted.filter(order => {
    const privateData = customerOrderPrivate[order.id] || {};
    const status = effectiveAdminOrderStatus(order);
    const haystack = [order.id, status, order.phoneMasked, privateData.phone, privateData.customerName, ...(Array.isArray(order.items) ? order.items.map(item => item.name) : Object.values(order.items || {}).map(item => item.name))].join(' ').toLowerCase();
    const matchStatus = filter ? status === filter : matchesOrderQuickFilter(status, customerOrderQuickFilter);
    return (!query || haystack.includes(query)) && matchStatus;
  });
  const pendingCount = customerOrders.filter(order => ['Menunggu Pengesahan','Pesanan anda sedang disahkan'].includes(effectiveAdminOrderStatus(order))).length;
  const badge = byId('pending-order-count');
  if (badge) { badge.textContent = pendingCount; badge.hidden = !pendingCount; }
  list.innerHTML = filtered.length ? filtered.map(order => {
    const privateData = customerOrderPrivate[order.id] || {};
    const items = Array.isArray(order.items) ? order.items : Object.values(order.items || {});
    const status = effectiveAdminOrderStatus(order);
    const isCompleted = status === 'Completed';
    const isCompact = isCompleted && !expandedCompletedOrders.has(order.id);
    const claim = customerOrderClaims[order.id] || {};
    const delivery = customerOrderDeliveryCache[order.id] || {};
    const statusOptions = CUSTOMER_ORDER_STATUS_LIST.map(value => '<option value="' + value + '"' + (value === status ? ' selected' : '') + '>' + value + '</option>').join('');
    const compactToggle = isCompleted
      ? '<button type="button" class="order-compact-toggle" data-action="toggle-completed-order" data-id="' + escapeHtml(order.id) + '" aria-expanded="' + String(!isCompact) + '"><i class="fa-solid ' + (isCompact ? 'fa-chevron-down' : 'fa-chevron-up') + '"></i> ' + (isCompact ? 'Buka' : 'Kecilkan') + '</button>'
      : '';
    return '<article class="customer-order-row status-' + escapeHtml(status.toLowerCase().replace(/\s+/g, '-')) + (isCompact ? ' is-compact-completed' : '') + '">' +
      '<div class="customer-order-row-head"><div><span>' + (isCompleted ? '✅ ' : '') + escapeHtml(status) + '</span><strong>' + escapeHtml(order.id) + (isCompact ? ' <em>• ' + escapeHtml(privateData.customerName || '-') + '</em>' : '') + '</strong><small>' + formatAdminOrderDate(order.createdAt) + '</small></div><div class="order-head-right"><b>RM' + Number(order.total || 0).toFixed(2) + '</b>' + compactToggle + '</div></div>' +
      '<div class="customer-order-row-info"><div><small>PELANGGAN</small><strong>' + escapeHtml(privateData.customerName || 'Data private belum dimuat') + '</strong><span>' + escapeHtml(privateData.phone || order.phoneMasked || '-') + '</span>' + (order.customerId ? '<span class="order-cust-id">ID: ' + escapeHtml(order.customerId) + '</span>' : '') + '</div><div><small>ITEM</small><strong>' + escapeHtml(items.map(item => item.name + ' ×' + Number(item.qty || 1)).join(', ') || '-') + '</strong><span>' + escapeHtml(privateData.username ? 'Username: ' + privateData.username : '') + '</span>' + (order.voucherCode ? '<span class="order-voucher-pill" style="display:inline-flex;align-items:center;gap:5px;margin-top:4px;padding:2px 8px;border-radius:999px;background:#e0f2fe;color:#0369a1;font-size:11px;font-weight:800;"><i class="fa-solid fa-tags"></i> ' + escapeHtml(order.voucherCode) + ' (−RM' + Number(order.voucherDiscount || 0).toFixed(2) + (Number(order.originalTotal || 0) > 0 ? ' dari RM' + Number(order.originalTotal).toFixed(2) : '') + ')' + (order.voucherQuotaDeducted ? ' • Kuota ditolak' : '') + '</span>' : '') + '</div></div>' +
      (privateData.note ? '<div class="customer-order-note"><i class="fa-regular fa-note-sticky"></i><span><b>Nota pelanggan</b>' + escapeHtml(privateData.note) + '</span></div>' : '') +
      '<div class="customer-order-proof' + (claim.hasProof ? '' : ' is-missing') + '">' + (claim.hasProof
        ? '<button type="button" class="customer-order-proof-thumb" data-action="view-payment-proof" data-id="' + escapeHtml(order.id) + '" title="Lihat bukti pembayaran"><span style="display:grid;place-items:center;width:100%;height:100%;background:#10233b;color:var(--cyan);font-size:28px"><i class="fa-solid fa-receipt"></i></span></button><div class="customer-order-proof-copy"><small>BUKTI PEMBAYARAN</small><strong>Pelanggan telah hantar resit</strong><span>Dihantar: ' + formatAdminOrderDate(claim.claimedAt) + '</span></div><button class="ghost" data-action="view-payment-proof" data-id="' + escapeHtml(order.id) + '"><i class="fa-solid fa-eye"></i> Lihat Bukti</button>'
        : '<span><i class="fa-solid fa-receipt"></i> Bukti pembayaran: ' + (status === 'Menunggu Pembayaran' ? 'belum dihantar pelanggan.' : 'tiada dalam tuntutan semasa. ') + (status === 'Menunggu Pembayaran' ? '' : '<button class="ghost" data-action="view-payment-proof" data-id="' + escapeHtml(order.id) + '"><i class="fa-solid fa-eye"></i> Semak bukti tersimpan</button>') + '</span>') + '</div>' +
      '<div class="customer-order-admin-note"><label><span><i class="fa-solid fa-user-shield"></i> NOTA ADMIN UNTUK PELANGGAN</span>' +
      '<div class="admin-note-presets">' +
      '<button type="button" data-action="apply-note-preset" data-id="' + escapeHtml(order.id) + '" data-note="Bayaran dah disahkan. Sila chat admin di WhatsApp untuk serahan item terus (direct) bersama Order ID anda.">💬 Chat WhatsApp</button>' +
      '<button type="button" data-action="apply-note-preset" data-id="' + escapeHtml(order.id) + '" data-note="Bayaran dah disahkan! Untuk serahan kereta CPM1 (direct in-game), sila chat admin di WhatsApp dan tunggu arahan room/ID.">🚗 CPM1 Give Kereta</button>' +
      '<button type="button" data-action="apply-note-preset" data-id="' + escapeHtml(order.id) + '" data-note="Pesanan anda sedang diproses oleh admin. Sila tunggu sebentar dan semak semula status di sini.">⏳ Sedang Diproses</button>' +
      '<button type="button" data-action="apply-note-preset" data-id="' + escapeHtml(order.id) + '" data-note="Pesanan anda telah selesai! Terima kasih membeli di H4SX STORE. Jangan lupa tinggalkan rating &amp; ulasan anda.">✅ Selesai &amp; Rating</button>' +
      '<button type="button" data-action="apply-note-preset" data-id="' + escapeHtml(order.id) + '" data-note="Resit pembayaran sedang disemak. Jika ada kesilapan gambar, sila gantikan resit atau chat admin di WhatsApp.">🧾 Semak Resit</button>' +
      '</div>' +
      '<textarea data-order-admin-note="' + escapeHtml(order.id) + '" maxlength="400" rows="2" placeholder="Contoh: Bayaran dah disahkan. Sila chat admin untuk proses pesanan.">' + escapeHtml(order.adminNote || '') + '</textarea></label><button class="ghost" data-action="save-customer-order-note" data-id="' + escapeHtml(order.id) + '"><i class="fa-solid fa-note-sticky"></i> Simpan nota</button></div>' +
      '<div class="customer-order-delivery-editor"><div class="customer-order-delivery-editor-head"><div><span>SERAHAN SELAMAT</span><strong>Akaun, email atau license</strong></div><button class="ghost" data-action="copy-delivery-access" data-id="' + escapeHtml(order.id) + '"><i class="fa-solid fa-key"></i> Copy Kod Akses</button></div><div class="customer-order-delivery-fields">' +
      '<label>Nama / Username<input data-delivery-field="username" value="' + escapeHtml(delivery.username || '') + '" placeholder="Username akaun"></label>' +
      '<label>Password Akaun<input data-delivery-field="password" value="' + escapeHtml(delivery.password || '') + '" placeholder="Password akaun"></label>' +
      '<label>Email<input data-delivery-field="email" value="' + escapeHtml(delivery.email || '') + '" placeholder="Email jika perlu"></label>' +
      '<label>Password Email<input data-delivery-field="emailPassword" value="' + escapeHtml(delivery.emailPassword || '') + '" placeholder="Password email jika perlu"></label>' +
      '<label class="wide">License / Kod Pengaktifan<input data-delivery-field="licenseKey" value="' + escapeHtml(delivery.licenseKey || '') + '" placeholder="License key atau kod aktivasi aplikasi"></label></div><button class="primary" data-action="save-customer-delivery" data-id="' + escapeHtml(order.id) + '"><i class="fa-solid fa-shield-halved"></i> Simpan Maklumat Serahan</button></div>' +
      '<div class="customer-order-row-actions"><select data-order-status="' + escapeHtml(order.id) + '">' + statusOptions + '</select><button class="primary" data-action="save-customer-order" data-id="' + escapeHtml(order.id) + '"><i class="fa-solid fa-floppy-disk"></i> Simpan status</button>' +
      '<button type="button" class="ghost order-livechat-btn" data-action="livechat-order" data-id="' + escapeHtml(order.id) + '" title="' + (privateData.liveChatSid ? 'Terus chat pelanggan (linked ke Live Chat)' : 'Buka / mula Live Chat untuk pesanan ini') + '"><i class="fa-solid fa-comments"></i> Live Chat' + (privateData.liveChatSid ? ' ●' : '') + '</button>' +
      (['Menunggu Pengesahan','Pesanan anda sedang disahkan'].includes(status) ? '<button class="confirm-payment" data-action="confirm-customer-payment" data-id="' + escapeHtml(order.id) + '"><i class="fa-solid fa-check-double"></i> Confirm Bayaran</button>' : '') +
      (order.customerId || privateData.phone ? '<button class="ghost" data-action="moderate-customer" data-target="' + escapeHtml(order.customerId || privateData.phone || '') + '"><i class="fa-solid fa-shield-halved"></i> Amaran / Ban</button>' : '') +
      '<button class="delete-customer-order" data-action="delete-customer-order" data-id="' + escapeHtml(order.id) + '"><i class="fa-solid fa-trash"></i> Delete</button></div></article>';
  }).join('') : '<div class="empty">Tiada pesanan sepadan.</div>';
  hydrateCustomerOrderDeliveries(filtered);
}

async function hydrateCustomerOrderDeliveries(orders) {
  for (const order of orders) {
    if (!order.deliveryCipher || customerOrderDeliveryCache[order.id]) continue;
    const token = customerOrderPrivate[order.id]?.deliveryToken;
    if (!token) continue;
    try {
      customerOrderDeliveryCache[order.id] = await decryptOrderDelivery(order.deliveryCipher, token);
      const row = document.querySelector('[data-order-admin-note="' + CSS.escape(order.id) + '"]')?.closest('.customer-order-row');
      Object.entries(customerOrderDeliveryCache[order.id]).forEach(([key, value]) => {
        const input = row?.querySelector('[data-delivery-field="' + CSS.escape(key) + '"]');
        if (input && !input.value) input.value = value;
      });
    } catch (error) {}
  }
}

async function updateCustomerOrderStatus(orderId, status, button) {
  const order = customerOrders.find(item => item.id === orderId);
  if (!order) return notify('Order tidak dijumpai.', true);
  setBusy(button, true, 'Menyimpan...');
  try {
    const updates = {
      [ROOT + '/customer_orders/' + orderId + '/status']: status,
      [ROOT + '/customer_orders/' + orderId + '/updatedAt']: firebase.database.ServerValue.TIMESTAMP
    };
    if (status === 'Sudah Dibayar') updates[ROOT + '/customer_orders/' + orderId + '/paidAt'] = firebase.database.ServerValue.TIMESTAMP;
    if (status === 'Completed') updates[ROOT + '/customer_orders/' + orderId + '/completedAt'] = firebase.database.ServerValue.TIMESTAMP;
    if (!['Menunggu Pengesahan','Pesanan anda sedang disahkan'].includes(status)) updates[ROOT + '/customer_payment_claims/' + orderId] = null;
    if (status === 'Menunggu Pembayaran') updates[ROOT + '/customer_payment_proofs/' + orderId] = null;
    if (status === 'Menunggu Pembayaran') delete customerPaymentProofCache[orderId];
    const shouldDeductVoucher = ['Sudah Dibayar', 'Sedang Diproses', 'Completed'].includes(status) && order.voucherCode && !order.voucherQuotaDeducted;
    let nextVouchersForQuota = null;
    if (shouldDeductVoucher) {
      const vCode = String(order.voucherCode).trim().toUpperCase();
      const idx = vouchers.findIndex(v => String(v?.code || '').trim().toUpperCase() === vCode);
      if (idx >= 0) {
        nextVouchersForQuota = vouchers.map((v, i) => i === idx ? { ...v, usedCount: Math.max(0, Math.floor(Number(v?.usedCount || 0))) + 1, updatedAt: Date.now() } : v);
        updates[ROOT + '/customer_orders/' + orderId + '/voucherQuotaDeducted'] = true;
      }
    }
    await withTimeout(database.ref().update(updates), 'Kemaskini status order');
    if (nextVouchersForQuota) {
      try { await saveVouchers(nextVouchersForQuota, 'Kuota voucher ' + String(order.voucherCode).trim().toUpperCase() + ' dikemas kini (+1 guna).'); } catch (e) {}
    }
    if (['Sudah Dibayar', 'Sedang Diproses', 'Completed'].includes(status)) {
      try {
        const idToken = await firebase.auth().currentUser?.getIdToken();
        if (idToken) {
          fetch('/api/review-submit?notifyOrder=1', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + idToken
            },
            body: JSON.stringify({ action: 'push-send', orderId, status })
          }).catch(() => {});
        }
      } catch (e) {}
    }
    notify('Status ' + orderId + ' ditukar kepada ' + status + '.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
}

async function updateCustomerOrderAdminNote(orderId, button) {
  const order = customerOrders.find(item => item.id === orderId);
  if (!order) return notify('Order tidak dijumpai.', true);
  const input = document.querySelector('[data-order-admin-note="' + CSS.escape(orderId) + '"]');
  const note = String(input?.value || '').trim().slice(0, 400);
  setBusy(button, true, 'Menyimpan...');
  try {
    await withTimeout(database.ref().update({
      [ROOT + '/customer_orders/' + orderId + '/adminNote']: note || null,
      [ROOT + '/customer_orders/' + orderId + '/adminNoteUpdatedAt']: note ? firebase.database.ServerValue.TIMESTAMP : null,
      [ROOT + '/customer_orders/' + orderId + '/updatedAt']: firebase.database.ServerValue.TIMESTAMP
    }), 'Simpan nota admin');
    if (note) {
      try {
        const idToken = await firebase.auth().currentUser?.getIdToken();
        if (idToken) {
          fetch('/api/review-submit?notifyOrder=1', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + idToken
            },
            body: JSON.stringify({ action: 'push-send', orderId, status: 'AdminNote', note })
          }).catch(() => {});
        }
      } catch (e) {}
    }
    notify(note ? 'Nota admin disimpan dan terus dipaparkan kepada pelanggan.' : 'Nota admin dibuang.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
}

async function ensureCustomerDeliveryToken(orderId) {
  let token = String(customerOrderPrivate[orderId]?.deliveryToken || '').trim();
  if (/^[a-f0-9]{64}$/i.test(token)) return token;
  token = generateDeliveryAccessToken();
  await withTimeout(database.ref('customer_order_private/' + orderId + '/deliveryToken').set(token), 'Jana kod akses serahan');
  customerOrderPrivate[orderId] = {...(customerOrderPrivate[orderId] || {}), deliveryToken:token};
  return token;
}

async function saveCustomerOrderDelivery(orderId, button) {
  const row = button.closest('.customer-order-row');
  const delivery = {};
  row?.querySelectorAll('[data-delivery-field]').forEach(input => {
    const value = String(input.value || '').trim();
    if (value) delivery[input.dataset.deliveryField] = value.slice(0, 500);
  });
  setBusy(button, true, 'Encrypt & simpan...');
  try {
    const updates = {[ROOT + '/customer_orders/' + orderId + '/updatedAt']:firebase.database.ServerValue.TIMESTAMP};
    if (Object.keys(delivery).length) {
      const token = await ensureCustomerDeliveryToken(orderId);
      updates[ROOT + '/customer_orders/' + orderId + '/deliveryCipher'] = await encryptOrderDelivery(delivery, token);
      updates[ROOT + '/customer_orders/' + orderId + '/deliveryUpdatedAt'] = firebase.database.ServerValue.TIMESTAMP;
      customerOrderDeliveryCache[orderId] = delivery;
    } else {
      updates[ROOT + '/customer_orders/' + orderId + '/deliveryCipher'] = null;
      updates[ROOT + '/customer_orders/' + orderId + '/deliveryUpdatedAt'] = null;
      delete customerOrderDeliveryCache[orderId];
    }
    await withTimeout(database.ref().update(updates), 'Simpan maklumat serahan');
    notify(Object.keys(delivery).length ? 'Maklumat serahan dienkripsi dan disimpan.' : 'Maklumat serahan dibuang.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
}

async function copyCustomerDeliveryAccess(orderId, button) {
  setBusy(button, true, 'Menjana...');
  try {
    const token = await ensureCustomerDeliveryToken(orderId);
    await copyTextValue(token);
    notify('Kod Akses Serahan disalin. Hantar hanya kepada pelanggan order ini.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
}

async function deleteCustomerOrder(orderId, button) {
  const order = customerOrders.find(item => item.id === orderId);
  if (!order) return notify('Order tidak dijumpai.', true);
  if (!confirm('Delete pesanan ' + orderId + '?\n\nData order, maklumat pelanggan dan tuntutan bayaran akan dibuang. Tindakan ini tidak boleh dibuat asal.')) return;
  setBusy(button, true, 'Deleting...');
  try {
    await withTimeout(database.ref().update({
      [ROOT + '/customer_orders/' + orderId]: null,
      [ROOT + '/customer_payment_claims/' + orderId]: null,
      [ROOT + '/customer_payment_proofs/' + orderId]: null,
      ['customer_order_private/' + orderId]: null
    }), 'Delete pesanan');
    notify('Pesanan ' + orderId + ' sudah dipadam.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
}

const customerPaymentProofCache = {};

function closeCustomerProofViewer() {
  const viewer = byId('customer-proof-viewer');
  if (viewer) viewer.hidden = true;
  const image = byId('customer-proof-viewer-img');
  if (image) image.removeAttribute('src');
}

async function viewCustomerPaymentProof(orderId, button) {
  setBusy(button, true, 'Memuat...');
  try {
    let image = customerPaymentProofCache[orderId];
    if (!image) {
      const snapshot = await withTimeout(database.ref(ROOT + '/customer_payment_proofs/' + orderId).once('value'), 'Muat bukti pembayaran');
      image = snapshot.val()?.image || '';
      if (image) customerPaymentProofCache[orderId] = image;
    }
    if (!image || !/^data:image\/(jpeg|png|webp);base64,/.test(image)) return notify('Tiada bukti pembayaran untuk order ' + orderId + '.', true);
    byId('customer-proof-viewer-img').src = image;
    const link = byId('customer-proof-viewer-open');
    link.href = image;
    link.download = 'bukti-' + orderId + '.jpg';
    byId('customer-proof-viewer').hidden = false;
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
}

byId('customer-proof-viewer-close').addEventListener('click', closeCustomerProofViewer);
byId('customer-proof-viewer').addEventListener('click', event => { if (event.target.id === 'customer-proof-viewer') closeCustomerProofViewer(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeCustomerProofViewer(); });

byId('refresh-customer-orders').addEventListener('click', renderCustomerOrders);
byId('customer-order-sound-toggle').addEventListener('click', () => {
  const enabled = !customerOrderSoundEnabled();
  try { localStorage.setItem(CUSTOMER_ORDER_SOUND_KEY, String(enabled)); } catch (error) {}
  syncCustomerOrderSoundButton();
  notify(enabled ? 'Bunyi order baru diaktifkan.' : 'Bunyi order baru dimatikan.');
  if (enabled) speakNewCustomerOrder(1, true);
});
byId('customer-order-sound-test').addEventListener('click', () => {
  speakNewCustomerOrder(1, true);
  notify('Test suara: Order baru masuk.');
});
byId('customer-order-search').addEventListener('input', scheduleCustomerOrdersRender);
byId('customer-order-filter').addEventListener('change', () => {
  customerOrderQuickFilter = 'all';
  scheduleCustomerOrdersRender();
});
byId('customer-order-quick-filters')?.addEventListener('click', event => {
  const pill = event.target.closest('[data-order-pill]');
  if (!pill) return;
  customerOrderQuickFilter = pill.dataset.orderPill || 'all';
  const filterSelect = byId('customer-order-filter');
  if (filterSelect) filterSelect.value = '';
  renderCustomerOrders();
});
byId('customer-orders-list').addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const orderId = button.dataset.id;
  if (button.dataset.action === 'toggle-completed-order') {
    if (expandedCompletedOrders.has(orderId)) expandedCompletedOrders.delete(orderId);
    else expandedCompletedOrders.add(orderId);
    renderCustomerOrders();
    return;
  }
  if (button.dataset.action === 'moderate-customer') {
    const target = button.dataset.target || '';
    document.querySelector('[data-tab="security"]')?.click();
    const input = byId('sec-target-input');
    if (input) {
      input.value = target;
      input.focus();
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return;
  }
  if (button.dataset.action === 'delete-customer-order') return deleteCustomerOrder(orderId, button);
  if (button.dataset.action === 'confirm-customer-payment') return updateCustomerOrderStatus(orderId, 'Sudah Dibayar', button);
  if (button.dataset.action === 'view-payment-proof') return viewCustomerPaymentProof(orderId, button);
  if (button.dataset.action === 'apply-note-preset') {
    const area = document.querySelector('[data-order-admin-note="' + CSS.escape(orderId) + '"]');
    if (area) {
      area.value = button.dataset.note || '';
      area.focus();
      notify('Template nota diisi. Tekan "Simpan nota" untuk hantar.');
    }
    return;
  }
  if (button.dataset.action === 'save-customer-order-note') return updateCustomerOrderAdminNote(orderId, button);
  if (button.dataset.action === 'save-customer-delivery') return saveCustomerOrderDelivery(orderId, button);
  if (button.dataset.action === 'copy-delivery-access') return copyCustomerDeliveryAccess(orderId, button);
  if (button.dataset.action === 'livechat-order') {
    const order = customerOrders.find(o => o.id === orderId);
    const privateData = customerOrderPrivate[orderId] || {};
    const items = order ? (Array.isArray(order.items) ? order.items : Object.values(order.items || {})) : [];
    const itemName = items.map(i => i.name + (Number(i.qty || 1) > 1 ? ' ×' + Number(i.qty) : '')).join(', ');
    if (window.H4SXLiveChatAdmin?.openOrderChat) {
      window.H4SXLiveChatAdmin.openOrderChat({
        orderId,
        customerName: privateData.customerName || privateData.username || 'Pelanggan',
        itemName,
        liveChatSid: privateData.liveChatSid || ''
      });
    } else {
      notify('Tab Live Chat belum sedia. Cuba buka tab Live Chat dahulu.');
    }
    return;
  }
  if (button.dataset.action === 'save-customer-order') {
    const status = document.querySelector('[data-order-status="' + CSS.escape(orderId) + '"]')?.value;
    if (status) updateCustomerOrderStatus(orderId, status, button);
  }
});

syncCustomerOrderSoundButton();

function validMediaUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(String(value), location.href);
    return ['http:', 'https:', 'data:'].includes(url.protocol);
  } catch (error) { return false; }
}

function runHealthChecks() {
  const issues = [];
  const add = (severity, title, detail, action = '') => issues.push({severity, title, detail, action});
  const productIds = new Map();
  const gameNames = games.map(item => String(item.name || '').trim().toLowerCase()).filter(Boolean);

  products.forEach((item, index) => {
    const id = String(item.id ?? '').trim();
    if (!id) add('error', 'Produk tiada ID', item.name || 'Produk pada kedudukan ' + (index + 1), 'health-edit-product:' + index);
    else {
      if (productIds.has(id)) add('error', 'ID produk berganda #' + id, (products[productIds.get(id)]?.name || 'Produk') + ' dan ' + (item.name || 'Produk'), 'health-edit-product:' + index);
      else productIds.set(id, index);
    }
    if (!String(item.name || '').trim()) add('error', 'Nama produk kosong', 'Produk #' + (id || index + 1), 'health-edit-product:' + index);
    const consultation = item.consultation === true || item.konsultasi === true || item.consult === true;
    const price = Number(item.price);
    if (!consultation && (!Number.isFinite(price) || price < 0)) add('error', 'Harga produk tidak sah', (item.name || '#' + id) + ' mempunyai harga ' + String(item.price ?? 'kosong'), 'health-edit-product:' + index);
    if (item.stock !== undefined && (!Number.isFinite(Number(item.stock)) || Number(item.stock) < 0)) add('error', 'Stok produk tidak sah', item.name || '#' + id, 'health-edit-product:' + index);
    const image = item.img || item.image || item.poster || item.video;
    if (!image) add('warning', 'Produk tiada gambar', item.name || '#' + id, 'health-edit-product:' + index);
    else if (!validMediaUrl(image)) add('error', 'Link gambar produk rosak', item.name || '#' + id, 'health-edit-product:' + index);
    const group = String(item.game || item.gameGroup || '').trim().toLowerCase();
    if (!group) add('warning', 'Produk tiada kategori game', item.name || '#' + id, 'health-edit-product:' + index);
    else if (gameNames.length && !gameNames.some(name => name === group || name.includes(group) || group.includes(name))) add('warning', 'Kategori produk tidak sepadan', (item.name || '#' + id) + ' menggunakan "' + (item.game || item.gameGroup) + '"', 'health-edit-product:' + index);
    promoSources(item).forEach(promo => {
      const code = String(promo?.code || promo?.promoCode || '').trim();
      const discount = Number(promo?.discount ?? promo?.promoDiscount);
      const type = String(promo?.type ?? promo?.promoType ?? 'percent').toLowerCase();
      if (!code) add('error', 'Promo tanpa kod', item.name || '#' + id, 'health-edit-product:' + index);
      if (!Number.isFinite(discount) || discount <= 0 || (type === 'percent' && discount > 100)) add('error', 'Nilai promo tidak sah', (code || 'Promo') + ' pada ' + (item.name || '#' + id), 'health-edit-product:' + index);
      const starts = Date.parse(String(promo?.promoStartsAt || promo?.promoStartAt || ''));
      const expires = Date.parse(String(promo?.promoExpiresAt || ''));
      if (Number.isFinite(starts) && Number.isFinite(expires) && expires <= starts) add('error', 'Masa promo terbalik', (code || 'Promo') + ' tamat sebelum waktu mula', 'health-edit-product:' + index);
    });
  });

  const seenGames = new Map();
  games.forEach((item, index) => {
    const name = String(item.name || '').trim();
    const key = name.toLowerCase();
    if (!name) add('error', 'Nama game kosong', 'Game pada kedudukan ' + (index + 1), 'health-edit-game:' + index);
    else if (seenGames.has(key)) add('error', 'Nama game berganda', name, 'health-edit-game:' + index);
    else seenGames.set(key, index);
    const image = item.img || item.image || item.poster || item.video;
    if (!image) add('warning', 'Game tiada cover', name || 'Game ' + (index + 1), 'health-edit-game:' + index);
    else if (!validMediaUrl(image)) add('error', 'Link cover game rosak', name || 'Game ' + (index + 1), 'health-edit-game:' + index);
  });

  const whatsapp = storeConfig.whatsapp_link || storeConfig.whatsappLink || storeConfig.whatsapp_number || storeConfig.whatsappNumber || storeConfig.contact?.whatsapp || storeConfig.support?.whatsapp;
  if (!whatsapp) add('warning', 'WhatsApp utama belum ditetapkan', 'Pelanggan mungkin tidak dapat membuka support.', 'health-open-settings');
  else if (!normalizeAdminWhatsAppLink(whatsapp)) add('error', 'WhatsApp utama tidak sah', String(whatsapp), 'health-open-settings');
  if (!products.length) add('error', 'Inventory kosong', 'Tiada produk dijumpai dalam Firebase.');
  if (!games.length) add('error', 'Senarai game kosong', 'Tiada game dijumpai dalam Firebase.');

  renderHealthResults(issues);
  return issues;
}

function renderHealthResults(issues) {
  const errors = issues.filter(item => item.severity === 'error').length;
  const warnings = issues.filter(item => item.severity === 'warning').length;
  const summary = byId('health-summary');
  summary.className = 'health-summary ' + (errors ? 'has-errors' : warnings ? 'has-warnings' : 'is-healthy');
  summary.innerHTML = '<div><strong>' + errors + '</strong><span>Error</span></div><div><strong>' + warnings + '</strong><span>Amaran</span></div><div><strong>' + products.length + '</strong><span>Produk disemak</span></div><div><strong>' + games.length + '</strong><span>Game disemak</span></div>';
  const list = byId('health-results');
  list.innerHTML = issues.length ? issues.map(issue => {
    const action = issue.action ? '<button class="ghost" data-health-action="' + escapeHtml(issue.action) + '"><i class="fa-solid fa-arrow-right"></i> Buka</button>' : '';
    return '<article class="health-issue ' + issue.severity + '"><i class="fa-solid ' + (issue.severity === 'error' ? 'fa-circle-xmark' : 'fa-triangle-exclamation') + '"></i><div><strong>' + escapeHtml(issue.title) + '</strong><span>' + escapeHtml(issue.detail) + '</span></div>' + action + '</article>';
  }).join('') : '<div class="health-clean"><i class="fa-solid fa-circle-check"></i><strong>Semua nampak sihat</strong><span>Tiada masalah data utama dikesan.</span></div>';
}

byId('run-health-check').addEventListener('click', async event => {
  const button = event.currentTarget;
  setBusy(button, true, 'Scan...');
  try {
    await new Promise(resolve => window.setTimeout(resolve, 120));
    const issues = runHealthChecks();
    notify(issues.length ? 'Scan selesai. ' + issues.length + ' perkara dijumpai.' : 'Scan selesai. Semua sihat.');
  } catch (error) {
    console.error('Health scan failed:', error);
    notify(error?.message || 'Scan gagal. Cuba semula.', true);
  } finally {
    setBusy(button, false);
  }
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-health-action]');
  if (!button) return;
  const [action, rawIndex] = button.dataset.healthAction.split(':');
  const index = Number(rawIndex);
  if (action === 'health-edit-product' && products[index]) return openProductEditor(products[index], index);
  if (action === 'health-edit-game' && games[index]) return openGameEditor(games[index], index);
  if (action === 'health-open-settings') document.querySelector('[data-tab="settings"]')?.click();
});

async function fetchJson(url) {
  const response = await fetchWithTimeout(url + '?t=' + Date.now(), {cache:'no-store'}, 25000);
  if (!response.ok) throw new Error('Gagal baca ' + url + ' (' + response.status + ')');
  return response.json();
}

function normalizeInventory(data) {
  if (Array.isArray(data)) return data[0]?.storeConfig ? data.slice(1) : data;
  return Array.isArray(data?.inventory) ? data.inventory : asArray(data);
}
function normalizeGames(data) {
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.games) ? data.games : (Array.isArray(data?.value) ? data.value : asArray(data));
}
function normalizeConfig(data) {
  if (Array.isArray(data)) {
    const found = data.find(item => item && typeof item === 'object' && (item.storeConfig || item.maintenance !== undefined || item.bukakedai !== undefined));
    return found?.storeConfig ? {...found.storeConfig, ...found} : (found || {});
  }
  return data?.storeConfig ? {...data.storeConfig, ...data} : (data || {});
}

function mergeConfig(base, override) {
  const output = {...(base || {}), ...(override || {})};
  ['payment','checkout','warnBox','announcement'].forEach(key => {
    if ((base && base[key]) || (override && override[key])) output[key] = {...(base?.[key] || {}), ...(override?.[key] || {})};
  });
  if (base?.payment?.duitNow || override?.payment?.duitNow) output.payment.duitNow = {...(base?.payment?.duitNow || {}), ...(override?.payment?.duitNow || {})};
  if (base?.payment?.tng || override?.payment?.tng) output.payment.tng = {...(base?.payment?.tng || {}), ...(override?.payment?.tng || {})};
  return output;
}

byId('import-gist').addEventListener('click', async event => {
  if (!confirm('Import akan menggantikan data Firebase store sekarang dengan data Gist. Teruskan?')) return;
  const button = event.currentTarget;
  setBusy(button, true, 'Mengimport...');
  try {
    let inventoryRaw;
    try { inventoryRaw = await fetchJson(GIST.inventory); } catch (error) { inventoryRaw = await fetchJson(GIST.inventoryFallback); }
    const configRaw = await fetchJson(GIST.config);
    let gamesRaw;
    try { gamesRaw = await fetchJson(GIST.games); } catch (error) { gamesRaw = await fetchJson(GIST.gamesFallback); }
    const payload = {
      inventory: normalizeInventory(inventoryRaw),
      games: normalizeGames(gamesRaw),
      config: mergeConfig(Array.isArray(inventoryRaw) ? inventoryRaw[0]?.storeConfig : inventoryRaw?.storeConfig, normalizeConfig(configRaw)),
      meta: {migratedAt:firebase.database.ServerValue.TIMESTAMP, updatedAt:firebase.database.ServerValue.TIMESTAMP, updatedBy:auth.currentUser?.email || 'admin', source:'GitHub Gist migration'}
    };
    if (!payload.inventory.length || !payload.games.length) throw new Error('Gist inventory/game kosong; import dibatalkan.');
    await replaceStoreRoot(payload, 'Import semua Gist', 'Import siap. Website sekarang baca Firebase realtime.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

byId('download-backup').addEventListener('click', async event => {
  const button = event.currentTarget;
  setBusy(button, true, 'Menyiapkan...');
  try {
    const snapshot = await withTimeout(database.ref(ROOT).once('value'), 'Muat turun backup');
    const blob = new Blob([JSON.stringify(snapshot.val() || {}, null, 2)], {type:'application/json'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'h4sx-firebase-backup-' + new Date().toISOString().slice(0,10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    notify('Backup dimuat turun.');
  } catch (error) { notify(error.message, true); }
  finally { setBusy(button, false); }
});

byId('restore-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file || !confirm('Restore akan menggantikan semua data store di Firebase. Teruskan?')) { event.target.value = ''; return; }
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== 'object' || !data.inventory || !data.games || !data.config) throw new Error('Format backup tidak lengkap.');
    await replaceStoreRoot(data, 'Pulihkan backup Firebase', 'Backup berjaya dipulihkan.');
  } catch (error) { notify(error.message, true); }
  event.target.value = '';
});

/* ── Keselamatan, Anti-Abuse, Warning, Ban & Appeal ────────────────────── */
async function antiAbuseApi(body) {
  const user = auth?.currentUser;
  if (!user) throw new Error('Sila log masuk sebagai admin dahulu.');
  const token = await user.getIdToken(false);
  const res = await fetch('/api/anti-abuse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Permintaan keselamatan gagal.');
  return data;
}

function fmtSecTime(ts) {
  const d = new Date(Number(ts || 0));
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('ms-MY', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}

function escSec(val) {
  return String(val ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
}

async function loadSecurityPanel() {
  if (!byId('sec-stat-flags')) return;
  try {
    const data = await antiAbuseApi({ action: 'admin-list' });
    const openFlags = (data.flags || []).filter(f => f.status === 'open');
    const activeBans = (data.moderations || []).filter(m => m.status === 'temp_ban' || m.status === 'perm_ban');
    const pendingAppeals = (data.appeals || []).filter(a => a.status === 'pending');
    byId('sec-stat-flags').textContent = String(openFlags.length);
    byId('sec-stat-bans').textContent = String(activeBans.length);
    byId('sec-stat-appeals').textContent = String(pendingAppeals.length);
    byId('sec-stat-warnings').textContent = String((data.warnings || []).length);
    const badge = byId('security-alert-count');
    if (badge) {
      const total = openFlags.length + pendingAppeals.length;
      badge.hidden = total === 0;
      badge.textContent = String(total);
    }

    byId('sec-appeals-list').innerHTML = (data.appeals || []).length
      ? data.appeals.map(a => `<div class="sec-item"><div class="sec-item-head"><strong>${escSec(a.customerId)}</strong><span class="sec-badge ${escSec(a.status)}">${escSec(a.status)}</span></div><div><b>Rayuan:</b> ${escSec(a.reason)}</div><div style="color:#64748b;font-size:11.5px;">Jenis: ${escSec(a.banType)} • ${fmtSecTime(a.createdAt)}</div>${a.decisionReason ? `<div><b>Keputusan:</b> ${escSec(a.decisionReason)}</div>` : ''}${a.status === 'pending' ? `<div class="sec-item-actions"><button type="button" class="primary" data-sec-action="approve-appeal" data-id="${escSec(a.id)}">Approve Appeal</button><button type="button" class="ghost" data-sec-action="reject-appeal" data-id="${escSec(a.id)}">Reject Appeal</button></div>` : ''}</div>`).join('')
      : '<div class="empty">Tiada rayuan pelanggan.</div>';

    byId('sec-flags-list').innerHTML = (data.flags || []).length
      ? data.flags.map(f => `<div class="sec-item"><div class="sec-item-head"><strong>${escSec(f.customerId)} ${f.orderId ? '• ' + escSec(f.orderId) : ''}</strong><span class="sec-badge ${escSec(f.status === 'reviewed' ? 'reviewed' : f.severity)}">${escSec(f.status === 'reviewed' ? 'reviewed' : f.severity)}</span></div><div>${escSec(f.detail)}</div><div style="color:#64748b;font-size:11.5px;">${escSec(f.type)} • ${fmtSecTime(f.createdAt)}</div>${f.status === 'open' ? `<div class="sec-item-actions"><button type="button" class="ghost" data-sec-action="dismiss-flag" data-id="${escSec(f.id)}">Tanda Disemak</button><button type="button" class="ghost" data-sec-action="prefill-target" data-id="${escSec(f.customerId)}">Guna Customer ID</button></div>` : ''}</div>`).join('')
      : '<div class="empty">Tiada flag mencurigakan.</div>';

    byId('sec-bans-list').innerHTML = (data.moderations || []).length
      ? data.moderations.map(m => `<div class="sec-item"><div class="sec-item-head"><strong>${escSec(m.customerId)}</strong><span class="sec-badge ${escSec(m.status)}">${escSec(m.status === 'perm_ban' ? 'Permanent Ban' : m.status === 'temp_ban' ? 'Temporary Ban' : 'Active')}</span></div><div><b>Sebab:</b> ${escSec(m.reason || m.unbanReason || '-')}</div><div style="color:#64748b;font-size:11.5px;">${m.status === 'temp_ban' && m.expiresAt ? 'Tamat: ' + fmtSecTime(m.expiresAt) : 'Kemaskini: ' + fmtSecTime(m.updatedAt || m.bannedAt)}</div>${m.status === 'temp_ban' || m.status === 'perm_ban' ? `<div class="sec-item-actions"><button type="button" class="primary" data-sec-action="manual-unban" data-id="${escSec(m.customerId)}">Buka Ban Manual</button></div>` : ''}</div>`).join('')
      : '<div class="empty">Tiada rekod ban.</div>';

    byId('sec-warnings-list').innerHTML = (data.warnings || []).length
      ? data.warnings.map(w => `<div class="sec-item"><div class="sec-item-head"><strong>${escSec(w.customerId)}</strong><span class="sec-badge medium">Warning</span></div><div>${escSec(w.reason)}</div><div style="color:#64748b;font-size:11.5px;">${fmtSecTime(w.createdAt)}</div></div>`).join('')
      : '<div class="empty">Tiada sejarah amaran.</div>';

    byId('sec-logs-list').innerHTML = (data.logs || []).length
      ? data.logs.map(l => `<div class="sec-item"><div class="sec-item-head"><strong>${escSec(l.action)} • ${escSec(l.customerId)}</strong><span style="font-size:11px;color:#64748b;">${fmtSecTime(l.createdAt)}</span></div><div>${escSec(l.reason)}</div><div style="color:#64748b;font-size:11.5px;">Status: ${escSec(l.beforeStatus)} → ${escSec(l.afterStatus)} • Oleh: ${escSec(l.adminUid)}</div></div>`).join('')
      : '<div class="empty">Tiada log aktiviti.</div>';

    byId('sec-receipt-history-list').innerHTML = (data.receiptHistory || []).length
      ? data.receiptHistory.map(h => `<div class="sec-item"><div class="sec-item-head"><strong>${escSec(h.orderId)} • ${escSec(h.customerId)}</strong><span class="sec-badge ${h.duplicateFlag ? 'high' : 'low'}">${escSec(h.action)}${h.duplicateFlag ? ' • DUPLICATE' : ''}</span></div><div style="color:#64748b;font-size:11.5px;">SHA-256: ${escSec(h.sha256 || '-')} • ${Math.round(Number(h.byteSize || 0) / 1024)} KB • ${fmtSecTime(h.createdAt)}</div></div>`).join('')
      : '<div class="empty">Tiada rekod penggantian resit.</div>';
  } catch (error) {
    notify(error.message, true);
  }
}

function syncSecurityFormFields() {
  const type = byId('sec-action-type')?.value;
  const needsDuration = type === 'temp_ban' || type === 'mute';
  if (byId('sec-duration-wrap')) byId('sec-duration-wrap').hidden = !needsDuration;
  if (byId('sec-custom-wrap')) byId('sec-custom-wrap').hidden = !(needsDuration && byId('sec-ban-duration')?.value === 'custom');
  if (byId('sec-perm-confirm-wrap')) byId('sec-perm-confirm-wrap').hidden = type !== 'perm_ban';
}

function secEmailKey(email) {
  return String(email || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 120);
}

byId('sec-action-type')?.addEventListener('change', syncSecurityFormFields);
byId('sec-ban-duration')?.addEventListener('change', syncSecurityFormFields);
byId('security-refresh')?.addEventListener('click', loadSecurityPanel);
document.querySelector('[data-tab="security"]')?.addEventListener('click', loadSecurityPanel);

byId('sec-submit-action')?.addEventListener('click', async event => {
  const btn = event.currentTarget;
  const target = byId('sec-target-input')?.value.trim();
  const type = byId('sec-action-type')?.value;
  const reason = byId('sec-reason-input')?.value.trim();
  if (!target || !reason) return notify('Isi Email Google / Customer ID / WhatsApp dan sebab tindakan.', true);
  setBusy(btn, true, 'Memproses...');
  try {
    const isEmail = target.includes('@');
    const sel = byId('sec-ban-duration')?.value;
    const mins = sel === 'custom' ? Number(byId('sec-custom-minutes')?.value || 0) : Number(sel || 60);
    if ((type === 'temp_ban' || type === 'mute') && (!Number.isFinite(mins) || mins < 1)) {
      throw new Error('Masukkan tempoh minit yang sah.');
    }
    if (type === 'perm_ban' && !byId('sec-perm-confirm')?.checked) {
      throw new Error('Tandakan pengesahan Permanent Ban dahulu.');
    }
    if (isEmail || type === 'mute') {
      if (!isEmail) throw new Error('Untuk Mute, masukkan Email Google pelanggan.');
      const rtdb = (window.firebase && firebase.apps && firebase.apps.length) ? firebase.database() : null;
      if (!rtdb) throw new Error('Firebase Realtime Database belum sedia.');
      const key = secEmailKey(target);
      const expiresAt = (type === 'temp_ban' || type === 'mute') ? Date.now() + (mins * 60000) : 0;
      await rtdb.ref(`store/customer_moderation/${key}`).set({
        email: target.toLowerCase(),
        status: type,
        reason,
        expiresAt,
        updatedAt: Date.now()
      });
      const labelMap = { warning: 'Amaran', mute: 'Mute', temp_ban: 'Temporary Ban', perm_ban: 'Permanent Ban' };
      notify(`${labelMap[type] || 'Tindakan'} berjaya dikenakan ke ${target.toLowerCase()}.`);
    } else if (type === 'warning') {
      await antiAbuseApi({ action: 'admin-warn', customerId: target, reason });
      notify('Amaran berjaya dihantar.');
    } else if (type === 'temp_ban') {
      await antiAbuseApi({ action: 'admin-ban', customerId: target, banType: 'temp_ban', durationMinutes: mins, reason });
      notify('Temporary Ban berjaya dikenakan.');
    } else if (type === 'perm_ban') {
      await antiAbuseApi({ action: 'admin-ban', customerId: target, banType: 'perm_ban', confirmed: true, reason });
      notify('Permanent Ban berjaya dikenakan.');
    }
    byId('sec-reason-input').value = '';
    if (byId('sec-perm-confirm')) byId('sec-perm-confirm').checked = false;
    if (!isEmail && type !== 'mute') await loadSecurityPanel();
  } catch (err) { notify(err.message, true); }
  finally { setBusy(btn, false); }
});

document.querySelector('[data-panel="security"]')?.addEventListener('click', async event => {
  const btn = event.target.closest('[data-sec-action]');
  if (!btn) return;
  const act = btn.dataset.secAction;
  const id = btn.dataset.id;
  try {
    if (act === 'prefill-target') {
      byId('sec-target-input').value = id;
      byId('sec-target-input').focus();
      return;
    }
    if (act === 'dismiss-flag') {
      await antiAbuseApi({ action: 'admin-dismiss-flag', flagId: id });
      notify('Flag ditanda sudah disemak.');
    } else if (act === 'manual-unban') {
      const reason = prompt('Sebab buka ban manual (pilihan):', 'Dibuka manual oleh admin.');
      if (reason === null) return;
      if (id && !/^CUST-/i.test(String(id))) {
        const rtdb = (window.firebase && firebase.apps && firebase.apps.length) ? firebase.database() : null;
        if (!rtdb) throw new Error('Firebase Realtime Database belum sedia.');
        await rtdb.ref(`store/customer_moderation/${id}`).remove();
        notify('Sekatan akaun Google berjaya dibuka.');
      } else {
        await antiAbuseApi({ action: 'admin-unban', customerId: id, reason });
        notify('Sekatan berjaya dibuka.');
      }
    } else if (act === 'approve-appeal') {
      const reason = prompt('Nota kelulusan (pilihan):', 'Rayuan diluluskan.');
      if (reason === null) return;
      await antiAbuseApi({ action: 'admin-resolve-appeal', appealId: id, decision: 'approved', decisionReason: reason });
      notify('Rayuan diluluskan & sekatan dibuka.');
    } else if (act === 'reject-appeal') {
      const reason = prompt('Sebab penolakan rayuan:', 'Bukti belum mencukupi.');
      if (reason === null) return;
      await antiAbuseApi({ action: 'admin-resolve-appeal', appealId: id, decision: 'rejected', decisionReason: reason });
      notify('Rayuan ditolak.');
    }
    await loadSecurityPanel();
  } catch (err) { notify(err.message, true); }
});

byId('migrate-reviews-supabase')?.addEventListener('click', async event => {
  const btn = event.currentTarget;
  const statusEl = byId('migrate-reviews-status');
  const user = auth?.currentUser;
  if (!user) return notify('Sila log masuk sebagai admin dahulu.', true);
  if (!confirm('Salin semua ulasan lama dari Firestore ke Supabase sekarang? (Data Firestore tidak akan dipadam.)')) return;
  setBusy(btn, true, 'Memindahkan...');
  if (statusEl) statusEl.textContent = 'Sedang menyalin ulasan dari Firestore ke Supabase...';
  try {
    const token = await user.getIdToken(false);
    const res = await fetch('/api/review-moderation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({ action: 'migrate-to-supabase' })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Migrasi gagal. Semak Vercel env vars & SQL Supabase.');
    const summary = `Siap! ${data.total || 0} rekod disalin (${Object.entries(data.counts || {}).map(([k, v]) => k + ': ' + v).join(', ')})`;
    if (statusEl) statusEl.textContent = summary;
    notify('Berjaya salin ' + (data.total || 0) + ' rekod ulasan ke Supabase!');
  } catch (err) {
    if (statusEl) statusEl.textContent = 'Ralat: ' + (err.message || 'Gagal');
    notify(err.message || 'Gagal memindahkan ulasan.', true);
  } finally {
    setBusy(btn, false);
  }
});

// Kalkulator Untung (admin-only helper — tidak disimpan ke store/inventory public)
function parseExtraJsonVariants() {
  const raw = byId('extra-json')?.value?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.variants) && parsed.variants.length) {
      return { parsed, variants: parsed.variants };
    }
  } catch (_) {
    return null;
  }
  return null;
}

function calcProfitPrice(market, type, profitVal) {
  const safeVal = Number.isFinite(profitVal) && profitVal >= 0 ? profitVal : 0;
  const sellPrice = Math.round((type === 'percent' ? market * (1 + safeVal / 100) : market + safeVal) * 100) / 100;
  const netProfit = Math.round((sellPrice - market) * 100) / 100;
  const pct = market > 0 ? Math.round((netProfit / market) * 1000) / 10 : 0;
  return { sellPrice, netProfit, pct };
}

function escapeProfitHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function renderProfitVariants(preserveInputs = false) {
  const wrap = byId('p-profit-variants-wrap');
  const list = byId('p-profit-variants-list');
  if (!wrap || !list) return false;

  const saved = {};
  if (preserveInputs) {
    list.querySelectorAll('.profit-variant-input').forEach(inp => {
      const key = inp.dataset.variantKey;
      if (key && inp.value !== '') saved[key] = inp.value;
    });
  }

  const data = parseExtraJsonVariants();
  if (!data) {
    wrap.hidden = true;
    list.innerHTML = '';
    return false;
  }

  list.innerHTML = data.variants.map((v, idx) => {
    const label = v?.name || v?.id || `Pakej #${idx + 1}`;
    const key = String(v?.id || label || idx);
    const curPrice = Number(v?.price);
    const curText = Number.isFinite(curPrice) ? `RM${curPrice.toFixed(2)}` : '-';
    const prevVal = preserveInputs && saved[key] ? saved[key] : '';
    return `<div class="profit-variant-row" data-variant-idx="${idx}">
      <div class="profit-variant-name">
        <b>${escapeProfitHtml(label)}</b>
        <small>Semasa: ${curText}</small>
      </div>
      <input type="number" min="0" step="0.01" class="profit-variant-input" data-variant-idx="${idx}" data-variant-key="${escapeProfitHtml(key)}" placeholder="Modal RM" value="${escapeProfitHtml(prevVal)}">
      <span class="profit-variant-preview" data-variant-preview="${idx}">Semasa: ${curText}</span>
    </div>`;
  }).join('');

  wrap.hidden = false;
  return true;
}

function updateProfitChipActive() {
  const type = byId('p-profit-type')?.value || 'percent';
  const val = Number(byId('p-profit-value')?.value);
  document.querySelectorAll('#p-profit-calc .profit-chip').forEach(btn => {
    const active = btn.dataset.profitType === type && Number.isFinite(val) && Math.abs(Number(btn.dataset.profitVal) - val) < 0.001;
    btn.classList.toggle('active', active);
  });
}

function resetProductProfitCalc() {
  const marketEl = byId('p-market-price');
  const valEl = byId('p-profit-value');
  const summaryEl = byId('p-profit-summary');
  if (marketEl) marketEl.value = '';
  if (valEl) valEl.value = '';
  const hasVariants = renderProfitVariants(false);
  if (summaryEl) {
    summaryEl.innerHTML = hasVariants
      ? '<span>Masukkan modal untuk setiap pakej JSON (atau tekan <b>Guna harga semasa jadi modal</b>) dan pilih untung.</span>'
      : '<span>Masukkan harga market / modal untuk kira harga jual automatik.</span>';
  }
  updateProfitChipActive();
}

function applyProductProfitCalc() {
  const marketEl = byId('p-market-price');
  const valEl = byId('p-profit-value');
  const typeEl = byId('p-profit-type');
  const priceEl = byId('p-price');
  const summaryEl = byId('p-profit-summary');
  if (!marketEl || !valEl || !typeEl || !priceEl || !summaryEl) return;

  updateProfitChipActive();
  const market = Number(marketEl.value);
  const profitInput = Number(valEl.value);
  const profitVal = Number.isFinite(profitInput) && profitInput >= 0 ? profitInput : 0;
  const type = typeEl.value;

  const summaryParts = [];

  if (Number.isFinite(market) && market > 0) {
    const { sellPrice, netProfit, pct } = calcProfitPrice(market, type, profitVal);
    priceEl.value = sellPrice.toFixed(2);
    summaryParts.push(`<span>Harga Jual: <b>RM${sellPrice.toFixed(2)}</b></span><span>Untung: <strong>+RM${netProfit.toFixed(2)} (${pct}%)</strong></span>`);
  }

  const data = parseExtraJsonVariants();
  if (data) {
    let updatedCount = 0;
    document.querySelectorAll('#p-profit-variants-list .profit-variant-input').forEach(inp => {
      const idx = Number(inp.dataset.variantIdx);
      const variant = data.variants[idx];
      if (!variant) return;
      const previewEl = document.querySelector(`#p-profit-variants-list [data-variant-preview="${idx}"]`);
      const modalVal = inp.value.trim() === '' ? NaN : Number(inp.value);
      if (Number.isFinite(modalVal) && modalVal > 0) {
        const { sellPrice, netProfit, pct } = calcProfitPrice(modalVal, type, profitVal);
        variant.price = sellPrice;
        updatedCount += 1;
        if (previewEl) {
          previewEl.innerHTML = `Jual: <b>RM${sellPrice.toFixed(2)}</b> <strong>(+RM${netProfit.toFixed(2)} / ${pct}%)</strong>`;
        }
      } else if (previewEl) {
        const curPrice = Number(variant.price);
        previewEl.textContent = `Semasa: ${Number.isFinite(curPrice) ? `RM${curPrice.toFixed(2)}` : '-'}`;
      }
    });

    if (updatedCount > 0) {
      byId('extra-json').value = JSON.stringify(data.parsed, null, 2);
      const label = type === 'percent' ? `+${profitVal}%` : `+RM${profitVal.toFixed(2)}`;
      summaryParts.push(`<span><b>${updatedCount}/${data.variants.length} pakej JSON</b> dikemas kini (${label})</span>`);
    }
  }

  if (summaryParts.length) {
    summaryEl.innerHTML = summaryParts.join('');
  } else {
    summaryEl.innerHTML = data
      ? '<span>Masukkan modal untuk setiap pakej JSON (atau tekan <b>Guna harga semasa jadi modal</b>) dan pilih untung.</span>'
      : '<span>Masukkan harga market / modal untuk kira harga jual automatik.</span>';
  }
}

byId('p-market-price')?.addEventListener('input', applyProductProfitCalc);
byId('p-profit-value')?.addEventListener('input', applyProductProfitCalc);
byId('p-profit-type')?.addEventListener('change', applyProductProfitCalc);
byId('p-profit-variants-list')?.addEventListener('input', event => {
  if (event.target.matches('.profit-variant-input')) applyProductProfitCalc();
});
byId('p-profit-copy-current')?.addEventListener('click', () => {
  const data = parseExtraJsonVariants();
  if (!data) return;
  document.querySelectorAll('#p-profit-variants-list .profit-variant-input').forEach(inp => {
    const idx = Number(inp.dataset.variantIdx);
    const curPrice = Number(data.variants[idx]?.price);
    if (Number.isFinite(curPrice) && curPrice > 0) inp.value = curPrice.toFixed(2);
  });
  applyProductProfitCalc();
});
byId('extra-json')?.addEventListener('input', () => {
  if (editorMode === 'product') renderProfitVariants(true);
});
byId('p-profit-calc')?.addEventListener('click', event => {
  const chip = event.target.closest('.profit-chip');
  if (!chip) return;
  byId('p-profit-type').value = chip.dataset.profitType || 'percent';
  byId('p-profit-value').value = chip.dataset.profitVal || '';
  applyProductProfitCalc();
});
