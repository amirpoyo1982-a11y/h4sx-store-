
// --- REVIEW SYSTEM NOTICE POPUP ---
const REVIEW_SYSTEM_POPUP_KEY = 'h4sx_review_system_notice_hidden_until';
const REVIEW_SYSTEM_HIDE_MS = 90 * 60 * 1000;
let autoPopupShownThisPage = false;
const AUTO_POPUP_CONFIG_DEADLINE = Date.now() + 6000;

function waitForAutoPopupConfig(retry) {
  if (kedaiConfigLoaded) return false;
  if (Date.now() < AUTO_POPUP_CONFIG_DEADLINE) window.setTimeout(retry, 450);
  return true;
}
function autoAnnouncementPending() {
  const config = getAnnouncementConfig();
  return config.active && config.id && !isAnnouncementHidden(config) && !dismissedAnnouncementIds.has(config.id);
}
function autoChangelogPending() {
  try { return !localStorage.getItem(CHANGELOG_STORAGE_KEY); } catch (error) { return true; }
}
function autoStoreClosed() {
  return document.getElementById('closure-overlay')?.style.display === 'flex';
}

// Keep the phone layout at its intended scale, including Safari gesture zoom.
['gesturestart', 'gesturechange', 'gestureend'].forEach(eventName => {
  document.addEventListener(eventName, event => event.preventDefault(), { passive: false });
});

function shouldShowReviewSystemPopup() {
  try {
    const hiddenUntil = Number(localStorage.getItem(REVIEW_SYSTEM_POPUP_KEY) || 0);
    return !hiddenUntil || Date.now() >= hiddenUntil;
  } catch (e) {
    return true;
  }
}

function isClosedCatalogView(config = currentStoreConfig) {
  if (!flagOff(config.store_closed_notice_visible) || flagOn(config.maintenance)) return false;
  return flagOff(config.bukakedai) || shouldStoreCloseAutomatically(config).closed;
}

function blockOrderInClosedCatalogView() {
  if (!isClosedCatalogView()) return false;
  toast('Kedai sedang ditutup. Katalog boleh dilihat tetapi pesanan tidak tersedia.', true);
  return true;
}

function openReviewSystemPopup() {
  const popup = document.getElementById('review-system-popup');
  if (!popup || !shouldShowReviewSystemPopup() || autoPopupShownThisPage || isDirectCatalogVisit()) return;
  if (waitForAutoPopupConfig(openReviewSystemPopup)) return;
  // An announcement or changelog gets the single automatic popup slot first.
  if (autoAnnouncementPending() || autoChangelogPending() || autoStoreClosed()) return;
  // Wait for the intro or a customer-opened dialog to finish.
  if (document.getElementById('h4sx-intro-host') ||
      document.getElementById('h4sx-announcement-modal')?.classList.contains('show') ||
      document.querySelector('.order-modal.show, #changelog-modal.show, #product-modal.show')) {
    window.setTimeout(openReviewSystemPopup, 1200);
    return;
  }
  popup.classList.add('show');
  popup.setAttribute('aria-hidden', 'false');
  autoPopupShownThisPage = true;
}

function closeReviewSystemPopup(fromButton) {
  const popup = document.getElementById('review-system-popup');
  const hideCheck = document.getElementById('reviewSystemHideCheck');
  if (hideCheck?.checked) {
    try {
      localStorage.setItem(REVIEW_SYSTEM_POPUP_KEY, String(Date.now() + REVIEW_SYSTEM_HIDE_MS));
    } catch (e) {}
  }
  if (popup) {
    popup.classList.remove('show');
    popup.setAttribute('aria-hidden', 'true');
  }
  if (fromButton && typeof toast === 'function') {
    toast(hideCheck?.checked ? 'Notis disembunyikan selama 1 jam 30 minit.' : 'Notis ditutup.');
  }
}

function initReviewSystemPopup() {
  if (isDirectCatalogVisit()) return;
  setTimeout(openReviewSystemPopup, 1800);
}

function isDirectCatalogVisit() {
  const params = new URLSearchParams(window.location.search);
  return ['preview', 'game', 'part', 'item', 'review', 'order', 'redeem', 'promo', 'vote'].some(key => params.has(key));
}

// --- DATE & TIME DISPLAY ---
function updateDateTime() {
  const now = new Date();
  const options = { 
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false, timeZone: 'Asia/Kuala_Lumpur'
  };
  const dtEl = document.getElementById('datetime-display');
  if (dtEl) {
    dtEl.textContent = now.toLocaleString('ms-MY', options);
  }
  const closureDtEl = document.getElementById('closure-datetime');
  if (closureDtEl) {
    closureDtEl.textContent = now.toLocaleString('ms-MY', options);
  }
}
updateDateTime();
setInterval(updateDateTime, 1000);

// --- RECEIPT FUNCTIONS ---
function boldWhatsAppMessage(message) {
  return String(message ?? '').replace(/\r\n?/g, '\n').split('\n').map(line => {
    const text = line.trim();
    if (!text || /^[-=_]{3,}$/.test(text) || /^https?:\/\/\S+$/i.test(text)) return line;
    if (text.includes('*')) return line;
    return '*' + text + '*';
  }).join('\n');
}
let currentReceiptText = '';
let html2CanvasPromise = null;

function ensureHtml2Canvas() {
  if (window.html2canvas) return Promise.resolve(window.html2canvas);
  if (html2CanvasPromise) return html2CanvasPromise;
  html2CanvasPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
    script.async = true;
    script.onload = () => resolve(window.html2canvas);
    script.onerror = () => reject(new Error('Gagal load html2canvas'));
    document.head.appendChild(script);
  });
  return html2CanvasPromise;
}

function generateReceiptCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = 'h4sx-';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code.toUpperCase();
}

function formatReceiptDateTime() {
  const now = new Date();
  const options = { 
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    hour12: false, timeZone: 'Asia/Kuala_Lumpur'
  };
  return now.toLocaleString('ms-MY', options);
}

function openReceipt() {
  if (blockOrderInClosedCatalogView()) return;
  const username = document.getElementById('roblox-username').value || '-';
  const receiptCode = generateReceiptCode();
  const receiptDatetime = formatReceiptDateTime();
  
  // Set receipt fields
  document.getElementById('receipt-code').textContent = receiptCode;
  document.getElementById('receipt-datetime').textContent = receiptDatetime;
  document.getElementById('receipt-username').textContent = username;
  
  // Build receipt items
  const receiptItemsEl = document.getElementById('receipt-items');
  receiptItemsEl.innerHTML = '';
  let total = 0;
  
  cartItems.forEach(ci => {
    const item = inventory.find(i => i.id === ci.id);
    if (!item) return;
    const promo = getCartPromoResult(item, ci);
    const itemTotal = promo.final * ci.qty;
    total += itemTotal;
    const div = document.createElement('div');
    div.className = 'receipt-item-line';
    div.innerHTML = `
      <div>
        <div class="receipt-item-name">${cartEntryName(item, ci)}${promo.valid ? ' (' + promo.promo.code + ')' : ''}</div>
        <div class="receipt-item-qty">x${ci.qty}</div>
      </div>
      <div class="receipt-item-price">RM${itemTotal.toFixed(2)}</div>
    `;
    receiptItemsEl.appendChild(div);
  });
  
  document.getElementById('receipt-total').textContent = `RM${total.toFixed(2)}`;
  
  // Build receipt text for copy/WA
  currentReceiptText = `
H4SX STORE - RESIT PEMBELIAN
============================
No. Resit: ${receiptCode}
Tarikh & Masa: ${receiptDatetime}
Negara: Malaysia
Username Roblox: ${username}

Item Dibeli:
`;
  cartItems.forEach(ci => {
    const item = inventory.find(i => i.id === ci.id);
    if (!item) return;
    const promo = getCartPromoResult(item, ci);
    currentReceiptText += `- ${cartEntryName(item, ci)}${promo.valid ? ' [' + promo.promo.code + ']' : ''} x${ci.qty} = RM${(promo.final * ci.qty).toFixed(2)}\n`;
  });
  currentReceiptText += `
============================
Jumlah: RM${total.toFixed(2)}
============================
Terima kasih kerana membeli di H4SX STORE!
`;
  
  // Update WA link
  const waLink = document.getElementById('receipt-wa-link');
  waLink.href = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(boldWhatsAppMessage(currentReceiptText))}`;
  
  // Show modal
  const modal = document.getElementById('receipt-modal');
  modal.classList.add('show');
}

function closeReceipt() {
  const modal = document.getElementById('receipt-modal');
  modal.classList.remove('show');
}

function copyReceipt() {
  navigator.clipboard.writeText(currentReceiptText).then(() => {
    toast('Resit disalin ke papan keratan!', false);
  }).catch(err => {
    console.error('Copy failed:', err);
    toast('Gagal menyalin resit', true);
  });
}

function openAiHelper() {
  const modal = document.getElementById('ai-helper-modal');
  if (!modal) return;
  modal.classList.add('show');
  document.getElementById('ai-float-bubble')?.classList.add('is-hidden');
}
function closeAiHelper() {
  const modal = document.getElementById('ai-helper-modal');
  if (!modal) return;
  modal.classList.remove('show');
  document.getElementById('ai-float-bubble')?.classList.remove('is-hidden');
}
function askAiPreset(text) {
  askAiHelper(text);
}
const aiChatHistory = [];
function appendAiMessage(type, text) {
  const box = document.getElementById('ai-chat-messages');
  if (!box) return null;
  const msg = document.createElement('div');
  msg.className = 'ai-msg ' + (type === 'user' ? 'ai-msg-user' : 'ai-msg-bot');
  msg.innerHTML = formatAiMessage(text);
  box.appendChild(msg);
  box.scrollTop = box.scrollHeight;
  return msg;
}
function setAiTypingBubble(msg) {
  if (!msg) return;
  msg.classList.add('ai-msg-typing');
  msg.innerHTML = '<span></span><span></span><span></span>';
}
function typeAiMessage(msg, text) {
  if (!msg) return;
  const box = document.getElementById('ai-chat-messages');
  const fullText = String(text || '');
  let index = 0;
  if (msg._aiTypeTimer) window.clearTimeout(msg._aiTypeTimer);
  msg.classList.remove('ai-msg-typing');
  msg.textContent = '';
  const step = () => {
    index = Math.min(fullText.length, index + 18);
    msg.textContent = fullText.slice(0, index);
    if (box) box.scrollTop = box.scrollHeight;
    if (index < fullText.length) {
      msg._aiTypeTimer = window.setTimeout(step, 3);
    } else {
      msg.innerHTML = formatAiMessage(fullText);
      msg._aiTypeTimer = null;
    }
  };
  step();
}
function formatAiMessage(text) {
  const escaped = escapeHtml(String(text || ''));
  return escaped
    .split(/(https?:\/\/[^\s<]+)/g)
    .map(part => {
      if (/^https?:\/\//i.test(part)) {
        const cleanUrl = part.replace(/[.,!?)]$/g, '');
        const tail = part.slice(cleanUrl.length);
        return '<a href="' + cleanUrl + '" target="_blank" rel="noopener">' + cleanUrl + '</a>' + tail;
      }
      return part.replace(/\b(60\d{8,12})\b/g, '<a href="https://wa.me/$1" target="_blank" rel="noopener">+$1</a>');
    })
    .join('')
    .replace(/\n/g, '<br>');
}
function helperIncludes(text, words) {
  const lower = String(text || '').toLowerCase();
  return words.some(word => lower.includes(word));
}
function helperFindItems(question) {
  const q = String(question || '').toLowerCase();
  const words = q.split(/[^a-z0-9]+/i).filter(word => word.length > 2);
  const extras = [];
  if (/brookhaven|gamepass|premium|vip|vehicle|estate|music/.test(q)) extras.push('brookhaven');
  if (/free\s*fire|\bff\b/.test(q)) extras.push('free', 'fire');
  if (/blox|fruit|buah|roblox/.test(q)) extras.push('blox', 'fruit');
  const keys = [...new Set([...words, ...extras])];
  return inventory
    .map((item, index) => {
      const haystack = [item.name, item.game, item.platform, item.gameGroup, item.subcategory, item.desc]
        .map(value => String(value || '').toLowerCase())
        .join(' ');
      const score = keys.reduce((total, word) => total + (haystack.includes(word) ? 1 : 0), 0);
      return { item, index, score };
    })
    .filter(row => row.score > 0)
    .sort((a, b) => (b.score - a.score) || Number(a.item.price || 0) - Number(b.item.price || 0) || a.index - b.index)
    .map(row => row.item);
}
function helperItemLines(items, title = 'Saya jumpa item ni dalam katalog:') {
  const lines = items.slice(0, 4).map(item => {
    const stock = Number(item.stock || 0) > 0 ? 'stok ' + item.stock : 'stok kena semak';
    return '- ' + item.name + ' RM' + Number(item.price || 0).toFixed(2) + ' (' + stock + ')';
  });
  return title + '\n' + lines.join('\n') + '\n\nNak confirm stok/order, chat admin: https://wa.me/' + WA_NUMBER;
}
function helperCheapestItems() {
  return inventory
    .filter(item => Number(item.price || 0) > 0 && Number(item.stock || 0) !== 0)
    .sort((a, b) => Number(a.price || 0) - Number(b.price || 0))
    .slice(0, 5);
}
function getLocalHelperAnswer(question) {
  const q = String(question || '').toLowerCase();
  const wantsAdmin = helperIncludes(q, ['admin', 'agent', 'nombor', 'number', 'phone', 'whatsapp', 'wasap', 'link', 'chat', 'support']);
  const asksBuy = helperIncludes(q, ['cara beli', 'nak beli', 'checkout', 'buy', 'cart', 'lepas bayar', 'resit', 'bayar', 'payment']);
  const asksSafe = helperIncludes(q, ['safe', 'selamat', 'trusted', 'trust', 'scam', 'legit', 'tipu', 'nipu']);
  const asksTime = helperIncludes(q, ['berapa lama', 'lama', 'proses', 'delivery', 'deliver', 'siap bila', 'tunggu', 'minit', 'jam']);
  const asksCheap = helperIncludes(q, ['paling murah', 'termurah', 'murah apa', 'murah', 'budget', 'bajet', 'lowest', 'cheap']);
  const asksReview = helperIncludes(q, ['review', 'ulasan', 'rating', 'rate', 'testimoni']);
  const asksChannel = helperIncludes(q, ['channel', 'saluran', 'whatsapp channel', 'post', 'update review', 'follow']);
  const asksWebsite = helperIncludes(q, ['website', 'web', 'site', 'kedai', 'store']);
  const greeting = /^(hai|hi|hello|helo|weh|yo|assalam|salam)\b/i.test(q);
  const thanks = helperIncludes(q, ['terima kasih', 'thanks', 'thank you', 'tq']);
  const who = helperIncludes(q, ['siapa awak', 'awak siapa', 'kamu siapa', 'kau siapa', 'helper apa']);

  if (greeting) return 'Hai boss. Saya H4SX Helper. Boleh tanya pasal cara beli, harga, stok, proses order, resit, review, atau link admin.';
  if (thanks) return 'Sama-sama boss. Kalau ada apa-apa lagi nak tanya, terus taip saja sini.';
  if (who) return 'Saya H4SX Helper, pembantu ringkas untuk bantu customer H4SX tentang item, harga, stok, cara beli, resit, review dan support admin.';
  if (asksCheap) {
    const cheap = helperCheapestItems();
    return cheap.length ? helperItemLines(cheap, 'Yang murah dalam katalog sekarang:') : 'Saya belum nampak data harga yang jelas. Boleh semak website utama: https://www.h4sxmy.xyz/';
  }
  const foundItems = helperFindItems(question);
  if (foundItems.length && helperIncludes(q, ['ada', 'stok', 'harga', 'berapa', 'item', 'akun', 'account', 'gamepass', 'buah', 'fruit', 'roblox', 'brookhaven'])) {
    return helperItemLines(foundItems);
  }
  if (asksBuy) {
    return 'Cara beli dekat H4SX:\n1. Pilih item dekat katalog.\n2. Tekan Beli WhatsApp.\n3. Admin semak stok dan bagi arahan bayaran rasmi.\n4. Bayar melalui QR DuitNow/TNG yang diberi admin.\n5. Screenshot resit dan hantar ke WhatsApp admin: https://wa.me/' + WA_NUMBER;
  }
  if (asksSafe) {
    return 'Safe boss, tapi tetap semak item dulu sebelum bayar. Proses H4SX: bayar melalui QR rasmi, simpan screenshot resit, kemudian hantar bukti bayaran ke admin.\n\nReview pelanggan: https://www.h4sxmy.xyz/review\nWhatsApp admin: https://wa.me/' + WA_NUMBER;
  }
  if (asksTime) {
    return 'Biasanya proses order sekitar 1-30 minit selepas resit diterima admin. Kalau stok/login/order tertentu perlukan semakan, mungkin ambil masa lebih lama.\n\nLepas bayar terus hantar resit: https://wa.me/' + WA_NUMBER;
  }
  if (asksReview) {
    return 'Boleh tengok atau hantar review dekat sini:\nhttps://www.h4sxmy.xyz/review\n\nKalau kod review tak ada, minta admin bantu: https://wa.me/' + WA_NUMBER;
  }
  if (asksWebsite || wantsAdmin) {
    return 'Alamat rasmi H4SX:\nWebsite utama: https://www.h4sxmy.xyz/\nWebsite review: https://www.h4sxmy.xyz/review\nChannel WhatsApp: ' + H4SX_CHANNEL_URL + '\n\nWhatsApp admin: https://wa.me/' + WA_NUMBER;
  }
  return 'Boleh boss. Untuk H4SX, saya boleh bantu pasal harga, stok, cara beli, proses order, resit, review dan link admin.\n\nCuba tanya contoh: "item paling murah apa?", "cara beli macam mana?", atau "ada stok untuk game ini?"';
}
function askAiHelper(presetQuestion) {
  const question = String(presetQuestion || '').trim();
  if (!question) return;
  appendAiMessage('user', question);
  aiChatHistory.push({ role: 'customer', text: question });
  while (aiChatHistory.length > 8) aiChatHistory.shift();
  const thinking = appendAiMessage('bot', 'Sekejap ya, saya semak info H4SX dulu...');
  setAiTypingBubble(thinking);
  window.setTimeout(() => {
    const finalAnswer = getLocalHelperAnswer(question);
    typeAiMessage(thinking, finalAnswer);
    aiChatHistory.push({ role: 'assistant', text: finalAnswer });
    while (aiChatHistory.length > 8) aiChatHistory.shift();
  }, 120);
}

function getReceiptItemRows() {
  const rows = [];
  document.querySelectorAll('#receipt-items .receipt-item-line, #receipt-items > div').forEach(row => {
    const name = row.querySelector('.receipt-item-name')?.textContent?.trim() || row.children?.[0]?.children?.[0]?.textContent?.trim() || '';
    const qty = row.querySelector('.receipt-item-qty')?.textContent?.trim() || row.children?.[0]?.children?.[1]?.textContent?.trim() || '';
    const price = row.querySelector('.receipt-item-price')?.textContent?.trim() || row.children?.[1]?.textContent?.trim() || '';
    if (name || price) rows.push({ name, qty, price });
  });
  return rows;
}

function renderReceiptCanvas() {
  const rows = getReceiptItemRows();
  const width = 720;
  const rowHeight = 78;
  const height = Math.max(760, 610 + rows.length * rowHeight);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = width;
  canvas.height = height;

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#e8f8ff');
  bg.addColorStop(.45, '#ffffff');
  bg.addColorStop(1, '#f1fbff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  roundRectCanvas(ctx, 34, 28, width - 68, height - 56, 34);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(14,165,233,.22)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const top = ctx.createLinearGradient(34, 28, width - 34, 28);
  top.addColorStop(0, '#0ea5e9');
  top.addColorStop(.62, '#06b6d4');
  top.addColorStop(1, '#22c55e');
  ctx.fillStyle = top;
  roundRectCanvas(ctx, 34, 28, width - 68, 8, 4);
  ctx.fill();

  const logo = ctx.createLinearGradient(76, 72, 150, 146);
  logo.addColorStop(0, '#38d5ff');
  logo.addColorStop(1, '#0a3e7a');
  roundRectCanvas(ctx, 76, 72, 74, 74, 20);
  ctx.fillStyle = logo;
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '1000 23px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('H4', 98, 116);

  ctx.fillStyle = '#0ea5e9';
  ctx.font = '1000 32px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('H4SX STORE', 170, 105);
  ctx.fillStyle = '#64748b';
  ctx.font = '700 16px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Resit Pembelian Rasmi', 170, 132);

  const code = document.getElementById('receipt-code')?.textContent?.trim() || '-';
  const datetime = document.getElementById('receipt-datetime')?.textContent?.trim() || '-';
  const country = document.getElementById('receipt-country')?.textContent?.trim() || 'Malaysia';
  const username = document.getElementById('receipt-username')?.textContent?.trim() || '-';
  const total = document.getElementById('receipt-total')?.textContent?.trim() || 'RM0.00';
  const info = [
    ['No. Resit', code],
    ['Tarikh & Masa', datetime],
    ['Negara', country],
    ['Username Roblox', username]
  ];

  roundRectCanvas(ctx, 76, 184, width - 152, 190, 22);
  ctx.fillStyle = '#f1f8ff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(14,165,233,.14)';
  ctx.stroke();
  info.forEach((pair, index) => {
    const y = 226 + index * 40;
    ctx.fillStyle = '#64748b';
    ctx.font = '800 15px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(pair[0], 104, y);
    ctx.fillStyle = '#06152d';
    ctx.font = '900 17px "Plus Jakarta Sans", Arial, sans-serif';
    const value = pair[1].length > 34 ? pair[1].slice(0, 32) + '..' : pair[1];
    ctx.textAlign = 'right';
    ctx.fillText(value, width - 104, y);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = '#06152d';
  ctx.font = '1000 20px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Item Dibeli', 76, 420);
  let y = 446;
  rows.forEach(row => {
    roundRectCanvas(ctx, 76, y, width - 152, 62, 18);
    ctx.fillStyle = '#f8fcff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(14,165,233,.13)';
    ctx.stroke();
    ctx.fillStyle = '#06152d';
    ctx.font = '900 17px "Plus Jakarta Sans", Arial, sans-serif';
    const lines = wrapCanvasText(ctx, row.name, 350).slice(0, 2);
    lines.forEach((line, idx) => ctx.fillText(line, 100, y + 25 + idx * 20));
    ctx.fillStyle = '#64748b';
    ctx.font = '800 14px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(row.qty || 'x1', 100, y + 52);
    ctx.fillStyle = '#0ea5e9';
    ctx.font = '1000 18px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(row.price, width - 100, y + 38);
    ctx.textAlign = 'left';
    y += rowHeight;
  });

  roundRectCanvas(ctx, 76, y + 18, width - 152, 76, 22);
  const totalGrad = ctx.createLinearGradient(76, y + 18, width - 76, y + 18);
  totalGrad.addColorStop(0, '#0ea5e9');
  totalGrad.addColorStop(1, '#06b6d4');
  ctx.fillStyle = totalGrad;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 20px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Jumlah', 106, y + 64);
  ctx.font = '1000 30px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(total, width - 106, y + 66);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#64748b';
  ctx.font = '800 15px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Simpan resit ini dan hantar ke WhatsApp admin selepas pembayaran.', 76, height - 82);
  ctx.fillStyle = '#0ea5e9';
  ctx.font = '1000 16px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('www.h4sxmy.xyz', 76, height - 52);
  return canvas;
}

async function getReceiptCanvas() {
  return renderReceiptCanvas();
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Canvas blob kosong')), 'image/png');
  });
}

async function downloadReceiptImage() {
  try {
    toast('Sila tunggu, sedang memuat turun resit...', false);
    const canvas = await getReceiptCanvas();
    const link = document.createElement('a');
    link.download = `resit-h4sx-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast('Resit berjaya dimuat turun!', false);
  } catch (error) {
    console.error('Download failed:', error);
    toast('Gagal memuat turun resit', true);
  }
}

async function copyReceiptImage() {
  try {
    toast('Sila tunggu, sedang menyalin gambar resit...', false);
    const canvas = await getReceiptCanvas();
    const blob = await canvasToBlob(canvas);
    if (!navigator.clipboard || !window.ClipboardItem) {
      await navigator.clipboard?.writeText(currentReceiptText);
      toast('Browser tak support copy gambar. Teks resit disalin.', false);
      return;
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Gambar resit disalin ke clipboard!', false);
  } catch (error) {
    console.error('Copy image failed:', error);
    try {
      await navigator.clipboard?.writeText(currentReceiptText);
      toast('Copy gambar diblock browser. Teks resit disalin sebagai backup.', false);
    } catch (textError) {
      toast('Gagal menyalin gambar resit. Cuba Muat Turun.', true);
    }
  }
}
// --- CONFIGURATION ---
const BACKGROUND_3D_URL = 'https://sketchfab.com/3d-models/free-downloadable-pixel-earth-low-poly-139cb0a9b41a4e088dd42ca4871a3125'; 
// Tukar link kat atas ni je kalau nak tukar model background.
const GIST_ID = '5ed3872290715d7833e788c7b0014f79';
const DEFAULT_WA_NUMBER = '6285178259060';
let WA_NUMBER = DEFAULT_WA_NUMBER;
const H4SX_CHANNEL_URL = null;
let H4SX_PAYMENT_CATALOG_URL = 'https://wa.me/' + DEFAULT_WA_NUMBER;
const GAMES_GIST_URLS = [
  'https://gist.githubusercontent.com/amirpoyo1982-a11y/92b41c9122c025c2536e68353a82ee0f/raw/games.json',
  'https://gist.githubusercontent.com/amirpoyo1982-a11y/9bcbef00866205608fb46fc7a0ef5235/raw/games.json'
];
const INVENTORY_GIST_URLS = [
  'https://gist.githubusercontent.com/amirpoyo1982-a11y/' + GIST_ID + '/raw/inventory.json',
  'https://gist.githubusercontent.com/amirpoyo1982-a11y/9bcbef00866205608fb46fc7a0ef5235/raw/inventory.json'
];
const KEDAI_GIST_URL = 'https://gist.githubusercontent.com/amirpoyo1982-a11y/5ed3872290715d7833e788c7b0014f79/raw/kedai.json';
const REALTIME_STORE_ROOT = 'store';
let realtimeDb = null;
let realtimeGamesListening = false;
let realtimeInventoryListening = false;
let realtimeConfigListening = false;

// === STORE CONFIG (Payment & Checkout Settings) ===
// Edit setting kat bawah ni untuk enable/disable QR dan username
let storeConfig = {
  whatsapp_number: DEFAULT_WA_NUMBER,
  payment: {
    duitNow: {
      enabled: true,
      qrUrl: 'https://i.ibb.co/bRyG06zY/image.png',
      accountName: 'Nurwazni'
    },
    tng: {
      enabled: true,
      qrUrl: 'https://i.ibb.co/bRyG06zY/image.png',
      accountName: 'Nurwazni'
    }
  },
  checkout: {
    requireRobloxUsername: true
  },
  warnBox: {
    showName: true,
    accountName: 'Nurwazni'
  },
  promote: {
    enabled: true
  }
};

const DEFAULT_MARKET_LOGO = 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
const DEFAULT_MARKET_LOGO_DISPLAY = 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
const DEFAULT_MARKET_FAVICON = 'assets/favicon.png';
const DEFAULT_MARKET_COLORS = { primaryColor:'#0ea5e9', secondaryColor:'#7c3aed', accentColor:'#10b981' };
function applyWebsiteTheme(config = storeConfig) {
  const theme = config?.websiteTheme && typeof config.websiteTheme === 'object' ? config.websiteTheme : {};
  const validColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;
  const primary = validColor(theme.primaryColor, DEFAULT_MARKET_COLORS.primaryColor);
  const secondary = validColor(theme.secondaryColor, DEFAULT_MARKET_COLORS.secondaryColor);
  const accent = validColor(theme.accentColor, DEFAULT_MARKET_COLORS.accentColor);
  const mix = (hex, target, amount) => {
    const parts = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
    return '#' + parts.map(part => Math.round(part + (target - part) * amount).toString(16).padStart(2, '0')).join('');
  };
  const glow = (hex, opacity) => 'rgba(' + [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16)).join(',') + ',' + opacity + ')';
  const colors = {
    '--primary':primary, '--sky':primary, '--primary2':mix(primary,255,.24), '--sky2':mix(primary,255,.24),
    '--primary3':mix(primary,0,.18), '--sky3':mix(primary,0,.18), '--primary-hover':mix(primary,0,.18), '--sky-hover':mix(primary,0,.18),
    '--primary-glow':glow(primary,.25), '--sky-glow':glow(primary,.25),
    '--primary-gradient':'linear-gradient(135deg, ' + primary + ', ' + mix(primary,255,.24) + ')',
    '--secondary':secondary, '--ps-secondary':secondary, '--secondary2':mix(secondary,255,.24),
    '--secondary-glow':glow(secondary,.18), '--secondary-gradient':'linear-gradient(135deg, ' + secondary + ', ' + mix(secondary,255,.24) + ')',
    '--accent':accent, '--green':accent, '--accent2':mix(accent,255,.24), '--accent-glow':glow(accent,.18),
    '--gradient-aurora':'linear-gradient(135deg, ' + primary + ', ' + accent + ', ' + secondary + ')',
    '--gradient-aurora-bg':'linear-gradient(135deg, ' + glow(primary,.08) + ', ' + glow(accent,.06) + ', ' + glow(secondary,.06) + ')'
  };
  Object.entries(colors).forEach(([name, value]) => document.documentElement.style.setProperty(name, value));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', primary);
  const logo = document.getElementById('market-logo');
  if (logo) {
    const logoUrl = String(theme.logoImage || '').trim();
    const nextUrl = /^https:\/\//i.test(logoUrl) && logoUrl !== DEFAULT_MARKET_LOGO ? logoUrl : DEFAULT_MARKET_LOGO_DISPLAY;
    const requestedScale = Number(theme.logoScale);
    const logoScale = Number.isFinite(requestedScale) ? Math.min(3, Math.max(1, requestedScale / 100)) : 1;
    logo.style.setProperty('--market-logo-scale', String(logoScale));
    logo.onerror = () => {
      logo.onerror = null;
      logo.src = DEFAULT_MARKET_LOGO;
      document.getElementById('market-favicon')?.setAttribute('href', DEFAULT_MARKET_FAVICON);
    };
    if (logo.src !== nextUrl) logo.src = nextUrl;
    document.getElementById('market-favicon')?.setAttribute('href', nextUrl === DEFAULT_MARKET_LOGO_DISPLAY ? DEFAULT_MARKET_FAVICON : nextUrl);
  }
  const animatedBrandRaw = config?.animated_brand_enabled ?? config?.animatedBrandEnabled;
  const animatedBrandOn = animatedBrandRaw === undefined
    ? true
    : (animatedBrandRaw !== false && String(animatedBrandRaw).toLowerCase() !== 'false' && animatedBrandRaw !== 0 && String(animatedBrandRaw) !== '0');
  document.documentElement.classList.toggle('h4sx-animated-brand-on', animatedBrandOn);
}

function normalizeWhatsAppTarget(value, fallback = DEFAULT_WA_NUMBER) {
  const raw = String(value || '').trim();
  const linkMatch = raw.match(/https?:\/\/(?:www\.)?wa\.me\/([a-z0-9._-]+)/i);
  if (linkMatch) return linkMatch[1];
  let target = raw.replace(/^@/, '').replace(/\D/g, '');
  if (target.startsWith('0')) target = '60' + target.slice(1);
  if (/^\d{8,15}$/.test(target)) return target;
  target = raw.replace(/^@/, '');
  return /^[a-z0-9._-]{3,64}$/i.test(target) ? target : fallback;
}

function configuredPrimaryWhatsAppTarget(config = storeConfig) {
  return config?.whatsapp_link
    || config?.whatsappLink
    || config?.whatsapp_number
    || config?.whatsappNumber
    || config?.contact?.whatsapp
    || config?.support?.whatsapp
    || DEFAULT_WA_NUMBER;
}

function applyPrimaryWhatsAppNumber(config = storeConfig) {
  const previous = WA_NUMBER;
  WA_NUMBER = normalizeWhatsAppTarget(configuredPrimaryWhatsAppTarget(config), previous || DEFAULT_WA_NUMBER);
  H4SX_PAYMENT_CATALOG_URL = 'https://wa.me/' + WA_NUMBER;
  document.querySelectorAll('a[href*="wa.me/"]').forEach(link => {
    try {
      const url = new URL(link.href, window.location.href);
      const current = decodeURIComponent(String(url.pathname || '')).replace(/^\/+|\/+$/g, '').split('/')[0];
      if (current.toLowerCase() !== String(previous).toLowerCase() && current !== DEFAULT_WA_NUMBER) return;
      url.pathname = '/' + encodeURIComponent(WA_NUMBER);
      link.href = url.toString();
    } catch (error) {}
  });
}

let activePayMethod = 'duitnow';
let spamCounts = {};
let toastTimeouts = {};
const PAY_QR = {
  duitnow: { url:'https://i.ibb.co/bRyG06zY/image.png', name:'Nurwazni', sub:'DuitNow QR', wa:'DuitNow QR' },
  tng:     { url:'https://i.ibb.co/bRyG06zY/image.png', name:'Nurwazni', sub:"Touch 'n Go eWallet", wa:'TNG eWallet' }
};
let inventory = [], cartItems = [], currentGame = '', modalItemId = null;
let cartSelectedKeys = new Set();
let modalVariantId = '', modalQuantity = 1;
const CART_STORAGE_KEY = 'h4sx_cart_v1';
const CUSTOMER_ORDER_STORAGE_KEY = 'h4sx_customer_order_id';
const CUSTOMER_ORDER_ACCESS_PREFIX = 'h4sx_customer_order_access_';
const CUSTOMER_ORDER_PROFILE_KEY = 'h4sx_customer_order_profile_v1';
const CUSTOMER_ORDER_PENDING_VIEW_KEY = 'h4sx_customer_order_pending_view';
const CUSTOMER_ORDER_STATUSES = ['Menunggu Pembayaran','Menunggu Pengesahan','Pesanan anda sedang disahkan','Sudah Dibayar','Sedang Diproses','Completed'];
let activeCustomerOrderId = '';
let activeCustomerOrder = null;
let activeCustomerOrderClaim = null;
let activeCustomerOrderPrivate = null;
let activeCustomerOrderWhatsAppMode = 'order';
let customerOrderRef = null;
let customerOrderClaimRef = null;
let activeCustomerOrderDelivery = null;
let activeCustomerOrderAccessToken = '';
let customerOrderAutoViewPending = false;
let customerOrderClaimLoaded = false;

function saveCustomerOrderProfile(customerName, phone) {
  try {
    const cleanName = String(customerName || '').trim().slice(0, 60);
    const cleanPhone = String(phone || '').trim().slice(0, 24);
    if (cleanName || cleanPhone) {
      localStorage.setItem(CUSTOMER_ORDER_PROFILE_KEY, JSON.stringify({ name: cleanName, phone: cleanPhone }));
    }
    if (cleanPhone) localStorage.setItem('h4sx_last_phone', cleanPhone);
  } catch (error) {}
}

function restoreCustomerOrderProfile() {
  try {
    const accountProfile = window.H4SXCustomerAuth?.getProfile?.() || null;
    const raw = localStorage.getItem(CUSTOMER_ORDER_PROFILE_KEY);
    const saved = raw ? JSON.parse(raw) : {};
    const nameInput = document.getElementById('customer-order-name');
    const phoneInput = document.getElementById('customer-order-phone');
    const usernameInput = document.getElementById('customer-order-username');
    const savedName = String(accountProfile?.fullName || saved?.name || '').trim();
    const savedPhone = String(accountProfile?.phone || saved?.phone || localStorage.getItem('h4sx_last_phone') || '').trim();
    const savedUsername = String(accountProfile?.username || '').trim();
    if (nameInput && !nameInput.value.trim() && savedName) nameInput.value = savedName;
    if (phoneInput && !phoneInput.value.trim() && savedPhone) phoneInput.value = savedPhone;
    if (usernameInput && !usernameInput.value.trim() && savedUsername) usernameInput.value = savedUsername;
  } catch (error) {}
}

function bindCustomerOrderProfileAutoSave() {
  const nameInput = document.getElementById('customer-order-name');
  const phoneInput = document.getElementById('customer-order-phone');
  const handler = () => saveCustomerOrderProfile(nameInput?.value || '', phoneInput?.value || '');
  [nameInput, phoneInput].forEach(el => {
    if (!el || el.dataset.h4sxProfileBound === '1') return;
    el.dataset.h4sxProfileBound = '1';
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });
}

function setCustomerOrderPendingPaymentView(active) {
  try {
    if (active) localStorage.setItem(CUSTOMER_ORDER_PENDING_VIEW_KEY, 'payment');
    else localStorage.removeItem(CUSTOMER_ORDER_PENDING_VIEW_KEY);
  } catch (error) {}
}

function isCustomerOrderPendingPaymentView() {
  try { return localStorage.getItem(CUSTOMER_ORDER_PENDING_VIEW_KEY) === 'payment'; }
  catch (error) { return false; }
}
let checkoutReq = { requireLogin:false, requirePassword:false, backupCodeCount:0 };
let kedaiConfigLoaded = false;

function customerOrderConfig() {
  const config = storeConfig?.order_flow || storeConfig?.orderFlow || {};
  return {
    enabled: config.enabled === true || String(config.enabled).toLowerCase() === 'true',
    qrImage: cleanUrl(config.qrImage || config.qr_image || config.qrUrl || ''),
    recipient: String(config.recipient || config.accountName || 'H4SX Store').trim(),
    instructions: String(config.instructions || 'Scan QR dan buat pembayaran mengikut jumlah pesanan.').trim()
  };
}

function syncCustomerOrderFeature() {
  const enabled = customerOrderConfig().enabled;
  const launch = document.getElementById('customer-order-launch');
  const recovery = document.getElementById('customer-order-recovery');
  const productButton = document.getElementById('product-modal-order-btn');
  if (launch) launch.hidden = !enabled;
  if (recovery) recovery.hidden = !enabled;
  if (productButton) productButton.hidden = !enabled;
  updateLastCustomerOrderButton();
}

function storedCustomerOrderId() {
  try { return String(localStorage.getItem(CUSTOMER_ORDER_STORAGE_KEY) || '').trim(); }
  catch (error) { return ''; }
}

function generateCustomerOrderAccessToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function storedCustomerOrderAccess(orderId) {
  try { return String(localStorage.getItem(CUSTOMER_ORDER_ACCESS_PREFIX + orderId) || '').trim(); }
  catch (error) { return ''; }
}

function bytesFromHex(value) {
  const hex = String(value || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw new Error('Kod akses serahan tidak sah.');
  return new Uint8Array(hex.match(/.{2}/g).map(pair => parseInt(pair, 16)));
}

function bytesFromBase64(value) {
  return Uint8Array.from(atob(String(value || '')), char => char.charCodeAt(0));
}

async function decryptCustomerDelivery(cipher, token) {
  if (!cipher?.iv || !cipher?.data) return null;
  const key = await crypto.subtle.importKey('raw', bytesFromHex(token), {name:'AES-GCM'}, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:bytesFromBase64(cipher.iv)}, key, bytesFromBase64(cipher.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

function updateLastCustomerOrderButton() {
  const orderId = storedCustomerOrderId();
  const button = document.getElementById('customer-order-last');
  const label = document.getElementById('customer-order-last-id');
  if (button) button.disabled = !orderId;
  if (label) label.textContent = orderId || 'Belum ada pesanan tersimpan dalam telefon ini';
}

function formatCustomerOrderMoney(value) {
  return 'RM' + Number(value || 0).toFixed(2);
}

function normalizeCustomerOrderPhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '60' + digits.slice(1);
  return /^\d{9,15}$/.test(digits) ? digits : '';
}

function maskCustomerOrderPhone(phone) {
  const value = String(phone || '');
  return value.length > 6 ? value.slice(0, 4) + '••••' + value.slice(-3) : '••••••';
}

const CUSTOM_REQUEST_PRODUCT_ID = '__custom_request__';

function isCustomRequestSelected() {
  return document.getElementById('customer-order-product')?.value === CUSTOM_REQUEST_PRODUCT_ID;
}

function customerOrderProductOptions(selectedId = '', selectedVariantId = '') {
  const select = document.getElementById('customer-order-product');
  if (!select) return;
  const available = inventory.filter(item => {
    const consultationSource = item.consultation ?? item.konsultasi ?? item.consult;
    const consultation = consultationSource === true || String(consultationSource).toLowerCase() === 'true' || (consultationSource && typeof consultationSource === 'object');
    const variants = productVariants(item);
    const inStock = variants.length ? variants.some(variant => variant.stock == null || Number(variant.stock) > 0) : (item.stock == null || Number(item.stock) > 0);
    return !consultation && isCustomerProductVisible(item) && inStock;
  });
  const requestOpt = '<option value="' + CUSTOM_REQUEST_PRODUCT_ID + '">Item Request / Custom — Masukkan harga sendiri</option>';
  select.innerHTML = '<option value="">Pilih item...</option>'
    + available.map(item => '<option value="' + escapeHtml(String(item.id)) + '">' + escapeHtml(item.name || ('Produk #' + item.id)) + ' — ' + formatCustomerOrderMoney(item.price) + '</option>').join('')
    + requestOpt;
  if (selectedId === CUSTOM_REQUEST_PRODUCT_ID) {
    select.value = CUSTOM_REQUEST_PRODUCT_ID;
  } else if (selectedId && available.some(item => String(item.id) === String(selectedId))) {
    select.value = String(selectedId);
  }
  syncCustomerOrderProduct(selectedVariantId);
}

function selectedCustomerOrderProduct() {
  const id = document.getElementById('customer-order-product')?.value || '';
  if (id === CUSTOM_REQUEST_PRODUCT_ID) return null;
  return inventory.find(item => String(item.id) === String(id)) || null;
}

function syncCustomerOrderProduct(selectedVariantId = '') {
  const isRequest = isCustomRequestSelected();
  const item = selectedCustomerOrderProduct();
  const reqWrap = document.getElementById('customer-order-request-wrap');
  const reqNameInput = document.getElementById('customer-order-request-name');
  const reqPriceInput = document.getElementById('customer-order-request-price');
  if (reqWrap) {
    reqWrap.hidden = !isRequest;
    reqWrap.style.display = isRequest ? 'grid' : 'none';
  }
  if (reqNameInput) reqNameInput.required = isRequest;
  if (reqPriceInput) reqPriceInput.required = isRequest;

  const wrap = document.getElementById('customer-order-variant-wrap');
  const select = document.getElementById('customer-order-variant');
  const variants = isRequest ? [] : productVariants(item || {});
  if (wrap) wrap.hidden = !variants.length;
  if (select) {
    select.innerHTML = variants.map(variant => '<option value="' + escapeHtml(variant.id) + '"' + ((variant.stock != null && Number(variant.stock) <= 0) ? ' disabled' : '') + '>' + escapeHtml(variant.name) + ' — ' + formatCustomerOrderMoney(variant.price) + ((variant.stock != null) ? ' • stok ' + Number(variant.stock) : '') + '</option>').join('');
    if (selectedVariantId && variants.some(variant => variant.id === String(selectedVariantId) && Number(variant.stock) !== 0)) select.value = String(selectedVariantId);
  }
  const usernameWrap = document.getElementById('customer-order-username-wrap');
  const usernameInput = document.getElementById('customer-order-username');
  if (usernameWrap) {
    const game = item ? (typeof configuredGameByName === 'function' ? configuredGameByName(item.game || item.gameGroup || '') : null) : null;
    const hideRoblox = Boolean(!isRequest && game && (game.showRobloxUsername === false || String(game.showRobloxUsername).toLowerCase() === 'false'));
    usernameWrap.hidden = hideRoblox;
    if (hideRoblox && usernameInput) usernameInput.value = '';
  }
  syncCustomerOrderTotal();
}

function selectedCustomerOrderItem() {
  if (isCustomRequestSelected()) {
    const reqName = String(document.getElementById('customer-order-request-name')?.value || '').trim().slice(0, 100);
    const reqPrice = Number(document.getElementById('customer-order-request-price')?.value || 0);
    return {
      id: CUSTOM_REQUEST_PRODUCT_ID,
      variantId: '',
      name: reqName || 'Item Request',
      price: Number.isFinite(reqPrice) && reqPrice > 0 ? reqPrice : 0,
      stock: null,
      isCustomRequest: true
    };
  }
  const product = selectedCustomerOrderProduct();
  if (!product) return null;
  const variants = productVariants(product);
  const variantId = variants.length ? (document.getElementById('customer-order-variant')?.value || variants[0]?.id) : '';
  return effectiveProductItem(product, variantId);
}

function stepCustomerOrderQty(delta) {
  const input = document.getElementById('customer-order-qty');
  if (!input) return;
  const next = Math.max(1, Math.min(20, (Number(input.value) || 1) + Number(delta || 0)));
  input.value = String(next);
  syncCustomerOrderTotal();
}
window.stepCustomerOrderQty = stepCustomerOrderQty;

let storeVouchers = [];
let activeCustomerOrderVoucherCode = '';
let customerOrderVoucherFeedback = { text: '', kind: '' };

function normalizeVoucherPhone(val) {
  let digits = String(val || '').replace(/\D+/g, '');
  if (digits.startsWith('60') && digits.length >= 10) digits = '0' + digits.slice(2);
  return digits;
}

function getCurrentBuyerVoucherIdentity() {
  const ca = window.H4SXCustomerAuth;
  const user = ca?.getUser?.() || null;
  const profile = ca?.getProfile?.() || {};
  const inputName = String(document.getElementById('customer-order-name')?.value || '').trim().toLowerCase();
  const inputPhone = normalizeVoucherPhone(document.getElementById('customer-order-phone')?.value || '');
  return {
    isLoggedIn: Boolean(user),
    email: String(user?.email || '').trim().toLowerCase(),
    name: String(profile?.fullName || user?.displayName || '').trim().toLowerCase(),
    displayName: String(user?.displayName || '').trim().toLowerCase(),
    inputName,
    phone: normalizeVoucherPhone(profile?.phone || '') || inputPhone
  };
}

function getUsedVoucherCodesForCurrentBuyer() {
  const used = new Set();
  try {
    const list = window.H4SXCustomerAuth?.getUsedVoucherCodes?.() || [];
    list.forEach(c => { if (c) used.add(String(c).trim().toUpperCase()); });
  } catch (_) {}
  return used;
}

function isVoucherMatchingBuyer(voucher, buyer) {
  const tEmail = String(voucher?.targetEmail || '').trim().toLowerCase();
  const tName = String(voucher?.targetName || '').trim().toLowerCase();
  const tPhone = normalizeVoucherPhone(voucher?.targetPhone || '');
  const hasTarget = Boolean(tEmail || tName || tPhone);
  if (!hasTarget) return { ok: true, isPersonal: false };
  if (!buyer.isLoggedIn) return { ok: false, isPersonal: true, reason: 'Log masuk akaun dahulu untuk guna voucher khas ini.' };
  const matchEmail = Boolean(tEmail && buyer.email && tEmail === buyer.email);
  const matchPhone = Boolean(tPhone && buyer.phone && (tPhone === buyer.phone || (tPhone.length >= 8 && buyer.phone.length >= 8 && buyer.phone.endsWith(tPhone.slice(-8)))));
  const matchName = Boolean(tName && ((buyer.name && tName === buyer.name) || (buyer.displayName && tName === buyer.displayName)));
  if (matchEmail || matchPhone || matchName) return { ok: true, isPersonal: true };
  return { ok: false, isPersonal: true, reason: 'Voucher ini khas untuk akaun lain.' };
}

function checkVoucherEligibility(voucher, subtotal = 0, usedCodes = null) {
  if (!voucher || !voucher.code) return { eligible: false, reason: 'Kod voucher tidak sah.' };
  const code = String(voucher.code).trim().toUpperCase();
  const active = !(voucher.active === false || String(voucher.active).toLowerCase() === 'false');
  if (!active) return { eligible: false, reason: 'Voucher ini tidak aktif.' };
  const now = Date.now();
  const startsTs = Date.parse(String(voucher.startsAt || ''));
  if (Number.isFinite(startsTs) && now < startsTs) return { eligible: false, reason: 'Voucher ini belum bermula.' };
  const expiresTs = Date.parse(String(voucher.expiresAt || ''));
  if (Number.isFinite(expiresTs) && now >= expiresTs) return { eligible: false, reason: 'Voucher ini telah tamat tempoh.' };
  const limit = Math.max(0, Math.floor(Number(voucher.usageLimit || 0)));
  const used = Math.max(0, Math.floor(Number(voucher.usedCount || 0)));
  const remaining = limit > 0 ? Math.max(0, limit - used) : null;
  if (limit > 0 && remaining <= 0) return { eligible: false, reason: 'Kuota voucher ini telah habis.' };
  const buyer = getCurrentBuyerVoucherIdentity();
  const targetCheck = isVoucherMatchingBuyer(voucher, buyer);
  if (!targetCheck.ok) return { eligible: false, isPersonal: targetCheck.isPersonal, reason: targetCheck.reason };
  const usedSet = usedCodes || getUsedVoucherCodesForCurrentBuyer();
  if (usedSet.has(code)) return { eligible: false, isPersonal: targetCheck.isPersonal, reason: 'Anda sudah guna voucher ini (had 1× setiap akaun).' };
  const minSpend = Math.max(0, Number(voucher.minSpend || 0));
  if (subtotal < minSpend) return { eligible: false, isPersonal: targetCheck.isPersonal, reason: 'Minima belanja RM' + minSpend.toFixed(2) + ' diperlukan.' };
  return { eligible: true, isPersonal: targetCheck.isPersonal, remaining, minSpend, code };
}

function getEligibleVouchers(subtotal = 0) {
  if (!Array.isArray(storeVouchers) || !storeVouchers.length) return [];
  const usedSet = getUsedVoucherCodesForCurrentBuyer();
  return storeVouchers.reduce((acc, v) => {
    const check = checkVoucherEligibility(v, subtotal, usedSet);
    if (!check.eligible) return acc;
    acc.push({ ...v, code: check.code, isPersonal: check.isPersonal, remaining: check.remaining, minSpend: check.minSpend });
    return acc;
  }, []);
}

function calculateVoucherDiscount(voucher, subtotal) {
  const base = Math.max(0, Number(subtotal || 0));
  if (!voucher || base <= 0) return { discount: 0, final: base, label: '' };
  const type = String(voucher.type || 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
  const value = Math.max(0, Number(voucher.discount || 0));
  const rawDisc = type === 'fixed' ? value : (base * Math.min(100, value) / 100);
  const discount = Number(Math.min(base, Math.max(0, rawDisc)).toFixed(2));
  const final = Number(Math.max(0, base - discount).toFixed(2));
  const label = type === 'fixed' ? ('−RM' + discount.toFixed(2)) : ('−' + value + '%');
  return { discount, final, label };
}

function setCustomerOrderVoucherFeedback(text = '', kind = '') {
  customerOrderVoucherFeedback = { text: String(text || ''), kind: String(kind || '') };
  const el = document.getElementById('co-voucher-feedback');
  if (!el) return;
  if (!customerOrderVoucherFeedback.text) {
    el.hidden = true;
    el.textContent = '';
    el.className = 'co-voucher-feedback';
    return;
  }
  el.hidden = false;
  el.textContent = customerOrderVoucherFeedback.text;
  el.className = 'co-voucher-feedback' + (kind === 'error' ? ' is-error' : (kind === 'ok' ? ' is-ok' : ''));
}

function selectCustomerOrderVoucher(code = '') {
  const clean = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!clean || clean === activeCustomerOrderVoucherCode) {
    activeCustomerOrderVoucherCode = '';
    setCustomerOrderVoucherFeedback('', '');
  } else {
    const subtotal = currentCustomerOrderSubtotal();
    const voucher = storeVouchers.find(v => String(v?.code || '').trim().toUpperCase() === clean);
    const check = checkVoucherEligibility(voucher, subtotal);
    if (!check.eligible) {
      setCustomerOrderVoucherFeedback(check.reason || 'Voucher tidak layak digunakan.', 'error');
      return;
    }
    activeCustomerOrderVoucherCode = clean;
    const calc = calculateVoucherDiscount(voucher, subtotal);
    setCustomerOrderVoucherFeedback('Voucher ' + clean + ' digunakan (' + calc.label + ').', 'ok');
  }
  syncCustomerOrderTotal();
}
window.selectCustomerOrderVoucher = selectCustomerOrderVoucher;

function applyManualCustomerOrderVoucher() {
  const input = document.getElementById('co-voucher-manual-input');
  const clean = String(input?.value || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!clean) {
    activeCustomerOrderVoucherCode = '';
    setCustomerOrderVoucherFeedback('Masukkan kod voucher terlebih dahulu.', 'error');
    syncCustomerOrderTotal();
    return;
  }
  const subtotal = currentCustomerOrderSubtotal();
  const voucher = storeVouchers.find(v => String(v?.code || '').trim().toUpperCase() === clean);
  if (!voucher) {
    activeCustomerOrderVoucherCode = '';
    setCustomerOrderVoucherFeedback('Kod voucher "' + clean + '" tidak dijumpai.', 'error');
    syncCustomerOrderTotal();
    return;
  }
  const check = checkVoucherEligibility(voucher, subtotal);
  if (!check.eligible) {
    activeCustomerOrderVoucherCode = '';
    setCustomerOrderVoucherFeedback(check.reason || 'Voucher tidak layak digunakan.', 'error');
    syncCustomerOrderTotal();
    return;
  }
  activeCustomerOrderVoucherCode = clean;
  if (input) input.value = clean;
  const calc = calculateVoucherDiscount(voucher, subtotal);
  setCustomerOrderVoucherFeedback('Voucher ' + clean + ' berjaya digunakan (' + calc.label + ').', 'ok');
  syncCustomerOrderTotal();
}
window.applyManualCustomerOrderVoucher = applyManualCustomerOrderVoucher;

function currentCustomerOrderSubtotal() {
  const isRequest = isCustomRequestSelected();
  const item = selectedCustomerOrderItem();
  const quantity = Math.max(1, Math.min(20, Number(document.getElementById('customer-order-qty')?.value || 1)));
  const unitPrice = item
    ? (isRequest ? Math.max(0, Number(item.price) || 0) : productPromoResult(item, savedProductPromoCode(item)).final)
    : 0;
  return Number((unitPrice * quantity).toFixed(2));
}

function renderCustomerOrderVoucherUI(eligible, subtotal) {
  const box = document.getElementById('co-voucher-box');
  const chips = document.getElementById('co-voucher-chips');
  const count = document.getElementById('co-voucher-count');
  if (!box || !chips) return;
  const hasEligible = eligible.length > 0;
  box.hidden = !hasEligible && !activeCustomerOrderVoucherCode;
  if (count) {
    count.textContent = String(eligible.length);
    count.hidden = !hasEligible;
  }
  if (!hasEligible) {
    chips.innerHTML = '';
    return;
  }
  chips.innerHTML = eligible.map(v => {
    const isSelected = v.code === activeCustomerOrderVoucherCode;
    const calc = calculateVoucherDiscount(v, subtotal);
    const badge = v.isPersonal ? 'Khusus' : 'Umum';
    const quotaTxt = v.remaining != null ? (' • Baki ' + v.remaining) : '';
    const minTxt = v.minSpend > 0 ? (' • Min RM' + v.minSpend.toFixed(2)) : '';
    return '<button type="button" class="co-voucher-chip' + (v.isPersonal ? ' is-personal' : '') + (isSelected ? ' is-selected' : '') + '" onclick="selectCustomerOrderVoucher(\'' + escapeHtml(v.code) + '\')">' +
      '<span class="co-voucher-chip-main">' +
      '<span class="co-voucher-chip-top"><strong>' + escapeHtml(v.code) + '</strong><span class="co-voucher-chip-badge">' + badge + '</span></span>' +
      '<span class="co-voucher-chip-meta">' + escapeHtml((v.note || ('Diskaun ' + calc.label)) + minTxt + quotaTxt) + '</span>' +
      '</span>' +
      '<span class="co-voucher-chip-save">' + escapeHtml(isSelected ? 'Dipilih ✓' : calc.label) + '</span>' +
      '</button>';
  }).join('');
}

window.syncCustomerOrderVouchers = function() {
  if (document.getElementById('customer-order-modal')?.classList.contains('show')) syncCustomerOrderTotal();
};

function syncCustomerOrderTotal() {
  const isRequest = isCustomRequestSelected();
  const product = selectedCustomerOrderProduct();
  const item = selectedCustomerOrderItem();
  const quantity = Math.max(1, Math.min(20, Number(document.getElementById('customer-order-qty')?.value || 1)));
  const unitPrice = item
    ? (isRequest ? Math.max(0, Number(item.price) || 0) : productPromoResult(item, savedProductPromoCode(item)).final)
    : 0;
  const subtotal = Number((unitPrice * quantity).toFixed(2));
  const eligible = getEligibleVouchers(subtotal);
  let appliedVoucher = null;
  if (activeCustomerOrderVoucherCode) {
    const found = storeVouchers.find(v => String(v?.code || '').trim().toUpperCase() === activeCustomerOrderVoucherCode);
    const check = checkVoucherEligibility(found, subtotal);
    if (check.eligible) {
      appliedVoucher = found;
    } else {
      activeCustomerOrderVoucherCode = '';
      setCustomerOrderVoucherFeedback(check.reason || 'Voucher dinyahpilih kerana syarat tidak lagi mencukupi.', 'error');
    }
  }
  renderCustomerOrderVoucherUI(eligible, subtotal);
  const calc = appliedVoucher ? calculateVoucherDiscount(appliedVoucher, subtotal) : { discount: 0, final: subtotal, label: '' };
  const total = calc.final;
  const target = document.getElementById('customer-order-total');
  if (target) target.textContent = formatCustomerOrderMoney(total);
  const subtotalRow = document.getElementById('co-summary-subtotal-row');
  const subtotalEl = document.getElementById('co-summary-subtotal');
  const discountRow = document.getElementById('co-summary-discount-row');
  const discountLabelEl = document.getElementById('co-summary-discount-label');
  const discountEl = document.getElementById('co-summary-discount');
  if (subtotalRow) subtotalRow.hidden = !(appliedVoucher && calc.discount > 0);
  if (subtotalEl) subtotalEl.textContent = formatCustomerOrderMoney(subtotal);
  if (discountRow) discountRow.hidden = !(appliedVoucher && calc.discount > 0);
  if (discountLabelEl) discountLabelEl.textContent = appliedVoucher ? ('Diskaun (' + String(appliedVoucher.code).toUpperCase() + ')') : 'Diskaun voucher';
  if (discountEl) discountEl.textContent = '−' + formatCustomerOrderMoney(calc.discount);
  const nameEl = document.getElementById('co-summary-name');
  const varEl = document.getElementById('co-summary-variant');
  const unitEl = document.getElementById('co-summary-unit');
  const qtyEl = document.getElementById('co-summary-qty');
  const thumbEl = document.getElementById('co-summary-thumb');
  if (isRequest) {
    const reqName = String(document.getElementById('customer-order-request-name')?.value || '').trim();
    if (nameEl) nameEl.textContent = reqName ? reqName : 'Item Request (isi nama)';
    if (varEl) varEl.textContent = 'Pesanan Request • Disemak admin';
    if (thumbEl) thumbEl.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i>';
  } else {
    if (nameEl) nameEl.textContent = item ? (product?.name || item.name || 'Produk') : 'Pilih produk';
    if (varEl) varEl.textContent = item?.variantName ? item.variantName : (item ? (product?.game || 'Stok sedia') : 'Tiada variant dipilih');
    if (thumbEl) {
      const imgUrl = String(item?.img || item?.image || product?.img || product?.image || '').trim();
      thumbEl.innerHTML = imgUrl && /^https?:\/\//i.test(imgUrl)
        ? '<img src="' + escapeHtml(imgUrl) + '" alt="' + escapeHtml(item?.name || 'Produk') + '">'
        : '<i class="fa-solid fa-cube"></i>';
    }
  }
  if (unitEl) unitEl.textContent = formatCustomerOrderMoney(unitPrice);
  if (qtyEl) qtyEl.textContent = quantity + 'x';
  return total;
}

function setCustomerOrderView(view) {
  ['form','payment','status'].forEach(name => {
    const section = document.getElementById('customer-order-' + name + '-view');
    if (section) section.hidden = name !== view;
  });
  document.querySelectorAll('[data-order-step]').forEach(step => {
    const index = ['form','payment','status'].indexOf(step.dataset.orderStep);
    const activeIndex = ['form','payment','status'].indexOf(view);
    step.classList.toggle('active', index === activeIndex);
    step.classList.toggle('done', index < activeIndex);
  });
}

function openCustomerOrder(productId = '', variantId = '') {
  if (!customerOrderConfig().enabled) return toast('Pesanan sendiri belum dibuka oleh admin.', true);
  const modal = document.getElementById('customer-order-modal');
  if (!modal) return;
  bindCustomerOrderProfileAutoSave();
  restoreCustomerOrderProfile();
  activeCustomerOrderVoucherCode = '';
  setCustomerOrderVoucherFeedback('', '');
  const manualVoucherEl = document.getElementById('co-voucher-manual-input');
  if (manualVoucherEl) manualVoucherEl.value = '';
  customerOrderProductOptions(productId, variantId);
  setCustomerOrderView('form');
  modal.classList.add('show');
}

function openCustomerOrderFromProduct() {
  openCustomerOrder(modalItemId || '', modalVariantId || '');
}

function openCustomerOrderById(orderId) {
  const id = String(orderId || '').trim().toUpperCase();
  if (!/^H4SX-[A-Z0-9-]{6,40}$/.test(id)) return toast('Order ID tidak sah. Semak dan cuba lagi.', true);
  stopCustomerOrderListener();
  activeCustomerOrderId = id;
  activeCustomerOrder = null;
  activeCustomerOrderClaim = null;
  activeCustomerOrderDelivery = null;
  activeCustomerOrderPrivate = null;
  activeCustomerOrderAccessToken = storedCustomerOrderAccess(id);
  customerOrderAutoViewPending = true;
  customerOrderClaimLoaded = false;
  clearPaymentProof();
  try { localStorage.setItem(CUSTOMER_ORDER_STORAGE_KEY, id); } catch (error) {}
  updateLastCustomerOrderButton();
  const modal = document.getElementById('customer-order-modal');
  if (!modal) return;
  closeOrderHistory();
  modal.classList.add('show');
  setCustomerOrderView('status');
  const statusId = document.getElementById('customer-order-status-id');
  const pill = document.getElementById('customer-order-status-pill');
  if (statusId) statusId.textContent = id;
  if (pill) {
    pill.className = 'customer-order-status-pill';
    pill.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i><span>Memuat status pesanan...</span>';
  }
  const orderUrl = new URL(location.href);
  orderUrl.searchParams.set('order', id);
  history.replaceState(null, '', orderUrl.pathname + orderUrl.search + orderUrl.hash);
  startCustomerOrderListener(id);
}

function openLastCustomerOrder() {
  const orderId = storedCustomerOrderId();
  if (!orderId) return toast('Belum ada pesanan terakhir dalam telefon ini.', true);
  openCustomerOrderById(orderId);
}

function lookupCustomerOrder(event) {
  event.preventDefault();
  const input = document.getElementById('customer-order-lookup-id');
  openCustomerOrderById(input?.value || '');
}

function closeCustomerOrder() {
  closeCustomerOrderWhatsAppPrompt();
  document.getElementById('customer-order-modal')?.classList.remove('show');
}

function returnToStoreHomeFromOrder() {
  stopCustomerOrderListener();
  closeCustomerOrder();
  try {
    const url = new URL(location.href);
    url.searchParams.delete('order');
    const cleanSearch = url.searchParams.toString();
    history.replaceState(null, '', url.pathname + (cleanSearch ? '?' + cleanSearch : '') + url.hash);
  } catch (error) {}
  showHome();
  toast('Kembali ke halaman utama H4SX STORE.');
}

function startNewCustomerOrder() {
  stopCustomerOrderListener();
  activeCustomerOrderId = '';
  activeCustomerOrder = null;
  activeCustomerOrderClaim = null;
  activeCustomerOrderDelivery = null;
  activeCustomerOrderPrivate = null;
  activeCustomerOrderAccessToken = '';
  customerOrderAutoViewPending = false;
  customerOrderClaimLoaded = false;
  setCustomerOrderPendingPaymentView(false);
  closeCustomerOrderWhatsAppPrompt();
  clearPaymentProof();
  document.getElementById('customer-order-form')?.reset();
  bindCustomerOrderProfileAutoSave();
  restoreCustomerOrderProfile();
  activeCustomerOrderVoucherCode = '';
  setCustomerOrderVoucherFeedback('', '');
  const manualVoucherEl = document.getElementById('co-voucher-manual-input');
  if (manualVoucherEl) manualVoucherEl.value = '';
  const qty = document.getElementById('customer-order-qty');
  if (qty) qty.value = '1';
  customerOrderProductOptions();
  setCustomerOrderView('form');
}

async function generateCustomerOrderId() {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  for (let attempt = 0; attempt < 8; attempt++) {
    const random = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().slice(0, 5).padStart(5, '0');
    const id = 'H4SX-' + day + '-' + random;
    const snapshot = await realtimeDb.ref(REALTIME_STORE_ROOT + '/customer_orders/' + id).once('value');
    if (!snapshot.exists()) return id;
  }
  throw new Error('Gagal menjana Order ID unik. Cuba semula.');
}

async function submitCustomerOrder(event) {
  event.preventDefault();
  if (blockOrderInClosedCatalogView()) return;
  if (!realtimeDb) return toast('Firebase belum bersedia. Cuba semula sekejap lagi.', true);
  if (!customerOrderConfig().enabled) return toast('Feature pesanan sedang ditutup.', true);
  const button = document.getElementById('customer-order-submit');
  const customerName = document.getElementById('customer-order-name').value.trim();
  const phone = normalizeCustomerOrderPhone(document.getElementById('customer-order-phone').value);
  const username = document.getElementById('customer-order-username').value.trim();
  const note = document.getElementById('customer-order-note').value.trim();
  const isRequest = isCustomRequestSelected();
  const item = selectedCustomerOrderItem();
  const quantity = Math.max(1, Math.min(20, Number(document.getElementById('customer-order-qty').value || 1)));
  if (!phone) return toast('Nombor WhatsApp tidak sah.', true);
  if (!item) return toast('Pilih produk dahulu.', true);
  if (isRequest) {
    const reqName = String(document.getElementById('customer-order-request-name')?.value || '').trim();
    const reqPrice = Number(document.getElementById('customer-order-request-price')?.value || 0);
    if (!reqName) return toast('Sila masukkan nama item request.', true);
    if (!Number.isFinite(reqPrice) || reqPrice < 1 || reqPrice > 50000) return toast('Masukkan harga request yang sah (RM1 - RM50,000).', true);
  }
  if (item.stock != null && quantity > Number(item.stock)) return toast('Kuantiti melebihi stok yang tersedia.', true);
  const unitPrice = isRequest ? Number(item.price) : productPromoResult(item, savedProductPromoCode(item)).final;
  const total = unitPrice * quantity;
  if (!Number.isFinite(total) || total < 0) return toast('Harga produk tidak sah.', true);
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Menyemak &amp; Menjana Order ID...';
  try {
    const clientHint = getH4sxClientHint();
    let liveChatSid = '';
    try {
      liveChatSid = localStorage.getItem('h4sx_live_chat_sid') || '';
      if (!/^lc_[a-zA-Z0-9_-]{8,64}$/.test(liveChatSid)) {
        const arr = new Uint8Array(8);
        crypto.getRandomValues(arr);
        liveChatSid = 'lc_' + Date.now().toString(36) + '_' + Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem('h4sx_live_chat_sid', liveChatSid);
      }
    } catch (_) { liveChatSid = ''; }
    const response = await fetch('/api/anti-abuse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create-order',
        customerName,
        phone,
        username,
        note,
        clientHint,
        liveChatSid,
        ...(activeCustomerOrderVoucherCode ? {
          voucherCode: activeCustomerOrderVoucherCode,
          buyerEmail: getCurrentBuyerVoucherIdentity().email,
          buyerName: getCurrentBuyerVoucherIdentity().name
        } : {}),
        item: {
          productId: String(item.id),
          variantId: String(item.variantId || ''),
          name: isRequest ? ('[REQUEST] ' + item.name) : String(item.variantName ? item.name + ' - ' + item.variantName : item.name),
          qty: quantity,
          unitPrice,
          ...(isRequest ? { isCustomRequest: true } : {})
        }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 403 && payload.code === 'CUSTOMER_BANNED') {
        openCustomerBanAppealModal(payload, phone);
      }
      throw new Error(payload.error || 'Order gagal dibuat. Cuba semula.');
    }
    const { orderId, deliveryToken, publicOrder, customerId } = payload;
    saveCustomerOrderProfile(customerName, phone);
    try {
      if (customerId) localStorage.setItem('h4sx_customer_id', customerId);
      localStorage.setItem('h4sx_last_phone', phone);
    } catch (error) {}
    activeCustomerOrderId = orderId;
    activeCustomerOrder = { ...publicOrder };
    activeCustomerOrderPrivate = { customerName, phone, username, note, customerId };
    activeCustomerOrderAccessToken = deliveryToken;
    customerOrderAutoViewPending = false;
    customerOrderClaimLoaded = true;
    setCustomerOrderPendingPaymentView(true);
    try {
      localStorage.setItem(CUSTOMER_ORDER_STORAGE_KEY, orderId);
      localStorage.setItem(CUSTOMER_ORDER_ACCESS_PREFIX + orderId, deliveryToken);
    } catch (error) {}
    try {
      window.H4SXCustomerAuth?.recordOrder(orderId, publicOrder, deliveryToken);
    } catch (error) {}
    updateLastCustomerOrderButton();
    const orderUrl = new URL(location.href);
    orderUrl.searchParams.set('order', orderId);
    history.replaceState(null, '', orderUrl.pathname + orderUrl.search + orderUrl.hash);
    renderCustomerOrderPayment();
    startCustomerOrderListener(orderId);
    setCustomerOrderView('payment');
    toast('Order ID berjaya dijana!');
  } catch (error) {
    console.error('Customer order create failed:', error);
    toast(error.message || 'Order gagal dibuat. Cuba semula.', true);
  } finally {
    button.disabled = false;
    button.innerHTML = original;
  }
}

function getH4sxClientHint() {
  try {
    let hint = localStorage.getItem('h4sx_client_hint');
    if (!hint || !/^[a-zA-Z0-9_-]{8,64}$/.test(hint)) {
      hint = 'h4_' + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('h4sx_client_hint', hint);
    }
    return hint;
  } catch (e) {
    return '';
  }
}

function openCustomerBanAppealModal(data = {}, phone = '') {
  const existing = document.getElementById('h4sx-ban-appeal-modal');
  if (existing) existing.remove();
  const mod = data.moderation || {};
  const isPerm = mod.status === 'perm_ban';
  const customerId = data.customerId || '';
  const expiresText = !isPerm && mod.expiresAt
    ? new Date(Number(mod.expiresAt)).toLocaleString('ms-MY', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })
    : '';
  const modal = document.createElement('div');
  modal.id = 'h4sx-ban-appeal-modal';
  modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(11,37,64,.55);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';
  modal.innerHTML = `
    <div style="width:min(460px,100%);background:#fff;border:1px solid #cbd5e1;border-radius:18px;box-shadow:0 24px 60px rgba(11,37,64,.25);overflow:hidden;font-family:inherit;color:#0b2540;">
      <div style="height:5px;background:${isPerm ? 'linear-gradient(90deg,#dc2626,#ef4444)' : 'linear-gradient(90deg,#f59e0b,#0ea5e9)'};"></div>
      <div style="padding:20px 22px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;">
          <strong style="font-size:1.08rem;color:#0b2540;">${isPerm ? 'Akaun Disekat Kekal' : 'Akaun Disekat Sementara'}</strong>
          <button type="button" id="h4sx-ban-close" style="border:1px solid #cbd5e1;background:#f8fafc;color:#334155;width:32px;height:32px;border-radius:10px;cursor:pointer;">✕</button>
        </div>
        <p style="margin:0 0 10px;font-size:.9rem;line-height:1.5;color:#334155;">${data.error || 'Akaun anda sedang disekat daripada membuat pesanan atau memuat naik resit baharu.'}</p>
        <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:12px;padding:10px 12px;font-size:.84rem;display:grid;gap:4px;margin-bottom:14px;">
          ${customerId ? `<div><strong>Customer ID:</strong> ${customerId}</div>` : ''}
          <div><strong>Sebab:</strong> ${String(mod.reason || 'Pelanggaran polisi transaksi').replace(/</g,'&lt;')}</div>
          ${expiresText ? `<div><strong>Tamat Sekatan:</strong> ${expiresText}</div>` : ''}
          <div style="color:#0369a1;margin-top:2px;">Anda masih boleh melihat katalog dan menyemak order terdahulu.</div>
        </div>
        <form id="h4sx-appeal-form" style="display:grid;gap:8px;">
          <label style="font-size:.83rem;font-weight:700;color:#0b2540;">Request Unban / Rayuan</label>
          <textarea id="h4sx-appeal-reason" rows="3" maxlength="500" placeholder="Jelaskan sebab rayuan anda (min. 10 aksara)..." style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:.88rem;resize:vertical;"></textarea>
          <button type="submit" id="h4sx-appeal-submit" style="padding:10px 14px;border:0;border-radius:10px;background:#0284c7;color:#fff;font-weight:700;cursor:pointer;">Hantar Rayuan</button>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector('#h4sx-ban-close').onclick = () => modal.remove();
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  modal.querySelector('#h4sx-appeal-form').addEventListener('submit', async e => {
    e.preventDefault();
    const reason = modal.querySelector('#h4sx-appeal-reason').value.trim();
    const btn = modal.querySelector('#h4sx-appeal-submit');
    if (reason.length < 10) return toast('Tulis alasan rayuan sekurang-kurangnya 10 aksara.', true);
    btn.disabled = true;
    btn.textContent = 'Menghantar...';
    try {
      const res = await fetch('/api/anti-abuse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'submit-appeal', customerId, phone, reason })
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Gagal menghantar rayuan.');
      toast('Rayuan anda telah dihantar untuk semakan admin.');
      modal.remove();
    } catch (err) {
      toast(err.message || 'Gagal menghantar rayuan.', true);
      btn.disabled = false;
      btn.textContent = 'Hantar Rayuan';
    }
  });
}

function renderCustomerOrderPayment() {
  const config = customerOrderConfig();
  const order = activeCustomerOrder || {};
  const qr = document.getElementById('customer-order-qr');
  const empty = document.getElementById('customer-order-qr-empty');
  document.getElementById('customer-order-id').textContent = activeCustomerOrderId;
  document.getElementById('customer-order-recipient').textContent = config.recipient || 'H4SX Store';
  document.getElementById('customer-order-instructions').textContent = config.instructions;
  document.getElementById('customer-order-pay-total').textContent = formatCustomerOrderMoney(order.total);
  if (qr) {
    qr.hidden = !config.qrImage;
    if (config.qrImage) qr.src = config.qrImage;
  }
  if (empty) empty.hidden = !!config.qrImage;
}

function copyCustomerOrderId() {
  if (!activeCustomerOrderId) return;
  copyTextWithFallback(activeCustomerOrderId).then(() => toast('Order ID disalin!')).catch(() => toast('Gagal menyalin Order ID.', true));
}

async function copyCustomerOrderAdminNote() {
  const noteElement = document.getElementById('customer-order-admin-note-text');
  const fullNote = String(noteElement?.textContent || '').trim();
  if (!noteElement || !fullNote) return toast('Nota admin masih kosong.', true);
  const selection = window.getSelection?.();
  const selectedText = selection && !selection.isCollapsed && noteElement.contains(selection.anchorNode) && noteElement.contains(selection.focusNode)
    ? String(selection.toString() || '').trim()
    : '';
  const value = selectedText || fullNote;
  const copied = await copyTextWithFallback(value);
  toast(copied ? (selectedText ? 'Teks pilihan disalin!' : 'Nota admin disalin!') : 'Gagal menyalin nota admin.', !copied);
}

function customerOrderWhatsAppMessage(mode = 'order') {
  const order = activeCustomerOrder || {};
  const privateOrder = activeCustomerOrderPrivate || {};
  const items = Array.isArray(order.items) ? order.items : Object.values(order.items || {});
  const itemLines = items.length
    ? items.map(item => '- ' + String(item.name || 'Produk') + ' x' + Number(item.qty || 1)).join('\n')
    : '- Maklumat item akan disemak melalui Order ID';
  const status = customerOrderEffectiveStatus();
  const heading = mode === 'paid'
    ? 'Hai admin H4SX, saya sudah membuat pembayaran untuk order ini.'
    : 'Hai admin H4SX, saya mahu menghantar maklumat order ini.';
  const details = [
    heading,
    '',
    'Order ID: ' + activeCustomerOrderId,
    'Item:',
    itemLines,
    'Jumlah: ' + formatCustomerOrderMoney(order.total),
    'Status: ' + status
  ];
  if (privateOrder.customerName) details.push('Nama: ' + privateOrder.customerName);
  if (privateOrder.username) details.push('Username / ID game: ' + privateOrder.username);
  if (privateOrder.note) details.push('Nota: ' + privateOrder.note);
  details.push('', mode === 'paid' ? 'Mohon semak pembayaran saya. Terima kasih.' : 'Mohon semak pesanan saya. Terima kasih.');
  return details.join('\n');
}

function openCustomerOrderWhatsAppPrompt(mode = 'order') {
  if (!activeCustomerOrderId || !activeCustomerOrder) return toast('Buat pesanan dahulu sebelum menghantar ke WhatsApp.', true);
  activeCustomerOrderWhatsAppMode = mode;
  const prompt = document.getElementById('customer-order-wa-prompt');
  const title = document.getElementById('customer-order-wa-title');
  const copy = document.getElementById('customer-order-wa-copy');
  const id = document.getElementById('customer-order-wa-id');
  if (!prompt) return;
  if (title) title.textContent = mode === 'paid' ? 'Maklumkan bayaran kepada admin' : 'Hantar order kepada admin';
  if (copy) copy.textContent = mode === 'paid'
    ? 'Bayaran sudah ditanda. Hantar mesej ini supaya admin cepat nampak dan boleh membuat pengesahan.'
    : 'Tekan butang hijau supaya admin nampak pesanan anda dan boleh mula membuat semakan.';
  if (id) id.textContent = activeCustomerOrderId;
  prompt.hidden = false;
  requestAnimationFrame(() => prompt.classList.add('show'));
}

function closeCustomerOrderWhatsAppPrompt() {
  const prompt = document.getElementById('customer-order-wa-prompt');
  if (!prompt) return;
  prompt.classList.remove('show');
  setTimeout(() => { if (!prompt.classList.contains('show')) prompt.hidden = true; }, 180);
}

function sendCustomerOrderToWhatsApp() {
  if (!activeCustomerOrderId || !activeCustomerOrder) return;
  const phone = normalizeWhatsAppTarget(WA_NUMBER, DEFAULT_WA_NUMBER);
  const message = customerOrderWhatsAppMessage(activeCustomerOrderWhatsAppMode);
  window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(boldWhatsAppMessage(message)), '_blank', 'noopener');
  closeCustomerOrderWhatsAppPrompt();
  toast('WhatsApp dibuka. Tekan Send untuk hantar order.');
}

async function markCustomerOrderPaid() {
  if (!realtimeDb || !activeCustomerOrderId || !activeCustomerOrder) return;
  const currentStatus = activeCustomerOrder.status;
  if (currentStatus !== 'Menunggu Pembayaran') {
    setCustomerOrderView('status');
    return renderCustomerOrderStatus();
  }
  const isReplace = Boolean(activeCustomerOrderClaim);
  if (!pendingPaymentProofFile) {
    document.getElementById('customer-order-proof-drop')?.classList.add('needs-proof');
    return toast('Sila muat naik bukti pembayaran (resit) dahulu.', true);
  }
  const button = document.getElementById('customer-order-paid');
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> ' + (isReplace ? 'Menggantikan resit...' : 'Menghantar bukti...');
  try {
    if (!pendingPaymentProofData && pendingPaymentProofTask) await pendingPaymentProofTask;
    const proofImage = pendingPaymentProofData;
    if (!proofImage) throw new Error('Gambar resit belum siap diproses. Sila pilih semula gambar resit.');
    const response = await fetch('/api/anti-abuse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload-receipt',
        orderId: activeCustomerOrderId,
        accessToken: activeCustomerOrderAccessToken,
        image: proofImage,
        replace: isReplace,
        clientHint: getH4sxClientHint()
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 403 && result.code === 'CUSTOMER_BANNED') {
        openCustomerBanAppealModal(result, activeCustomerOrderPrivate?.phone || '');
      }
      throw new Error(result.error || 'Gagal menghantar resit pembayaran.');
    }
    fetch('/api/notify-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: activeCustomerOrderId, accessToken: activeCustomerOrderAccessToken })
    }).catch(() => {});
    activeCustomerOrderClaim = {
      orderId: activeCustomerOrderId,
      claimedAt: Date.now(),
      hasProof: true,
      replaced: Boolean(result.replaced)
    };
    setCustomerOrderPendingPaymentView(false);
    clearPaymentProof();
    setCustomerOrderView('status');
    renderCustomerOrderStatus();
    toast(result.replaced ? 'Gambar resit berjaya diganti untuk semakan admin.' : 'Bayaran dihantar untuk semakan admin.');
    if (!result.replaced) setTimeout(() => openCustomerOrderWhatsAppPrompt('paid'), 260);
  } catch (error) {
    toast(error.message || 'Gagal menghantar pengesahan.', true);
  } finally {
    button.disabled = false;
    button.innerHTML = original;
  }
}

let pendingPaymentProofFile = null;
let pendingPaymentProofData = '';
let pendingPaymentProofTask = null;
let pendingPaymentProofToken = 0;
const PAYMENT_PROOF_MAX_FILE_BYTES = 15 * 1024 * 1024;
const PAYMENT_PROOF_MAX_DATA_URL = 420000;

function clearPaymentProof() {
  pendingPaymentProofToken++;
  pendingPaymentProofFile = null;
  pendingPaymentProofData = '';
  pendingPaymentProofTask = null;
  const input = document.getElementById('customer-order-proof-input');
  const preview = document.getElementById('customer-order-proof-preview');
  const image = document.getElementById('customer-order-proof-img');
  const name = document.getElementById('customer-order-proof-name');
  const drop = document.getElementById('customer-order-proof-drop');
  if (input) input.value = '';
  if (image) image.removeAttribute('src');
  if (preview) preview.hidden = true;
  if (name) name.textContent = 'Tekan untuk pilih gambar resit';
  if (drop) drop.classList.remove('has-file', 'needs-proof');
}

function handleCustomerPaymentProof(input) {
  const file = input?.files?.[0];
  if (!file) return clearPaymentProof();
  if (!file.type || !file.type.startsWith('image/')) {
    clearPaymentProof();
    return toast('Sila pilih fail gambar (screenshot atau foto resit).', true);
  }
  if (file.size > PAYMENT_PROOF_MAX_FILE_BYTES) {
    clearPaymentProof();
    return toast('Gambar terlalu besar. Maksimum 15MB.', true);
  }
  const token = ++pendingPaymentProofToken;
  pendingPaymentProofFile = file;
  pendingPaymentProofData = '';
  const preview = document.getElementById('customer-order-proof-preview');
  const image = document.getElementById('customer-order-proof-img');
  const name = document.getElementById('customer-order-proof-name');
  const drop = document.getElementById('customer-order-proof-drop');
  if (image) image.removeAttribute('src');
  if (preview) preview.hidden = true;
  if (name) name.textContent = (file.name || 'Bukti pembayaran') + ' - sedang diproses...';
  if (drop) {
    drop.classList.remove('needs-proof');
    drop.classList.add('has-file');
  }
  pendingPaymentProofTask = compressPaymentProof(file).then(data => {
    if (token !== pendingPaymentProofToken) return;
    pendingPaymentProofData = data;
    if (image) image.src = data;
    if (preview) preview.hidden = false;
    if (name) name.textContent = file.name || 'Bukti pembayaran dipilih';
  }).catch(error => {
    if (token !== pendingPaymentProofToken) return;
    clearPaymentProof();
    toast(error.message || 'Gambar tidak dapat diproses.', true);
  });
}

async function compressPaymentProof(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch (error) { throw new Error('Gambar tidak dapat dibaca. Guna screenshot JPG, PNG atau WebP.'); }
  try {
    const attempts = [[1200, 0.82], [1000, 0.72], [800, 0.62], [640, 0.5]];
    for (const [maxSide, quality] of attempts) {
      await new Promise(resolve => setTimeout(resolve, 0));
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.startsWith('data:image/jpeg') && dataUrl.length <= PAYMENT_PROOF_MAX_DATA_URL) return dataUrl;
    }
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
  throw new Error('Gambar terlalu besar. Crop screenshot resit dan cuba lagi.');
}

function customerOrderEffectiveStatus() {
  if (activeCustomerOrder?.status === 'Menunggu Pembayaran' && activeCustomerOrderClaim) return 'Menunggu Pengesahan';
  return activeCustomerOrder?.status || 'Menunggu Pembayaran';
}

function showCustomerOrderStatus() {
  setCustomerOrderView('status');
  renderCustomerOrderStatus();
}

function maybeResolveCustomerOrderView() {
  if (!activeCustomerOrder) return;
  const needsProof = activeCustomerOrder.status === 'Menunggu Pembayaran' && !activeCustomerOrderClaim;
  if (customerOrderClaimLoaded) {
    setCustomerOrderPendingPaymentView(needsProof);
  }
  if (!customerOrderAutoViewPending || !customerOrderClaimLoaded) return;
  customerOrderAutoViewPending = false;
  if (needsProof) {
    renderCustomerOrderPayment();
    setCustomerOrderView('payment');
  } else {
    setCustomerOrderView('status');
    renderCustomerOrderStatus();
  }
}

let lastCustomerOrderObservedStatus = '';
let lastCustomerOrderObservedNote = '';
let lastCustomerOrderObservedId = '';
function startCustomerOrderListener(orderId) {
  stopCustomerOrderListener();
  activeCustomerOrderId = String(orderId || '').trim();
  if (lastCustomerOrderObservedId !== activeCustomerOrderId) {
    lastCustomerOrderObservedId = activeCustomerOrderId;
    lastCustomerOrderObservedStatus = '';
    lastCustomerOrderObservedNote = '';
  }
  if (!realtimeDb || !activeCustomerOrderId) return;
  customerOrderRef = realtimeDb.ref(REALTIME_STORE_ROOT + '/customer_orders/' + activeCustomerOrderId);
  customerOrderClaimRef = realtimeDb.ref(REALTIME_STORE_ROOT + '/customer_payment_claims/' + activeCustomerOrderId);
  customerOrderRef.on('value', snapshot => {
    const previousStatus = lastCustomerOrderObservedStatus;
    const previousNote = lastCustomerOrderObservedNote;
    activeCustomerOrder = snapshot.val();
    if (!activeCustomerOrder) return renderMissingCustomerOrder();
    lastCustomerOrderObservedStatus = String(activeCustomerOrder.status || '');
    const currentNote = String(activeCustomerOrder.adminNote || '').trim();
    lastCustomerOrderObservedNote = currentNote;
    renderCustomerOrderPayment();
    renderCustomerOrderStatus();
    maybeResolveCustomerOrderView();
    loadCustomerOrderDelivery();
    maybeAutoOpenOrderReview(activeCustomerOrderId, lastCustomerOrderObservedStatus, previousStatus);
    window.H4SXNotifications?.notifyOrderStatus(activeCustomerOrderId, lastCustomerOrderObservedStatus, previousStatus);
    if (currentNote && currentNote !== previousNote) {
      window.H4SXNotifications?.notifyAdminNote(activeCustomerOrderId, currentNote, activeCustomerOrder.adminNoteUpdatedAt);
    }
    window.H4SXNotifications?.syncPushSubscription(activeCustomerOrderId, activeCustomerOrderAccessToken);
  });
  customerOrderClaimRef.on('value', snapshot => {
    activeCustomerOrderClaim = snapshot.val();
    customerOrderClaimLoaded = true;
    renderCustomerOrderStatus();
    maybeResolveCustomerOrderView();
  });
}

async function loadCustomerOrderDelivery() {
  activeCustomerOrderDelivery = null;
  const cipher = activeCustomerOrder?.deliveryCipher;
  if (!cipher || !activeCustomerOrderAccessToken) return renderCustomerOrderDelivery();
  try {
    activeCustomerOrderDelivery = await decryptCustomerDelivery(cipher, activeCustomerOrderAccessToken);
  } catch (error) {
    activeCustomerOrderDelivery = null;
  }
  renderCustomerOrderDelivery();
}

async function unlockCustomerOrderDelivery() {
  const input = document.getElementById('customer-order-delivery-access');
  const token = String(input?.value || '').replace(/\s+/g, '').trim();
  if (!/^[a-f0-9]{64}$/i.test(token)) return toast('Kod Akses Serahan tidak sah.', true);
  activeCustomerOrderAccessToken = token;
  try {
    const delivery = await decryptCustomerDelivery(activeCustomerOrder?.deliveryCipher, token);
    if (!delivery) throw new Error('Maklumat serahan belum tersedia.');
    activeCustomerOrderDelivery = delivery;
    localStorage.setItem(CUSTOMER_ORDER_ACCESS_PREFIX + activeCustomerOrderId, token);
    renderCustomerOrderDelivery();
    toast('Maklumat serahan berjaya dibuka!');
  } catch (error) {
    activeCustomerOrderDelivery = null;
    renderCustomerOrderDelivery();
    toast('Kod akses salah atau maklumat belum tersedia.', true);
  }
}

function stopCustomerOrderListener() {
  customerOrderRef?.off();
  customerOrderClaimRef?.off();
  customerOrderRef = null;
  customerOrderClaimRef = null;
}

function renderMissingCustomerOrder() {
  const removedOrderId = activeCustomerOrderId;
  stopCustomerOrderListener();
  try {
    if (storedCustomerOrderId() === removedOrderId) localStorage.removeItem(CUSTOMER_ORDER_STORAGE_KEY);
  } catch (error) {}
  activeCustomerOrderId = '';
  activeCustomerOrder = null;
  activeCustomerOrderClaim = null;
  activeCustomerOrderDelivery = null;
  activeCustomerOrderPrivate = null;
  activeCustomerOrderAccessToken = '';
  customerOrderAutoViewPending = false;
  customerOrderClaimLoaded = false;
  setCustomerOrderPendingPaymentView(false);
  updateLastCustomerOrderButton();
  closeCustomerOrderWhatsAppPrompt();
  document.getElementById('customer-order-modal')?.classList.remove('show');
  try {
    const url = new URL(location.href);
    url.searchParams.delete('order');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch (error) {}
  showHome();
  toast(removedOrderId ? 'Pesanan ' + removedOrderId + ' sudah tiada atau telah dipadam.' : 'Pesanan tidak dijumpai.', true);
}

function renderCustomerOrderStatus() {
  if (!activeCustomerOrder) return;
  const status = customerOrderEffectiveStatus();
  const statusIndex = CUSTOMER_ORDER_STATUSES.indexOf(status);
  const cancelled = status === 'Dibatalkan';
  const pill = document.getElementById('customer-order-status-pill');
  const icon = cancelled ? 'fa-circle-xmark' : (status === 'Completed' ? 'fa-circle-check' : 'fa-clock');
  document.getElementById('customer-order-status-id').textContent = activeCustomerOrderId;
  if (pill) {
    pill.className = 'customer-order-status-pill status-' + status.toLowerCase().replace(/\s+/g, '-');
    pill.innerHTML = '<i class="fa-solid ' + icon + '"></i><span>' + escapeHtml(status) + '</span>';
  }
  const needsProof = status === 'Menunggu Pembayaran' && !activeCustomerOrderClaim;
  const unpaidBanner = document.getElementById('customer-order-unpaid-banner');
  if (unpaidBanner) unpaidBanner.hidden = !needsProof;
  const statusWaBtn = document.getElementById('customer-order-status-wa-btn');
  if (statusWaBtn) statusWaBtn.hidden = needsProof;
  const adminNoteWrap = document.getElementById('customer-order-admin-note');
  const adminNoteText = document.getElementById('customer-order-admin-note-text');
  const adminNote = String(activeCustomerOrder.adminNote || '').trim();
  if (adminNoteWrap) adminNoteWrap.hidden = !adminNote;
  if (adminNoteText) {
    const escapedNote = escapeHtml(adminNote);
    const linkedNote = escapedNote.replace(/(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi, raw => {
      const clean = raw.replace(/[.,!?;:)\]]+$/, '');
      const trail = raw.slice(clean.length);
      const href = /^https?:\/\//i.test(clean) ? clean : ('https://' + clean);
      return `<a href="${href}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;font-weight:700;text-decoration:underline;word-break:break-all;">${clean}</a>${trail}`;
    });
    adminNoteText.innerHTML = linkedNote.replace(/\n/g, '<br>');
  }
  const labels = ['Order diterima','Menunggu semakan bayaran','Pesanan anda sedang disahkan','Bayaran disahkan','Pesanan sedang diproses','Pesanan siap'];
  const timeline = document.getElementById('customer-order-timeline');
  if (timeline) timeline.innerHTML = labels.map((label, index) => '<div class="' + (cancelled ? '' : (index < statusIndex ? 'done' : index === statusIndex ? 'active' : '')) + '"><span><i class="fa-solid ' + (index < statusIndex || status === 'Completed' ? 'fa-check' : 'fa-circle') + '"></i></span><div><strong>' + label + '</strong><small>' + (index === 0 ? 'Order ID telah dijana' : index === 1 ? 'Pelanggan telah menghantar bayaran untuk semakan' : index === 2 ? 'Admin sedang mengesahkan pesanan' : index === 3 ? 'Pembayaran sah' : index === 4 ? 'Admin sedang menyediakan item' : 'Resit digital tersedia') + '</small></div></div>').join('');
  const summary = document.getElementById('customer-order-summary');
  if (summary) {
    const voucherLines = activeCustomerOrder.voucherCode
      ? '<div><span>Harga asal</span><strong>' + formatCustomerOrderMoney(activeCustomerOrder.originalTotal ?? activeCustomerOrder.total) + '</strong></div><div><span>Diskaun (' + escapeHtml(String(activeCustomerOrder.voucherCode).toUpperCase()) + ')</span><strong style="color:#047857;">−' + formatCustomerOrderMoney(activeCustomerOrder.voucherDiscount || 0) + '</strong></div>'
      : '';
    summary.innerHTML = '<div><span>Item</span><strong>' + escapeHtml((activeCustomerOrder.items || []).map(item => item.name + ' ×' + item.qty).join(', ')) + '</strong></div>' + voucherLines + '<div><span>Jumlah' + (activeCustomerOrder.voucherCode ? ' akhir' : '') + '</span><strong>' + formatCustomerOrderMoney(activeCustomerOrder.total) + '</strong></div><div><span>WhatsApp</span><strong>' + escapeHtml(activeCustomerOrder.phoneMasked || '-') + '</strong></div>';
  }
  const receipt = document.getElementById('customer-order-receipt');
  if (receipt) receipt.hidden = status !== 'Completed';
  const rateBtn = document.getElementById('customer-order-rate-btn');
  if (rateBtn) rateBtn.hidden = !(status === 'Completed' && activeCustomerOrderAccessToken && !isCustomerOrderRated(activeCustomerOrderId));
  renderCustomerOrderDelivery();
}

const CUSTOMER_DELIVERY_FIELDS = [
  ['username', 'Nama / Username', 'fa-user'],
  ['password', 'Password Akaun', 'fa-key'],
  ['email', 'Email', 'fa-envelope'],
  ['emailPassword', 'Password Email', 'fa-lock'],
  ['licenseKey', 'License / Kod Pengaktifan', 'fa-certificate']
];

function renderCustomerOrderDelivery() {
  const wrap = document.getElementById('customer-order-delivery');
  const list = document.getElementById('customer-order-delivery-list');
  const locked = document.getElementById('customer-order-delivery-locked');
  if (!wrap || !list || !locked) return;
  const cipherExists = !!activeCustomerOrder?.deliveryCipher;
  const delivery = activeCustomerOrderDelivery || {};
  const fields = CUSTOMER_DELIVERY_FIELDS.filter(([key]) => String(delivery[key] || '').trim());
  wrap.hidden = !cipherExists;
  locked.hidden = !cipherExists || !!fields.length;
  list.hidden = !fields.length;
  list.innerHTML = fields.map(([key, label, icon]) => '<div class="customer-delivery-field"><span><i class="fa-solid ' + icon + '"></i></span><div><small>' + label + '</small><code>' + escapeHtml(String(delivery[key])) + '</code></div><button type="button" onclick="copyCustomerOrderDeliveryField(\'' + key + '\')"><i class="fa-regular fa-copy"></i> Copy</button></div>').join('');
  const allButton = document.getElementById('customer-order-delivery-copy-all');
  if (allButton) allButton.hidden = !fields.length;
}

async function copyCustomerOrderDeliveryField(key) {
  const value = String(activeCustomerOrderDelivery?.[key] || '').trim();
  if (!value) return toast('Maklumat ini masih kosong.', true);
  const copied = await copyTextWithFallback(value);
  toast(copied ? 'Maklumat disalin!' : 'Gagal menyalin maklumat.', !copied);
}

async function copyAllCustomerOrderDelivery() {
  const delivery = activeCustomerOrderDelivery || {};
  const text = CUSTOMER_DELIVERY_FIELDS.filter(([key]) => String(delivery[key] || '').trim()).map(([key, label]) => label + ': ' + delivery[key]).join('\n');
  if (!text) return toast('Maklumat serahan masih kosong.', true);
  const copied = await copyTextWithFallback(text);
  toast(copied ? 'Semua maklumat serahan disalin!' : 'Gagal menyalin maklumat.', !copied);
}

function openCustomerOrderReceipt() {
  if (!activeCustomerOrder || customerOrderEffectiveStatus() !== 'Completed') return;
  const date = activeCustomerOrder.completedAt || activeCustomerOrder.updatedAt || activeCustomerOrder.createdAt || Date.now();
  document.getElementById('receipt-code').textContent = activeCustomerOrderId;
  document.getElementById('receipt-datetime').textContent = new Date(date).toLocaleString('ms-MY', {year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kuala_Lumpur'});
  document.getElementById('receipt-username').textContent = '-';
  const items = Array.isArray(activeCustomerOrder.items) ? activeCustomerOrder.items : Object.values(activeCustomerOrder.items || {});
  document.getElementById('receipt-items').innerHTML = items.map(item => '<div class="receipt-item-line"><div><div class="receipt-item-name">' + escapeHtml(item.name) + '</div><div class="receipt-item-qty">x' + Number(item.qty || 1) + '</div></div><div class="receipt-item-price">' + formatCustomerOrderMoney(item.lineTotal) + '</div></div>').join('');
  document.getElementById('receipt-total').textContent = formatCustomerOrderMoney(activeCustomerOrder.total);
  currentReceiptText = 'H4SX STORE - RESIT PEMBELIAN\n============================\nNo. Resit: ' + activeCustomerOrderId + '\nStatus: Completed\n\nItem Dibeli:\n' + items.map(item => '- ' + item.name + ' x' + Number(item.qty || 1) + ' = ' + formatCustomerOrderMoney(item.lineTotal)).join('\n') + '\n\n============================\nJumlah: ' + formatCustomerOrderMoney(activeCustomerOrder.total) + '\n============================\nTerima kasih kerana membeli di H4SX STORE!';
  document.getElementById('receipt-wa-link').href = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(boldWhatsAppMessage(currentReceiptText));
  closeCustomerOrder();
  document.getElementById('receipt-modal')?.classList.add('show');
}

function resumeCustomerOrderFromUrl() {
  if (!realtimeDb || !customerOrderConfig().enabled) return;
  const params = new URLSearchParams(location.search);
  const orderId = String(params.get('order') || '').trim();
  if (orderId) {
    openCustomerOrderById(orderId);
    return;
  }
  const savedOrderId = storedCustomerOrderId();
  if (savedOrderId && isCustomerOrderPendingPaymentView()) {
    openCustomerOrderById(savedOrderId);
  }
}
async function fetchKedaiJson() {
  if (realtimeDb) {
    try {
      const snapshot = await realtimeDb.ref(REALTIME_STORE_ROOT + '/config').once('value');
      if (snapshot.exists()) return snapshot.val();
    } catch (error) {
      console.warn('Realtime config read failed; keeping current store status.', error);
    }
    return null;
  }
  const url = KEDAI_GIST_URL;
  try { 
    const r = await fetch(url + '?cb=' + Date.now(), { cache:'no-store' }); 
    if (r.ok) {
      return await r.json();
    }
  } catch(e) {
    console.error("Gist fetch error:", e);
  }
  return null;
}
function normalizeKedaiConfig(data) {
  if (!data) return null;
  if (Array.isArray(data)) {
    const cfgItem = data.find(item => item && typeof item === 'object' && (item.storeConfig || item.review_maintenance !== undefined || item.maintenance !== undefined));
    if (!cfgItem) return null;
    return cfgItem.storeConfig ? { ...cfgItem.storeConfig } : { ...cfgItem };
  }
  if (data.storeConfig && typeof data.storeConfig === 'object') {
    return { ...data.storeConfig, ...data };
  }
  return data;
}
function flagOn(value) {
  return value === true || String(value).toLowerCase() === 'true' || String(value).toLowerCase() === 'on';
}
function flagOff(value) {
  return value === false || String(value).toLowerCase() === 'false' || String(value).toLowerCase() === 'close' || String(value).toLowerCase() === 'off';
}
function isPreviewBypass() {
  const legacyKey = 'h4sx_preview_bypass';
  try { localStorage.removeItem(legacyKey); } catch (error) {}
  return window.H4SXPreviewBypass.isEnabled();
}
let promoBannerIndex = 0;
let promoBannerSlides = [];
let promoBannerTimer = null;
let promoBannerIntervalDelay = 5500;
let promoBannerSuppressClickUntil = 0;
let promoBannerFrame = 0;
let productSpotlightTimer = null;
let productSpotlightIndex = 0;
let productSpotlightDismissed = false;

function productSpotlightIsEnabled(config = currentStoreConfig) {
  const value = config.product_spotlight_enabled ?? config.productSpotlightEnabled;
  return value === undefined ? true : flagOn(value);
}

function productSpotlightItems() {
  return inventory.filter(item => isCustomerProductVisible(item) && item && item.id !== undefined && item.name && productPosterUrl(item)
    && !item.consultation && !isOutOfStock(item) && !isPermanentFruitCatalogItem(item));
}

function productSpotlightPrice(item) {
  const prices = productVariants(item).map(variant => Number(variant.price)).filter(price => Number.isFinite(price) && price >= 0);
  const priceItem = flashDropStartingItem(item);
  const value = productPromoResult(priceItem, savedProductPromoCode(priceItem)).final;
  return (prices.length ? 'Dari ' : '') + 'RM' + value.toFixed(2);
}

function ensureProductSpotlight() {
  let root = document.getElementById('product-spotlight');
  if (root) return root;
  root = document.createElement('aside');
  root.id = 'product-spotlight';
  root.className = 'product-spotlight';
  root.hidden = true;
  root.setAttribute('aria-live', 'polite');
  document.body.appendChild(root);
  return root;
}

function hideProductSpotlight(dismiss = false) {
  const root = document.getElementById('product-spotlight');
  if (dismiss) productSpotlightDismissed = true;
  if (!root) return;
  root.classList.remove('show');
  setTimeout(() => { if (!root.classList.contains('show')) root.hidden = true; }, 260);
}

function openSpotlightProduct(id) {
  const item = inventory.find(entry => String(entry.id) === String(id));
  if (!item) return;
  hideProductSpotlight();
  openGame(gameGroupName(item), { itemId:item.id });
}

function showNextProductSpotlight() {
  if (productSpotlightDismissed || !productSpotlightIsEnabled()) return;
  const blockingOverlay = ['product-modal','cart-overlay','search-overlay','changelog-modal']
    .some(id => document.getElementById(id)?.classList.contains('show'))
    || document.getElementById('h4sx-announcement-modal');
  if (blockingOverlay) { hideProductSpotlight(); return; }
  const items = productSpotlightItems();
  if (!items.length) return;
  const item = items[productSpotlightIndex % items.length];
  productSpotlightIndex += 1;
  const root = ensureProductSpotlight();
  root.innerHTML = '<button type="button" class="product-spotlight-close" aria-label="Tutup Pilihan H4SX"><i class="fa-solid fa-xmark"></i></button>'
    + '<button type="button" class="product-spotlight-main"><span class="product-spotlight-image"><img src="' + escapeHtml(productPosterUrl(item)) + '" alt="' + escapeHtml(item.name) + '" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><i class="fa-solid fa-gamepad" hidden></i></span>'
    + '<span><small><i class="fa-solid fa-wand-magic-sparkles"></i> PILIHAN H4SX</small><strong>' + escapeHtml(item.name) + '</strong>'
    + '<em>' + escapeHtml(gameGroupName(item)) + ' · ' + escapeHtml(productSpotlightPrice(item)) + '</em><b>Tengok item <i class="fa-solid fa-arrow-right"></i></b></span></button>';
  root.querySelector('.product-spotlight-close').onclick = event => { event.stopPropagation(); hideProductSpotlight(true); };
  root.querySelector('.product-spotlight-main').onclick = () => openSpotlightProduct(item.id);
  root.hidden = false;
  requestAnimationFrame(() => root.classList.add('show'));
}

function updateProductSpotlight() {
  clearTimeout(productSpotlightTimer);
  hideProductSpotlight();
  if (productSpotlightDismissed || !productSpotlightIsEnabled() || !productSpotlightItems().length) return;
  const cycle = () => {
    showNextProductSpotlight();
    productSpotlightTimer = setTimeout(cycle, 14000);
  };
  productSpotlightTimer = setTimeout(cycle, 4500);
}
let promoDragState = null;
function getPromoBannerSlides(config = currentStoreConfig) {
  const active = flagOn(config.promo_banner_active)
    || flagOn(config.promoBannerActive)
    || flagOn(config.banner_promo_active);
  if (!active) return [];

  let slides = config.promo_banners
    || config.promoBanners
    || config.promo_banner_slides
    || config.promoBannerSlides
    || [];

  if (!Array.isArray(slides) && slides && typeof slides === 'object') slides = [slides];
  if (!slides.length && (config.promo_banner_image || config.promo_banner_img || config.promoBannerImage)) {
    slides = [{
      img: config.promo_banner_image || config.promo_banner_img || config.promoBannerImage,
      mobileImg: config.promo_banner_mobile_image || config.promoBannerMobileImage || '',
      title: config.promo_banner_title || '',
      subtitle: config.promo_banner_subtitle || '',
      buttonText: config.promo_banner_button_text || '',
      link: config.promo_banner_link || ''
    }];
  }

  return slides
    .map((slide, index) => {
      if (!slide || typeof slide !== 'object') return null;
      const img = slide.img || slide.image || slide.imageUrl || slide.url || slide.desktopImg || '';
      if (!img) return null;
      return {
        id: slide.id || `promo-${index}`,
        img,
        mobileImg: slide.mobileImg || slide.mobileImage || slide.mobile_image || '',
        title: slide.title || '',
        subtitle: slide.subtitle || slide.desc || slide.description || '',
        buttonText: slide.buttonText || slide.button_text || slide.cta || '',
        link: slide.link || slide.href || slide.urlLink || '',
        alt: slide.alt || slide.title || 'Promosi H4SX STORE',
        position: slide.position || slide.objectPosition || 'center',
        fit: slide.fit || slide.objectFit || 'cover'
      };
    })
    .filter(Boolean);
}
function stopPromoBannerTimer() {
  if (promoBannerTimer) clearInterval(promoBannerTimer);
  promoBannerTimer = null;
}
function startPromoBannerTimer(delay = promoBannerIntervalDelay) {
  stopPromoBannerTimer();
  if (promoBannerSlides.length > 1) {
    promoBannerTimer = setInterval(() => {
      const root = document.getElementById('promo-hero');
      if (document.hidden || !root || root.classList.contains('is-dragging') || !root.getClientRects().length) return;
      const bounds = root.getBoundingClientRect();
      if (bounds.bottom < 0 || bounds.top > window.innerHeight) return;
      showPromoBannerSlide(promoBannerIndex + 1);
    }, delay);
  }
}
function promoBannerSlideOffset(slideIndex, activeIndex = promoBannerIndex) {
  const total = promoBannerSlides.length;
  if (total <= 1) return 0;
  let offset = slideIndex - activeIndex;
  if (offset > total / 2) offset -= total;
  if (offset < -total / 2) offset += total;
  return offset;
}
function updatePromoBannerVisuals(dragProgress = 0) {
  const track = document.getElementById('promo-hero-track');
  if (!track) return;
  track.querySelectorAll('.promo-hero-slide').forEach((slide, index) => {
    const position = promoBannerSlideOffset(index) + dragProgress;
    const distance = Math.abs(position);
    const visible = distance < 1.65;
    const scale = Math.max(.74, 1 - Math.min(distance, 2) * .13);
    const active = distance < .5;
    if (!visible && !slide.classList.contains('is-visible')) return;
    if (visible) {
      slide.style.setProperty('--promo-shift', (position * 82).toFixed(2) + '%');
      slide.style.setProperty('--promo-scale', scale.toFixed(3));
      slide.style.setProperty('--promo-opacity', Math.max(.25, 1 - distance * .28).toFixed(3));
      slide.style.zIndex = String(Math.max(1, 20 - Math.round(distance * 10)));
    }
    slide.classList.toggle('is-visible', visible);
    if (slide.classList.contains('active') !== active) {
      slide.classList.toggle('active', active);
      slide.setAttribute('aria-hidden', String(!active));
      if (slide.matches('a')) slide.tabIndex = active ? 0 : -1;
    }
  });
}
function showPromoBannerSlide(index) {
  const root = document.getElementById('promo-hero');
  const track = document.getElementById('promo-hero-track');
  const dots = document.getElementById('promo-hero-dots');
  if (!root || !track || !promoBannerSlides.length) return;
  promoBannerIndex = (index + promoBannerSlides.length) % promoBannerSlides.length;
  updatePromoBannerVisuals();
  dots?.querySelectorAll('button').forEach((dot, i) => {
    const active = i === promoBannerIndex;
    dot.classList.toggle('active', active);
    dot.setAttribute('aria-current', active ? 'true' : 'false');
  });
}
function initPromoBannerDrag() {
  const root = document.getElementById('promo-hero');
  const track = document.getElementById('promo-hero-track');
  if (!root || !track || root.dataset.dragReady === '1') return;
  root.dataset.dragReady = '1';

  root.addEventListener('click', event => {
    const control = event.target.closest('#promo-hero-prev, #promo-hero-next, [data-promo-dot]');
    if (!control) return;
    event.preventDefault();
    if (control.id === 'promo-hero-prev') showPromoBannerSlide(promoBannerIndex - 1);
    else if (control.id === 'promo-hero-next') showPromoBannerSlide(promoBannerIndex + 1);
    else showPromoBannerSlide(Number(control.dataset.promoDot || 0));
    startPromoBannerTimer();
  });

  function pointX(event) {
    return event.touches?.[0]?.clientX ?? event.changedTouches?.[0]?.clientX ?? event.clientX ?? 0;
  }
  function pointY(event) {
    return event.touches?.[0]?.clientY ?? event.changedTouches?.[0]?.clientY ?? event.clientY ?? 0;
  }
  function dragStart(event) {
    if (event.target.closest('.promo-hero-nav, .promo-hero-dots')) return;
    if (promoBannerSlides.length <= 1) return;
    if (!event.touches && event.button !== 0) return;
    if (!event.touches) event.preventDefault();
    promoDragState = {
      startX: pointX(event),
      currentX: pointX(event),
      startY: pointY(event),
      axis: '',
      width: root.querySelector('.promo-hero-shell')?.getBoundingClientRect().width || root.getBoundingClientRect().width || 1,
      moved: false,
      maxDistance: 0
    };
    stopPromoBannerTimer();
    root.classList.add('is-dragging');
  }
  function dragMove(event) {
    if (!promoDragState) return;
    promoDragState.currentX = pointX(event);
    const delta = promoDragState.currentX - promoDragState.startX;
    const verticalDelta = pointY(event) - promoDragState.startY;
    promoDragState.maxDistance = Math.max(promoDragState.maxDistance, Math.hypot(delta, verticalDelta));
    if (event.touches && !promoDragState.axis && Math.abs(delta) + Math.abs(pointY(event) - promoDragState.startY) > 8) {
      promoDragState.axis = Math.abs(delta) > Math.abs(pointY(event) - promoDragState.startY) ? 'horizontal' : 'vertical';
      if (promoDragState.axis === 'vertical') {
        root.classList.remove('is-dragging');
        promoDragState = null;
        startPromoBannerTimer();
        return;
      }
    }
    if (event.touches && promoDragState.axis !== 'horizontal') return;
    if (promoDragState.maxDistance > 4) promoDragState.moved = true;
    if (!promoBannerFrame) {
      promoBannerFrame = requestAnimationFrame(() => {
        promoBannerFrame = 0;
        if (!promoDragState) return;
        const progress = Math.max(-1, Math.min(1, (promoDragState.currentX - promoDragState.startX) / promoDragState.width));
        updatePromoBannerVisuals(progress);
      });
    }
  }
  function dragEnd() {
    if (!promoDragState) return;
    if (promoBannerFrame) cancelAnimationFrame(promoBannerFrame);
    promoBannerFrame = 0;
    const delta = promoDragState.currentX - promoDragState.startX;
    const threshold = Math.max(45, promoDragState.width * 0.12);
    root.classList.remove('is-dragging');
    if (promoDragState.moved) promoBannerSuppressClickUntil = Date.now() + 650;
    if (Math.abs(delta) > threshold) {
      showPromoBannerSlide(promoBannerIndex + (delta < 0 ? 1 : -1));
    } else {
      showPromoBannerSlide(promoBannerIndex);
    }
    promoDragState = null;
    startPromoBannerTimer();
  }
  function blockClickAfterDrag(event) {
    if (event.target.closest('.promo-hero-slide') && (promoDragState?.moved || Date.now() < promoBannerSuppressClickUntil)) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    }
  }

  root.addEventListener('mousedown', dragStart);
  window.addEventListener('mousemove', dragMove);
  window.addEventListener('mouseup', dragEnd);
  root.addEventListener('mouseleave', dragEnd);
  root.addEventListener('touchstart', dragStart, { passive: true });
  root.addEventListener('touchmove', dragMove, { passive: true });
  root.addEventListener('touchend', dragEnd);
  root.addEventListener('touchcancel', dragEnd);
  root.addEventListener('click', blockClickAfterDrag, true);
  root.addEventListener('auxclick', blockClickAfterDrag, true);
  root.addEventListener('click', event => {
    const link = event.target.closest('a.promo-hero-slide');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    let target;
    try { target = new URL(link.href, window.location.href); } catch (error) { return; }
    const sameStore = target.hostname.replace(/^www\./, '') === window.location.hostname.replace(/^www\./, '');
    if (!sameStore || !['/', '/index.htm'].includes(target.pathname) || !['game', 'part', 'item'].some(key => target.searchParams.has(key))) return;
    event.preventDefault();
    const previousUrl = window.location.href;
    history.replaceState(null, '', target.pathname + target.search + target.hash);
    if (!openGameFromUrl()) window.location.assign(target.href);
    else if (previousUrl !== window.location.href) window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  root.addEventListener('dragstart', event => event.preventDefault());
  root.addEventListener('mouseenter', stopPromoBannerTimer);
  root.addEventListener('mouseleave', () => {
    if (!promoDragState) startPromoBannerTimer();
  });
}
function renderPromoBanner(config = currentStoreConfig) {
  const root = document.getElementById('promo-hero');
  const track = document.getElementById('promo-hero-track');
  const dots = document.getElementById('promo-hero-dots');
  const prev = document.getElementById('promo-hero-prev');
  const next = document.getElementById('promo-hero-next');
  if (!root || !track || !dots) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => renderPromoBanner(config), { once: true });
    } else {
      setTimeout(() => renderPromoBanner(config), 250);
    }
    return;
  }

  stopPromoBannerTimer();
  promoBannerSlides = getPromoBannerSlides(config);
  promoBannerIndex = 0;

  if (!promoBannerSlides.length) {
    root.classList.add('is-hidden');
    track.innerHTML = '';
    dots.innerHTML = '';
    return;
  }

  root.classList.remove('is-hidden');
  track.innerHTML = promoBannerSlides.map((slide, i) => {
    const mobileSource = slide.mobileImg
      ? '<source media="(max-width: 640px)" srcset="' + escapeHtml(slide.mobileImg) + '">'
      : '';
    const copy = (slide.title || slide.subtitle || slide.buttonText)
      ? '<div class="promo-hero-copy">'
        + (slide.title ? '<strong>' + escapeHtml(slide.title) + '</strong>' : '')
        + (slide.subtitle ? '<span>' + escapeHtml(slide.subtitle) + '</span>' : '')
        + (slide.buttonText ? '<em>' + escapeHtml(slide.buttonText) + '</em>' : '')
        + '</div>'
      : '';
    const imgLoadAttrs = i === 0
      ? ' loading="eager" decoding="async" fetchpriority="high"'
      : ' loading="lazy" decoding="async" fetchpriority="low"';
    const cleanFit = String(slide.fit || 'cover').toLowerCase() === 'contain' ? 'contain' : 'cover';
    const slideClass = cleanFit === 'contain' ? ' promo-contain' : '';
    const slideStyle = cleanFit === 'contain' ? ' style="--promo-img:url(\'' + escapeHtml(slide.img) + '\')"' : '';
    const inner = '<picture>' + mobileSource
      + '<img src="' + escapeHtml(slide.img) + '" alt="' + escapeHtml(slide.alt) + '" draggable="false"' + imgLoadAttrs + ' onerror="this.closest(\'.promo-hero-slide\').classList.add(\'image-failed\')" style="object-position:' + escapeHtml(slide.position) + ';object-fit:' + escapeHtml(cleanFit) + '">'
      + '</picture>' + copy;
    return slide.link
      ? '<a class="promo-hero-slide' + slideClass + '" data-promo-index="' + i + '" aria-hidden="true" tabindex="-1"' + slideStyle + ' href="' + escapeHtml(slide.link) + '">' + inner + '</a>'
      : '<div class="promo-hero-slide' + slideClass + '" data-promo-index="' + i + '" aria-hidden="true"' + slideStyle + '>' + inner + '</div>';
  }).join('');
  dots.innerHTML = promoBannerSlides.map((slide, i) =>
    '<button type="button" aria-label="Promosi ' + (i + 1) + '" data-promo-dot="' + i + '"></button>'
  ).join('');

  const multiple = promoBannerSlides.length > 1;
  root.classList.toggle('has-multiple', multiple);
  prev.style.display = multiple ? '' : 'none';
  next.style.display = multiple ? '' : 'none';
  dots.style.display = multiple ? '' : 'none';
  showPromoBannerSlide(0);
  if (multiple) {
    promoBannerIntervalDelay = Math.max(2500, Number(config.promo_banner_interval || config.promoBannerInterval || 5500));
    startPromoBannerTimer();
  }
  initPromoBannerDrag();
}
const CHANGELOG_VERSION = 'v7.2';
const CHANGELOG_STORAGE_KEY = 'h4sx_changelog_' + CHANGELOG_VERSION + '_dismissed';
function getChangelogReleaseDate() {
  const release = typeof CHANGELOG_DATA !== 'undefined' ? CHANGELOG_DATA : null;
  const value = window.H4SX_LAST_PUBLISH_AT ? new Date(window.H4SX_LAST_PUBLISH_AT) : (release?.releasedAt ? new Date(release.releasedAt) : null);
  return value && !Number.isNaN(value.getTime()) ? value : null;
}
function openChangelog(manual) {
  const modal = document.getElementById('changelog-modal');
  if (!modal) return;
  if (manual) window.clearTimeout(openChangelog.pendingTimer);
  else {
    if (isDirectCatalogVisit() || autoPopupShownThisPage) return;
    if (waitForAutoPopupConfig(() => openChangelog(false))) return;
    if (autoAnnouncementPending() || autoStoreClosed()) return;
    try { if (localStorage.getItem(CHANGELOG_STORAGE_KEY)) return; } catch (error) {}
  }
  if (!manual && (document.getElementById('h4sx-intro-host') ||
      document.getElementById('h4sx-announcement-modal')?.classList.contains('show') ||
      document.getElementById('review-system-popup')?.classList.contains('show'))) {
    window.clearTimeout(openChangelog.pendingTimer);
    openChangelog.pendingTimer = window.setTimeout(() => openChangelog(false), 900);
    return;
  }
  const dateEl = document.getElementById('changelog-date-text');
  const timeEl = document.getElementById('changelog-time-text');
  const releaseDate = getChangelogReleaseDate();
  if (dateEl && releaseDate) dateEl.textContent = releaseDate.toLocaleDateString('ms-MY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
  if (timeEl && typeof CHANGELOG_DATA !== 'undefined' && !window.H4SX_LAST_PUBLISH_AT) timeEl.textContent = CHANGELOG_DATA.time || 'Terkini';
  modal.classList.add('show');
  autoPopupShownThisPage = true;
  document.body.style.overflow = 'hidden';
}
function closeChangelog() {
  const modal = document.getElementById('changelog-modal');
  if (!modal) return;
  modal.classList.remove('show');
  if (!document.getElementById('cart-overlay')?.classList.contains('show') &&
      !document.getElementById('search-overlay')?.classList.contains('show') &&
      !document.getElementById('product-modal')?.classList.contains('show')) {
    document.body.style.overflow = '';
  }
}
function dismissChangelog() {
  window.clearTimeout(openChangelog.pendingTimer);
  try { localStorage.setItem(CHANGELOG_STORAGE_KEY, '1'); } catch (e) {}
  closeChangelog();
}
function stripChangelogHtml(value) {
  const div = document.createElement('div');
  div.innerHTML = String(value || '').replace(/<br\s*\/?>(\s*)/gi, ' ');
  return (div.textContent || div.innerText || '').replace(/\s+/g, ' ').trim();
}
function wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}
function roundRectCanvas(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}
function drawChangelogPill(ctx, x, y, label, value, color) {
  roundRectCanvas(ctx, x, y, 262, 82, 22);
  ctx.fillStyle = '#f7fcff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(14, 165, 233, .18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#64748b';
  ctx.font = '700 18px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(label, x + 22, y + 30);
  ctx.fillStyle = color || '#0ea5e9';
  ctx.font = '900 28px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(value, x + 22, y + 62);
}
async function downloadChangelogImage() {
  const data = typeof CHANGELOG_DATA !== 'undefined' ? CHANGELOG_DATA : null;
  if (!data) { toast('Changelog belum siap untuk dijadikan gambar.', true); return; }
  const btn = document.querySelector('.changelog-image-btn');
  btn?.classList.add('is-loading');
  btn?.setAttribute('disabled', 'disabled');
  try {
    const width = 2048;
    const height = 1200;
    const pad = 40;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const marketStyle = getComputedStyle(document.documentElement);
    const marketColor = (name, fallback) => {
      const value = marketStyle.getPropertyValue(name).trim();
      return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
    };
    const marketPrimary = marketColor('--primary', '#0ea5e9');
    const marketSecondary = marketColor('--secondary', '#7c3aed');
    const marketAccent = marketColor('--accent', '#10b981');
    const channel = (hex, index) => parseInt(hex.slice(index, index + 2), 16);
    const darkenForText = hex => '#' + [1, 3, 5].map(index => Math.round(channel(hex, index) * .4 + channel('#0f172a', index) * .6).toString(16).padStart(2, '0')).join('');
    const marketPrimaryDark = darkenForText(marketPrimary);
    const marketAccentDark = darkenForText(marketAccent);
    const secondaryIsPale = [1, 3, 5].every(index => channel(marketSecondary, index) > 190);
    canvas.width = width;
    canvas.height = height;

    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#f4f8fb');
    bg.addColorStop(.48, '#ffffff');
    bg.addColorStop(1, '#eef4f8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = marketPrimary + '16';
    for (let i = 0; i < 22; i++) {
      ctx.beginPath();
      ctx.arc((i * 271) % width, 54 + (i * 139) % (height - 110), 34 + (i % 5) * 10, 0, Math.PI * 2);
      ctx.fill();
    }

    roundRectCanvas(ctx, pad, pad, width - pad * 2, height - pad * 2, 32);
    ctx.fillStyle = 'rgba(255,255,255,.86)';
    ctx.fill();
    ctx.strokeStyle = marketPrimary + '38';
    ctx.lineWidth = 3;
    ctx.stroke();

    const topGrad = ctx.createLinearGradient(pad, pad, width - pad, pad);
    topGrad.addColorStop(0, marketPrimary);
    topGrad.addColorStop(.55, marketAccent);
    topGrad.addColorStop(1, secondaryIsPale ? marketPrimary : marketSecondary);
    ctx.fillStyle = topGrad;
    roundRectCanvas(ctx, pad + 16, pad + 16, width - pad * 2 - 32, 7, 4);
    ctx.fill();

    const logoGrad = ctx.createLinearGradient(74, 72, 206, 204);
    logoGrad.addColorStop(0, marketPrimaryDark);
    logoGrad.addColorStop(.55, marketAccentDark);
    logoGrad.addColorStop(1, '#0f172a');
    roundRectCanvas(ctx, 74, 72, 132, 132, 30);
    ctx.fillStyle = logoGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '1000 38px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText('H4', 103, 126);
    ctx.font = '1000 34px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText('SX', 101, 166);

    ctx.fillStyle = marketPrimaryDark;
    ctx.font = '1000 31px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText('H4SX STORE', 230, 112);
    ctx.fillStyle = '#06152d';
    ctx.font = '1000 54px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(data.title || 'Apa Yang Baru - H4SX STORE', 230, 172);

    const totalItems = (data.sections || []).reduce((sum, section) => sum + ((section.items || []).length), 0);
    const publishDate = getChangelogReleaseDate();
    const displayDate = publishDate ? publishDate.toLocaleDateString('ms-MY', { day:'numeric', month:'long', year:'numeric', timeZone:'Asia/Kuala_Lumpur' }) : (data.date || '');
    const metaText = displayDate + '  |  ' + (window.H4SX_LAST_PUBLISH_AT ? 'Last publish' : (data.time || '')) + '  |  ' + (data.version || 'Latest');
    ctx.fillStyle = '#64748b';
    ctx.font = '800 28px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(metaText, 230, 216);

    roundRectCanvas(ctx, width - 330, 91, 220, 76, 38);
    ctx.fillStyle = marketPrimary + '1c';
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '1000 30px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(totalItems + ' item', width - 280, 140);

    const sections = data.sections || [];
    const columns = [
      { x: 74, y: 260, w: 610, h: 800 },
      { x: 718, y: 260, w: 610, h: 800 },
      { x: 1362, y: 260, w: 610, h: 800 }
    ];
    const metaMap = {
      added: { color: marketPrimary, soft: marketPrimary + '18', symbol: '+' },
      fixed: { color: marketAccent, soft: marketAccent + '18', symbol: '+' },
      removed: { color: '#ef4444', soft: '#fff0f1', symbol: '-' }
    };

    sections.forEach((section, sectionIndex) => {
      const col = columns[sectionIndex] || columns[columns.length - 1];
      const meta = metaMap[section.type] || { color: marketSecondary, soft: marketSecondary + '18', symbol: '+' };
      roundRectCanvas(ctx, col.x, col.y, col.w, col.h, 26);
      ctx.fillStyle = 'rgba(255,255,255,.88)';
      ctx.fill();
      ctx.strokeStyle = marketPrimary + '28';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = meta.color;
      ctx.font = '1000 34px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.fillText(section.title || 'Update', col.x + 28, col.y + 58);
      roundRectCanvas(ctx, col.x + col.w - 98, col.y + 26, 62, 40, 20);
      ctx.fillStyle = meta.soft;
      ctx.fill();
      ctx.fillStyle = meta.color;
      ctx.font = '1000 22px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.fillText(String((section.items || []).length), col.x + col.w - 74, col.y + 53);

      let y = col.y + 90;
      const maxY = col.y + col.h - 30;
      for (const item of (section.items || [])) {
        if (y > maxY - 80) break;
        ctx.font = '700 21px "Plus Jakarta Sans", Arial, sans-serif';
        const lines = wrapCanvasText(ctx, stripChangelogHtml(item.text), col.w - 112).slice(0, 3);
        const itemH = Math.min(118, Math.max(82, 34 + lines.length * 27));
        roundRectCanvas(ctx, col.x + 22, y, col.w - 44, itemH, 18);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = marketPrimary + '20';
        ctx.lineWidth = 2;
        ctx.stroke();

        roundRectCanvas(ctx, col.x + 42, y + 20, 42, 42, 13);
        ctx.fillStyle = meta.soft;
        ctx.fill();
        ctx.fillStyle = meta.color;
        ctx.font = '1000 25px Arial, sans-serif';
        ctx.fillText(meta.symbol, col.x + 57, y + 49);

        ctx.fillStyle = '#10233f';
        ctx.font = '800 21px "Plus Jakarta Sans", Arial, sans-serif';
        lines.forEach((line, idx) => ctx.fillText(line, col.x + 104, y + 34 + idx * 27));
        y += itemH + 14;
      }
    });

    ctx.fillStyle = marketPrimaryDark;
    ctx.font = '1000 26px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText('H4SX STORE', 74, height - 80);
    ctx.fillStyle = '#64748b';
    ctx.font = '800 21px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText('www.h4sxmy.xyz  |  www.h4sxmy.xyz/review', 74, height - 46);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('Canvas blob kosong')), 'image/png');
    });
    const plainText = [data.title || 'Apa Yang Baru - H4SX STORE']
      .concat((data.sections || []).flatMap(section => [section.title || 'Update'].concat((section.items || []).map(item => '- ' + stripChangelogHtml(item.text)))))
      .join('\n');
    if (navigator.clipboard && window.ClipboardItem) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('Gambar changelog disalin ke clipboard! Paste terus dekat WhatsApp/Discord.');
        return;
      } catch (clipError) {
        console.warn('Clipboard image failed, trying text fallback:', clipError);
      }
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(plainText);
      toast('Browser block copy gambar. Teks changelog disalin sebagai backup.');
      return;
    }
    throw new Error('Clipboard tidak disokong oleh browser ini');
  } catch (error) {
    console.error(error);
    toast('Tak dapat generate gambar changelog.', true);
  } finally {
    btn?.classList.remove('is-loading');
    btn?.removeAttribute('disabled');
  }
}
async function hardRefreshSite() {
  const btns = document.querySelectorAll('.hard-refresh-btn, .changelog-hard-refresh, .hard-refresh-menu');
  btns.forEach(btn => {
    btn.classList.add('is-loading');
    btn.setAttribute('disabled', 'disabled');
  });
  try {
    localStorage.removeItem('h4sx_games_cache');
    localStorage.removeItem('h4sx_inventory_cache');
    localStorage.removeItem('h4sx_inv_hash');
  } catch (e) {}
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    }
  } catch (e) {}
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(reg => reg.update().catch(() => null)));
      await Promise.all(regs.map(reg => reg.unregister()));
    }
  } catch (e) {}
  const url = new URL(window.location.href);
  try { sessionStorage.setItem('h4sx_clean_refresh_param', '1'); } catch (e) {}
  url.searchParams.set('refresh', Date.now().toString());
  window.location.replace(url.toString());
}
function cleanHardRefreshParam() {
  try {
    const url = new URL(window.location.href);
    const shouldClean = sessionStorage.getItem('h4sx_clean_refresh_param') === '1' || url.searchParams.has('refresh');
    if (!shouldClean || !url.searchParams.has('refresh')) return;
    sessionStorage.removeItem('h4sx_clean_refresh_param');
    url.searchParams.delete('refresh');
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  } catch (e) {}
}
function isLocalAssetUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return false;
  if (/^(https?:)?\/\//i.test(value) || /^(data|blob|javascript):/i.test(value)) return false;
  return true;
}
function normalizeAssetSignature(doc) {
  const build = doc.querySelector('meta[name="h4sx-build"]')?.getAttribute('content') || '';
  const styles = Array.from(doc.querySelectorAll('link[rel="stylesheet"][href]'))
    .map(el => String(el.getAttribute('href') || '').trim())
    .filter(isLocalAssetUrl)
    .sort();
  const scripts = Array.from(doc.querySelectorAll('script[src]'))
    .map(el => String(el.getAttribute('src') || '').trim())
    .filter(isLocalAssetUrl)
    .sort();
  return [build, ...styles, ...scripts].join('|');
}
function getLoadedAssetSignature() {
  return normalizeAssetSignature(document);
}
function getHtmlAssetSignature(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return normalizeAssetSignature(doc);
}
let initialIndexValidator = '';
let siteUpdateSwBound = false;
function bindServiceWorkerUpdateListeners(registration) {
  if (!('serviceWorker' in navigator) || siteUpdateSwBound) return;
  siteUpdateSwBound = true;
  const hadController = Boolean(navigator.serviceWorker.controller);
  const notifySwUpdate = tag => {
    const sig = 'service-worker:' + String(tag || 'update');
    markSiteUpdateAvailable(sig);
  };
  if (registration) {
    if (registration.waiting && hadController) notifySwUpdate('waiting');
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          notifySwUpdate('installed-' + Date.now());
        }
      });
    });
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) notifySwUpdate('controller-' + Date.now());
  });
}
let siteUpdateNoticeSignature = '';
function showSiteUpdateNotice(signature = 'website-update') {
  const notice = document.getElementById('site-update-notice');
  if (!notice) return;
  const cleanSignature = String(signature || 'website-update');
  try {
    if (sessionStorage.getItem('h4sx_update_notice_dismissed') === cleanSignature) return;
  } catch (e) {}
  siteUpdateNoticeSignature = cleanSignature;
  notice.classList.add('show');
  notice.setAttribute('aria-hidden', 'false');
}
function closeSiteUpdateNotice() {
  const notice = document.getElementById('site-update-notice');
  if (!notice) return;
  try { sessionStorage.setItem('h4sx_update_notice_dismissed', siteUpdateNoticeSignature || 'website-update'); } catch (e) {}
  notice.classList.remove('show');
  notice.setAttribute('aria-hidden', 'true');
}
function refreshFromSiteUpdateNotice() {
  const button = document.querySelector('.site-update-refresh');
  button?.classList.add('is-loading');
  if (button) button.disabled = true;
  hardRefreshSite();
}
function markSiteUpdateAvailable(signature = 'website-update') {
  document.querySelectorAll('.hard-refresh-btn, .changelog-hard-refresh, .hard-refresh-menu').forEach(el => {
    el.classList.add('has-update');
    el.setAttribute('title', 'Update baru tersedia - tekan Hard Refresh');
  });
  showSiteUpdateNotice(signature);
}
let siteUpdateCheckRunning = false;
async function checkSiteUpdateAvailable() {
  if (siteUpdateCheckRunning) return;
  siteUpdateCheckRunning = true;
  try {
    const url = new URL('/index.htm', window.location.origin);
    url.searchParams.set('_check_update', Date.now().toString());
    const res = await fetch(url.toString(), {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      }
    });
    if (!res.ok) return;
    const validator = String(res.headers.get('etag') || res.headers.get('last-modified') || '').trim();
    const html = await res.text();
    const latest = getHtmlAssetSignature(html);
    const current = getLoadedAssetSignature();
    if (latest && current && latest !== current) {
      markSiteUpdateAvailable(latest);
    } else if (validator) {
      if (!initialIndexValidator) initialIndexValidator = validator;
      else if (validator !== initialIndexValidator) markSiteUpdateAvailable('html:' + validator);
    }
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration('./') || await navigator.serviceWorker.getRegistration();
      if (registration) {
        bindServiceWorkerUpdateListeners(registration);
        if (registration.waiting && navigator.serviceWorker.controller) {
          markSiteUpdateAvailable('service-worker:' + (latest || validator || 'waiting'));
        }
        await registration.update().catch(() => null);
      }
    }
  } catch (e) {
    console.warn('Semakan update H4SX gagal:', e);
  } finally {
    siteUpdateCheckRunning = false;
  }
}
function watchSiteUpdates() {
  runWhenIdle(checkSiteUpdateAvailable, 2600);
  window.setInterval(checkSiteUpdateAvailable, 60000);
  window.addEventListener('focus', checkSiteUpdateAvailable);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkSiteUpdateAvailable();
  });
}
function changelogBackdrop(e) {
  if (e.target === document.getElementById('changelog-modal')) dismissChangelog();
}
function initChangelog() {
  if (isDirectCatalogVisit()) return;
  try {
    if (!localStorage.getItem(CHANGELOG_STORAGE_KEY)) {
      setTimeout(() => openChangelog(false), 1000);
    }
  } catch (e) {
    setTimeout(() => openChangelog(false), 1000);
  }
}
function toggleMenu() {
  const m = document.getElementById('mob-menu');
  const h = document.querySelector('.nav-ham');
  if (!m) return;
  const open = !m.classList.contains('show');
  m.classList.toggle('show', open);
  h?.classList.toggle('is-open', open);
}
const VIEWS = ['home-view','reviews-view','customer-hub-view','product-view','checkout-view'];
function showView(id) {
  VIEWS.forEach(v => {
    const el = document.getElementById(v);
    if (v === id) { el.classList.remove('hidden','view-enter'); void el.offsetWidth; el.classList.add('view-enter'); el.classList.remove('hidden'); }
    else el.classList.add('hidden');
  });
  try {
    const url = new URL(window.location.href);
    if (id === 'reviews-view') url.searchParams.set('view', 'reviews');
    else url.searchParams.delete('view');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch (e) {}
  window.scrollTo({ top:0, behavior:'smooth' });
}
function showHome() {
  currentGame = '';
  updateGameUrl('');
  showView('home-view');
}
function gameSlug(name) {
  return String(name || '').trim().toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
function updateGameUrl(name) {
  try {
    const url = new URL(window.location.href);
    if (name) {
      url.searchParams.set('game', gameSlug(name));
      url.searchParams.set('part', normalizeKey(activePlatform));
      url.searchParams.delete('item');
      url.searchParams.delete('variant');
      url.searchParams.delete('v');
      url.searchParams.delete('promo');
    } else {
      url.searchParams.delete('game');
      url.searchParams.delete('part');
      url.searchParams.delete('item');
      url.searchParams.delete('variant');
      url.searchParams.delete('v');
      url.searchParams.delete('promo');
    }
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch(e) {}
}
function getGameFromUrl() {
  try {
    const url = new URL(window.location.href);
    const part = (url.searchParams.get('part') || '').trim();
    if (part) {
      const matchedPlatform = [...new Set(catalogGames(true).map(game => game.platform).filter(Boolean))]
        .find(platform => normalizeKey(platform) === normalizeKey(part));
      if (matchedPlatform) {
        activePlatform = matchedPlatform;
        platformGamesOpen = true;
      }
    }
    const gameParam = (url.searchParams.get('game') || '').trim();
    if (gameParam) platformGamesOpen = true;
    return gameParam;
  } catch(e) {
    return '';
  }
}
function getItemFromUrl() {
  try {
    const url = new URL(window.location.href);
    return (url.searchParams.get('item') || '').trim();
  } catch(e) {
    return '';
  }
}
function getVariantFromUrl() {
  try {
    const url = new URL(window.location.href);
    return (url.searchParams.get('variant') || '').trim();
  } catch(e) {
    return '';
  }
}
function getPromoFromUrl() {
  try {
    const url = new URL(window.location.href);
    return (url.searchParams.get('promo') || '').trim().toUpperCase().replace(/\s+/g, '');
  } catch(e) {
    return '';
  }
}
function shouldAutoRedeemPromoFromUrl() {
  try {
    const value = new URL(window.location.href).searchParams.get('redeem');
    return ['1', 'true', 'yes', 'auto'].includes(String(value || '').trim().toLowerCase());
  } catch(e) {
    return false;
  }
}
function findGameByRoute(value) {
  const target = String(value || '').trim().toLowerCase();
  if (!target) return '';
  return (catalogGames(true).find(g =>
    String(g.name || '').toLowerCase() === target ||
    gameSlug(g.name) === target
  )?.name) || '';
}
function findProductByRoute(value) {
  const target = String(value || '').trim().toLowerCase();
  if (!target) return null;
  return inventory.find(item =>
    String(item.id || '').toLowerCase() === target ||
    gameSlug(item.name) === target ||
    normalizeKey(item.slug || item.productSlug || '') === target
  ) || null;
}
function openGameFromUrl() {
  const route = getGameFromUrl();
  const itemRoute = getItemFromUrl();
  const variantId = getVariantFromUrl();
  const item = findProductByRoute(itemRoute);
  if (!route && item) {
    activePlatform = inferPlatform(item, gameGroupName(item));
    openGame(gameGroupName(item), { fromUrl: true, itemId: item.id, variantId });
    return true;
  }
  if (!route) return false;
  const name = findGameByRoute(route) || (item ? gameGroupName(item) : '');
  if (!name) return false;
  openGame(name, { fromUrl: true, itemId: item ? item.id : itemRoute, variantId });
  return true;
}
let handledPromoRoute = '';
let invalidPromoRouteNotified = '';
function findPromoRouteTarget(code) {
  const requested = String(code || '').trim().toUpperCase();
  if (!requested) return null;
  for (const item of inventory) {
    const variants = productVariants(item);
    const candidates = variants.length
      ? variants.map(variant => ({ item: effectiveProductItem(item, variant.id), variantId: variant.id }))
      : [{ item, variantId: '' }];
    for (const candidate of candidates) {
      const promo = productPromoConfig(candidate.item, requested);
      if (promo?.code === requested) return { item, variantId: candidate.variantId, promo };
    }
  }
  return null;
}
function openPromoFromUrl() {
  const code = getPromoFromUrl();
  if (!code) return false;
  const target = findPromoRouteTarget(code);
  if (!target) return false;
  const routeKey = code + '::' + String(target.item.id) + '::' + target.variantId;
  if (handledPromoRoute === routeKey && String(modalItemId || '') === String(target.item.id)) return true;
  handledPromoRoute = routeKey;
  activePlatform = inferPlatform(target.item, gameGroupName(target.item));
  openGame(gameGroupName(target.item), {
    fromUrl: true,
    itemId: target.item.id,
    variantId: target.variantId,
    promoCode: code,
    autoRedeem: shouldAutoRedeemPromoFromUrl()
  });
  return true;
}
function openCatalogRouteFromUrl() {
  const promoCode = getPromoFromUrl();
  if (!promoCode) return openGameFromUrl();
  if (openPromoFromUrl()) return true;
  if (invalidPromoRouteNotified !== promoCode) {
    invalidPromoRouteNotified = promoCode;
    toast('Kod promo ' + promoCode + ' tidak dijumpai atau tidak aktif.', true);
  }
  return false;
}
function currentGameLink() {
  const url = new URL(window.location.href);
  url.searchParams.set('game', gameSlug(currentGame));
  url.searchParams.set('part', normalizeKey(activePlatform));
  url.searchParams.delete('item');
  url.searchParams.delete('variant');
  url.searchParams.delete('v');
  return url.toString();
}
function productShareVersion(item = {}, variantId = '') {
  const base = [
    item.id, item.updatedAt, item.poster, item.posterImg, item.thumbnail, item.thumb,
    item.image, item.img, item.mediaUrl, item.video, item.videoUrl
  ]
    .filter(value => value != null && value !== '')
    .join('|');
  const variants = Array.isArray(item.variants) ? item.variants : (Array.isArray(item.types) ? item.types : []);
  const variant = variants.find((entry, index) => entry && entry.active !== false
    && String(entry.id ?? entry.value ?? entry.name ?? index).trim() === String(variantId || ''));
  const source = variant
    ? base + '|variant:' + String(variant.id ?? variant.value ?? variant.name ?? '') + '|' + [
      variant.updatedAt, variant.poster, variant.posterImg, variant.thumbnail, variant.thumb,
      variant.image, variant.img, variant.mediaUrl, variant.video, variant.videoUrl
    ].filter(value => value != null && value !== '').join('|')
    : base;
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return 'r6-' + (hash >>> 0).toString(36);
}
function productLink(item, variantId = '') {
  const url = new URL(window.location.href);
  const gameName = gameGroupName(item) || currentGame;
  url.searchParams.set('game', gameSlug(gameName));
  url.searchParams.set('part', normalizeKey(inferPlatform(item, gameName)));
  url.searchParams.set('item', String(item.id));
  const variant = getProductVariant(item, variantId);
  if (variant) url.searchParams.set('variant', variant.id);
  else url.searchParams.delete('variant');
  url.searchParams.set('v', productShareVersion(item, variant?.id || ''));
  url.searchParams.delete('promo');
  return url.toString();
}
function updateProductUrl(item, variantId = '') {
  try {
    const url = new URL(productLink(item, variantId));
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch(e) {}
}
function clearProductUrlItem() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('item');
    url.searchParams.delete('variant');
    url.searchParams.delete('v');
    url.searchParams.delete('promo');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch(e) {}
}
async function copyCurrentGameLink() {
  if (!currentGame) { toast('Pilih kategori dulu', true); return; }
  const link = currentGameLink();
  try {
    await navigator.clipboard.writeText(link);
    toast('Link kategori disalin!');
  } catch(e) {
    window.prompt('Copy link kategori:', link);
  }
}
async function copyProductLinkById(id, variantId = '') {
  const item = inventory.find(i => String(i.id) === String(id));
  if (!item) { toast('Barang tidak jumpa', true); return; }
  const variant = getProductVariant(item, variantId);
  const link = shareableProductLink(item, variant?.id || '');
  const copied = await copyTextWithFallback(link);
  if (copied) toast(variant ? 'Link variant disalin!' : 'Link produk disalin!');
  else window.prompt(variant ? 'Copy link variant:' : 'Copy link produk:', link);
}
function copyModalProductLink() {
  if (!modalItemId) { toast('Buka barang dulu', true); return; }
  return copyProductLinkById(modalItemId, modalVariantId);
}
function shareProductToWhatsApp(id) {
  const item = inventory.find(entry => String(entry.id) === String(id));
  if (!item) { toast('Barang tidak dijumpai', true); return; }
  const price = Number(item.price || 0);
  const priceText = Number.isFinite(price) && price > 0 ? ' — RM' + price.toFixed(2) : '';
  const text = 'Tengok produk ini dekat H4SX STORE:\n' + item.name + priceText + '\n' + shareableProductLink(item);
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
}
function shareModalProductToWhatsApp() {
  if (!modalItemId) { toast('Buka barang dulu', true); return; }
  shareProductToWhatsApp(modalItemId);
}
async function copyTextWithFallback(text) {
  const value = String(text || '');
  if (!value) return false;
  try {
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch (error) {
    console.warn('Clipboard API blocked, trying fallback:', error);
  }
  const previousFocus = document.activeElement;
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus({ preventScroll: true });
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  let copied = false;
  try { copied = document.execCommand('copy'); }
  catch (error) { console.warn('Legacy clipboard fallback blocked:', error); }
  textarea.remove();
  if (previousFocus?.focus) {
    try { previousFocus.focus({ preventScroll: true }); } catch (error) {}
  }
  return copied;
}
async function copyProductDescriptionById(id, useSelectedVariant = false) {
  const item = inventory.find(entry => String(entry.id) === String(id));
  if (!item) { toast('Barang tidak jumpa', true); return; }
  const displayItem = useSelectedVariant ? effectiveProductItem(item, modalVariantId) : item;
  const description = String(displayItem?.desc || displayItem?.description || item.desc || item.description || '').trim();
  if (!description) { toast('Description item ini kosong.', true); return; }
  const copied = await copyTextWithFallback(description);
  if (copied) toast('Description berjaya disalin!');
  else {
    toast('Browser block clipboard. Tekan lama pada teks untuk copy.', true);
    window.prompt('Tekan lama dan copy description ini:', description);
  }
}
function copyModalProductDescription() {
  if (!modalItemId) { toast('Buka barang dulu', true); return; }
  copyProductDescriptionById(modalItemId, true);
}
function storeShareOrigin() {
  try {
    const host = String(location.hostname || '').toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('h4sxmy.xyz') || host.endsWith('vercel.app')) {
      return location.origin;
    }
  } catch (error) {}
  return 'https://www.h4sxmy.xyz';
}
function shareableProductLink(item, variantId = '') {
  const variant = getProductVariant(item, variantId);
  const url = new URL('/item/' + encodeURIComponent(String(item.id)), storeShareOrigin());
  url.searchParams.set('v', productShareVersion(item, variant?.id || ''));
  if (variant) url.searchParams.set('variant', variant.id);
  return url.href;
}
async function shareStoreContent(shareData, copiedMessage, promptLabel) {
  try {
    if (navigator.share) {
      await navigator.share(shareData);
      toast('Berjaya dikongsi!');
      return true;
    }
    await navigator.clipboard.writeText([shareData.text, shareData.url].filter(Boolean).join('\n'));
    toast(copiedMessage);
    return true;
  } catch (error) {
    if (error?.name === 'AbortError') return false;
    try {
      await navigator.clipboard.writeText([shareData.text, shareData.url].filter(Boolean).join('\n'));
      toast(copiedMessage);
      return true;
    } catch (copyError) {
      window.prompt(promptLabel, [shareData.text, shareData.url].filter(Boolean).join('\n'));
      return false;
    }
  }
}
async function shareProductItem(id) {
  const item = inventory.find(entry => String(entry.id) === String(id));
  if (!item) { toast('Barang tidak dijumpai', true); return; }
  const price = 'RM' + Number(item.price || 0).toFixed(2);
  await shareStoreContent({
    title: item.name + ' | H4SX STORE',
    text: 'Tengok item ini dekat H4SX STORE: ' + item.name + ' (' + price + ')',
    url: shareableProductLink(item)
  }, 'Link item sudah disalin!', 'Copy link item ini:');
}
async function shareModalProductVariant() {
  const item = inventory.find(entry => String(entry.id) === String(modalItemId));
  const variant = getProductVariant(item, modalVariantId);
  if (!item || !variant) { toast('Pilih variant dahulu', true); return; }
  const displayItem = effectiveProductItem(item, variant.id);
  const price = 'RM' + Number(displayItem.price || 0).toFixed(2);
  await shareStoreContent({
    title: item.name + ' - ' + variant.name + ' | H4SX STORE',
    text: 'Tengok ' + item.name + ' (' + variant.name + ', ' + price + ') dekat H4SX STORE:',
    url: shareableProductLink(item, variant.id)
  }, 'Link variant sudah disalin!', 'Copy link variant ini:');
}
function getStickyOffset() {
  return 16;
}
function smoothScrollWithHeader(el) {
  if (!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY - getStickyOffset();
  window.scrollTo({ top: Math.max(0, y), behavior:'smooth' });
}
function goSection(id) {
  if (!document.getElementById('home-view').classList.contains('hidden')) { smoothScrollWithHeader(document.getElementById(id)); }
  else { showHome(); setTimeout(() => smoothScrollWithHeader(document.getElementById(id)), 500); }
}
function backCO() { currentGame ? showView('product-view') : showHome(); }
// --- BUSINESS HOURS & STORE STATUS ---
let currentStoreConfig = {
  bukakedai: true,
  maintenance: false,
  store_closed_notice_visible: true,
  review_closed_notice_visible: true,
  review_maintenance: false,
  reviews_section_visible: true,
  review_maintenance_message: 'Feature ulasan sedang diproses dan dikemas semula. Kemungkinan besar sistem ulasan akan berfungsi kembali dalam sekitar 2 hari lagi.',
  promo_banner_active: false,
  promo_banner_interval: 5500,
  promo_banners: [],
  buka_jam: "09:00", // 9 AM
  tutup_jam: "23:30",
  tutup_hari: [], // Days to close (e.g., ["Jumaat", "Ahad"])
  business_hours_text: "Setiap hari: 9:00 PG – 11:30 PTG",
  // Announcement settings
  announcement_active: false,
  announcement_id: "v1", // Change this ID every time you want a new banner
  announcement_title: "KEMASKINI BARU!",
  announcement_subtitle: "Barang baru ditambah!",
  announcement_message: "Kami telah menambah item-item baru! Sila semak katalog kami.",
  announcement_button_text: "Saya faham",
  announcement_cooldown_days: 1,
  announcement_show_dont_show: true
};

function announcementTextValue(config, nested, key, fallback = '') {
  const nestedValue = nested && nested[key];
  const legacyKey = 'announcement_' + key.replace(/[A-Z]/g, match => '_' + match.toLowerCase());
  const legacyValue = config && config[legacyKey];
  return nestedValue !== undefined ? nestedValue : (legacyValue !== undefined ? legacyValue : fallback);
}
function safeAnnouncementHtml(value) {
  const template = document.createElement('template');
  template.innerHTML = String(value || '');
  const allowed = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'A']);
  const removeWithContent = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'FORM']);
  const clean = parent => {
    Array.from(parent.children).forEach(element => {
      const tag = element.tagName;
      if (removeWithContent.has(tag)) {
        element.remove();
        return;
      }
      if (!allowed.has(tag)) {
        clean(element);
        element.replaceWith(...Array.from(element.childNodes));
        return;
      }
      const href = tag === 'A' ? String(element.getAttribute('href') || '').trim() : '';
      Array.from(element.attributes).forEach(attribute => element.removeAttribute(attribute.name));
      if (tag === 'A' && /^https?:\/\//i.test(href)) {
        element.setAttribute('href', href);
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
      }
      clean(element);
    });
  };
  clean(template.content);
  return template.innerHTML;
}
function getAnnouncementConfig(config = currentStoreConfig) {
  const nested = config && config.announcement && typeof config.announcement === 'object' && !Array.isArray(config.announcement)
    ? config.announcement
    : null;
  const activeValue = nested?.active ?? config?.announcement_active;
  const id = String(nested?.id ?? config?.announcement_id ?? '').trim();
  const cooldownRaw = nested?.cooldownDays ?? nested?.cooldown_days ?? config?.announcement_cooldown_days ?? config?.announcement_hide_days ?? 1;
  const cooldownDays = Math.max(1, Math.min(30, Number(cooldownRaw) || 1));
  return {
    active: flagOn(activeValue),
    id,
    kicker: announcementTextValue(config, nested, 'kicker', announcementTextValue(config, nested, 'subtitle', 'MAKLUMAN H4SX')),
    title: announcementTextValue(config, nested, 'title', 'Makluman H4SX'),
    message: announcementTextValue(config, nested, 'message', ''),
    buttonText: announcementTextValue(config, nested, 'buttonText', 'Saya faham'),
    image: announcementTextValue(config, nested, 'image', ''),
    icon: announcementTextValue(config, nested, 'icon', 'fa-bullhorn'),
    buttonLink: announcementTextValue(config, nested, 'buttonLink', ''),
    openNewTab: flagOn(nested?.openNewTab ?? config?.announcement_open_new_tab),
    showDontShow: nested?.showDontShow !== undefined ? flagOn(nested.showDontShow) : !flagOff(config?.announcement_show_dont_show),
    cooldownDays
  };
}
function announcementStorageKey(config) {
  return 'h4sx_announcement_' + String(config.id || 'default').replace(/[^a-z0-9_-]+/gi, '_') + '_hide_until';
}
const dismissedAnnouncementIds = new Set();
function isAnnouncementHidden(config) {
  try { return Number(localStorage.getItem(announcementStorageKey(config)) || 0) > Date.now(); }
  catch (e) { return false; }
}
function rememberAnnouncement(config) {
  try { localStorage.setItem(announcementStorageKey(config), String(Date.now() + (config.cooldownDays * 86400000))); }
  catch (e) {}
}
function closeAnnouncementModal(modal) {
  if (!modal) return;
  if (typeof modal._announcementCleanup === 'function') modal._announcementCleanup();
  modal.classList.remove('show');
  setTimeout(() => modal.remove(), 240);
}
function showAnnouncementModal(config) {
  if (autoPopupShownThisPage) return;
  if (document.getElementById('h4sx-intro-host') ||
      document.getElementById('review-system-popup')?.classList.contains('show') ||
      document.querySelector('.order-modal.show, #changelog-modal.show, #product-modal.show')) {
    window.clearTimeout(showAnnouncementModal.pendingTimer);
    showAnnouncementModal.pendingTimer = window.setTimeout(checkAndShowAnnouncement, 1200);
    return;
  }
  const existing = document.getElementById('h4sx-announcement-modal');
  if (existing && existing.dataset.announcementId === config.id) return;
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'h4sx-announcement-modal';
  modal.dataset.announcementId = config.id;
  modal.className = 'h4sx-announcement-modal';
  const icon = String(config.icon || 'fa-bullhorn').replace(/[^a-z0-9\s-]/gi, '') || 'fa-bullhorn';
  const image = String(config.image || '').trim();
  const safeImage = /^https:\/\//i.test(image) ? image : '';
  const link = String(config.buttonLink || '').trim();
  const safeLink = /^https?:\/\//i.test(link) ? link : '';
  const dontShow = config.showDontShow
    ? '<label class="h4sx-announcement-hide"><input type="checkbox" id="h4sx-announcement-hide"><span>Jangan tunjuk lagi selama ' + config.cooldownDays + ' hari</span></label>'
    : '';
  const media = '<div class="h4sx-announcement-media">' +
    (safeImage ? '<img class="h4sx-announcement-image" src="' + escapeHtml(safeImage) + '" alt="' + escapeHtml(config.title || 'Makluman H4SX') + '">' : '') +
    '<div class="h4sx-announcement-icon"' + (safeImage ? ' hidden' : '') + '><i class="fa-solid ' + icon + '"></i></div></div>';
  modal.innerHTML = '<section class="h4sx-announcement-card' + (safeImage ? ' has-image' : '') + '" role="dialog" aria-modal="true" aria-labelledby="h4sx-announcement-title">' +
    '<button class="h4sx-announcement-close" type="button" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button>' +
    media + '<div class="h4sx-announcement-content"><span class="h4sx-announcement-kicker">' + escapeHtml(config.kicker) + '</span>' +
    '<h2 id="h4sx-announcement-title">' + escapeHtml(config.title) + '</h2>' +
    '<div class="h4sx-announcement-message">' + safeAnnouncementHtml(config.message) + '</div>' +
    '<div class="h4sx-announcement-bottom">' + dontShow + '<button class="h4sx-announcement-confirm" type="button">' + escapeHtml(config.buttonText) + '<i class="fa-solid ' + (safeLink ? 'fa-arrow-up-right-from-square' : 'fa-check') + '"></i></button></div></div>' +
  '</section>';
  const imageElement = modal.querySelector('.h4sx-announcement-image');
  if (imageElement) imageElement.addEventListener('error', () => {
    imageElement.remove();
    const fallbackIcon = modal.querySelector('.h4sx-announcement-icon');
    if (fallbackIcon) fallbackIcon.hidden = false;
  }, { once: true });
  const dismiss = () => {
    // Do not interrupt browsing again until this page is refreshed.
    dismissedAnnouncementIds.add(config.id);
    if (modal.querySelector('#h4sx-announcement-hide')?.checked) rememberAnnouncement(config);
    closeAnnouncementModal(modal);
  };
  modal.addEventListener('click', event => { if (event.target === modal) dismiss(); });
  modal.querySelector('.h4sx-announcement-close').addEventListener('click', dismiss);
  modal.querySelector('.h4sx-announcement-confirm').addEventListener('click', () => {
    dismiss();
    if (safeLink) {
      if (config.openNewTab) window.open(safeLink, '_blank', 'noopener');
      else window.location.assign(safeLink);
    }
  });
  const onKeydown = event => { if (event.key === 'Escape') dismiss(); };
  document.addEventListener('keydown', onKeydown);
  modal._announcementCleanup = () => document.removeEventListener('keydown', onKeydown);
  document.body.appendChild(modal);
  autoPopupShownThisPage = true;
  requestAnimationFrame(() => modal.classList.add('show'));
}
function checkAndShowAnnouncement() {
  const config = getAnnouncementConfig();
  const existing = document.getElementById('h4sx-announcement-modal');
  if (!config.active || !config.id || isAnnouncementHidden(config) || dismissedAnnouncementIds.has(config.id)) {
    if (existing) closeAnnouncementModal(existing);
    return;
  }
  showAnnouncementModal(config);
}
function parseBusinessTime(value) {
  const text = String(value ?? '').trim().toLowerCase();
  const match = text.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm|pagi|petang|malam)?$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3];
  if (minute > 59 || hour > (period ? 12 : 23) || (period && hour === 0)) return null;
  if (period === 'am' || period === 'pagi') hour %= 12;
  if (period === 'pm' || period === 'petang' || period === 'malam') hour = (hour % 12) + 12;
  return hour * 60 + minute;
}

function malaysiaBusinessClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kuala_Lumpur', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const part = type => parts.find(item => item.type === type)?.value;
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return { minuteOfDay: Number(part('hour')) * 60 + Number(part('minute')), dayIndex: weekdays.indexOf(part('weekday')) };
}

function isTimeWithinRange(currentMinute, startMinute, endMinute) {
  if (startMinute === endMinute) return true;
  if (startMinute < endMinute) return currentMinute >= startMinute && currentMinute < endMinute;
  return currentMinute >= startMinute || currentMinute < endMinute;
}

function shouldStoreCloseAutomatically(config) {
  const clock = malaysiaBusinessClock();
  const start = parseBusinessTime(config.buka_jam);
  const end = parseBusinessTime(config.tutup_jam);
  if ((config.buka_jam || config.tutup_jam) && (start === null || end === null)) {
    console.warn('Format waktu operasi tidak sah:', config.buka_jam, config.tutup_jam);
  }

  // Waktu 00:00–03:30 masih milik jadual hari sebelumnya jika kedai buka lintas tengah malam.
  const continuedFromYesterday = start !== null && end !== null && start > end && clock.minuteOfDay < end;
  const scheduleDay = (clock.dayIndex + (continuedFromYesterday ? 6 : 0)) % 7;
  const malayDays = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
  if (config.tutup_hari && typeof config.tutup_hari.includes === 'function' && config.tutup_hari.includes(malayDays[scheduleDay])) {
    return { closed: true, reason: 'Hari Tutup' };
  }
  if (start !== null && end !== null && !isTimeWithinRange(clock.minuteOfDay, start, end)) {
    return { closed: true, reason: 'Luar Waktu Operasi' };
  }
  return { closed: false, reason: '' };
}

function updateBusinessClock() {
  const liveTimeEl = document.getElementById('bh-live-time');
  if (!liveTimeEl) return;
  liveTimeEl.textContent = new Intl.DateTimeFormat('ms-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(new Date());
}

function businessHoursLabel(config) {
  const start = parseBusinessTime(config.buka_jam);
  const end = parseBusinessTime(config.tutup_jam);
  if (start === null || end === null) return config.business_hours_text || 'Waktu operasi sedang dikemas kini';
  const format = minutes => {
    const hour = Math.floor(minutes / 60);
    return (hour % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') + (hour < 12 ? ' PG' : ' PTG');
  };
  const hasClosedDays = Array.isArray(config.tutup_hari) && config.tutup_hari.length > 0;
  return (hasClosedDays ? 'Waktu operasi' : 'Setiap hari') + ': ' + format(start) + ' – ' + format(end);
}

function formatBusinessMinuteLabel(minutes) {
  if (minutes === null || !Number.isFinite(minutes)) return 'Belum ditetapkan';
  const hour = Math.floor(minutes / 60);
  return (hour % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') + (hour < 12 ? ' PG' : ' PTG');
}

function openBusinessHoursModal() {
  const modal = document.getElementById('business-hours-modal');
  const summaryEl = document.getElementById('bh-schedule-summary');
  const daysEl = document.getElementById('bh-schedule-days');
  const noteEl = document.getElementById('bh-schedule-note');
  if (!modal) return;
  const config = (typeof currentStoreConfig === 'object' && currentStoreConfig) ? currentStoreConfig : {};
  const start = parseBusinessTime(config.buka_jam);
  const end = parseBusinessTime(config.tutup_jam);
  const closedDays = Array.isArray(config.tutup_hari) ? config.tutup_hari.map(d => String(d).trim()) : [];
  const allDays = ['Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu', 'Ahad'];
  const openDays = allDays.filter(day => !closedDays.includes(day));
  const clock = malaysiaBusinessClock();
  const malayToday = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'][clock.dayIndex];
  const openLabel = formatBusinessMinuteLabel(start);
  const closeLabel = formatBusinessMinuteLabel(end);
  const rawStatusMode = String(config.store_status_mode || 'auto').trim().toLowerCase();
  const isManualClosed = rawStatusMode === 'closed' || config.tutup_manual === true || config.is_closed === true || config.open === false;
  const isManualOpen = rawStatusMode === 'open';
  const isSlowMode = rawStatusMode === 'slow';
  const autoCheck = shouldStoreCloseAutomatically(config);
  const isOpen = isManualOpen || isSlowMode || (!isManualClosed && !autoCheck.closed);
  const statusBadgeText = isManualClosed
    ? '🔴 TUTUP'
    : isSlowMode
      ? '🟡 BALASAN IKUT GILIRAN'
      : isOpen
        ? '🟢 BUKA'
        : '🔴 TUTUP';

  if (summaryEl) {
    summaryEl.innerHTML =
      '<div class="bh-summary-box"><span>Status Semasa</span><strong>' + statusBadgeText + '</strong></div>' +
      '<div class="bh-summary-box"><span>Waktu Dibuka</span><strong>' + escapeHtml(openLabel) + '</strong></div>' +
      '<div class="bh-summary-box"><span>Waktu Ditutup</span><strong>' + escapeHtml(closeLabel) + '</strong></div>' +
      '<div class="bh-summary-box"><span>Hari Beroperasi</span><strong>' + openDays.length + ' hari / minggu</strong></div>';
  }
  if (daysEl) {
    daysEl.innerHTML = allDays.map(day => {
      const scheduleClosed = closedDays.includes(day);
      const isToday = day === malayToday;
      const closed = scheduleClosed;
      const hoursText = scheduleClosed
        ? 'Tutup (Tidak Beroperasi)'
        : (start !== null && end !== null ? openLabel + ' – ' + closeLabel : 'Ikut pengumuman admin');
      return '<div class="bh-day-row ' + (closed ? 'closed' : 'open') + (isToday ? ' today' : '') + '">' +
        '<div><strong>' + day + (isToday ? ' (Hari ini)' : '') + '</strong></div>' +
        '<span class="bh-day-badge">' + escapeHtml(hoursText) + '</span>' +
      '</div>';
    }).join('');
  }
  if (noteEl) {
    if (isManualClosed) {
      noteEl.textContent = 'Kedai ditutup buat sementara waktu. Status akan dikemas kini apabila kedai dibuka semula (MYT).';
    } else {
      noteEl.textContent = closedDays.length
        ? 'Hari tidak beroperasi: ' + closedDays.join(', ') + '. Semua waktu mengikut Zon Masa Malaysia (MYT).'
        : 'Kedai beroperasi setiap hari (Isnin hingga Ahad) mengikut Zon Masa Malaysia (MYT).';
    }
  }
  modal.classList.add('show');
}
function closeBusinessHoursModal() {
  document.getElementById('business-hours-modal')?.classList.remove('show');
}
window.openBusinessHoursModal = openBusinessHoursModal;
window.closeBusinessHoursModal = closeBusinessHoursModal;

function effectiveStoreStatusMode(config = currentStoreConfig, isOpenFallback = true) {
  const raw = String(config?.store_status_mode || 'auto').trim().toLowerCase();
  if (raw === 'open' || raw === 'slow' || raw === 'closed') return raw;
  return isOpenFallback ? 'open' : 'closed';
}

function updateBusinessHoursDisplay(config, isOpen, showSchedule = true) {
  const hoursTextEl = document.getElementById('business-hours-text');
  const statusTextEl = document.getElementById('bh-status-text');
  const statusDotEl = document.querySelector('.bh-dot');
  const statusEl = document.getElementById('bh-status');
  updateBusinessClock();
  const mode = effectiveStoreStatusMode(config, isOpen);
  const heroResponseEl = document.getElementById('hero-response-copy');

  if (heroResponseEl) {
    heroResponseEl.textContent = mode === 'slow'
      ? 'Respon admin mungkin lebih lama sekarang'
      : mode === 'closed'
        ? 'Respon admin ikut waktu operasi'
        : 'Respon admin biasanya 1–30 minit';
  }

  if (hoursTextEl) {
    hoursTextEl.hidden = !showSchedule && mode === 'auto';
    if (mode === 'slow') {
      hoursTextEl.hidden = false;
      hoursTextEl.textContent = 'Kedai masih menerima pesanan, respons admin mungkin lebih lama.';
    } else if (showSchedule) {
      hoursTextEl.textContent = businessHoursLabel(config);
    } else {
      hoursTextEl.textContent = '';
    }
  }

  if (statusTextEl && statusDotEl && statusEl) {
    statusEl.style.display = '';
    statusDotEl.classList.remove('open', 'slow', 'closed');
    statusEl.classList.remove('is-open', 'is-slow', 'is-closed');
    if (mode === 'open') {
      statusTextEl.textContent = 'OPEN';
      statusDotEl.classList.add('open');
      statusEl.classList.add('is-open');
    } else if (mode === 'slow') {
      statusTextEl.textContent = 'BALASAN IKUT GILIRAN';
      statusDotEl.classList.add('slow');
      statusEl.classList.add('is-slow');
    } else {
      statusTextEl.textContent = 'CLOSED';
      statusDotEl.classList.add('closed');
      statusEl.classList.add('is-closed');
    }
  }
  applyStoreStatusIcon(mode, config);
}

function applyStoreStatusIcon(mode, config) {
  const iconEl = document.querySelector('.business-hours-bar .bh-icon');
  if (!iconEl) return;
  if (!iconEl.dataset.defaultHtml) {
    iconEl.dataset.defaultHtml = iconEl.innerHTML;
  }
  const key = mode === 'open' ? 'statusEmojiOpen' : mode === 'slow' ? 'statusEmojiSlow' : 'statusEmojiClosed';
  const raw = String(config?.[key] || '').trim();
  if (!raw) {
    if (iconEl.dataset.appliedValue !== '__default__') {
      iconEl.innerHTML = iconEl.dataset.defaultHtml;
      iconEl.dataset.appliedValue = '__default__';
    }
    return;
  }
  if (iconEl.dataset.appliedValue === raw) return;
  iconEl.dataset.appliedValue = raw;
  const isUrl = /^(?:https?:\/\/|\/|assets\/)/i.test(raw);
  if (isUrl) {
    iconEl.innerHTML = '';
    const img = document.createElement('img');
    img.className = 'bh-emoji-anim';
    img.src = raw;
    img.alt = '';
    img.width = 30;
    img.height = 30;
    img.decoding = 'async';
    img.onerror = () => {
      iconEl.innerHTML = iconEl.dataset.defaultHtml;
      iconEl.dataset.appliedValue = '__default__';
    };
    iconEl.appendChild(img);
  } else {
    iconEl.innerHTML = '';
    const span = document.createElement('span');
    span.className = 'bh-emoji-text';
    span.textContent = raw.slice(0, 8);
    iconEl.appendChild(span);
  }
}

async function checkStore(configData) {
  console.log('Running checkStore...');
  const overlay = document.getElementById('closure-overlay');
  const closureIconEl = document.getElementById('closure-icon');

  // Firebase is authoritative for opening the store; the legacy Gist may be stale.
  const d = configData === undefined ? (realtimeDb ? await fetchKedaiJson() : null) : configData;
  
  if (!d) {
    // A failed or missing config must never make a closed store appear open.
    if (isPreviewBypass()) {
      if (overlay) overlay.style.display = 'none';
      document.body.style.overflow = '';
      updateBusinessHoursDisplay(currentStoreConfig, false, false);
      return;
    }
    console.warn('Store config unavailable; keeping the storefront closed until the next check.');
    if (overlay) showClosure('Status Kedai Belum Dapat Disahkan', 'SEMENTARA DITUTUP', 'Sambungan ke status kedai terganggu. Sila cuba semula sebentar lagi.', 'closed');
    updateBusinessHoursDisplay(currentStoreConfig, false, false);
    return;
  } else {
    const normalizedConfig = normalizeKedaiConfig(d);
    // Update current config with gist data
    if (normalizedConfig) {
      currentStoreConfig = { ...currentStoreConfig, ...normalizedConfig };
      storeConfig = {
        ...storeConfig,
        ...normalizedConfig,
        payment: {
          ...(storeConfig.payment || {}),
          ...(normalizedConfig.payment || {}),
          duitNow: { ...(storeConfig.payment?.duitNow || {}), ...(normalizedConfig.payment?.duitNow || {}) },
          tng: { ...(storeConfig.payment?.tng || {}), ...(normalizedConfig.payment?.tng || {}) }
        },
        checkout: { ...(storeConfig.checkout || {}), ...(normalizedConfig.checkout || {}) },
        warnBox: { ...(storeConfig.warnBox || {}), ...(normalizedConfig.warnBox || {}) }
      };
      if (storeConfig.payment?.duitNow) {
        PAY_QR.duitnow.url = cleanUrl(storeConfig.payment.duitNow.qrUrl) || PAY_QR.duitnow.url;
        PAY_QR.duitnow.name = storeConfig.payment.duitNow.accountName || PAY_QR.duitnow.name;
      }
      if (storeConfig.payment?.tng) {
        PAY_QR.tng.url = cleanUrl(storeConfig.payment.tng.qrUrl) || PAY_QR.tng.url;
        PAY_QR.tng.name = storeConfig.payment.tng.accountName || PAY_QR.tng.name;
      }
      updatePaymentUI();
      updateWarnBoxUI();
      applyPrimaryWhatsAppNumber(storeConfig);
      applyWebsiteTheme(storeConfig);
      syncCustomerOrderFeature();
    }
    renderPromoBanner(currentStoreConfig);
    updateProductSpotlight();
    applyReviewAreaVisibility();
    refreshReviewMaintenanceUi();
  }
  kedaiConfigLoaded = true;
  renderPromoBanner(currentStoreConfig);
  syncCustomerOrderFeature();
  if (!activeCustomerOrderId) resumeCustomerOrderFromUrl();

  if (!overlay) {
    console.log('Closure overlay not found!');
    // Still check announcements even if no overlay
    checkAndShowAnnouncement();
    return;
  }
  
  let shouldClose = false;
  let closureType = 'closed'; // 'closed' or 'maintenance'
  let title, status, message;
  
  // First check manual overrides
  if (flagOn(currentStoreConfig.maintenance)) {
    shouldClose = true;
    closureType = 'maintenance';
    title = currentStoreConfig.tajuk_maintenance || currentStoreConfig.maintenance_title || 'SISTEM UPDATE';
    status = currentStoreConfig.sub_maintenance || currentStoreConfig.maintenance_kicker || 'REHAT JAP';
    message = currentStoreConfig.mesej_maintenance || currentStoreConfig.maintenance_message || 'Tengah restock barang baru mat!';
  } else if (flagOff(currentStoreConfig.bukakedai)) {
    shouldClose = true;
    closureType = 'closed';
    title = currentStoreConfig.tajuk_tutup || currentStoreConfig.closed_title || 'KEDAI TUTUP';
    status = currentStoreConfig.sub_tutup || currentStoreConfig.closed_kicker || 'TIADA OPERASI';
    message = currentStoreConfig.mesej_tutup || currentStoreConfig.closed_message || 'Kedai kami sedang ditutup buat sementara waktu.<br>Sila datang semula pada waktu yang ditetapkan.';
  } else {
    // Check automatic business hours
    const autoCheck = shouldStoreCloseAutomatically(currentStoreConfig);
    if (autoCheck.closed) {
      shouldClose = true;
      closureType = 'hours';
      title = currentStoreConfig.tajuk_tutup || currentStoreConfig.closed_title || 'Di Luar Waktu Operasi';
      status = currentStoreConfig.sub_tutup || currentStoreConfig.closed_kicker || 'WAKTU OPERASI';
      message = currentStoreConfig.mesej_tutup || currentStoreConfig.closed_message || 'Kami sedang tutup buat masa ini. Sila kembali semasa waktu operasi kami.';
    }
  }
  
  if (isPreviewBypass()) {
    // Preview grants access to the page, not an "open" store status.
    overlay.style.display = 'none';
    document.body.style.overflow = '';
    if (typeof setMaintenanceLockdown === 'function') setMaintenanceLockdown(false);
    updateBusinessHoursDisplay(currentStoreConfig, !shouldClose, !shouldClose || closureType === 'hours');
    checkAndShowAnnouncement();
    return;
  }

  if (shouldClose) {
    console.log(`Showing ${closureType} popup`);
    const announcementModal = document.getElementById('h4sx-announcement-modal');
    if (announcementModal) closeAnnouncementModal(announcementModal);
    if (closureType !== 'maintenance' && flagOff(currentStoreConfig.store_closed_notice_visible)) {
      overlay.style.display = 'none';
      document.body.style.overflow = '';
      if (typeof setMaintenanceLockdown === 'function') setMaintenanceLockdown(false);
    } else {
      showClosure(title, status, message, closureType);
    }
    updateBusinessHoursDisplay(currentStoreConfig, false, closureType === 'hours');
  } else {
    console.log('Store is open, hiding overlay');
    overlay.style.display = 'none';
    document.body.style.overflow = '';
    if (typeof setMaintenanceLockdown === 'function') setMaintenanceLockdown(false);
    updateBusinessHoursDisplay(currentStoreConfig, true);
    // Check and show announcement after ensuring store is open
    checkAndShowAnnouncement();
  }
}

function showClosure(title, status, message, type = 'closed') {
  const overlay = document.getElementById('closure-overlay');
  const titleEl = document.getElementById('closure-title');
  const statusEl = document.getElementById('closure-status-text');
  const messageEl = document.getElementById('closure-message');
  const closureIconEl = document.getElementById('closure-icon');
  const statusDotEl = document.querySelector('.closure-status .status-dot');
  const statusWrapEl = document.querySelector('.closure-status');
  const hoursPillEl = document.getElementById('closure-hours-pill');
  const hoursTextEl = document.getElementById('closure-hours-text');
  const contactEl = document.querySelector('.closure-contact');
  if (overlay) overlay.setAttribute('data-closure-type', type);
  if (contactEl) {
    const target = normalizeWhatsAppTarget(configuredPrimaryWhatsAppTarget(storeConfig), WA_NUMBER);
    contactEl.href = 'https://wa.me/' + encodeURIComponent(target);
  }
  
  // Update icon based on type
  if (closureIconEl) {
    if (type === 'maintenance') {
      closureIconEl.innerHTML = '<i class="fas fa-tools"></i>';
    } else if (type === 'hours') {
      closureIconEl.innerHTML = '<i class="fa-solid fa-clock"></i>';
    } else {
      closureIconEl.innerHTML = '<i class="fas fa-lock"></i>';
    }
  }
  
  // Update status styling based on type
  if (statusWrapEl && statusDotEl) {
    if (type === 'maintenance') {
      statusWrapEl.style.background = '#fff7ed';
      statusWrapEl.style.borderColor = '#fed7aa';
      statusWrapEl.style.color = '#c2410c';
      statusDotEl.style.background = '#f97316';
    } else if (type === 'hours') {
      statusWrapEl.style.background = 'rgba(14,165,233,.12)';
      statusWrapEl.style.borderColor = 'rgba(14,165,233,.28)';
      statusWrapEl.style.color = '#075985';
      statusDotEl.style.background = '#0ea5e9';
    } else {
      statusWrapEl.style.background = '#fff1f2';
      statusWrapEl.style.borderColor = '#fecdd3';
      statusWrapEl.style.color = '#be123c';
      statusDotEl.style.background = '#ef4444';
    }
  }
  
  if (titleEl) titleEl.textContent = title;
  if (statusEl) statusEl.textContent = status;
  if (messageEl) window.H4SXClosureMessage.render(messageEl, message);
  if (hoursPillEl && hoursTextEl) {
    const showHours = type === 'hours';
    const hoursText = showHours ? businessHoursLabel(currentStoreConfig) : '';
    hoursTextEl.textContent = hoursText.replace(/\s*\|\s*$/, '');
    hoursPillEl.style.display = showHours ? 'inline-flex' : 'none';
  }
  
  overlay.style.display = 'flex';
  document.body.style.overflow = 'hidden';
  if (typeof setMaintenanceLockdown === 'function') setMaintenanceLockdown(type === 'maintenance');
}

function setMaintenanceLockdown(active) {
  const isLocked = Boolean(active);
  document.documentElement.classList.toggle('h4sx-maintenance-lock', isLocked);
  if (document.body) {
    document.body.style.overflow = isLocked ? 'hidden' : '';
    Array.from(document.body.children).forEach(el => {
      if (el.id === 'closure-overlay') return;
      if (isLocked) el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    });
  }
}

// SECURITY: Lightweight inspect deterrent and closure-overlay guard.
(() => {
  const notifyBlocked = message => {
    if (typeof toast === 'function') toast(message);
  };
  const isMaintLocked = () => document.documentElement.classList.contains('h4sx-maintenance-lock');

  document.addEventListener('contextmenu', event => {
    if (!isMaintLocked()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    notifyBlocked('Klik kanan dinyahaktifkan semasa maintenance.');
  }, { capture: true });

  document.addEventListener('selectstart', event => {
    if (!isMaintLocked()) return;
    event.preventDefault();
  }, { capture: true });

  document.addEventListener('dragstart', event => {
    if (!isMaintLocked()) return;
    event.preventDefault();
  }, { capture: true });

  document.addEventListener('wheel', event => {
    if (!isMaintLocked()) return;
    event.preventDefault();
  }, { passive: false, capture: true });

  document.addEventListener('touchmove', event => {
    if (!isMaintLocked()) return;
    if (event.target.closest?.('.closure-container')) return;
    event.preventDefault();
  }, { passive: false, capture: true });

  document.addEventListener('keydown', event => {
    const key = String(event.key || '').toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;
    const inspectShortcut = modifier && event.shiftKey && ['i', 'j', 'c'].includes(key);
    const macInspectShortcut = event.metaKey && event.altKey && ['i', 'j', 'c'].includes(key);
    const sourceShortcut = modifier && key === 'u';
    const saveShortcut = isMaintLocked() && modifier && key === 's';
    const scrollKeys = ['arrowup', 'arrowdown', 'pageup', 'pagedown', 'home', 'end', ' '];

    if (isMaintLocked() && scrollKeys.includes(key)) {
      event.preventDefault();
      return;
    }

    if (key !== 'f12' && !inspectShortcut && !macInspectShortcut && !sourceShortcut && !saveShortcut) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    notifyBlocked('Inspect Element dinyahaktifkan pada H4SX STORE.');
  }, { capture: true });

  const protectedOverlay = document.getElementById('closure-overlay');
  if (protectedOverlay && document.documentElement) {
    const overlayGuard = new MutationObserver(() => {
      const wasVisible = protectedOverlay.style.display === 'flex';
      if (wasVisible && !protectedOverlay.isConnected) document.body.prepend(protectedOverlay);
    });
    overlayGuard.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
setInterval(checkStore, 60000);
const DEFAULT_GAMES = [
  { name:'Blox Fruits',           img:'https://i.ibb.co/PzPfy9mw/image-2026-03-20-030340981.png', oos:false, badge:'hot' },
  { name:'Brookhaven',            img:'https://i.ibb.co/0RXVgfmt/image.png',                        oos:false, badge:'new' },
  { name:'fish it',               img:'https://i.ibb.co/WdjTTjM/image-2026-04-15-185552140.png',   oos:false, badge:'new' },
  { name:'Robux Via Log in',      img:'https://i.imgur.com/A9W8r4g.png',                            oos:false, badge:'sale' },
  { name:'Open sea for Brainrot', img:'https://i.ibb.co/HfCwXrVH/image-2026-04-15-185815278.png',  oos:false, badge:'hot' },
  { name:'be a lucky block',      img:'https://i.imgur.com/jsSQ5Zd.png',                            oos:false, badge:'ready' },
  { name:'Sailor piece',          img:'https://i.imgur.com/W2LgeV2.png',                            oos:false, badge:'ready' },
];
let gamesList = [...DEFAULT_GAMES];
let activePlatform = 'Roblox';
let platformGamesOpen = false;
function normalizeKey(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function showCustomerHub() {
  if (!customerHubEnabled) {
    showHome();
    toast('Halaman pelanggan sedang disembunyikan oleh admin.', true);
    return;
  }
  currentGame = '';
  updateGameUrl('');
  showView('customer-hub-view');
  renderCustomerLeaderboard();
  renderPurchaseHistoryShowcase();
}
function isCatalogEntityVisible(item = {}) {
  return item.active !== false && String(item.active).toLowerCase() !== 'false' && item.hidden !== true && String(item.hidden).toLowerCase() !== 'true';
}
function configuredGameByName(name) {
  const key = normalizeKey(name);
  return gamesList.find(game => normalizeKey(gameGroupName(game)) === key || normalizeKey(game.name) === key) || null;
}
function isCatalogGameVisible(name) {
  const configured = configuredGameByName(name);
  return !configured || isCatalogEntityVisible(configured);
}
function isCustomerProductVisible(item = {}) {
  return isCatalogEntityVisible(item) && isCatalogGameVisible(gameGroupName(item));
}
function platformDisplayName(value) {
  const text = String(value || '').trim().replace(/\s+/g, ' ');
  return normalizeKey(text) === 'roblox' ? 'Roblox' : text;
}
function samePlatform(left, right) {
  return normalizeKey(left) === normalizeKey(right);
}
function inferPlatform(value = {}, fallbackName = '') {
  const raw = typeof value === 'object' ? (value.platform || value.part || value.jenis || value.categoryType || '') : '';
  if (String(raw).trim()) return platformDisplayName(raw);
  const name = String((typeof value === 'object' ? (value.game || value.name) : value) || fallbackName || '').trim();
  const configuredGame = gamesList.find(game => normalizeKey(game.name) === normalizeKey(name) && String(game.platform || '').trim());
  return platformDisplayName(configuredGame?.platform || 'Roblox');
}
function gameGroupName(value = {}) {
  const custom = value.gameGroup || value.group || value.categoryGroup || value.parentGame;
  if (custom) return String(custom).trim();
  const name = String(value.game || value.name || value || '').trim();
  if (/blox\s*fruit/i.test(name)) return 'Blox Fruits';
  return name;
}
function productSubcategory(item = {}) {
  const custom = item.subcategory || item.subCategory || item.list || item.typeList || item.section;
  if (custom) return String(custom).trim();
  const name = String(item.game || item.name || '').toLowerCase();
  if (/blox\s*fruit/.test(name) && /(buah|fruit)/.test(name)) return 'Buah/Fruit';
  if (/blox\s*fruit/.test(name)) return 'Akun/Joki';
  return item.type || item.category || 'Lain-lain';
}
function isBloxFruitsGame(value = {}) {
  const name = typeof value === 'string' ? value : gameGroupName(value);
  return /blox\s*fruits?/i.test(String(name || ''));
}
function isPermanentFruitCatalogItem(item = {}) {
  return false;
}
function catalogGames(showAllPlatforms = false) {
  const map = new Map();
  const addGame = (entry, sourceItem = null) => {
    const name = gameGroupName(entry);
    if (!name) return;
    const key = normalizeKey(name);
    const platform = inferPlatform(entry, name);
    const existing = map.get(key) || {
      ...entry,
      name,
      platform,
      img: entry.img || entry.image || entry.poster || productPosterUrl(sourceItem || entry) || 'https://i.imgur.com/A9W8r4g.png',
      badge: entry.badge || entry.badgeTitle || entry.badgeText || entry.label || null,
      count: 0
    };
    existing.count += sourceItem ? 1 : 0;
    if (!existing.img && sourceItem) existing.img = productPosterUrl(sourceItem);
    if (!existing.badge && entry.badge) existing.badge = entry.badge;
    existing.platform = existing.platform || platform;
    map.set(key, existing);
  };
  gamesList.filter(isCatalogEntityVisible).forEach(g => addGame(g));
  inventory
    .filter(item => isCustomerProductVisible(item) && !isPermanentFruitCatalogItem(item))
    .forEach(item => addGame({ name: gameGroupName(item), platform: inferPlatform(item), img: productPosterUrl(item), badge: item.gameBadge || item.badge }, item));
  return [...map.values()].filter(g => showAllPlatforms || samePlatform(g.platform, activePlatform) || (!activePlatform && g.platform));
}
function renderPlatformFilters() {
  const bar = document.getElementById('platform-filter-bar');
  if (!bar) return;
  const allGames = catalogGames(true);
  const platformMap = new Map();
  allGames.forEach(game => {
    const display = platformDisplayName(game.platform);
    const key = normalizeKey(display);
    if (key && !platformMap.has(key)) platformMap.set(key, display);
  });
  const platforms = [...platformMap.values()];
  if (!platforms.length) {
    bar.innerHTML = '';
    return;
  }
  const selectedPlatform = platforms.find(platform => samePlatform(platform, activePlatform));
  activePlatform = selectedPlatform || platforms[0];
  const counts = {};
  const covers = {};
  allGames.forEach(g => {
    const platform = platforms.find(candidate => samePlatform(candidate, g.platform));
    if (!platform) return;
    counts[platform] = (counts[platform] || 0) + (g.count || 0);
    if (!covers[platform]) covers[platform] = productPosterUrl(g) || g.img || g.image || '';
  });
  const labels = {
    Roblox: { title: 'Roblox', sub: 'Game, item, akaun', icon: 'fa-cube' }
  };
  bar.innerHTML = platforms.map(p => {
    const isActive = platformGamesOpen && activePlatform === p;
    return '<button type="button" aria-pressed="' + (isActive ? 'true' : 'false') + '" class="platform-chip platform-card' + (isActive ? ' active' : '') + '" onclick="setPlatform(\'' + p.replace(/'/g,"\\'") + '\')">' +
      '<span class="platform-card-bg" style="background-image:url(\'' + escapeCssUrl(covers[p] || getProductScreenshotFallback()) + '\')"></span>' +
      '<span class="platform-card-icon"><i class="fa-solid ' + ((labels[p] && labels[p].icon) || 'fa-gamepad') + '"></i></span>' +
      '<span class="platform-card-copy"><strong>' + escapeHtml((labels[p] && labels[p].title) || p) + '</strong><small>' + escapeHtml((labels[p] && labels[p].sub) || 'Pilihan tersedia') + '</small></span>' +
      '<b>' + (counts[p] || 0) + '</b>' +
      '<span class="platform-card-action"><i class="fa-solid fa-box-open"></i> ' + (counts[p] || 0) + ' item tersedia <i class="fa-solid fa-arrow-right"></i></span>' +
    '</button>';
  }).join('');
}
function setPlatform(platform) {
  const allowed = [...new Set(catalogGames(true).map(g => g.platform).filter(Boolean))];
  activePlatform = allowed.find(item => samePlatform(item, platform)) || allowed[0] || platformDisplayName(platform) || 'Roblox';
  platformGamesOpen = true;
  renderGames();
  const shopEl = document.getElementById('shop-section');
  if (shopEl && window.scrollY > shopEl.offsetTop + 60) {
    smoothScrollWithHeader(shopEl);
  }
}
function closePlatformGames() {
  platformGamesOpen = false;
  renderGames();
}
async function loadGames() {
  try {
    const cachedGames = JSON.parse(localStorage.getItem('h4sx_games_cache') || '[]');
    if (Array.isArray(cachedGames) && cachedGames.length) {
      gamesList = cachedGames;
      renderGames();
    }
  } catch(e) {}
  const applyGames = rawData => {
    const data = Array.isArray(rawData)
      ? rawData
      : (Array.isArray(rawData && rawData.games)
        ? rawData.games
        : (Array.isArray(rawData && rawData.value) ? rawData.value : (rawData && typeof rawData === 'object' ? Object.values(rawData) : [])));
    if (!data.length) return false;
    gamesList = data.filter(g => g && typeof g.name === 'string' && g.name.trim()).map(g => {
      const customBadge = g.badgeTitle || g.badgeText || g.titleBadge || g.label || g.badge || null;
      const game = { ...g, name:g.name.trim(), img:g.img||g.image||g.poster||'https://i.imgur.com/A9W8r4g.png', oos:g.oos===true||String(g.oos).toLowerCase()==='true', badge:customBadge };
      ['img', 'video', 'videoUrl', 'mediaUrl', 'image', 'poster', 'posterImg', 'thumbnail', 'thumb'].forEach(key => {
        if (game[key]) game[key] = cleanUrl(game[key]);
      });
      return game;
    });
    try { localStorage.setItem('h4sx_games_cache', JSON.stringify(gamesList)); } catch(e) {}
    renderGames();
    return true;
  };
  if (realtimeDb) {
    try {
      const gamesRef = realtimeDb.ref(REALTIME_STORE_ROOT + '/games');
      const snapshot = await gamesRef.once('value');
      if (snapshot.exists() && applyGames(snapshot.val())) {
        if (!realtimeGamesListening) {
          realtimeGamesListening = true;
          gamesRef.on('value', next => { if (next.exists()) applyGames(next.val()); });
        }
        return;
      }
    } catch (error) {
      console.warn('Realtime games read failed; using legacy fallback.', error);
    }
  }
  for (const url of GAMES_GIST_URLS) {
    try {
      const r = await fetch(url + '?t=' + Date.now(), { cache:'no-store' }); if (!r.ok) continue;
      const rawData = await r.json();
      if (applyGames(rawData)) return;
    } catch(e) {}
  }
}
// Function to clean URL by removing backticks and whitespace
function cleanUrl(url) {
  if (!url) return url;
  return String(url).replace(/[`\s]/g, '');
}
function normalizeImgurUrl(url, forceVideo = false) {
  const clean = cleanUrl(url || '');
  if (!clean) return clean;
  if (/\.gifv(\?|#|$)/i.test(clean)) return clean.replace(/\.gifv(\?|#|$)/i, '.mp4$1');
  const directMatch = clean.match(/^https?:\/\/i\.imgur\.com\/([a-z0-9]+)(?:\.[a-z0-9]+)?([?#].*)?$/i);
  if (directMatch && forceVideo && !/\.(mp4|webm|mov)(\?|#|$)/i.test(clean)) {
    return `https://i.imgur.com/${directMatch[1]}.mp4${directMatch[2] || ''}`;
  }
  const pageMatch = clean.match(/^https?:\/\/(?:www\.)?imgur\.com\/([a-z0-9]+)([?#].*)?$/i);
  if (pageMatch) {
    return `https://i.imgur.com/${pageMatch[1]}${forceVideo ? '.mp4' : '.jpg'}${pageMatch[2] || ''}`;
  }
  return clean;
}
function imgurSizedUrl(url, size = 'l') {
  const clean = cleanUrl(url || '');
  const match = clean.match(/^(https?:\/\/i\.imgur\.com\/)([a-z0-9]+)([a-z])?(\.(?:jpg|jpeg|png|webp))([?#].*)?$/i);
  if (!match || !size) return clean;
  return match[1] + match[2] + size + match[4] + (match[5] || '');
}
function displayImageUrl(url, context = 'card') {
  const clean = cleanUrl(url || '');
  if (!clean || context === 'modal') return clean;
  if (context === 'game' || context === 'search') return imgurSizedUrl(clean, 'm');
  return imgurSizedUrl(clean, 'l');
}
function isVideoFileUrl(url) {
  return /\.(mp4|webm|mov|m4v|gifv)(\?|#|$)/i.test(cleanUrl(url || ''));
}
function isVideoMediaUrl(url, item = {}) {
  const type = String(item.mediaType || item.mediatype || item.media || item.type || '').toLowerCase();
  if (type.includes('video')) return true;
  return isVideoFileUrl(url);
}
function productStillImageUrl(item = {}) {
  const candidates = [
    item.image,
    item.poster,
    item.posterImg,
    item.thumbnail,
    item.thumb,
    item.img
  ];
  const raw = candidates.find(src => src && !isVideoFileUrl(src)) || '';
  return raw ? normalizeImgurUrl(raw, false) : '';
}
function productMediaUrl(item = {}) {
  const raw = item.video || item.videoUrl || item.mediaUrl || item.img || item.image || '';
  if (productSubcategory(item) === 'Permanent Fruit' && /blox-fruits\.fandom\.com/i.test(String(raw))) {
    return 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
  }
  return normalizeImgurUrl(raw, isVideoMediaUrl(raw, item));
}
function productPosterUrl(item = {}) {
  const poster = item.poster || item.posterImg || item.thumbnail || item.thumb;
  if (poster) return normalizeImgurUrl(poster, false);
  const raw = item.img || item.image || item.mediaUrl || '';
  if (productSubcategory(item) === 'Permanent Fruit' && /blox-fruits\.fandom\.com/i.test(String(raw))) {
    return 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
  }
  if (isVideoMediaUrl(raw, item)) {
    const clean = cleanUrl(raw || '');
    const imgur = clean.match(/^https?:\/\/i\.imgur\.com\/([a-z0-9]+)(?:\.[a-z0-9]+)?([?#].*)?$/i)
      || clean.match(/^https?:\/\/(?:www\.)?imgur\.com\/([a-z0-9]+)([?#].*)?$/i);
    if (imgur) return `https://i.imgur.com/${imgur[1]}.jpg`;
    return 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
  }
  return normalizeImgurUrl(raw, false);
}
function shouldSplitProductMedia(item = {}, context = 'card') {
  if (context !== 'modal') return false;
  const still = productStillImageUrl(item);
  const videoRaw = item.video || item.videoUrl || item.mediaUrl || item.img || '';
  return !!(still && videoRaw && isVideoMediaUrl(videoRaw, item));
}
function renderMediaHTML(item = {}, context = 'card') {
  if (shouldSplitProductMedia(item, context)) {
    const stillSrc = escapeForHtml(displayImageUrl(productStillImageUrl(item), context));
    const videoSrc = escapeForHtml(normalizeImgurUrl(item.video || item.videoUrl || item.mediaUrl || item.img, true));
    const posterSrc = escapeForHtml(displayImageUrl(productPosterUrl(item) || productStillImageUrl(item) || getProductScreenshotFallback(), context));
    const name = escapeForHtml(item.name || item.game || 'Media produk');
    return '<div class="product-media-carousel">' +
      '<button class="product-media-arrow product-media-prev" type="button" onclick="scrollProductModalMedia(-1)" aria-label="Media sebelum"><i class="fa-solid fa-chevron-left"></i></button>' +
      '<div class="product-media-track" id="product-modal-media-track">' +
      '<div class="product-media-slide split-media-image"><img src="' + stillSrc + '" alt="' + name + '" loading="eager" decoding="async" fetchpriority="high" draggable="false" onerror="this.onerror=null;this.src=\'' + escapeForHtml(getProductScreenshotFallback()) + '\'"><span>Gambar</span></div>' +
      '<div class="product-media-slide split-media-video"><video src="' + videoSrc + '" poster="' + posterSrc + '" controls autoplay loop muted playsinline preload="metadata" draggable="false"></video><span><i class="fa-solid fa-play"></i> Video</span></div>' +
      '</div>' +
      '<button class="product-media-arrow product-media-next" type="button" onclick="scrollProductModalMedia(1)" aria-label="Media seterusnya"><i class="fa-solid fa-chevron-right"></i></button>' +
      '<div class="product-media-hint"><i class="fa-solid fa-hand-pointer"></i> Serek kiri kanan</div>' +
      '</div>';
  }
  const src = productMediaUrl(item);
  const name = escapeForHtml(item.name || item.game || 'Media produk');
  if (!src) return '<div class="media-empty"><i class="fa-solid fa-image"></i></div>';
  const safeSrc = escapeForHtml(displayImageUrl(src, context));
  const poster = productPosterUrl(item);
  const posterAttr = poster ? ' poster="' + escapeForHtml(poster) + '"' : '';
  const video = isVideoMediaUrl(src, item);
  if (video) {
    if (context !== 'modal') {
      const posterSrc = escapeForHtml(displayImageUrl(poster || getProductScreenshotFallback(), context));
      return '<img class="product-media product-media-img product-media-video-poster" src="' + posterSrc + '" alt="' + name + '" draggable="false" loading="lazy" decoding="async" fetchpriority="low" onerror="this.onerror=null;this.src=\'' + escapeForHtml(getProductScreenshotFallback()) + '\'"><span class="media-type-pill"><i class="fa-solid fa-play"></i> Video</span>';
    }
    const controls = context === 'modal' ? ' controls' : '';
    const eagerAttrs = context === 'modal'
      ? ' autoplay loop muted playsinline preload="metadata"'
      : ' muted playsinline preload="none" onmouseenter="this.play().catch(function(){})" onmouseleave="this.pause()"';
    const fallback = escapeForHtml(productPosterUrl(item) || getProductScreenshotFallback());
    return '<video class="product-media product-media-video" src="' + safeSrc + '"' + posterAttr + eagerAttrs + controls + ' draggable="false" onerror="this.outerHTML=\'<img class=&quot;product-media product-media-img&quot; src=&quot;' + fallback + '&quot; alt=&quot;' + name + '&quot; draggable=&quot;false&quot;>\'"></video><span class="media-type-pill"><i class="fa-solid fa-play"></i> Video</span>';
  }
  const imgAttrs = context === 'modal'
    ? ' loading="eager" decoding="async" fetchpriority="high"'
    : ' loading="lazy" decoding="async" fetchpriority="low"';
  return '<img class="product-media product-media-img" src="' + safeSrc + '" alt="' + name + '" draggable="false"' + imgAttrs + ' onerror="this.onerror=null;this.src=\'' + escapeForHtml(getProductScreenshotFallback()) + '\'">';
}

function scrollProductModalMedia(direction = 1) {
  const track = document.getElementById('product-modal-media-track');
  if (!track) return;
  const amount = track.clientWidth || 1;
  track.scrollBy({ left: amount * direction, behavior: 'smooth' });
}

function syncInventoryGames() {
  if (!Array.isArray(inventory) || !inventory.length) return;
  const seen = new Set(gamesList.map(g => String(g.name || '').toLowerCase()));
  inventory.filter(isCustomerProductVisible).forEach(item => {
    const name = String(item.game || '').trim();
    if (!name || seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    gamesList.push({
      name,
      platform:String(item.platform || item.part || item.jenis || '').trim() || 'Roblox',
      img: productPosterUrl(item),
      poster: productPosterUrl(item),
      video: isVideoMediaUrl(productMediaUrl(item), item) ? productMediaUrl(item) : '',
      mediaType: isVideoMediaUrl(productMediaUrl(item), item) ? 'video' : 'image',
      oos: false,
      badge: 'new'
    });
  });
}

async function loadInv() {
  try {
    const cachedInventory = JSON.parse(localStorage.getItem('h4sx_inventory_cache') || '[]');
    if (Array.isArray(cachedInventory) && cachedInventory.length) {
      inventory = cachedInventory;
      syncInventoryGames();
      renderGames();
    }
  } catch(e) {}
  const applyInventory = data => {
    if (!data) return false;
    let tempConfig = null;
    let tempInventory = [];
    if (data.storeConfig) tempConfig = data.storeConfig;
    if (Array.isArray(data)) {
      if (data.length > 0 && data[0]?.storeConfig) {
        tempConfig = data[0].storeConfig;
        tempInventory = data.slice(1);
      } else tempInventory = data;
    } else if (Array.isArray(data.inventory)) tempInventory = data.inventory;
    else if (typeof data === 'object' && !data.storeConfig) tempInventory = Object.values(data);

    if (tempConfig) {
      storeConfig = {
        ...storeConfig,
        ...tempConfig,
        payment: {
          ...(storeConfig.payment || {}), ...(tempConfig.payment || {}),
          duitNow: { ...(storeConfig.payment?.duitNow || {}), ...(tempConfig.payment?.duitNow || {}) },
          tng: { ...(storeConfig.payment?.tng || {}), ...(tempConfig.payment?.tng || {}) }
        },
        checkout: { ...(storeConfig.checkout || {}), ...(tempConfig.checkout || {}) },
        warnBox: { ...(storeConfig.warnBox || {}), ...(tempConfig.warnBox || {}) }
      };
      if (storeConfig.payment?.duitNow) {
        PAY_QR.duitnow.url = cleanUrl(storeConfig.payment.duitNow.qrUrl) || PAY_QR.duitnow.url;
        PAY_QR.duitnow.name = storeConfig.payment.duitNow.accountName || PAY_QR.duitnow.name;
      }
      if (storeConfig.payment?.tng) {
        PAY_QR.tng.url = cleanUrl(storeConfig.payment.tng.qrUrl) || PAY_QR.tng.url;
        PAY_QR.tng.name = storeConfig.payment.tng.accountName || PAY_QR.tng.name;
      }
      updatePaymentUI();
      updateWarnBoxUI();
      applyPrimaryWhatsAppNumber(storeConfig);
      applyWebsiteTheme(storeConfig);
    }

    inventory = tempInventory.map(item => {
      const cleanedItem = { ...item };
      ['img', 'video', 'videoUrl', 'mediaUrl', 'image', 'poster', 'posterImg', 'thumbnail', 'thumb'].forEach(key => {
        if (cleanedItem[key]) cleanedItem[key] = cleanUrl(cleanedItem[key]);
      });
      if (cleanedItem.promoterPhone) {
        cleanedItem.promoterPhone = String(cleanedItem.promoterPhone);
        if (!cleanedItem.promoterPhone.startsWith('0') && cleanedItem.promoterPhone.length === 9) cleanedItem.promoterPhone = '0' + cleanedItem.promoterPhone;
      }
      return cleanedItem;
    }).filter(item => item && item.id !== undefined && item.id !== null && item.id !== '');

    if (!inventory.length) return false;
    try {
      localStorage.setItem('h4sx_inv_hash', JSON.stringify(inventory).length + '-' + inventory.length);
      localStorage.setItem('h4sx_inventory_cache', JSON.stringify(inventory));
    } catch(e) {}
    syncInventoryGames();
    renderGames();
    renderPriceDropAlert();
    openCatalogRouteFromUrl();
    updateProductSpotlight();
    return true;
  };

  if (realtimeDb) {
    try {
      const inventoryRef = realtimeDb.ref(REALTIME_STORE_ROOT + '/inventory');
      const snapshot = await inventoryRef.once('value');
      if (snapshot.exists() && applyInventory(snapshot.val())) {
        if (!realtimeInventoryListening) {
          realtimeInventoryListening = true;
          inventoryRef.on('value', next => { if (next.exists()) applyInventory(next.val()); });
        }
        return;
      }
    } catch (error) {
      console.warn('Realtime inventory read failed; using legacy fallback.', error);
    }
  }
  for (const url of INVENTORY_GIST_URLS) {
    try {
      const r = await fetch(url + '?t=' + Date.now(), { cache:'no-store' });
      if (!r.ok) continue;
      const data = await r.json();
      if (data) {
        if (applyInventory(data)) break;
        /* Legacy parser retained below for unusual historical Gist shapes. */
        let tempConfig = null;
        let tempInventory = [];
        
        // Handle different data structures
        if (data.storeConfig) {
          tempConfig = data.storeConfig;
        }
        
        if (Array.isArray(data)) {
          if (data.length > 0 && data[0].storeConfig) {
            tempConfig = data[0].storeConfig;
            tempInventory = data.slice(1);
          } else {
            tempInventory = data;
          }
        } else if (Array.isArray(data.inventory)) {
          tempInventory = data.inventory;
        }
        
        // Apply and clean config
        if (tempConfig) {
          storeConfig = {
            ...storeConfig,
            ...tempConfig,
            payment: {
              ...(storeConfig.payment || {}),
              ...(tempConfig.payment || {}),
              duitNow: { ...(storeConfig.payment?.duitNow || {}), ...(tempConfig.payment?.duitNow || {}) },
              tng: { ...(storeConfig.payment?.tng || {}), ...(tempConfig.payment?.tng || {}) }
            },
            checkout: { ...(storeConfig.checkout || {}), ...(tempConfig.checkout || {}) },
            warnBox: { ...(storeConfig.warnBox || {}), ...(tempConfig.warnBox || {}) }
          };
          if (storeConfig.payment?.duitNow) {
            PAY_QR.duitnow.url = cleanUrl(storeConfig.payment.duitNow.qrUrl) || PAY_QR.duitnow.url;
            PAY_QR.duitnow.name = storeConfig.payment.duitNow.accountName || PAY_QR.duitnow.name;
          }
          if (storeConfig.payment?.tng) {
            PAY_QR.tng.url = cleanUrl(storeConfig.payment.tng.qrUrl) || PAY_QR.tng.url;
            PAY_QR.tng.name = storeConfig.payment.tng.accountName || PAY_QR.tng.name;
          }
          updatePaymentUI();
          updateWarnBoxUI();
          applyPrimaryWhatsAppNumber(storeConfig);
          applyWebsiteTheme(storeConfig);
        }
        
        // Clean inventory items
        inventory = tempInventory.map(item => {
          const cleanedItem = { ...item };
          // Clean image URL
          if (cleanedItem.img) {
            cleanedItem.img = cleanUrl(cleanedItem.img);
          }
          ['video', 'videoUrl', 'mediaUrl', 'image', 'poster', 'posterImg', 'thumbnail', 'thumb'].forEach(key => {
            if (cleanedItem[key]) cleanedItem[key] = cleanUrl(cleanedItem[key]);
          });
          // Fix promoterPhone to be string with leading zero
          if (cleanedItem.promoterPhone) {
            cleanedItem.promoterPhone = String(cleanedItem.promoterPhone);
            // Ensure starts with 0 if it's a Malaysian number
            if (!cleanedItem.promoterPhone.startsWith('0') && cleanedItem.promoterPhone.length === 9) {
              cleanedItem.promoterPhone = '0' + cleanedItem.promoterPhone;
            }
          }
          return cleanedItem;
        }).filter(item => item && item.id); // Only keep items with valid ID
        
        if (inventory && inventory.length) { 
          const invHash = JSON.stringify(inventory).length + '-' + inventory.length;
          localStorage.setItem('h4sx_inv_hash', invHash);
          try { localStorage.setItem('h4sx_inventory_cache', JSON.stringify(inventory)); } catch(e) {}
          syncInventoryGames();
          renderGames();
          renderPriceDropAlert();
          openCatalogRouteFromUrl();
          break; 
        }
      }
    } catch(e) {
      console.error('Load inventory error:', e);
    }
  }
  if (!inventory.length) {
    inventory = [{"id":4,"game":"Blox Fruits","name":"ANGEL,GHOUL,CYBORG,RABBIT,HUMAN,SHARK","originalPrice":80,"price":27,"promoLabel":"PROMOSI","desc":"SEMUA RACE V4 FULL GEAR ? PILIH SATU. STATUS POLOSAN.","img":"https://i.ibb.co/BKThLPwy/image.png","sold":86,"stock":10},{"id":14,"game":"Blox Fruits","name":"Level Max Gh & Cdk. Skull Guitar","price":14,"promoLabel":"almost out of stock","desc":"GODHUMAN+CURSED DUAL KATANA+SOUL GUITAR [Level MAX]","img":"https://i.ibb.co/PzPfy9mw/image-2026-03-20-030340981.png","sold":200,"stock":3},{"id":23,"game":"Blox Fruits","name":"200 LEVEL SEA 2-3","originalPrice":5,"price":2,"promoLabel":"BARU","desc":"200 LEVEL SEA 2-3","img":"https://i.ibb.co/PzPfy9mw/image-2026-03-20-030340981.png","sold":5,"stock":20},{"id":24,"game":"Blox Fruits","name":"200 LEVEL SEA 1","originalPrice":3,"price":1.5,"promoLabel":"BARU","desc":"UNTUK SEA 1","img":"https://i.ibb.co/PzPfy9mw/image-2026-03-20-030340981.png","sold":10,"stock":20},{"id":5,"game":"Brookhaven","name":"VIP GAMEPASS","originalPrice":31,"price":26,"promoLabel":"HOT","desc":"VIP GAMEPASS","img":"https://i.ibb.co/tpHXYPbc/image.png","sold":45,"stock":50},{"id":6,"game":"Brookhaven","name":"Vehicle Customization","price":16,"desc":"Vehicle Customization","img":"https://i.ibb.co/bR5fdPVr/image.png","sold":89,"stock":50},{"id":7,"game":"Brookhaven","name":"Premium Gamepass","originalPrice":13,"price":8,"promoLabel":"MOST POPULAR","desc":"Premium Gamepass","img":"https://i.ibb.co/BK50Nf0x/image.png","sold":201,"stock":50},{"id":8,"game":"Brookhaven","name":"Speed Vehicle Unlocked","price":8,"desc":"Speed Vehicle Unlocked","img":"https://i.ibb.co/JwK8kH35/image.png","sold":156,"stock":50},{"id":9,"game":"Brookhaven","name":"Vehicle Pack","originalPrice":30,"price":24,"promoLabel":"PROMOSI","desc":"Vehicle Pack","img":"https://i.ibb.co/xKX5X0fZ/image.png","sold":34,"stock":15},{"id":10,"game":"Brookhaven","name":"Estate Unlocked","originalPrice":30,"price":24,"promoLabel":"PROMOSI","desc":"Estate Unlocked","img":"https://i.ibb.co/277MSz0R/image.png","sold":41,"stock":15},{"id":11,"game":"Brookhaven","name":"Music Unlocked","price":8,"desc":"Music Unlocked","img":"https://i.ibb.co/v4YBMzrp/image.png","sold":203,"stock":50},{"id":13,"game":"fish it","name":"Ghostfin Rod & singularity bait","price":4,"desc":"Starter account fishit","img":"https://i.ibb.co/vnvpkvh/image.png","sold":135,"stock":30},{"id":22,"game":"fish it","name":"Bunny Staff / Easter Parasol","originalPrice":25,"price":23,"promoLabel":"BARU","desc":"Skin Rod fish it","img":"https://i.imgur.com/LAfMl0V.png","sold":69,"stock":5},{"id":26,"game":"fish it","name":"Golden Clockwork","originalPrice":25,"price":23,"promoLabel":"BARU","desc":"Skin Rod fish it","img":"https://i.imgur.com/q5bKsnv.png","sold":20,"stock":8},{"id":27,"game":"fish it","name":"Limited Skin Rod","originalPrice":24,"price":13,"promoLabel":"BARU","desc":"VIA TRADE ? PILIH SALAH SATU SKIN","img":"https://i.imgur.com/feaPapV.png","sold":23,"stock":4},{"id":28,"game":"fish it","name":"Secret Tumbal","originalPrice":3,"price":0.40,"promoLabel":"BARU","desc":"Random Secret Tumbal","img":"https://i.imgur.com/oKRszAz.png","sold":192,"stock":100},{"id":17,"game":"Robux Via Log in","name":"80 ROBUX","price":4,"promoLabel":"BARU","desc":"via log in","img":"https://i.imgur.com/A9W8r4g.png","sold":20,"stock":99},{"id":18,"game":"Robux Via Log in","name":"400 ROBUX","price":18,"promoLabel":"BARU","desc":"via log in","img":"https://i.imgur.com/A9W8r4g.png","sold":39,"stock":99},{"id":19,"game":"Robux Via Log in","name":"800 ROBUX","price":33,"promoLabel":"BARU","desc":"via log in","img":"https://i.imgur.com/A9W8r4g.png","sold":19,"stock":99},{"id":20,"game":"Robux Via Log in","name":"1000 ROBUX","price":36,"promoLabel":"BARU","desc":"via log in","img":"https://i.imgur.com/A9W8r4g.png","sold":24,"stock":99},{"id":21,"game":"Robux Via Log in","name":"450 ROBUX + PREMIUM","price":18,"promoLabel":"BARU","desc":"via log in","img":"https://i.imgur.com/A9W8r4g.png","sold":35,"stock":99},{"id":29,"game":"Robux Via Log in","name":"160 ROBUX","price":7.5,"promoLabel":"BARU","desc":"via log in","img":"https://i.imgur.com/A9W8r4g.png","sold":33,"stock":99},{"id":25,"game":"Open sea for Brainrot","name":"100B/S MONEY","originalPrice":5,"price":2,"promoLabel":"BARU","desc":"OPEN SEA FOR BRAINROT BELUM MAX / REBIRT 6","img":"https://i.ibb.co/0R8CzmrK/image.png","sold":20,"stock":50}];
  }
  syncInventoryGames();
  renderGames();
  openCatalogRouteFromUrl();
}

// Update payment UI based on config
function updatePaymentUI() {
  const duitNowQR = document.querySelector('#panel-duitnow .qr-frame img');
  const tngQR = document.querySelector('#panel-tng .qr-frame img');
  const duitNowName = document.querySelector('#panel-duitnow .qr-name');
  const tngName = document.querySelector('#panel-tng .qr-name');
  
  if (duitNowQR) duitNowQR.src = PAY_QR.duitnow.url;
  if (tngQR) tngQR.src = PAY_QR.tng.url;
  if (duitNowName) duitNowName.textContent = PAY_QR.duitnow.name;
  if (tngName) tngName.textContent = PAY_QR.tng.name;
  
  const qrModalImg = document.getElementById('qr-modal-img');
  const qrModalName = document.getElementById('qr-modal-name');
  if (qrModalImg) qrModalImg.src = PAY_QR.duitnow.url;
  if (qrModalName) qrModalName.textContent = PAY_QR.duitnow.name;
  
  const duitNowBtn = document.getElementById('pay-btn-duitnow');
  const tngBtn = document.getElementById('pay-btn-tng');
  const duitNowPanel = document.getElementById('panel-duitnow');
  const tngPanel = document.getElementById('panel-tng');
  
  if (duitNowBtn) duitNowBtn.style.display = storeConfig.payment.duitNow.enabled ? '' : 'none';
  if (tngBtn) tngBtn.style.display = storeConfig.payment.tng.enabled ? '' : 'none';
  if (duitNowPanel) duitNowPanel.style.display = storeConfig.payment.duitNow.enabled ? '' : 'none';
  if (tngPanel) tngPanel.style.display = storeConfig.payment.tng.enabled ? '' : 'none';
  
  if (!storeConfig.payment.duitNow.enabled && !storeConfig.payment.tng.enabled) {
    // Both disabled
  } else if (!storeConfig.payment.duitNow.enabled && activePayMethod === 'duitnow') {
    activePayMethod = 'tng';
    selectPay('tng');
  } else if (!storeConfig.payment.tng.enabled && activePayMethod === 'tng') {
    activePayMethod = 'duitnow';
    selectPay('duitnow');
  }
}

// Update warn box UI
function updateWarnBoxUI() {
  const warnBox = document.querySelector('.warn-box');
  if (!warnBox) return;
  
  const warnBoxName = document.getElementById('warn-box-name');
  if (storeConfig.warnBox.showName && storeConfig.warnBox.accountName && warnBoxName) {
    warnBoxName.textContent = '"' + storeConfig.warnBox.accountName + '"';
  }
}

function getDailySeed() { const d = new Date(); return Number('' + d.getFullYear() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0')); }
function seededRand(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return function() { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; }
function shuffleBySeed(arr, seed) { const out = [...arr]; const rnd = seededRand(seed); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyBOkyPe2f1tHu9OQiwHHpgfJTYM-KM7cuU",
  authDomain: "h4sx-6712c.firebaseapp.com",
  projectId: "h4sx-6712c",
  databaseURL: "https://h4sx-6712c-default-rtdb.asia-southeast1.firebasedatabase.app",
  storageBucket: "h4sx-6712c.firebasestorage.app",
  messagingSenderId: "416803081247",
  appId: "1:416803081247:web:e201174233b953e539992a",
  measurementId: "G-J9QWB39V87"
};

// Inisialisasi Firebase (jika config ada)
let db = null;
let orderAuth = null;
let promoDb = null;
let promoAuth = null;
let promoPhoneConfirmation = null;
let promoRecaptchaVerifier = null;
let promoTurnstileWidgetId = null;
let promoTurnstileResolver = null;
let promoTurnstileRejecter = null;
let promoTurnstileTimeout = null;
let pendingOrderImageFile = null;
let editingOrderCode = null;
let editingOriginalPhone = '';
let editingOriginalUsername = '';
const STORE_VISITOR_KEY = 'h4sx_store_visitor_id';
const STORE_VISITOR_FIRST_SEEN_KEY = 'h4sx_store_visitor_first_seen';
const CUSTOM_VOTE_CONFIG_COLLECTION = 'store_settings';
const CUSTOM_VOTE_CONFIG_ID = 'custom_vote';
const CUSTOM_VOTE_ENTRIES_COLLECTION = 'custom_vote_entries';
const CUSTOM_VOTE_DEVICE_KEY = 'h4sx_custom_vote_device';
const CUSTOM_VOTE_CHOICE_PREFIX = 'h4sx_custom_vote_choice_';
const REVIEW_SHOWCASE_CONFIG_COLLECTION = 'config';
const REVIEW_SHOWCASE_CONFIG_ID = 'review_showcase';
const REVIEW_SHOWCASE_POSITION_KEY = 'h4sx_review_popup_position';
const REVIEW_SHOWCASE_SIZE_KEY = 'h4sx_review_popup_compact';
const PROMO_REDEMPTIONS_COLLECTION = 'promo_redemptions';
const PROMO_USAGE_COLLECTION = 'promo_usage';
const PROMO_DEVICE_KEY = 'h4sx_promo_device_id';
const PROMO_REDEMPTION_PREFIX = 'h4sx_promo_redeemed_';
const PROMO_DRAFT_PREFIX = 'h4sx_promo_draft_';
const PROMO_OTP_VERIFIED_PREFIX = 'h4sx_promo_otp_verified_';
const TURNSTILE_SITE_KEY = '0x4AAAAAAECCSulruVRqWTEI';
let customVoteConfig = null;
let customVoteEntries = [];
let customVoteConfigUnsubscribe = null;
let customVoteEntriesUnsubscribe = null;
let customVoteEndTimer = null;
let customVoteDirectLinkHandled = false;
let reviewShowcaseConfig = { active:true, intervalSeconds:6, position:'top-left' };
let reviewShowcaseConfigUnsubscribe = null;
let reviewShowcaseTimer = null;
let reviewShowcaseIndex = 0;
let reviewShowcasePinOrder = '';
let reviewShowcaseDismissed = false;
let reviewShowcasePaused = false;
let reviewShowcaseCompact = false;
let reviewShowcaseTextExpanded = false;
try {
  reviewShowcaseCompact = localStorage.getItem(REVIEW_SHOWCASE_SIZE_KEY) === '1';
} catch (error) {}
if (firebaseConfig.apiKey) {
  try {
    firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    realtimeDb = firebase.database();
    orderAuth = firebase.auth();
    try { orderAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {}); } catch (e) {}
    const promoApp = firebase.apps.find(app => app.name === 'h4sx-promo-phone') || firebase.initializeApp(firebaseConfig, 'h4sx-promo-phone');
    promoDb = promoApp.firestore();
    promoAuth = promoApp.auth();
    console.log("Firebase initialized successfully!");
  } catch (e) {
    console.error("Firebase init error:", e);
  }
}
if (promoAuth) {
  promoAuth.onAuthStateChanged(() => {
    if (!inventory.length) return;
    if (currentGame) renderProductGrid();
    renderCart();
    const modalItem = inventory.find(item => String(item.id) === String(modalItemId));
    if (modalItem) syncProductModalPromo(modalItem);
  });
}

function voteEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#039;' }[char]));
}

function createCustomVoteId() {
  const suffix = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? Array.from(crypto.getRandomValues(new Uint32Array(2))).map(value => value.toString(36)).join('')
    : Math.random().toString(36).slice(2);
  return 'vote_' + Date.now().toString(36) + '_' + suffix.slice(0, 10);
}

function getCustomVoteDeviceId() {
  let id = localStorage.getItem(CUSTOM_VOTE_DEVICE_KEY);
  if (!id) {
    id = 'device_' + createCustomVoteId().replace('vote_', '');
    localStorage.setItem(CUSTOM_VOTE_DEVICE_KEY, id);
  }
  return id;
}

function normaliseCustomVoteConfig(data = {}) {
  const rawOptions = Array.isArray(data.options) ? data.options : [];
  const options = [...new Set(rawOptions.map(item => String(item || '').trim()).filter(Boolean))].slice(0, 6);
  return {
    active: data.active === true,
    pollId: String(data.pollId || 'vote_default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60) || 'vote_default',
    title: String(data.title || 'Vote H4SX').trim().slice(0, 80) || 'Vote H4SX',
    description: String(data.description || 'Pilih cadangan anda.').trim().slice(0, 180),
    options: options.length >= 2 ? options : ['Pilihan A', 'Pilihan B'],
    endAt: Number.isFinite(Date.parse(data.endAt || '')) ? new Date(data.endAt).toISOString() : null
  };
}

function customVoteEndTime(config = customVoteConfig) {
  const value = Date.parse(config?.endAt || '');
  return Number.isFinite(value) ? value : null;
}

function isCustomVoteOpen(config = customVoteConfig) {
  const endTime = customVoteEndTime(config);
  return !!config?.active && (!endTime || Date.now() < endTime);
}

function formatCustomVoteEnd(endAt) {
  try { return new Intl.DateTimeFormat('ms-MY', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(endAt)); }
  catch (error) { return endAt; }
}

function toCustomVoteDateTimeLocalValue(endAt) {
  const date = new Date(endAt || '');
  if (Number.isNaN(date.getTime())) return '';
  const pad = value => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function customVoteChoiceKey(pollId) {
  return CUSTOM_VOTE_CHOICE_PREFIX + pollId;
}

function setCustomVoteAdminStatus(text, type = '') {
  const status = document.getElementById('vote-admin-status');
  if (!status) return;
  status.textContent = text;
  status.className = 'vote-admin-status' + (type ? ' ' + type : '');
}

function syncCustomVoteAdmin(config = customVoteConfig) {
  const isAdmin = isH4sxAdminUser(orderAuth?.currentUser);
  const active = document.getElementById('vote-admin-active');
  const title = document.getElementById('vote-admin-title-input');
  const description = document.getElementById('vote-admin-description');
  const options = document.getElementById('vote-admin-options');
  const endAt = document.getElementById('vote-admin-end-at');
  if (active && config) active.checked = config.active;
  if (title && config) title.value = config.title;
  if (description && config) description.value = config.description;
  if (options && config) options.value = config.options.join('\n');
  if (endAt && config) endAt.value = toCustomVoteDateTimeLocalValue(config.endAt);
  if (!isAdmin) setCustomVoteAdminStatus('Log masuk sebagai admin untuk urus undian.');
  else if (config) {
    const ended = config.active && !isCustomVoteOpen(config);
    setCustomVoteAdminStatus(ended ? 'Vote sudah tamat. Pelanggan hanya boleh lihat keputusan.' : (config.active ? 'Vote sedang dipaparkan kepada pelanggan.' : 'Vote disimpan tetapi sedang dimatikan.'), config.active && !ended ? 'success' : '');
  }
}

function customVoteDirectLink(config = customVoteConfig) {
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set('vote', config?.pollId || 'active');
  url.hash = 'custom-vote-section';
  return url.toString();
}

async function copyCustomVoteLink() {
  if (!isH4sxAdminUser(orderAuth?.currentUser)) return toast('Sila log masuk sebagai admin dahulu.', true);
  if (!customVoteConfig?.active) return toast('Hidupkan dan simpan vote dahulu sebelum copy link.', true);
  const link = customVoteDirectLink();
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(link);
    else {
      const input = document.createElement('textarea');
      input.value = link;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    setCustomVoteAdminStatus('Link vote sudah disalin. Bila dibuka, terus pergi ke undian ini.', 'success');
    toast('Link undian sudah copy.');
  } catch (error) {
    console.error('Custom vote link copy error:', error);
    setCustomVoteAdminStatus('Tak dapat copy link. Cuba semula.', 'error');
  }
}

function focusCustomVoteFromLink(section, config = customVoteConfig) {
  if (customVoteDirectLinkHandled || !section || !config?.active) return;
  const requestedVote = new URLSearchParams(window.location.search).get('vote');
  if (!requestedVote || (requestedVote !== 'active' && requestedVote !== config.pollId)) return;
  customVoteDirectLinkHandled = true;
  requestAnimationFrame(() => {
    section.scrollIntoView({ behavior: 'smooth', block: 'center' });
    section.classList.add('is-direct-link');
    setTimeout(() => section.classList.remove('is-direct-link'), 1900);
  });
}

function renderCustomVote() {
  const section = document.getElementById('custom-vote-section');
  const title = document.getElementById('custom-vote-title');
  const description = document.getElementById('custom-vote-description');
  const optionsBox = document.getElementById('custom-vote-options');
  const totalEl = document.getElementById('custom-vote-total');
  const note = document.getElementById('custom-vote-note-text');
  const status = document.getElementById('custom-vote-status');
  if (!section || !title || !description || !optionsBox || !totalEl) return;
  const config = customVoteConfig;
  if (!config?.active) {
    section.classList.add('is-hidden');
    return;
  }
  section.classList.remove('is-hidden');
  focusCustomVoteFromLink(section, config);
  title.textContent = config.title;
  description.textContent = config.description;
  const endTime = customVoteEndTime(config);
  const voteOpen = isCustomVoteOpen(config);
  if (status) status.textContent = voteOpen ? 'UNDIAN H4SX' : 'VOTE TELAH TAMAT';
  section.classList.toggle('is-ended', !voteOpen);
  const counts = Array.from({ length: config.options.length }, () => 0);
  customVoteEntries.forEach(entry => {
    const index = Number(entry.optionIndex);
    if (Number.isInteger(index) && index >= 0 && index < counts.length) counts[index] += 1;
  });
  const total = counts.reduce((sum, count) => sum + count, 0);
  const leadingCount = total ? Math.max(...counts) : 0;
  const storedChoice = localStorage.getItem(customVoteChoiceKey(config.pollId));
  const choice = storedChoice === null ? null : Number(storedChoice);
  totalEl.textContent = String(total);
  optionsBox.innerHTML = config.options.map((option, index) => {
    const count = counts[index];
    const percent = total ? Math.round((count / total) * 100) : 0;
    const voted = choice === index;
    const leading = leadingCount > 0 && count === leadingCount;
    const disabled = !voteOpen || Number.isInteger(choice) ? ' disabled' : '';
    return '<button type="button" class="custom-vote-option' + (voted ? ' is-voted' : '') + (leading ? ' is-leading' : '') + '" onclick="submitCustomVote(' + index + ')"' + disabled + '>' +
      '<span class="custom-vote-option-fill" style="--vote-percent:' + percent + '%"></span>' +
      '<span class="custom-vote-option-label">' + (leading ? '<span class="vote-leader-crown" title="Undian paling tinggi"><i class="fa-solid fa-crown"></i></span>' : '') + voteEscape(option) + '</span>' +
      '<span class="custom-vote-option-count">' + count + '<small>' + percent + '%</small></span></button>';
  }).join('');
  if (note) {
    if (endTime && !voteOpen) note.textContent = 'Vote telah tamat. Keputusan terakhir masih dipaparkan.';
    else if (endTime) note.textContent = 'Undian tamat pada ' + formatCustomVoteEnd(config.endAt) + '. Satu undi untuk satu peranti.';
    else note.textContent = 'Satu undi untuk satu peranti. Keputusan dikemas kini secara langsung.';
  }
  if (customVoteEndTimer) { clearTimeout(customVoteEndTimer); customVoteEndTimer = null; }
  if (voteOpen && endTime) {
    const delay = Math.max(1000, endTime - Date.now() + 250);
    customVoteEndTimer = setTimeout(renderCustomVote, Math.min(delay, 2147483647));
  }
}

function listenCustomVoteEntries() {
  if (customVoteEntriesUnsubscribe) { customVoteEntriesUnsubscribe(); customVoteEntriesUnsubscribe = null; }
  customVoteEntries = [];
  if (!db || !customVoteConfig?.active) { renderCustomVote(); return; }
  customVoteEntriesUnsubscribe = db.collection(CUSTOM_VOTE_ENTRIES_COLLECTION)
    .where('pollId', '==', customVoteConfig.pollId)
    .onSnapshot(snapshot => {
      customVoteEntries = snapshot.docs.map(doc => doc.data());
      renderCustomVote();
    }, error => {
      console.warn('Custom vote entries tidak dapat dimuatkan.', error);
      renderCustomVote();
    });
}

function loadCustomVote() {
  if (!db) return;
  if (customVoteConfigUnsubscribe) customVoteConfigUnsubscribe();
  customVoteConfigUnsubscribe = db.collection(CUSTOM_VOTE_CONFIG_COLLECTION).doc(CUSTOM_VOTE_CONFIG_ID)
    .onSnapshot(snapshot => {
      customVoteConfig = normaliseCustomVoteConfig(snapshot.exists ? snapshot.data() : {});
      syncCustomVoteAdmin(customVoteConfig);
      listenCustomVoteEntries();
    }, error => {
      console.warn('Custom vote config tidak dapat dimuatkan.', error);
      customVoteConfig = null;
      document.getElementById('custom-vote-section')?.classList.add('is-hidden');
      if (isH4sxAdminUser(orderAuth?.currentUser)) setCustomVoteAdminStatus('Tak dapat baca vote. Semak Firestore Rules.', 'error');
    });
}

async function submitCustomVote(optionIndex) {
  const config = customVoteConfig;
  if (!config?.active || !db) return toast('Undian belum sedia. Cuba semula sebentar lagi.', true);
  if (!isCustomVoteOpen(config)) return toast('Masa undian sudah tamat. Keputusan masih boleh dilihat.', true);
  if (!Number.isInteger(optionIndex) || !config.options[optionIndex]) return;
  const choiceKey = customVoteChoiceKey(config.pollId);
  if (localStorage.getItem(choiceKey) !== null) return toast('Anda sudah mengundi untuk vote ini.', true);
  const deviceId = getCustomVoteDeviceId();
  const voteRef = db.collection(CUSTOM_VOTE_ENTRIES_COLLECTION).doc(config.pollId + '_' + deviceId);
  try {
    const existing = await voteRef.get();
    if (existing.exists) {
      localStorage.setItem(choiceKey, String(existing.data().optionIndex));
      renderCustomVote();
      return toast('Undi untuk peranti ini sudah direkodkan.');
    }
    await voteRef.set({ pollId: config.pollId, optionIndex, deviceId, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    localStorage.setItem(choiceKey, String(optionIndex));
    renderCustomVote();
    toast('Undi anda berjaya direkodkan. Terima kasih!');
  } catch (error) {
    console.error('Custom vote submit error:', error);
    toast('Tak dapat hantar undi. Semak sambungan atau cuba lagi.', true);
  }
}

async function saveCustomVote(event, startNew = false) {
  if (event) event.preventDefault();
  if (!db || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Sila log masuk sebagai admin dahulu.', true);
  const active = !!document.getElementById('vote-admin-active')?.checked;
  const title = String(document.getElementById('vote-admin-title-input')?.value || '').trim();
  const description = String(document.getElementById('vote-admin-description')?.value || '').trim();
  const options = [...new Set(String(document.getElementById('vote-admin-options')?.value || '').split(/\r?\n/).map(item => item.trim()).filter(Boolean))];
  const endAtInput = String(document.getElementById('vote-admin-end-at')?.value || '').trim();
  if (!title) return setCustomVoteAdminStatus('Sila isi tajuk undian.', 'error');
  if (options.length < 2 || options.length > 6) return setCustomVoteAdminStatus('Letak 2 hingga 6 pilihan jawapan.', 'error');
  if (options.some(item => item.length > 60)) return setCustomVoteAdminStatus('Setiap pilihan mesti 60 aksara atau kurang.', 'error');
  const endAtTime = endAtInput ? new Date(endAtInput).getTime() : null;
  if (endAtInput && !Number.isFinite(endAtTime)) return setCustomVoteAdminStatus('Masa tamat tidak sah.', 'error');
  const current = customVoteConfig || normaliseCustomVoteConfig();
  const pollId = startNew ? createCustomVoteId() : current.pollId;
  try {
    setCustomVoteAdminStatus(startNew ? 'Membuka pusingan vote baru...' : 'Menyimpan tetapan...');
    await db.collection(CUSTOM_VOTE_CONFIG_COLLECTION).doc(CUSTOM_VOTE_CONFIG_ID).set({
      active,
      pollId,
      title: title.slice(0, 80),
      description: description.slice(0, 180),
      options: options.slice(0, 6),
      endAt: endAtTime ? new Date(endAtTime).toISOString() : null,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: orderAuth.currentUser.email || 'admin'
    }, { merge: true });
    setCustomVoteAdminStatus(startNew ? 'Vote baru sudah dibuka. Kiraan bermula dari 0.' : 'Tetapan vote berjaya disimpan.', 'success');
    toast(startNew ? 'Pusingan vote baru dimulakan.' : 'Custom vote berjaya disimpan.');
  } catch (error) {
    console.error('Custom vote save error:', error);
    setCustomVoteAdminStatus('Tak dapat simpan. Semak Firestore Rules untuk admin.', 'error');
  }
}

function startNewCustomVote() {
  if (!isH4sxAdminUser(orderAuth?.currentUser)) return toast('Sila log masuk sebagai admin dahulu.', true);
  if (!confirm('Mula pusingan vote baru? Undi lama akan kekal dalam rekod tetapi tidak dikira lagi.')) return;
  saveCustomVote(null, true);
}

window.copyCustomVoteLink = copyCustomVoteLink;

function normaliseReviewShowcaseConfig(data = {}) {
  const interval = Number.parseInt(data.intervalSeconds, 10);
  const positions = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  return {
    active: data.active === true,
    intervalSeconds: Math.min(30, Math.max(3, Number.isFinite(interval) ? interval : 6)),
    position: positions.includes(data.position) ? data.position : 'top-left'
  };
}

function setReviewShowcaseAdminStatus(text, type = '') {
  const status = document.getElementById('review-showcase-admin-status');
  if (!status) return;
  status.textContent = text;
  status.className = 'vote-admin-status' + (type ? ' ' + type : '');
}

function syncReviewShowcaseAdmin() {
  const active = document.getElementById('review-showcase-admin-active');
  const interval = document.getElementById('review-showcase-admin-interval');
  const position = document.getElementById('review-showcase-admin-position');
  if (active) active.checked = reviewShowcaseConfig.active;
  if (interval) interval.value = String(reviewShowcaseConfig.intervalSeconds);
  if (position) position.value = reviewShowcaseConfig.position;
  if (!isH4sxAdminUser(orderAuth?.currentUser)) setReviewShowcaseAdminStatus('Log masuk sebagai admin untuk urus paparan ulasan.');
  else setReviewShowcaseAdminStatus(
    reviewShowcaseConfig.active
      ? `Paparan aktif dan bertukar setiap ${reviewShowcaseConfig.intervalSeconds} saat.`
      : 'Paparan ulasan sedang dimatikan.',
    reviewShowcaseConfig.active ? 'success' : ''
  );
  syncAdminReviewShowcaseToggle();
}

function syncReviewNavVisibility() {
  const hidden = reviewShowcaseConfig.active === false && !isH4sxAdminUser(orderAuth?.currentUser);
  ['nav-reviews-link', 'tab-reviews-btn', 'menu-reviews-link'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.hidden = hidden;
  });
  const bar = document.getElementById('rv-admin-bar');
  if (bar) bar.hidden = !isH4sxAdminUser(orderAuth?.currentUser);
  const barBtn = document.getElementById('rv-admin-bar-btn');
  if (barBtn) {
    const visibleNow = reviewShowcaseConfig.active !== false;
    barBtn.innerHTML = visibleNow
      ? '<i class="fa-solid fa-eye-slash" aria-hidden="true"></i> Sembunyikan ulasan'
      : '<i class="fa-solid fa-eye" aria-hidden="true"></i> Tunjuk semula ulasan';
  }
}

function syncAdminReviewShowcaseToggle() {
  const button = document.getElementById('admin-review-popup-toggle');
  const status = document.getElementById('admin-review-popup-status');
  const icon = document.getElementById('admin-review-popup-icon');
  const active = reviewShowcaseConfig.active === true;
  button?.classList.toggle('is-active', active);
  button?.setAttribute('aria-pressed', active ? 'true' : 'false');
  if (status) status.textContent = active ? 'Paparan ulasan di tab Ulasan sedang ON — tekan untuk tutup.' : 'Paparan ulasan di tab Ulasan sedang OFF — tekan untuk hidupkan.';
  if (icon) icon.className = 'fa-solid ' + (active ? 'fa-toggle-on' : 'fa-toggle-off');
  syncReviewNavVisibility();
}

async function setReviewsVisibility(nextActive, button) {
  if (!db || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Sila log masuk sebagai admin dahulu.', true);
  const active = nextActive === true;
  if (button) button.disabled = true;
  try {
    await db.collection(REVIEW_SHOWCASE_CONFIG_COLLECTION).doc(REVIEW_SHOWCASE_CONFIG_ID).set({
      active,
      intervalSeconds:reviewShowcaseConfig.intervalSeconds,
      position:reviewShowcaseConfig.position,
      updatedAt:firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy:orderAuth.currentUser.email || 'admin'
    }, { merge:true });
    reviewShowcaseConfig.active = active;
    syncReviewShowcaseAdmin();
    renderReviews(latestReviewStatsData);
    toast(active ? 'Ulasan dipaparkan semula.' : 'Ulasan disembunyikan buat sementara.');
  } catch (error) {
    console.error('Review visibility toggle error:', error);
    toast('Tak dapat ubah paparan ulasan. Semak Firestore Rules.', true);
  } finally {
    if (button) button.disabled = false;
  }
}

function toggleReviewsVisibilityFromTab(button) {
  return setReviewsVisibility(!(reviewShowcaseConfig.active === true), button);
}
window.toggleReviewsVisibilityFromTab = toggleReviewsVisibilityFromTab;

async function toggleReviewShowcaseFromProfile(button) {
  if (!db || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Sila log masuk sebagai admin dahulu.', true);
  return setReviewsVisibility(!reviewShowcaseConfig.active, button);
}

function loadReviewShowcaseConfig(force = false) {
  if (!db) return;
  if (reviewShowcaseConfigUnsubscribe && !force) {
    syncReviewShowcaseAdmin();
    return;
  }
  if (reviewShowcaseConfigUnsubscribe) reviewShowcaseConfigUnsubscribe();
  reviewShowcaseConfigUnsubscribe = db.collection(REVIEW_SHOWCASE_CONFIG_COLLECTION).doc(REVIEW_SHOWCASE_CONFIG_ID)
    .onSnapshot(snapshot => {
      reviewShowcaseConfig = snapshot.exists
        ? normaliseReviewShowcaseConfig(snapshot.data())
        : { active:true, intervalSeconds:6, position:'top-left' };
      reviewShowcaseIndex = 0;
      syncReviewShowcaseAdmin();
      applyReviewPopupDefaultPosition();
      renderReviews(latestReviewStatsData);
    }, error => {
      console.warn('Review showcase config tidak dapat dimuatkan.', error);
      setReviewShowcaseAdminStatus('Tak dapat baca tetapan. Semak Firestore Rules.', 'error');
    });
}

async function saveReviewShowcaseSettings(event) {
  event?.preventDefault();
  if (!db || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Sila log masuk sebagai admin dahulu.', true);
  const active = document.getElementById('review-showcase-admin-active')?.checked === true;
  const intervalSeconds = Math.min(30, Math.max(3, Number.parseInt(document.getElementById('review-showcase-admin-interval')?.value, 10) || 6));
  const positionInput = document.getElementById('review-showcase-admin-position')?.value || 'top-left';
  const position = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(positionInput) ? positionInput : 'top-left';
  try {
    setReviewShowcaseAdminStatus('Menyimpan tetapan...');
    await db.collection(REVIEW_SHOWCASE_CONFIG_COLLECTION).doc(REVIEW_SHOWCASE_CONFIG_ID).set({
      active,
      intervalSeconds,
      position,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: orderAuth.currentUser.email || 'admin'
    }, { merge:true });
    setReviewShowcaseAdminStatus(active ? `Paparan aktif setiap ${intervalSeconds} saat.` : 'Paparan ulasan dimatikan.', active ? 'success' : '');
    toast('Tetapan paparan ulasan berjaya disimpan.');
  } catch (error) {
    console.error('Review showcase save error:', error);
    setReviewShowcaseAdminStatus('Tak dapat simpan. Semak Firestore Rules config.', 'error');
  }
}

window.loadReviewShowcaseConfig = loadReviewShowcaseConfig;
window.saveReviewShowcaseSettings = saveReviewShowcaseSettings;

if (db) { loadCustomVote(); loadReviewShowcaseConfig(); }

// --- LIGHTWEIGHT PURCHASE POPUP ---
const PURCHASE_POPUP_PATH = REALTIME_STORE_ROOT + '/config/purchasePopup';
const PURCHASE_POPUP_LIMIT = 100;
const PURCHASE_POPUP_VISIBLE_LIMIT = 5;
let purchasePopupState = { active:false, position:'bottom-right', intervalSeconds:15, entries:[], updatedAt:0 };
let purchasePopupListening = false;
let purchasePopupDismissed = false;
let purchasePopupSignature = '';
let purchasePopupIndex = 0;
let purchasePopupTimer = 0;
let purchasePopupExpanded = false;
let purchaseHistoryShowAll = false;
let purchasePopupActiveSaving = false;

function purchasePopupCatalogOptions() {
  const result = [];
  const seen = new Set();
  const add = (name, item, variant = null) => {
    const cleanName = String(name || '').trim();
    const key = cleanName.toLowerCase();
    if (!cleanName || seen.has(key)) return;
    seen.add(key);
    result.push({ name:cleanName, id:String(item?.id || ''), image:cleanUrl(productPosterUrl(variant || item) || productPosterUrl(item) || ''), game:String(item?.game || '') });
  };
  (Array.isArray(inventory) ? inventory : []).forEach(item => {
    add(item?.name, item);
    const variants = Array.isArray(item?.variants) ? item.variants : (Array.isArray(item?.types) ? item.types : []);
    variants.forEach(variant => {
      const label = String(variant?.name || variant?.label || variant?.title || '').trim();
      if (label) add(String(item?.name || '').trim() + ' - ' + label, item, variant);
    });
  });
  return result.sort((a, b) => a.name.localeCompare(b.name, 'ms'));
}

function fillPurchasePopupProducts() {
  const datalist = document.getElementById('purchase-popup-products');
  if (!datalist || !isH4sxAdminUser(orderAuth?.currentUser)) return;
  datalist.innerHTML = purchasePopupCatalogOptions().map(item => '<option value="' + escapeHtml(item.name) + '" label="' + escapeHtml(item.game || 'Katalog H4SX') + '"></option>').join('');
}

function normalisePurchasePopupEntry(data = {}, id = '') {
  return {
    id:String(id || data.id || ''),
    customerName:String(data.customerName || '').trim().slice(0, 40),
    productName:String(data.productName || '').trim().slice(0, 120),
    productId:String(data.productId || ''),
    productImage:cleanUrl(data.productImage || ''),
    customImage:data.customImage === true,
    createdAt:Number(data.createdAt || data.updatedAt || 0),
    boughtAt:Number(data.boughtAt || data.createdAt || data.updatedAt || 0)
  };
}

function maskPurchaseCustomerName(value) {
  return String(value || '').trim().split(/(\s+)/).map(part => {
    if (/^\s+$/.test(part)) return part;
    const chars = Array.from(part);
    if (!chars.length) return '';
    if (chars.length === 1) return '*';
    if (chars.length === 2) return chars[0] + '*';
    return chars[0] + '*'.repeat(Math.min(chars.length - 2, 8)) + chars[chars.length - 1];
  }).join('');
}

function purchasePopupRelativeTime(timestamp) {
  const time = Number(timestamp || 0);
  if (!time) return 'Baru sahaja';
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return 'Baru sahaja';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + ' minit yang lalu';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' jam yang lalu';
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Semalam';
  if (days < 7) return days + ' hari yang lalu';
  return new Date(time).toLocaleDateString('ms-MY', { day:'numeric', month:'short', year:'numeric' });
}

function purchasePopupShortTime(timestamp) {
  const time = Number(timestamp || 0);
  if (!time) return 'Baru sahaja';
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return 'Baru sahaja';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + ' minit';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' jam';
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Semalam';
  if (days < 7) return days + ' hari';
  return new Date(time).toLocaleDateString('ms-MY', { day:'numeric', month:'short', year:'numeric' });
}

function purchasePopupDatetimeValue(timestamp = Date.now()) {
  const date = new Date(timestamp);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function purchaseHistoryDate(timestamp) {
  const time = Number(timestamp || 0);
  if (!time) return 'Masa tidak direkodkan';
  return new Date(time).toLocaleString('ms-MY', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}

function renderPurchaseHistoryShowcase() {
  const grid = document.getElementById('purchase-history-grid');
  const total = document.getElementById('purchase-history-total');
  const button = document.getElementById('purchase-history-show-all');
  if (!grid) return;
  const entries = [...(purchasePopupState.entries || [])].sort((a, b) => {
    const latestA = Number(a.createdAt || a.boughtAt || 0);
    const latestB = Number(b.createdAt || b.boughtAt || 0);
    if (latestB !== latestA) return latestB - latestA;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
  if (total) total.textContent = String(entries.length);
  if (button) {
    button.hidden = entries.length <= 8;
    button.innerHTML = purchaseHistoryShowAll
      ? '<i class="fa-solid fa-compress"></i> Ringkaskan Paparan'
      : '<i class="fa-solid fa-table-cells"></i> Tunjuk Semua Pembelian (' + entries.length + ')';
  }
  if (!entries.length) {
    grid.innerHTML = '<div class="purchase-history-empty"><i class="fa-solid fa-bag-shopping"></i><strong>Belum ada pembelian dipaparkan</strong><span>Rekod yang admin tambah akan muncul di sini.</span></div>';
    return;
  }
  const shown = purchaseHistoryShowAll ? entries : entries.slice(0, 8);
  grid.classList.toggle('show-all', purchaseHistoryShowAll);
  grid.innerHTML = shown.map((entry, index) => {
    const image = cleanUrl(entry.productImage || '');
    const media = image
      ? '<img src="' + escapeHtml(image) + '" alt="" loading="lazy" decoding="async">'
      : '<span><i class="fa-solid fa-bag-shopping"></i></span>';
    return '<article class="purchase-history-card">' + media + '<div><small><i class="fa-solid fa-circle-check"></i> PEMBELIAN #' + (entries.length - index) + '</small><strong>' + escapeHtml(maskPurchaseCustomerName(entry.customerName)) + '</strong><p>' + escapeHtml(entry.productName) + '</p><time title="' + escapeHtml(purchaseHistoryDate(entry.boughtAt)) + '">' + escapeHtml(purchasePopupRelativeTime(entry.boughtAt)) + '</time></div></article>';
  }).join('');
}

function toggleAllPurchaseHistory() {
  purchaseHistoryShowAll = !purchaseHistoryShowAll;
  renderPurchaseHistoryShowcase();
  if (!purchaseHistoryShowAll) document.getElementById('purchase-history-showcase')?.scrollIntoView({ behavior:'smooth', block:'start' });
}

function normalisePurchasePopup(data = {}) {
  const positions = ['bottom-left','bottom-right','top-left','top-right'];
  let entries = Object.entries(data.entries && typeof data.entries === 'object' ? data.entries : {})
    .map(([id, value]) => normalisePurchasePopupEntry(value, id))
    .filter(item => item.customerName && item.productName)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, PURCHASE_POPUP_LIMIT);
  // Sokong data versi lama supaya popup sedia ada tidak hilang selepas naik taraf.
  if (!entries.length && data.customerName && data.productName) entries = [normalisePurchasePopupEntry(data, 'legacy')];
  return {
    active:data.active === true,
    position:positions.includes(data.position) ? data.position : 'bottom-right',
    intervalSeconds:[15,30,60].includes(Number(data.intervalSeconds)) ? Number(data.intervalSeconds) : 15,
    entries,
    updatedAt:Number(data.updatedAt || 0)
  };
}

function stopPurchasePopupTimer() {
  if (purchasePopupTimer) window.clearTimeout(purchasePopupTimer);
  purchasePopupTimer = 0;
}

function purchasePopupCycleDelay() {
  return purchasePopupState.entries.length > 1 ? purchasePopupState.intervalSeconds * 1000 : 30000;
}

function purchasePopupRotatedEntries() {
  const entries = purchasePopupState.entries || [];
  if (entries.length < 2) return entries.slice();
  const start = ((purchasePopupIndex % entries.length) + entries.length) % entries.length;
  return entries.slice(start).concat(entries.slice(0, start));
}

function purchasePopupItemMarkup(entry) {
  const liveProduct = inventory.find(item => String(item.id) === entry.productId);
  const uploadedImage = entry.customImage === true ? cleanUrl(entry.productImage || '') : '';
  const image = uploadedImage || cleanUrl(productPosterUrl(liveProduct) || entry.productImage || '');
  const media = image
    ? '<img src="' + escapeHtml(image) + '" alt="" loading="lazy" decoding="async">'
    : '<i class="fa-solid fa-bag-shopping"></i>';
  return '<li class="purchase-popup-item">'
    + '<span class="purchase-popup-avatar">' + media + '<i class="fa-solid fa-circle-check purchase-popup-tick" aria-hidden="true"></i></span>'
    + '<span class="purchase-popup-info"><strong>' + escapeHtml(entry.productName) + '</strong><span><i class="fa-regular fa-user" aria-hidden="true"></i><b>' + escapeHtml(maskPurchaseCustomerName(entry.customerName)) + '</b><em>beli 1 item</em></span></span>'
    + '<time><i class="fa-regular fa-clock" aria-hidden="true"></i>' + escapeHtml(purchasePopupShortTime(entry.boughtAt)) + '</time>'
    + '</li>';
}

function restartPurchasePopupProgress() {
  const bar = document.getElementById('purchase-popup-progress');
  if (!bar) return;
  bar.style.setProperty('--h4sx-popup-cycle', (purchasePopupCycleDelay() / 1000) + 's');
  bar.classList.remove('is-running');
  void bar.offsetWidth;
  bar.classList.add('is-running');
}

function schedulePurchasePopup() {
  stopPurchasePopupTimer();
  if (!purchasePopupState.active || purchasePopupDismissed || !purchasePopupState.entries.length || document.hidden) return;
  purchasePopupTimer = window.setTimeout(() => {
    const total = purchasePopupState.entries.length;
    const list = document.getElementById('purchase-popup-list');
    if (total < 2) {
      renderPurchasePopup();
      return;
    }
    // Fade the current purchase out first, then loop to the next one.
    if (list) list.classList.add('is-leaving');
    purchasePopupTimer = window.setTimeout(() => {
      purchasePopupIndex = (purchasePopupIndex + 1) % purchasePopupState.entries.length;
      renderPurchasePopup();
    }, 400);
  }, purchasePopupCycleDelay());
}

function renderPurchasePopup() {
  const popup = document.getElementById('purchase-popup');
  if (!popup) return;
  const entries = purchasePopupState.entries;
  if (!purchasePopupState.active || !entries.length || purchasePopupDismissed) {
    popup.classList.add('is-hidden');
    stopPurchasePopupTimer();
    return;
  }
  if (purchasePopupIndex >= entries.length) purchasePopupIndex = 0;
  purchasePopupExpanded = false;
  popup.className = 'purchase-popup position-' + purchasePopupState.position;
  const list = document.getElementById('purchase-popup-list');
  if (list) {
    list.classList.remove('is-leaving');
    list.innerHTML = purchasePopupItemMarkup(entries[purchasePopupIndex]);
  }
  restartPurchasePopupProgress();
  schedulePurchasePopup();
}

function togglePurchasePopupExpand() {
  purchasePopupExpanded = !purchasePopupExpanded;
  renderPurchasePopup();
}

function renderPurchasePopupAdminList() {
  const list = document.getElementById('purchase-popup-admin-list');
  if (!list) return;
  if (!purchasePopupState.entries.length) {
    list.innerHTML = '<div class="purchase-popup-admin-empty">Belum ada rekod pembelian.</div>';
    return;
  }
  list.innerHTML = purchasePopupState.entries.map(item => {
    const media = item.productImage
      ? '<img src="' + escapeHtml(item.productImage) + '" alt="" loading="lazy" decoding="async">'
      : '<span><i class="fa-solid fa-bag-shopping"></i></span>';
    return '<div class="purchase-popup-admin-item">' + media + '<div><strong>' + escapeHtml(item.customerName) + '</strong><small>' + escapeHtml(item.productName) + ' · ' + escapeHtml(purchasePopupRelativeTime(item.boughtAt)) + '</small></div><button type="button" onclick="deletePurchasePopupEntry(\'' + escapeHtml(item.id) + '\')" aria-label="Padam"><i class="fa-solid fa-trash"></i></button></div>';
  }).join('');
}

function syncPurchasePopupAdmin() {
  const active = document.getElementById('purchase-popup-active');
  const activeLabel = document.getElementById('purchase-popup-active-label');
  const position = document.getElementById('purchase-popup-position');
  const interval = document.getElementById('purchase-popup-interval');
  if (active && !purchasePopupActiveSaving) active.checked = purchasePopupState.active;
  if (activeLabel) activeLabel.textContent = purchasePopupState.active ? 'ON — Popup sedang dipaparkan' : 'OFF — Popup disembunyikan';
  if (position) position.value = purchasePopupState.position;
  if (interval) interval.value = String(purchasePopupState.intervalSeconds);
  const menu = document.getElementById('admin-purchase-popup-menu');
  const status = document.getElementById('admin-purchase-popup-status');
  const icon = document.getElementById('admin-purchase-popup-icon');
  menu?.classList.toggle('is-active', purchasePopupState.active);
  if (status) status.textContent = purchasePopupState.active ? purchasePopupState.entries.length + ' pembelian sedang dipaparkan.' : 'Paparan pembelian sedang OFF.';
  if (icon) icon.className = 'fa-solid ' + (purchasePopupState.active ? 'fa-toggle-on' : 'fa-toggle-off');
  renderPurchasePopupAdminList();
}

function startPurchasePopupSync() {
  if (!realtimeDb || purchasePopupListening) return;
  purchasePopupListening = true;
  realtimeDb.ref(PURCHASE_POPUP_PATH).on('value', snapshot => {
    const next = normalisePurchasePopup(snapshot.val() || {});
    const previousLatestId = purchasePopupState.entries[0]?.id || '';
    const nextLatestId = next.entries[0]?.id || '';
    const signature = JSON.stringify([next.updatedAt,next.active,next.position,next.intervalSeconds,next.entries.map(item => [item.id,item.createdAt,item.boughtAt,item.customerName,item.productName])]);
    if (purchasePopupSignature && signature !== purchasePopupSignature) purchasePopupDismissed = false;
    purchasePopupSignature = signature;
    purchasePopupState = next;
    if (nextLatestId !== previousLatestId || purchasePopupIndex >= next.entries.length) purchasePopupIndex = 0;
    renderPurchasePopup();
    syncPurchasePopupAdmin();
    renderPurchaseHistoryShowcase();
  }, error => console.warn('Purchase popup sync gagal:', error));
}

async function togglePurchasePopupActiveFromMenu(event) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  if (purchasePopupActiveSaving) return;
  await setPurchasePopupActive(!purchasePopupState.active);
}

let purchasePopupImageDraft = '';

function setPurchasePopupImageDraft(value) {
  purchasePopupImageDraft = typeof value === 'string' ? value : '';
  const wrap = document.getElementById('purchase-popup-media');
  const preview = document.getElementById('purchase-popup-image-preview');
  const clear = document.getElementById('purchase-popup-image-clear');
  if (preview) {
    preview.innerHTML = purchasePopupImageDraft
      ? '<img src="' + escapeHtml(purchasePopupImageDraft) + '" alt="Pratonton gambar barang">'
      : '<i class="fa-solid fa-cloud-arrow-up"></i>';
  }
  if (clear) clear.hidden = !purchasePopupImageDraft;
  if (wrap) wrap.dataset.hasImage = purchasePopupImageDraft ? 'true' : 'false';
}

async function handlePurchasePopupImage(event) {
  const input = event?.target;
  const file = input?.files?.[0];
  if (!file) return;
  const message = document.getElementById('purchase-popup-admin-message');
  try {
    const compress = window.H4ReviewMedia?.compressFile;
    if (typeof compress !== 'function') throw Error('Pemampat gambar tidak dimuatkan. Muat semula halaman.');
    if (message) { message.textContent = 'Memproses gambar...'; message.className = 'vote-admin-status'; }
    let dataUrl = await compress(file, 256, 0.7);
    if (dataUrl.length > 90000) dataUrl = await compress(file, 192, 0.58);
    if (dataUrl.length > 120000) throw Error('Gambar terlalu besar selepas dimampatkan. Cuba gambar lain.');
    setPurchasePopupImageDraft(dataUrl);
    if (message) { message.textContent = 'Gambar sedia digunakan untuk rekod ini.'; message.className = 'vote-admin-status success'; }
  } catch (error) {
    console.error('Purchase popup image gagal:', error);
    if (message) { message.textContent = error.message || 'Gagal proses gambar.'; message.className = 'vote-admin-status error'; }
  } finally {
    if (input) input.value = '';
  }
}

function clearPurchasePopupImage() {
  setPurchasePopupImageDraft('');
  const message = document.getElementById('purchase-popup-admin-message');
  if (message) {
    message.textContent = 'Gambar dibuang. Rekod akan guna gambar katalog atau ikon beg.';
    message.className = 'vote-admin-status';
  }
}

function openPurchasePopupAdmin() {
  if (!isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  fillPurchasePopupProducts();
  syncPurchasePopupAdmin();
  setPurchasePopupImageDraft('');
  const boughtAt = document.getElementById('purchase-popup-bought-at');
  if (boughtAt && !boughtAt.value) boughtAt.value = purchasePopupDatetimeValue();
  document.getElementById('purchase-popup-admin-modal')?.classList.add('show');
}
function closePurchasePopupAdmin() { document.getElementById('purchase-popup-admin-modal')?.classList.remove('show'); }
function closePurchasePopup() {
  purchasePopupDismissed = true;
  purchasePopupExpanded = false;
  stopPurchasePopupTimer();
  document.getElementById('purchase-popup')?.classList.add('is-hidden');
}

function purchasePopupSettingsPayload() {
  const position = String(document.getElementById('purchase-popup-position')?.value || 'bottom-right');
  const intervalSeconds = Number(document.getElementById('purchase-popup-interval')?.value || 15);
  return {
    active:document.getElementById('purchase-popup-active')?.checked === true,
    position:['bottom-left','bottom-right','top-left','top-right'].includes(position) ? position : 'bottom-right',
    intervalSeconds:[15,30,60].includes(intervalSeconds) ? intervalSeconds : 15,
    updatedAt:firebase.database.ServerValue.TIMESTAMP,
    updatedBy:orderAuth.currentUser.email || 'admin'
  };
}

async function setPurchasePopupActive(nextActive, input) {
  if (!realtimeDb || !isH4sxAdminUser(orderAuth?.currentUser)) {
    if (input) input.checked = purchasePopupState.active;
    return toast('Log masuk sebagai admin dahulu.', true);
  }
  if (purchasePopupActiveSaving) return;
  const previousActive = purchasePopupState.active;
  purchasePopupActiveSaving = true;
  if (input) input.disabled = true;
  try {
    await realtimeDb.ref(PURCHASE_POPUP_PATH).update({
      active:nextActive === true,
      updatedAt:firebase.database.ServerValue.TIMESTAMP,
      updatedBy:orderAuth.currentUser.email || 'admin'
    });
    purchasePopupState.active = nextActive === true;
    purchasePopupDismissed = false;
    renderPurchasePopup();
    syncPurchasePopupAdmin();
    const message = document.getElementById('purchase-popup-admin-message');
    if (message) {
      message.textContent = nextActive ? 'Popup pembelian sudah dihidupkan.' : 'Popup pembelian sudah dimatikan.';
      message.className = 'vote-admin-status success';
    }
    toast(nextActive ? 'Popup pembelian sudah ON.' : 'Popup pembelian sudah OFF.');
  } catch (error) {
    console.error('Tukar status popup pembelian gagal:', error);
    purchasePopupState.active = previousActive;
    if (input) input.checked = previousActive;
    const message = document.getElementById('purchase-popup-admin-message');
    if (message) {
      message.textContent = 'Tak dapat menukar status popup. Cuba semula.';
      message.className = 'vote-admin-status error';
    }
    toast('Tak dapat menukar status popup.', true);
  } finally {
    purchasePopupActiveSaving = false;
    if (input) input.disabled = false;
    syncPurchasePopupAdmin();
  }
}

async function savePurchasePopupSettings() {
  if (!realtimeDb || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  try {
    await realtimeDb.ref(PURCHASE_POPUP_PATH).update(purchasePopupSettingsPayload());
    toast('Tetapan popup berjaya disimpan.');
  } catch (error) {
    console.error('Purchase popup settings gagal:', error);
    toast('Tak dapat simpan tetapan popup.', true);
  }
}

async function savePurchasePopup(event) {
  event?.preventDefault();
  if (!realtimeDb || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  const customerName = String(document.getElementById('purchase-popup-customer')?.value || '').trim();
  const productName = String(document.getElementById('purchase-popup-product')?.value || '').trim();
  const boughtAtValue = String(document.getElementById('purchase-popup-bought-at')?.value || '').trim();
  const boughtAt = new Date(boughtAtValue).getTime();
  if (!customerName || !productName) return toast('Isi nama pelanggan dan barang.', true);
  if (!Number.isFinite(boughtAt)) return toast('Pilih tarikh dan masa pembelian.', true);
  if (boughtAt > Date.now() + 300000) return toast('Masa pembelian tak boleh berada jauh pada masa depan.', true);
  if (purchasePopupState.entries.length >= PURCHASE_POPUP_LIMIT) return toast('Had 100 rekod. Padam rekod lama dahulu.', true);
  const match = purchasePopupCatalogOptions().find(item => item.name.toLowerCase() === productName.toLowerCase());
  const button = document.getElementById('purchase-popup-save');
  if (button) button.disabled = true;
  try {
    purchasePopupDismissed = false;
    const entryRef = realtimeDb.ref(PURCHASE_POPUP_PATH + '/entries').push();
    const updates = purchasePopupSettingsPayload();
    const uploadedImage = purchasePopupImageDraft;
    updates['entries/' + entryRef.key] = {
      customerName:customerName.slice(0,40),
      productName:productName.slice(0,120),
      productId:match?.id || '',
      productImage:uploadedImage || match?.image || '',
      customImage:!!uploadedImage,
      boughtAt,
      createdAt:firebase.database.ServerValue.TIMESTAMP
    };
    await realtimeDb.ref(PURCHASE_POPUP_PATH).update(updates);
    document.getElementById('purchase-popup-customer').value = '';
    document.getElementById('purchase-popup-product').value = '';
    document.getElementById('purchase-popup-bought-at').value = purchasePopupDatetimeValue();
    setPurchasePopupImageDraft('');
    const message = document.getElementById('purchase-popup-admin-message');
    if (message) { message.textContent = 'Pembelian berjaya ditambah.'; message.className = 'vote-admin-status success'; }
    toast('Pembelian berjaya ditambah.');
  } catch (error) {
    console.error('Purchase popup save gagal:', error);
    toast('Tak dapat simpan popup. Semak sambungan Firebase.', true);
  } finally { if (button) button.disabled = false; }
}

async function deletePurchasePopupEntry(id) {
  if (!realtimeDb || !isH4sxAdminUser(orderAuth?.currentUser) || !id) return;
  try {
    if (id === 'legacy') {
      await realtimeDb.ref(PURCHASE_POPUP_PATH).update({ customerName:null, productName:null, productId:null, productImage:null, updatedAt:firebase.database.ServerValue.TIMESTAMP });
    } else {
      await realtimeDb.ref(PURCHASE_POPUP_PATH + '/entries/' + id).remove();
      await realtimeDb.ref(PURCHASE_POPUP_PATH).update({ updatedAt:firebase.database.ServerValue.TIMESTAMP });
    }
    toast('Rekod pembelian dipadam.');
  } catch (error) {
    console.error('Purchase popup delete gagal:', error);
    toast('Tak dapat padam rekod.', true);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopPurchasePopupTimer();
  else renderPurchasePopup();
});

window.openPurchasePopupAdmin = openPurchasePopupAdmin;
window.closePurchasePopupAdmin = closePurchasePopupAdmin;
window.closePurchasePopup = closePurchasePopup;
window.togglePurchasePopupExpand = togglePurchasePopupExpand;
window.togglePurchasePopupActiveFromMenu = togglePurchasePopupActiveFromMenu;
window.savePurchasePopup = savePurchasePopup;
window.handlePurchasePopupImage = handlePurchasePopupImage;
window.clearPurchasePopupImage = clearPurchasePopupImage;
window.setPurchasePopupActive = setPurchasePopupActive;
window.savePurchasePopupSettings = savePurchasePopupSettings;
window.deletePurchasePopupEntry = deletePurchasePopupEntry;
window.showCustomerHub = showCustomerHub;
window.toggleAllPurchaseHistory = toggleAllPurchaseHistory;

// --- MANUAL TRANSACTION HISTORY (Firebase Firestore) ---
function normaliseOrderCode(value) {
  return String(value || '').trim().toUpperCase().replace(/\s+/g, '');
}
function generateManualOrderCode() {
  if (editingOrderCode) return toast('Tak boleh tukar nombor untuk transaksi yang sedang diedit.', true);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = crypto.getRandomValues(new Uint32Array(6));
  const code = 'H4SX-' + [...random].map(value => chars[value % chars.length]).join('');
  const input = document.getElementById('manual-order-code');
  if (input) { input.value = code; input.focus(); }
}
function normaliseOrderPhone(value) {
  let phone = String(value || '').replace(/\D/g, '');
  if (phone.startsWith('0')) phone = '60' + phone.slice(1);
  return phone;
}
function normaliseOrderUsername(value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase();
}
function validateManualOrderIdentity(phoneValue, usernameValue) {
  const phone = String(phoneValue || '').trim();
  const username = String(usernameValue || '').trim();
  const normalizedPhone = normaliseOrderPhone(phone);
  if (!phone && !username) throw new Error('Masukkan username atau nombor WhatsApp.');
  if (phone && (normalizedPhone.length < 9 || normalizedPhone.length > 15)) throw new Error('Nombor WhatsApp mesti mengandungi 9 hingga 15 digit.');
  if (username.length > 50) throw new Error('Username tidak boleh melebihi 50 aksara.');
  return { phone, username };
}
async function phoneLookupId(value) {
  const phone = normaliseOrderPhone(value);
  if (phone.length < 9) return '';
  const bytes = new TextEncoder().encode('h4sx-order-phone:' + phone);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
async function usernameLookupId(value) {
  const username = normaliseOrderUsername(value);
  if (!username) return '';
  const bytes = new TextEncoder().encode('h4sx-order-username:' + username);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
async function updateOrderLookup(lookupIdFor, value, code, previousValue, identityName) {
  const nextId = await lookupIdFor(value);
  const previousId = await lookupIdFor(previousValue);
  if (value && !nextId) throw new Error(identityName + ' tak sah');
  if (previousId && previousId !== nextId) {
    const oldRef = db.collection('order_lookups').doc(previousId);
    const oldSnap = await oldRef.get();
    const oldCodes = (oldSnap.data()?.orderCodes || []).filter(item => item !== code);
    if (oldCodes.length) await oldRef.set({ orderCodes:oldCodes, updatedAt:firebase.firestore.FieldValue.serverTimestamp() }, { merge:true });
    else await oldRef.delete();
  }
  if (!nextId) return;
  const ref = db.collection('order_lookups').doc(nextId);
  const snap = await ref.get();
  const codes = Array.from(new Set([...(snap.data()?.orderCodes || []), code]));
  await ref.set({ orderCodes:codes, updatedAt:firebase.firestore.FieldValue.serverTimestamp() }, { merge:true });
}
function updatePhoneLookup(phone, code, previousPhone = '') {
  return updateOrderLookup(phoneLookupId, phone, code, previousPhone, 'Nombor WhatsApp');
}
function updateUsernameLookup(username, code, previousUsername = '') {
  return updateOrderLookup(usernameLookupId, username, code, previousUsername, 'Username');
}
async function removeOrderLookup(lookupIdFor, value, code) {
  const lookupId = await lookupIdFor(value); if (!lookupId) return;
  const ref = db.collection('order_lookups').doc(lookupId); const snap = await ref.get();
  if (!snap.exists) return;
  const codes = (snap.data().orderCodes || []).filter(item => item !== code);
  if (codes.length) await ref.set({ orderCodes:codes, updatedAt:firebase.firestore.FieldValue.serverTimestamp() }, { merge:true });
  else await ref.delete();
}
function removePhoneLookup(phone, code) {
  return removeOrderLookup(phoneLookupId, phone, code);
}
function removeUsernameLookup(username, code) {
  return removeOrderLookup(usernameLookupId, username, code);
}
function maskOrderPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length < 6) return '••••••';
  return digits.slice(0, 3) + '*'.repeat(Math.max(4, digits.length - 5)) + digits.slice(-2);
}
function formatOrderTimestamp(value) {
  if (!value) return 'Baru sahaja';
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? 'Baru sahaja' : date.toLocaleString('ms-MY', { day:'2-digit', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit', hour12:false });
}
function toDateTimeLocalValue(value = new Date()) {
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = number => String(number).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}
function setDefaultManualOrderDate() {
  const input = document.getElementById('manual-order-datetime');
  if (input && !input.value) input.value = toDateTimeLocalValue();
}
function openOrderHistory() {
  document.getElementById('order-history-modal')?.classList.add('show');
  setTimeout(() => document.getElementById('order-search-code')?.focus(), 80);
}
function closeOrderHistory() { document.getElementById('order-history-modal')?.classList.remove('show'); }
function openAdminProfile() {
  closeOrderHistory();
  document.getElementById('admin-profile-modal')?.classList.add('show');
  syncAdminProfileUI();
}
function closeAdminProfile() { document.getElementById('admin-profile-modal')?.classList.remove('show'); }
const H4SX_ADMIN_UID = 'LWRN6IDv4OV1PZd7Vldgp6F9pdH3';
function isH4sxAdminUser(user) {
  return Boolean(user && !user.isAnonymous && user.uid === H4SX_ADMIN_UID);
}
function syncAdminProfileUI() {
  const user = orderAuth?.currentUser;
  const isAdmin = isH4sxAdminUser(user);
  const login = document.getElementById('admin-profile-login');
  const home = document.getElementById('admin-profile-home');
  if (login) login.hidden = isAdmin;
  if (home) home.hidden = !isAdmin;
  const display = document.getElementById('admin-profile-email-display');
  if (display) display.textContent = isAdmin ? (user?.email || 'Admin') : 'Admin';
  syncAdminReviewShowcaseToggle();
  syncWebsiteIntroAdminToggle();
  syncCustomerHubAdminToggle();
  syncFlashDropAdminMenu();
}

const FLASH_DROP_CONFIG_PATH = REALTIME_STORE_ROOT + '/config/flashDrop';
let flashDropConfig = { active:false };
let flashDropConfigListening = false;
let flashDropTimer = null;
let flashDropClockOffset = 0;
let flashDropPricingSignature = '';
function flashDropNow() { return Date.now() + flashDropClockOffset; }
function flashDropMalaysiaInput(timestamp) {
  return new Date(Number(timestamp) + 8 * 3600000).toISOString().slice(0, 16);
}
function flashDropMalaysiaTimestamp(value) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value || '') ? Date.parse(value + ':00+08:00') : NaN;
}
function flashDropPrice(item, config = flashDropConfig, now = flashDropNow()) {
  const price = Number(config.promoPrice);
  const base = Math.max(0, Number(item?.price || 0));
  const matches = config.productId ? String(item?.id) === config.productId : String(item?.name || '').trim().toLowerCase() === config.productName.toLowerCase();
  if (!flashDropIsLive(config, now) || !matches || config.promoPrice == null || !Number.isFinite(price) || price < 0 || price >= base) return null;
  if (String(item?.variantId || '') !== String(config.variantId || '')) return null;
  return Math.round(price * 100) / 100;
}
function flashDropStartingItem(item) {
  const choices = productVariants(item).map(variant => effectiveProductItem(item, variant.id));
  return choices.length ? choices.reduce((best, candidate) => productPromoResult(candidate, savedProductPromoCode(candidate)).final < productPromoResult(best, savedProductPromoCode(best)).final ? candidate : best) : item;
}
function refreshFlashDropPrices(force = false) {
  const signature = JSON.stringify([flashDropIsLive(), flashDropConfig.productId, flashDropConfig.variantId, flashDropConfig.promoPrice]);
  if (!force && signature === flashDropPricingSignature) return;
  flashDropPricingSignature = signature;
  if (currentGame) renderProductGrid();
  renderCart();
  if (document.getElementById('customer-order-modal')?.classList.contains('show')) syncCustomerOrderTotal();
  const checkout = document.getElementById('co-items');
  if (checkout && cartItems.length) {
    let total = 0;
    checkout.innerHTML = cartItems.map(ci => {
      const item = inventory.find(entry => entry.id === ci.id);
      if (!item) return '';
      const line = getCartUnitPrice(item, ci) * ci.qty;
      total += line;
      return '<div class="order-row"><span class="or-name">' + escapeHtml(cartEntryName(item, ci)) + (ci.qty > 1 ? ' x' + ci.qty : '') + '</span><span class="or-price">RM' + line.toFixed(2) + '</span></div>';
    }).join('');
    document.getElementById('co-total').textContent = 'RM' + total.toFixed(2);
  }
  const item = inventory.find(entry => String(entry.id) === String(modalItemId));
  if (item && document.getElementById('product-modal')?.classList.contains('show')) renderProductModalSelection(item, false);
  if (quickPreviewItemId != null && document.getElementById('quick-preview-modal')?.classList.contains('show')) openProductQuickPreview(quickPreviewItemId);
}

function normaliseFlashDrop(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    active: source.active === true || String(source.active).toLowerCase() === 'true',
    productId: String(source.productId ?? '').trim(),
    productName: String(source.productName || '').trim(),
    title: String(source.title || 'Tawaran masa terhad').trim(),
    message: String(source.message || 'Tekan untuk lihat produk.').trim(),
    startsAt: Number(source.startsAt || 0),
    variantId: String(source.variantId || ''),
    promoPrice: source.promoPrice == null || source.promoPrice === '' ? null : Number(source.promoPrice),
    endsAt: Number(source.endsAt || 0)
  };
}

function flashDropIsLive(config = flashDropConfig, now = flashDropNow()) {
  return config.active && (!config.startsAt || config.startsAt <= now) && config.endsAt > now && Boolean(config.productId || config.productName);
}

function syncFlashDropAdminMenu() {
  const button = document.getElementById('admin-flash-drop-menu');
  const status = document.getElementById('admin-flash-drop-status');
  const icon = document.getElementById('admin-flash-drop-icon');
  if (!button) return;
  const live = flashDropIsLive();
  button.classList.toggle('is-active', live);
  if (status) status.textContent = live ? (flashDropConfig.productName + ' sedang LIVE.') : (flashDropConfig.active && flashDropConfig.startsAt > flashDropNow() ? 'Dijadualkan: ' + new Date(flashDropConfig.startsAt).toLocaleString('ms-MY', { timeZone:'Asia/Kuala_Lumpur' }) : (flashDropConfig.active && flashDropConfig.endsAt ? 'Flash Drop sudah tamat. Harga asal digunakan.' : 'Tawaran sedang OFF.'));
  if (icon) icon.className = 'fa-solid ' + (live ? 'fa-toggle-on' : 'fa-toggle-off');
}

function updateFlashDropCountdown() {
  const root = document.getElementById('flash-drop');
  if (!root) return;
  refreshFlashDropPrices();
  const remaining = Math.max(0, flashDropConfig.endsAt - flashDropNow());
  if (!flashDropIsLive() || remaining <= 0) {
    root.classList.add('is-hidden');
    if (flashDropTimer && (!flashDropConfig.active || flashDropConfig.endsAt <= flashDropNow())) { clearInterval(flashDropTimer); flashDropTimer = null; }
    syncFlashDropAdminMenu();
    return;
  }
  const totalSeconds = Math.floor(remaining / 1000);
  const values = {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };
  Object.entries(values).forEach(([key, value]) => {
    const node = document.getElementById('flash-drop-' + key);
    if (node) node.textContent = String(value).padStart(2, '0');
  });
}

function renderFlashDrop() {
  const root = document.getElementById('flash-drop');
  if (!root) return;
  const live = flashDropIsLive();
  root.classList.toggle('is-hidden', !live);
  refreshFlashDropPrices();
  if (flashDropConfig.active && flashDropConfig.endsAt > flashDropNow() && !flashDropTimer) flashDropTimer = setInterval(renderFlashDrop, 1000);
  if (!live) {
    if (flashDropTimer && (!flashDropConfig.active || flashDropConfig.endsAt <= flashDropNow())) { clearInterval(flashDropTimer); flashDropTimer = null; }
    syncFlashDropAdminMenu();
    return;
  }
  const title = document.getElementById('flash-drop-title');
  const message = document.getElementById('flash-drop-message');
  if (title) title.textContent = flashDropConfig.title || flashDropConfig.productName;
  const product = flashDropProduct();
  const effective = effectiveProductItem(product, flashDropConfig.variantId);
  const sale = flashDropPrice(effective);
  if (message) message.textContent = (flashDropConfig.message || flashDropConfig.productName) + (sale != null ? ' • RM' + Number(effective.price).toFixed(2) + ' → RM' + sale.toFixed(2) : '');
  updateFlashDropCountdown();
  if (!flashDropTimer) flashDropTimer = setInterval(renderFlashDrop, 1000);
  syncFlashDropAdminMenu();
}

function startFlashDropSync() {
  if (!realtimeDb || flashDropConfigListening) return;
  flashDropConfigListening = true;
  realtimeDb.ref('.info/serverTimeOffset').on('value', snapshot => { flashDropClockOffset = Number(snapshot.val()) || 0; renderFlashDrop(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderFlashDrop(); });
  realtimeDb.ref(FLASH_DROP_CONFIG_PATH).on('value', snapshot => {
    flashDropConfig = normaliseFlashDrop(snapshot.val());
    renderFlashDrop();
  }, error => console.warn('Sync Flash Drop gagal:', error));
}

function flashDropProduct() {
  return inventory.find(item => String(item.id) === flashDropConfig.productId)
    || inventory.find(item => String(item.name || '').trim().toLowerCase() === flashDropConfig.productName.toLowerCase());
}

function openFlashDropProduct() {
  const item = flashDropProduct();
  if (!item || !isCustomerProductVisible(item)) return toast('Produk Flash Drop belum tersedia.', true);
  openGame(gameGroupName(item), { itemId:item.id });
}

function populateFlashDropProducts() {
  const select = document.getElementById('flash-drop-product');
  if (!select) return;
  select.innerHTML = '<option value="">Pilih produk...</option>' + inventory.filter(isCustomerProductVisible).map(item => '<option value="' + escapeHtml(String(item.id)) + '">' + escapeHtml(gameGroupName(item) + ' — ' + item.name) + '</option>').join('');
}
function updateFlashDropProductSelection(variantId = '') {
  const item = inventory.find(entry => String(entry.id) === document.getElementById('flash-drop-product').value);
  const select = document.getElementById('flash-drop-variant');
  const variants = productVariants(item);
  select.innerHTML = variants.length ? '<option value="">Pilih type...</option>' + variants.map(variant => '<option value="' + escapeHtml(variant.id) + '">' + escapeHtml(variant.name) + ' — RM' + Number(variant.price).toFixed(2) + '</option>').join('') : '<option value="">Harga produk biasa</option>';
  select.value = variantId;
  select.disabled = !variants.length;
  select.required = Boolean(variants.length);
  updateFlashDropOriginalPrice();
}
function updateFlashDropOriginalPrice() {
  const item = inventory.find(entry => String(entry.id) === document.getElementById('flash-drop-product').value);
  const effective = effectiveProductItem(item, document.getElementById('flash-drop-variant').value);
  document.getElementById('flash-drop-original-price').textContent = item ? 'Harga asal katalog: RM' + Number(effective.price || 0).toFixed(2) : 'Pilih produk dahulu.';
}
window.updateFlashDropProductSelection = updateFlashDropProductSelection;
window.updateFlashDropOriginalPrice = updateFlashDropOriginalPrice;
function openFlashDropAdmin() {
  if (!isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  populateFlashDropProducts();
  const active = document.getElementById('flash-drop-active');
  const product = document.getElementById('flash-drop-product');
  const title = document.getElementById('flash-drop-admin-title');
  const message = document.getElementById('flash-drop-admin-message');
  const end = document.getElementById('flash-drop-end-at');
  if (active) active.checked = flashDropConfig.active;
  if (product) product.value = flashDropConfig.productId || String(flashDropProduct()?.id || '');
  updateFlashDropProductSelection(flashDropConfig.variantId);
  document.getElementById('flash-drop-promo-price').value = flashDropConfig.promoPrice ?? '';
  document.getElementById('flash-drop-start-at').value = flashDropMalaysiaInput(flashDropConfig.startsAt || flashDropNow());
  if (title) title.value = flashDropConfig.title || 'Flash Drop H4SX';
  if (message) message.value = flashDropConfig.message || '';
  if (end) end.value = flashDropConfig.endsAt ? flashDropMalaysiaInput(flashDropConfig.endsAt) : flashDropMalaysiaInput(flashDropNow() + 3600000);
  closeAdminProfile();
  document.getElementById('flash-drop-admin-modal')?.classList.add('show');
}

function closeFlashDropAdmin() { document.getElementById('flash-drop-admin-modal')?.classList.remove('show'); }

async function saveFlashDrop(event) {
  event.preventDefault();
  if (!realtimeDb || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  const productValue = document.getElementById('flash-drop-product')?.value.trim() || '';
  const item = inventory.find(entry => String(entry.id) === productValue) || inventory.find(entry => String(entry.name || '').trim().toLowerCase() === productValue.toLowerCase());
  if (!item) return toast('Pilih produk yang wujud dalam katalog.', true);
  const startsAt = flashDropMalaysiaTimestamp(document.getElementById('flash-drop-start-at')?.value);
  const endsAt = flashDropMalaysiaTimestamp(document.getElementById('flash-drop-end-at')?.value);
  const variantId = document.getElementById('flash-drop-variant').value;
  if (productVariants(item).length && !getProductVariant(item, variantId)) return toast('Pilih type yang mahu dijadikan Flash Drop.', true);
  const effective = effectiveProductItem(item, variantId);
  const priceInput = document.getElementById('flash-drop-promo-price').value.trim();
  const promoPrice = Math.round(Number(priceInput) * 100) / 100;
  if (!priceInput || !Number.isFinite(promoPrice) || promoPrice < 0 || promoPrice >= Number(effective.price)) return toast('Harga promo mesti lebih rendah daripada harga asal.', true);
  if (!Number.isFinite(startsAt) || endsAt <= startsAt) return toast('Masa tamat mesti selepas masa mula (waktu Malaysia).', true);
  const active = Boolean(document.getElementById('flash-drop-active')?.checked);
  if (!Number.isFinite(endsAt)) return toast('Pilih masa tamat yang sah.', true);
  if (active && endsAt <= flashDropNow()) return toast('Masa tamat mesti selepas waktu sekarang.', true);
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    await realtimeDb.ref(FLASH_DROP_CONFIG_PATH).set({
      active,
      productId:String(item.id),
      productName:String(item.name || ''),
      variantId,
      promoPrice,
      startsAt,
      title:document.getElementById('flash-drop-admin-title')?.value.trim() || 'Flash Drop H4SX',
      message:document.getElementById('flash-drop-admin-message')?.value.trim() || ('Tawaran khas untuk ' + item.name),
      endsAt,
      updatedAt:firebase.database.ServerValue.TIMESTAMP,
      updatedBy:orderAuth.currentUser.email || 'admin'
    });
    const status = document.getElementById('flash-drop-admin-status');
    if (status) status.textContent = active ? (startsAt > flashDropNow() ? 'Flash Drop dijadualkan. Harga promo akan bermula automatik.' : 'Flash Drop LIVE. Harga promo aktif.') : 'Tetapan disimpan dalam keadaan OFF.';
    toast(active ? 'Jadual dan harga Flash Drop disimpan.' : 'Flash Drop disimpan sebagai OFF.');
  } catch (error) {
    console.error('Simpan Flash Drop gagal:', error);
    toast('Tak dapat simpan Flash Drop. Semak Firebase Rules.', true);
  } finally { if (button) button.disabled = false; }
}

async function disableFlashDrop() {
  if (!realtimeDb || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  try {
    await realtimeDb.ref(FLASH_DROP_CONFIG_PATH).update({ active:false, updatedAt:firebase.database.ServerValue.TIMESTAMP, updatedBy:orderAuth.currentUser.email || 'admin' });
    const active = document.getElementById('flash-drop-active');
    if (active) active.checked = false;
    toast('Flash Drop sudah ditutup.');
  } catch (error) { toast('Tak dapat tutup Flash Drop.', true); }
}

window.openFlashDropProduct = openFlashDropProduct;
window.openFlashDropAdmin = openFlashDropAdmin;
window.closeFlashDropAdmin = closeFlashDropAdmin;
window.saveFlashDrop = saveFlashDrop;
window.disableFlashDrop = disableFlashDrop;

const PRICE_DROP_ALERT_PATH = REALTIME_STORE_ROOT + '/config/priceDropAlert';
const PRICE_DROP_DISMISSED_KEY = 'h4sx_price_drop_dismissed';
let priceDropAlert = { active:false, updatedAt:0, entries:[] };
let priceDropAlertListening = false;

function normalisePriceDropAlert(value) {
  const source = value && typeof value === 'object' ? value : {};
  const rawEntries = Array.isArray(source.entries) ? source.entries :
    (source.entries && typeof source.entries === 'object' ? Object.values(source.entries) : []);
  const legacy = source.productId ? [source] : [];
  const entries = (rawEntries.length ? rawEntries : legacy).filter(Boolean).map(entry => ({
    productId:String(entry.productId ?? '').trim(),
    productName:String(entry.productName || '').trim(),
    variantKey:String(entry.variantKey || '').trim(),
    variantName:String(entry.variantName || '').trim(),
    oldPrice:Number(entry.oldPrice), newPrice:Number(entry.newPrice),
    updatedAt:Number(entry.updatedAt || 0), expiresAt:Number(entry.expiresAt || 0)
  }));
  return { active:source.active === true || String(source.active).toLowerCase() === 'true',
    updatedAt:Number(source.updatedAt || 0), entries };
}

function livePriceDropEntries() {
  const now = Date.now();
  const seen = new Set();
  return priceDropAlert.entries.filter(entry => {
    const key = entry.productId + ':' + (entry.variantKey || entry.variantName);
    if (!entry.productId || !entry.productName || !(entry.oldPrice > entry.newPrice) ||
        (entry.expiresAt && now >= entry.expiresAt) || seen.has(key)) return false;
    seen.add(key);
    const item = inventory.find(product => String(product.id) === entry.productId);
    return item ? isCustomerProductVisible(item) : !inventory.length;
  }).sort((a,b) => b.updatedAt - a.updatedAt).slice(0,30);
}

function priceDropAlertIsLive() {
  if (!priceDropAlert.active || !livePriceDropEntries().length) return false;
  try { return localStorage.getItem(PRICE_DROP_DISMISSED_KEY) !== String(priceDropAlert.updatedAt || ''); }
  catch (error) { return true; }
}

function renderPriceDropAlert() {
  const root = document.getElementById('price-drop-alert');
  if (!root) return;
  const entries = livePriceDropEntries();
  root.classList.toggle('is-hidden', !priceDropAlertIsLive());
  if (!entries.length) return;
  const count = document.getElementById('price-drop-count');
  if (count) count.textContent = entries.length + ' tawaran';
  const list = document.getElementById('price-drop-list');
  if (!list) return;
  list.replaceChildren(...entries.map(entry => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'price-drop-item';
    button.setAttribute('aria-label', 'Lihat ' + entry.productName + ' harga baru RM' + entry.newPrice.toFixed(2));
    button.innerHTML = '<span class="price-drop-copy"><strong></strong><span><del></del><b></b><em></em></span></span><span class="price-drop-action">Lihat Produk <i class="fa-solid fa-arrow-right"></i></span>';
    button.querySelector('strong').textContent = entry.productName + (entry.variantName ? ' — ' + entry.variantName : '');
    button.querySelector('del').textContent = 'RM' + entry.oldPrice.toFixed(2);
    button.querySelector('b').textContent = 'RM' + entry.newPrice.toFixed(2);
    button.querySelector('em').textContent = 'Jimat RM' + (entry.oldPrice - entry.newPrice).toFixed(2);
    button.addEventListener('click', () => openPriceDropProduct(entry));
    return button;
  }));
}

function startPriceDropAlertSync() {
  if (!realtimeDb || priceDropAlertListening) return;
  priceDropAlertListening = true;
  realtimeDb.ref(PRICE_DROP_ALERT_PATH).on('value', snapshot => {
    priceDropAlert = normalisePriceDropAlert(snapshot.val());
    renderPriceDropAlert();
  }, error => console.warn('Sync Price Drop Alert gagal:', error));
}

function dismissPriceDropAlert() {
  try { localStorage.setItem(PRICE_DROP_DISMISSED_KEY, String(priceDropAlert.updatedAt || '')); } catch (error) {}
  renderPriceDropAlert();
}

function openPriceDropProduct(entry = livePriceDropEntries()[0]) {
  if (!entry) return;
  const item = inventory.find(product => String(product.id) === entry.productId)
    || inventory.find(product => String(product.name || '').trim().toLowerCase() === entry.productName.toLowerCase());
  if (!item || !isCustomerProductVisible(item)) return toast('Produk ini belum tersedia.', true);
  openGame(gameGroupName(item), { itemId:item.id });
}

window.dismissPriceDropAlert = dismissPriceDropAlert;
window.openPriceDropProduct = openPriceDropProduct;

const WEBSITE_INTRO_CONFIG_PATH = REALTIME_STORE_ROOT + '/config/websiteIntro';
let websiteIntroEnabled = true;
let websiteIntroConfigListening = false;

function syncWebsiteIntroAdminToggle() {
  const button = document.getElementById('admin-website-intro-toggle');
  const status = document.getElementById('admin-website-intro-status');
  const icon = document.getElementById('admin-website-intro-icon');
  if (!button) return;
  button.classList.toggle('is-active', websiteIntroEnabled);
  button.setAttribute('aria-pressed', String(websiteIntroEnabled));
  if (status) status.textContent = websiteIntroEnabled ? 'Animasi pembukaan sedang ON.' : 'Animasi pembukaan sedang OFF.';
  if (icon) icon.className = 'fa-solid ' + (websiteIntroEnabled ? 'fa-toggle-on' : 'fa-toggle-off');
}

function startWebsiteIntroConfigSync() {
  if (!realtimeDb || websiteIntroConfigListening) return;
  websiteIntroConfigListening = true;
  realtimeDb.ref(WEBSITE_INTRO_CONFIG_PATH).on('value', snapshot => {
    const value = snapshot.val();
    websiteIntroEnabled = value === null ? true : value === false ? false : value === true ? true : value?.enabled !== false;
    syncWebsiteIntroAdminToggle();
  }, error => console.warn('Sync intro website gagal:', error));
}

async function toggleWebsiteIntroFromProfile(button) {
  if (!realtimeDb || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  const nextEnabled = !websiteIntroEnabled;
  if (button) button.disabled = true;
  try {
    await realtimeDb.ref(WEBSITE_INTRO_CONFIG_PATH).set({
      enabled:nextEnabled,
      updatedAt:firebase.database.ServerValue.TIMESTAMP,
      updatedBy:orderAuth.currentUser.email || 'admin'
    });
    websiteIntroEnabled = nextEnabled;
    syncWebsiteIntroAdminToggle();
    toast(nextEnabled ? 'Intro website sudah dihidupkan.' : 'Intro website sudah dimatikan.');
  } catch (error) {
    console.error('Simpan intro website gagal:', error);
    toast('Tak dapat simpan tetapan intro.', true);
  } finally {
    if (button) button.disabled = false;
  }
}
window.toggleWebsiteIntroFromProfile = toggleWebsiteIntroFromProfile;

const CUSTOMER_HUB_CONFIG_PATH = REALTIME_STORE_ROOT + '/config/customerHub';
let customerHubEnabled = true;
let customerHubConfigListening = false;

function syncCustomerHubAdminToggle() {
  const button = document.getElementById('admin-customer-hub-toggle');
  const status = document.getElementById('admin-customer-hub-status');
  const icon = document.getElementById('admin-customer-hub-icon');
  if (!button) return;
  button.classList.toggle('is-active', customerHubEnabled);
  button.setAttribute('aria-pressed', String(customerHubEnabled));
  if (status) status.textContent = customerHubEnabled ? 'Menu pelanggan sedang dipaparkan.' : 'Menu dan halaman pelanggan disembunyikan.';
  if (icon) icon.className = 'fa-solid ' + (customerHubEnabled ? 'fa-toggle-on' : 'fa-toggle-off');
}

function applyCustomerHubVisibility() {
  document.querySelectorAll('[data-customer-hub-link]').forEach(link => {
    link.hidden = !customerHubEnabled;
  });
  const view = document.getElementById('customer-hub-view');
  if (!customerHubEnabled && view && !view.classList.contains('hidden')) showHome();
  syncCustomerHubAdminToggle();
}

function startCustomerHubConfigSync() {
  if (!realtimeDb || customerHubConfigListening) return;
  customerHubConfigListening = true;
  realtimeDb.ref(CUSTOMER_HUB_CONFIG_PATH).on('value', snapshot => {
    const value = snapshot.val();
    customerHubEnabled = value === null ? true : value === false ? false : value === true ? true : value?.enabled !== false;
    applyCustomerHubVisibility();
  }, error => console.warn('Sync halaman pelanggan gagal:', error));
}

async function toggleCustomerHubFromProfile(button) {
  if (!realtimeDb || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  const nextEnabled = !customerHubEnabled;
  if (button) button.disabled = true;
  try {
    await realtimeDb.ref(CUSTOMER_HUB_CONFIG_PATH).set({
      enabled:nextEnabled,
      updatedAt:firebase.database.ServerValue.TIMESTAMP,
      updatedBy:orderAuth.currentUser.email || 'admin'
    });
    customerHubEnabled = nextEnabled;
    applyCustomerHubVisibility();
    toast(nextEnabled ? 'Halaman pelanggan sudah dipaparkan.' : 'Halaman pelanggan sudah disembunyikan.');
  } catch (error) {
    console.error('Simpan tetapan halaman pelanggan gagal:', error);
    toast('Tak dapat simpan tetapan halaman pelanggan.', true);
  } finally {
    if (button) button.disabled = false;
  }
}
window.toggleCustomerHubFromProfile = toggleCustomerHubFromProfile;
async function adminProfileLogin(event) {
  event.preventDefault();
  if (!orderAuth) return toast('Firebase belum dapat dihubungkan.', true);
  const button = event.submitter;
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Log masuk...';
  try {
    await orderAuth.signInWithEmailAndPassword(document.getElementById('admin-profile-email').value.trim(), document.getElementById('admin-profile-password').value);
    document.getElementById('admin-profile-password').value = '';
    syncAdminProfileUI();
    toast('Admin berjaya log masuk.');
  } catch (error) { toast('Login gagal. Semak email atau password Firebase.', true); }
  finally { button.disabled = false; button.innerHTML = original; }
}
function openAdminHistoryFromProfile() {
  if (!isH4sxAdminUser(orderAuth?.currentUser)) return syncAdminProfileUI();
  closeAdminProfile();
  openOrderAdmin(true);
}
function openAdminReviewFromProfile() {
  if (!isH4sxAdminUser(orderAuth?.currentUser)) return syncAdminProfileUI();
  closeAdminProfile();
  openCatalogControl('orders');
}
function openAdminCatalogFromProfile() {
  if (!isH4sxAdminUser(orderAuth?.currentUser)) return syncAdminProfileUI();
  closeAdminProfile();
  openCatalogControl('settings');
}
function openAdminLeaderboardFromProfile() {
  if (!isH4sxAdminUser(orderAuth?.currentUser)) return syncAdminProfileUI();
  closeAdminProfile();
  openCatalogControl('leaderboard');
}
function openOrderAdmin(historyOnly = false) {
  closeOrderHistory();
  const modal = document.getElementById('order-admin-modal');
  modal?.classList.toggle('admin-history-mode', !!historyOnly);
  modal?.classList.add('show');
  syncOrderAdminUI();
  setDefaultManualOrderDate();
}

function quickOpenCatalogControl(tab = '') {
  const user = orderAuth?.currentUser;
  if (isH4sxAdminUser(user)) {
    openCatalogControl(tab);
    return;
  }
  const safeTab = ['products','games','promos','orders','livechat','security','leaderboard','settings','drafts','health','migration'].includes(tab) ? tab : '';
  window.open(safeTab ? ('catalog-control.htm?tab=' + encodeURIComponent(safeTab)) : 'catalog-control.htm', '_blank', 'noopener');
}
window.quickOpenCatalogControl = quickOpenCatalogControl;
document.addEventListener('keydown', e => {
  if ((e.altKey && (e.key === 'k' || e.key === 'K')) || (e.ctrlKey && e.shiftKey && (e.key === 'K' || e.key === 'k'))) {
    e.preventDefault();
    quickOpenCatalogControl();
  }
});

function openCatalogControl(tab = '') {
  const user = orderAuth?.currentUser;
  if (!isH4sxAdminUser(user)) {
    toast('Log masuk admin dahulu untuk urus katalog.', true);
    return;
  }
  const overlay = document.getElementById('catalog-control-overlay');
  const frame = document.getElementById('catalog-control-frame');
  if (!overlay || !frame) return;
  const allowedTabs = ['products','games','promos','orders','livechat','security','leaderboard','settings','drafts','health','migration'];
  const explicitTab = allowedTabs.includes(tab) ? tab : '';
  const isLoaded = frame.dataset.loaded === '1' && frame.getAttribute('src');
  if (!isLoaded) {
    const query = explicitTab ? ('?embedded=1&tab=' + encodeURIComponent(explicitTab) + '&v=20261229-google-auth-v1') : '?embedded=1&v=20261229-google-auth-v1';
    frame.src = 'catalog-control.htm' + query;
    frame.dataset.loaded = '1';
    frame.dataset.tab = explicitTab || 'last';
  } else if (explicitTab && frame.dataset.tab !== explicitTab) {
    frame.dataset.tab = explicitTab;
    try {
      frame.contentWindow?.postMessage({ type: 'h4sx:catalog-tab', tab: explicitTab }, location.origin);
    } catch {
      frame.src = 'catalog-control.htm?embedded=1&tab=' + encodeURIComponent(explicitTab) + '&v=20261229-google-auth-v1';
    }
  }
  overlay.hidden = false;
  requestAnimationFrame(() => overlay.classList.add('show'));
  document.body.style.overflow = 'hidden';
}

function closeCatalogControl() {
  const overlay = document.getElementById('catalog-control-overlay');
  if (!overlay) return;
  overlay.classList.remove('show');
  setTimeout(() => { overlay.hidden = true; }, 180);
  if (!document.getElementById('order-admin-modal')?.classList.contains('show')) document.body.style.overflow = '';
}
function closeOrderAdmin() {
  const modal = document.getElementById('order-admin-modal');
  modal?.classList.remove('show');
  modal?.classList.remove('admin-history-mode');
}
function syncOrderAdminUI() {
  const user = orderAuth?.currentUser;
  const isAdmin = isH4sxAdminUser(user);
  const login = document.getElementById('order-admin-login');
  const form = document.getElementById('order-admin-form-wrap');
  if (login) login.hidden = isAdmin;
  if (form) form.hidden = !isAdmin;
  const display = document.getElementById('order-admin-email-display');
  if (display) display.textContent = isAdmin ? (user?.email || '') : '';
  if (isAdmin) { loadAdminOrders(); loadVisitorDashboard(); loadCustomVote(); loadReviewShowcaseConfig(); }
  else { syncCustomVoteAdmin(customVoteConfig); syncReviewShowcaseAdmin(); }
}
async function adminOrderLogin(event) {
  event.preventDefault();
  if (!orderAuth) return toast('Firebase belum dapat dihubungkan.', true);
  try {
    await orderAuth.signInWithEmailAndPassword(document.getElementById('order-admin-email').value.trim(), document.getElementById('order-admin-password').value);
    document.getElementById('order-admin-password').value = '';
    syncOrderAdminUI(); toast('Admin berjaya log masuk.');
  } catch (error) { toast('Login gagal. Semak email atau password Firebase.', true); }
}
async function adminOrderLogout() {
  if (!window.confirm('Log keluar admin H4SX Store? Tekan Batal untuk kekal log masuk.')) return;
  await window.H4SXAdminSessions?.endCurrentSession();
  if (orderAuth) await orderAuth.signOut();
  syncOrderAdminUI();
}
function handleOrderImageFile(file) {
  if (!file || !file.type?.startsWith('image/')) return toast('Sila pilih fail gambar.', true);
  pendingOrderImageFile = file;
  const preview = document.getElementById('order-image-preview');
  if (preview) { preview.hidden = false; preview.innerHTML = '<img src="' + URL.createObjectURL(file) + '" alt="Preview gambar produk">'; }
}
function handleOrderImagePaste(event) {
  const item = [...(event.clipboardData?.items || [])].find(entry => entry.type.startsWith('image/'));
  if (!item) return toast('Clipboard tak ada gambar. Copy screenshot dulu.', true);
  event.preventDefault(); handleOrderImageFile(item.getAsFile());
}
async function uploadOrderImage(code) {
  if (!pendingOrderImageFile) return String(document.getElementById('manual-order-image').value || '').trim();
  // Storage Firebase boleh perlukan billing. Untuk kekal free, gambar clipboard
  // dikecilkan dan disimpan sebagai data URL dalam dokumen Firestore.
  const bitmap = await createImageBitmap(pendingOrderImageFile);
  const maxSide = 900;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.72));
  if (!blob) throw new Error('Gagal proses gambar');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob);
  });
  if (dataUrl.length > 700000) throw new Error('Gambar terlalu besar. Crop screenshot atau guna link gambar.');
  return dataUrl;
}
function resetManualOrderForm() {
  editingOrderCode = null; editingOriginalPhone = ''; editingOriginalUsername = ''; pendingOrderImageFile = null;
  const form = document.querySelector('#order-admin-form-wrap form'); if (form) form.reset();
  setDefaultManualOrderDate();
  const preview = document.getElementById('order-image-preview'); if (preview) { preview.hidden = true; preview.innerHTML = ''; }
  const code = document.getElementById('manual-order-code'); if (code) { code.readOnly = false; code.style.opacity = ''; }
  const cancel = document.getElementById('manual-order-cancel'); if (cancel) cancel.hidden = true;
  const save = document.getElementById('manual-order-save'); if (save) save.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan transaksi';
}
async function saveManualOrder(event) {
  event.preventDefault();
  if (!db || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Sila log masuk sebagai admin dahulu.', true);
  const code = editingOrderCode || normaliseOrderCode(document.getElementById('manual-order-code').value);
  if (!/^H4SX-[A-Z0-9]{4,}$/.test(code)) return toast('Gunakan format nombor transaksi: H4SX-AB12CD', true);
  let identity;
  try {
    identity = validateManualOrderIdentity(document.getElementById('manual-order-phone').value, document.getElementById('manual-order-username').value);
  } catch (error) { return toast(error.message, true); }
  try {
    const image = await uploadOrderImage(code);
    if (!image) return toast('Letak link gambar atau paste screenshot produk.', true);
    const data = {
      code,
      phoneMasked: identity.phone ? maskOrderPhone(identity.phone) : '',
      product: String(document.getElementById('manual-order-product').value || '').trim(),
      price: Number(document.getElementById('manual-order-price').value || 0),
      image,
      status: String(document.getElementById('manual-order-status').value || 'Dalam proses'),
      orderedAt: new Date(document.getElementById('manual-order-datetime').value).toISOString(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    const privateData = { phone:identity.phone, username:identity.username, updatedAt:firebase.firestore.FieldValue.serverTimestamp() };
    await Promise.all([
      db.collection('orders').doc(code).set(data, { merge:true }),
      db.collection('order_private').doc(code).set(privateData, { merge:true })
    ]);
    await Promise.all([
      updatePhoneLookup(identity.phone, code, editingOriginalPhone),
      updateUsernameLookup(identity.username, code, editingOriginalUsername)
    ]);
    resetManualOrderForm(); await loadAdminOrders(); toast('Transaksi ' + code + ' telah disimpan.');
  } catch (error) { console.error(error); toast(error.message || 'Tak dapat simpan transaksi. Semak Firestore Rules.', true); }
}
async function loadAdminOrders() {
  const box = document.getElementById('order-admin-list');
  if (!box || !db || !isH4sxAdminUser(orderAuth?.currentUser)) return;
  box.textContent = 'Loading transaksi...';
  try {
    const snap = await db.collection('orders').orderBy('updatedAt', 'desc').limit(30).get();
    if (snap.empty) { box.textContent = 'Belum ada transaksi.'; return; }
    box.innerHTML = snap.docs.map(doc => {
      const item = doc.data(); const picture = item.image ? '<img src="' + escapeHtml(item.image) + '" alt="">' : '<img alt="">';
      return '<div class="order-admin-row">' + picture + '<div><strong>' + escapeHtml(item.product || 'Produk') + '</strong><small>' + escapeHtml(doc.id) + ' · ' + escapeHtml(item.status || '') + '</small><small>RM' + Number(item.price || 0).toFixed(2) + '</small></div><div class="order-admin-row-actions"><button onclick="editManualOrder(\'' + escapeHtml(doc.id) + '\')"><i class="fa-solid fa-pen"></i></button><button onclick="deleteManualOrder(\'' + escapeHtml(doc.id) + '\')"><i class="fa-solid fa-trash"></i></button></div></div>';
    }).join('');
  } catch (error) { console.error(error); box.textContent = 'Tak dapat load. Pastikan Firestore Rules benarkan admin list orders.'; }
}
async function editManualOrder(code) {
  try {
    const [snap, privateSnap] = await Promise.all([db.collection('orders').doc(code).get(), db.collection('order_private').doc(code).get()]); if (!snap.exists) return toast('Transaksi tak dijumpai.', true);
    const item = snap.data(); editingOrderCode = code;
    document.getElementById('manual-order-code').value = code; document.getElementById('manual-order-code').readOnly = true; document.getElementById('manual-order-code').style.opacity = '.65';
    editingOriginalPhone = privateSnap.exists ? (privateSnap.data().phone || '') : '';
    editingOriginalUsername = privateSnap.exists ? (privateSnap.data().username || '') : '';
    document.getElementById('manual-order-phone').value = editingOriginalPhone; document.getElementById('manual-order-username').value = editingOriginalUsername; document.getElementById('manual-order-product').value = item.product || ''; document.getElementById('manual-order-price').value = item.price || ''; document.getElementById('manual-order-datetime').value = toDateTimeLocalValue(item.orderedAt || item.updatedAt); document.getElementById('manual-order-image').value = item.image || ''; document.getElementById('manual-order-status').value = item.status || 'Dalam proses';
    const preview = document.getElementById('order-image-preview'); if (preview && item.image) { preview.hidden = false; preview.innerHTML = '<img src="' + escapeHtml(item.image) + '" alt="Gambar semasa">'; }
    document.getElementById('manual-order-cancel').hidden = false; document.getElementById('manual-order-save').innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Update transaksi';
    document.querySelector('.order-form-grid')?.scrollIntoView({ behavior:'smooth', block:'center' });
  } catch(error) { toast('Tak dapat buka transaksi.', true); }
}
async function deleteManualOrder(code) {
  if (!confirm('Padam transaksi ' + code + '?')) return;
  try {
    const privateSnap = await db.collection('order_private').doc(code).get();
    await Promise.all([db.collection('orders').doc(code).delete(), db.collection('order_private').doc(code).delete()]);
    // Lookup hanya indeks carian; jangan biar ia menghalang transaksi utama dipadam.
    try {
      await Promise.all([
        removePhoneLookup(privateSnap.exists ? privateSnap.data().phone : '', code),
        removeUsernameLookup(privateSnap.exists ? privateSnap.data().username : '', code)
      ]);
    } catch (lookupError) { console.warn('Lookup cleanup skipped', lookupError); }
    await loadAdminOrders(); toast('Transaksi dipadam.');
  } catch(error) { console.error(error); toast('Tak dapat padam transaksi. Semak login admin dan Firestore Rules.', true); }
}
function getStoreVisitorId() {
  try {
    let id = localStorage.getItem(STORE_VISITOR_KEY);
    if (!id) { id = 'store-' + crypto.randomUUID(); localStorage.setItem(STORE_VISITOR_KEY, id); }
    return id;
  } catch (error) { return 'store-' + Math.random().toString(36).slice(2) + Date.now(); }
}
function getStoreVisitorFirstSeen() {
  try {
    let firstSeen = localStorage.getItem(STORE_VISITOR_FIRST_SEEN_KEY);
    if (!firstSeen) {
      firstSeen = new Date().toISOString();
      localStorage.setItem(STORE_VISITOR_FIRST_SEEN_KEY, firstSeen);
    }
    return firstSeen;
  } catch (error) { return new Date().toISOString(); }
}
async function recordStoreVisit(online = true) {
  if (!db) return;
  const id = getStoreVisitorId();
  const now = new Date().toISOString();
  const ref = db.collection('store_visits').doc(id);
  try {
    await ref.set({ page:'store', online, firstSeen:getStoreVisitorFirstSeen(), lastSeen:now, userAgent:String(navigator.userAgent || '').slice(0, 140) }, { merge:true });
  } catch (error) { console.warn('Visitor record skipped', error); }
}
async function loadVisitorDashboard() {
  const history = document.getElementById('visitor-history');
  if (!history || !db || !isH4sxAdminUser(orderAuth?.currentUser)) return;
  history.textContent = 'Loading sejarah pelawat...';
  try {
    const snap = await db.collection('store_visits').orderBy('lastSeen', 'desc').get();
    const visitors = snap.docs.map(doc => ({ id:doc.id, ...doc.data() }));
    const cutoff = Date.now() - 5 * 60 * 1000;
    const active = visitors.filter(item => new Date(item.lastSeen || 0).getTime() >= cutoff).length;
    document.getElementById('visitor-total').textContent = visitors.length;
    document.getElementById('visitor-active').textContent = active;
    if (!visitors.length) { history.textContent = 'Belum ada rekod pelawat.'; return; }
    history.innerHTML = visitors.slice(0, 40).map((item, index) => {
      const isLive = new Date(item.lastSeen || 0).getTime() >= cutoff;
      const date = new Date(item.lastSeen || item.firstSeen || 0);
      const time = Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ms-MY', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
      return '<div class="visitor-row"><div><strong>Pelawat #' + escapeHtml(item.id.slice(-6).toUpperCase()) + '</strong><small>Lawatan terakhir: ' + escapeHtml(time) + '</small></div><span class="' + (isLive ? 'visitor-live' : 'visitor-offline') + '">' + (isLive ? '● AKTIF' : 'OFFLINE') + '</span></div>';
    }).join('');
  } catch (error) { console.error(error); history.textContent = 'Tak dapat load. Pastikan Firestore Rules untuk store_visits telah ditambah.'; }
}
recordStoreVisit();
setInterval(() => recordStoreVisit(document.visibilityState !== 'hidden'), 60000);
document.addEventListener('visibilitychange', () => recordStoreVisit(document.visibilityState !== 'hidden'));
window.addEventListener('pagehide', () => {
  recordStoreVisit(false);
});
async function findOrder(event) {
  event.preventDefault();
  const box = document.getElementById('order-search-result');
  const search = String(document.getElementById('order-search-code').value || '').trim();
  const code = normaliseOrderCode(search);
  if (!search) return;
  if (!db) { box.innerHTML = '<div class="oh-empty is-error"><i class="fa-solid fa-plug-circle-xmark" aria-hidden="true"></i><strong>Sambungan tergendala</strong><span>Sistem transaksi belum dapat dihubungkan buat masa ini.</span></div>'; return; }
  box.innerHTML = '<div class="oh-empty is-loading"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i><strong>Mencari transaksi...</strong><span>Sila tunggu sebentar.</span></div>';
  try {
    let records = [];
    if (code.startsWith('H4SX-')) {
      const snap = await db.collection('orders').doc(code).get(); if (snap.exists) records = [{ code, ...snap.data() }];
    } else {
      const usernameSearch = !/^[+\d\s().-]+$/.test(search);
      const lookupId = usernameSearch ? await usernameLookupId(search) : await phoneLookupId(search);
      if (lookupId) {
        const lookup = await db.collection('order_lookups').doc(lookupId).get();
        const codes = lookup.exists ? (lookup.data().orderCodes || []) : [];
        const orders = await Promise.all(codes.map(orderCode => db.collection('orders').doc(orderCode).get()));
        records = orders.filter(snap => snap.exists).map(snap => ({ code:snap.id, ...snap.data(), usernameSearch }));
      }
    }
    if (!records.length) { box.innerHTML = '<div class="oh-empty is-error"><i class="fa-solid fa-magnifying-glass-minus" aria-hidden="true"></i><strong>Transaksi tidak dijumpai</strong><span>Semak semula nombor transaksi, username atau nombor WhatsApp dengan admin.</span></div>'; return; }
    box.innerHTML = records.map(item => {
      const thumb = item.image
        ? '<div class="oh-result-thumb"><img src="' + escapeHtml(item.image) + '" alt="Produk" onerror="this.parentElement.innerHTML=\'<i class=&quot;fa-solid fa-box-open&quot;></i>\'"></div>'
        : '<div class="oh-result-thumb"><i class="fa-solid fa-box-open" aria-hidden="true"></i></div>';
      const invoiceCode = escapeHtml(item.code || '');
      const status = item.status || 'Dalam proses';
      const statusLower = status.toLowerCase();
      const statusClass = statusLower.replace(/\s+/g, '-');
      const statusTone = /siap|selesai|completed|berjaya/.test(statusLower)
        ? 'is-done'
        : /batal|cancel|gagal|reject/.test(statusLower)
          ? 'is-cancel'
          : /sah|proses|pending|tunggu/.test(statusLower)
            ? 'is-pending'
            : 'is-info';
      const statusIcon = statusTone === 'is-done'
        ? 'fa-circle-check'
        : statusTone === 'is-cancel'
          ? 'fa-circle-xmark'
          : statusTone === 'is-pending'
            ? 'fa-clock'
            : 'fa-circle-info';
      const identityLabel = item.usernameSearch ? 'Username' : 'WhatsApp';
      const identityVal = item.usernameSearch ? escapeHtml(search.replace(/^@/, '')) : escapeHtml(item.phoneMasked || 'Tidak diberikan');
      const timeText = escapeHtml(formatOrderTimestamp(item.orderedAt || item.updatedAt));
      const amountText = 'RM' + Number(item.price || 0).toFixed(2);
      return '<article class="order-result-card oh-result-card">'
        + '<div class="oh-result-top">'
        + thumb
        + '<div class="oh-result-head">'
        + '<div class="oh-result-title-row">'
        + '<strong>' + escapeHtml(item.product || 'Produk') + '</strong>'
        + '<span class="order-status status-' + escapeHtml(statusClass) + ' ' + statusTone + '"><i class="fa-solid ' + statusIcon + '" aria-hidden="true"></i>' + escapeHtml(status) + '</span>'
        + '</div>'
        + '<div class="order-invoice-line"><span class="oh-code-chip"><small>ID</small><b>' + invoiceCode + '</b></span><button class="order-copy-code" type="button" data-code="' + invoiceCode + '" onclick="copyInvoiceCode(this.dataset.code,this)" aria-label="Salin nombor transaksi"><i class="fa-regular fa-copy"></i><span>Copy</span></button></div>'
        + '</div>'
        + '</div>'
        + '<div class="oh-meta-grid">'
        + '<div class="oh-meta-item"><span><i class="fa-brands fa-' + (item.usernameSearch ? 'roblox' : 'whatsapp') + '" aria-hidden="true"></i> ' + identityLabel + '</span><strong>' + identityVal + '</strong></div>'
        + '<div class="oh-meta-item"><span><i class="fa-regular fa-calendar" aria-hidden="true"></i> Tarikh &amp; Masa</span><strong>' + timeText + '</strong></div>'
        + '<div class="oh-meta-item is-total"><span><i class="fa-solid fa-wallet" aria-hidden="true"></i> Jumlah</span><strong>' + amountText + '</strong></div>'
        + '</div>'
        + '</article>';
    }).join('');
  } catch (error) { console.error(error); box.innerHTML = '<div class="oh-empty is-error"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><strong>Tak dapat semak sekarang</strong><span>Sila cuba lagi sebentar lagi atau terus hubungi admin.</span></div>'; }
}

async function copyInvoiceCode(code, button) {
  const value = normaliseOrderCode(code);
  if (!value) return toast('Nombor transaksi tidak tersedia.', true);
  const copied = await copyTextWithFallback(value);
  if (!copied) return toast('Tak dapat salin nombor transaksi.', true);
  toast('Nombor transaksi ' + value + ' berjaya disalin!');
  if (!button) return;
  const label = button.querySelector('span');
  const icon = button.querySelector('i');
  if (label) label.textContent = 'Copied';
  if (icon) icon.className = 'fa-solid fa-check';
  button.classList.add('copied');
  setTimeout(() => {
    if (label) label.textContent = 'Copy';
    if (icon) icon.className = 'fa-regular fa-copy';
    button.classList.remove('copied');
  }, 1600);
}
if (orderAuth) orderAuth.onAuthStateChanged(() => {
  syncOrderAdminUI();
  syncAdminProfileUI();
  syncReviewNavVisibility();
  window.H4SXAdminSessions?.bind({
    user:orderAuth.currentUser, signOut:() => orderAuth.signOut(),
    watchRevocations:callback => db.collection('config').doc('admin_session_security').onSnapshot(snapshot => callback(snapshot.data() || {}), () => {})
  });
});

function fixMojibakeText(value) {
  let text = String(value ?? '');
  if (!text) return '';
  if (/[\u00c3\u00c2\u00e2\u00f0]/.test(text)) {
    try {
      const bytes = Uint8Array.from([...text].map(ch => ch.charCodeAt(0) & 255));
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const oldBad = (text.match(/[\u00c3\u00c2\u00e2\u00f0\ufffd]/g) || []).length;
      const newBad = (decoded.match(/[\u00c3\u00c2\u00e2\u00f0\ufffd]/g) || []).length;
      if (decoded && newBad < oldBad) text = decoded;
    } catch(e) {}
  }
  return text
    .replace(/\u00e2\u20ac\u201d/g, '-')
    .replace(/\u00e2\u20ac\u201c/g, '-')
    .replace(/\u00e2\u20ac\u02dc|\u00e2\u20ac\u2122/g, "'")
    .replace(/\u00e2\u20ac\u0153|\u00e2\u20ac\u009d/g, '"')
    .replace(/\u00e2\u20ac\u00a6/g, '...')
    .replace(/\u00c2\u00a0/g, ' ')
    .replace(/\u00c2 /g, ' ')
    .replace(/\u00c2/g, '')
    .replace(/\u00ef\u00bf\u00bd/g, '');
}
function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = cleanUiMojibakeText(fixMojibakeText(str));
  return d.innerHTML;
}
function clampRating(value) {
  const n = parseInt(value, 10);
  return Math.min(5, Math.max(1, Number.isFinite(n) ? n : 5));
}
function warnaHexSah(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
}
function badgeStyle(data = {}) {
  const c1 = warnaHexSah(data.badgeColor, '#2fa8e0');
  const c2 = warnaHexSah(data.badgeColor2, '#7c3aed');
  const text = warnaHexSah(data.badgeTextColor, '#ffffff');
  const glow = warnaHexSah(data.badgeGlowColor, c1);
  const gradient = data.badgeGradient !== false;
  const bg = gradient ? `linear-gradient(120deg, ${c1}, ${c2}, ${c1})` : c1;
  return `background:${bg}; color:${text}; --badge-glow:${glow}; box-shadow:0 4px 16px -8px ${glow}, inset 0 1px 0 rgba(255,255,255,.26); border:none;`;
}
function reviewPresentation() {
  if (!window.H4ReviewPresentation) throw new Error('Review presentation helpers are unavailable.');
  return window.H4ReviewPresentation;
}
  function reviewIdentityMedalStyle(data = {}) {
    const c1 = warnaHexSah(data.medalColor, '#f0a500');
    const c2 = warnaHexSah(data.medalColor2, '#e05252');
    const text = warnaHexSah(data.medalTextColor, '#ffffff');
    const glow = warnaHexSah(data.medalGlowColor, c1);
    const gradient = data.medalGradient !== false;
    const rainbow = data.medalRainbow === true;
    const outline = data.medalOutline === true;
    const bg = rainbow
      ? 'linear-gradient(90deg,#ff3158,#ff9f1c,#ffe600,#20d67b,#19bfff,#6558ff,#d946ef,#ff3158)'
      : (gradient ? `linear-gradient(120deg, ${c1}, ${c2}, ${c1})` : c1);
    const border = outline ? `1.5px solid ${rainbow ? '#7c3aed' : glow}` : '1px solid rgba(255,255,255,.48)';
    return `background:${bg}; background-size:${rainbow ? '400% 100%' : '230% 230%'}; color:${text}; --medal-glow:${rainbow ? '#7c3aed' : glow}; border:${border}; box-shadow:0 5px 18px -9px ${rainbow ? '#7c3aed' : glow}, inset 0 1px 0 rgba(255,255,255,.28);`;
  }
  function reviewIdentityProfileImageUrl(data = {}) {
    return reviewPresentation().profileImageUrl(data);
  }
function reviewIdentityCheck(data = {}) {
  if (data.customCheckEnabled !== true) return '';
  const color = warnaHexSah(data.customCheckColor, '#0284c7');
  const gif = data.customCheckType === 'gif' ? customNameEmojiHTML(data.customCheckGif) : '';
  return '<span class="review-identity-check' + (gif ? ' is-gif' : '') + '" style="--check-color:' + color + ';zoom:' + (Number.isFinite(Number(data.customCheckSize)) && Number(data.customCheckSize) > 0 ? Math.max(70, Math.min(200, Number(data.customCheckSize))) / 100 : 1) + '" title="Disahkan H4SX" aria-label="Disahkan H4SX"><i class="fa-solid fa-check"></i>' + gif + '</span>';
}
function reviewIdentityRole(data = {}) {
  const isOfficial = reviewPresentation().isOfficialAdmin(data);
  const customBadge = reviewPresentation().badgeMarkup(data, customNameEmojiHTML(data.badgeEmoji));
  const defaultRole = !customBadge
    ? (isOfficial
        ? '<span class="review-identity-role is-animated" style="background:linear-gradient(120deg,#2fa8e0,#0f2a45,#2fa8e0);background-size:230% 230%;color:#fff;border:none;">ADMIN RASMI</span>'
        : (data.hideVerifiedBadge === true ? '' : '<span class="rv-verified-role">Verified</span>'))
    : '';
  const approvedRoleText = (data.approvedRoleGranted === true && data.approvedRoleRemoved !== true)
    ? (String(data.approvedRoleText || '').trim().slice(0, 24) || 'DILULUSKAN')
    : '';
  const approvedRole = approvedRoleText
    ? '<span class="rv-approved-role">' + escapeHtml(approvedRoleText) + '</span>'
    : '';
  const websiteBadge = data.verifiedOrder === true
    ? '<span class="rv-website-role"><i class="fa-solid fa-globe" aria-hidden="true"></i> Beli dari Website</span>'
    : '';
  const purchasedItemText = String(data.purchasedItem || '').trim().slice(0, 120);
  const purchasedItemBadge = purchasedItemText
    ? '<span class="rv-website-role" style="background:#eef6ff;border:1px solid #bfdbfe;color:#0369a1;"><i class="fa-solid fa-bag-shopping" aria-hidden="true"></i> Order: ' + escapeHtml(purchasedItemText) + '</span>'
    : '';
  const medalText = String(data.medalText || '').trim();
  const medal = medalText ? '<span class="review-identity-medal' + (data.medalAnimated !== false || data.medalRainbow === true ? ' is-animated' : '') + '" style="' + reviewIdentityMedalStyle(data) + '">' + customNameEmojiHTML(data.medalEmoji) + escapeHtml(medalText) + '</span>' : '';
  return medal + customBadge + defaultRole + approvedRole + websiteBadge + purchasedItemBadge;
}

function toReviewTime(value) {
  if (!value) return flagOn(currentStoreConfig?.hide_review_times) ? '' : 'Baru sahaja';
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return flagOn(currentStoreConfig?.hide_review_times) ? '' : 'Baru sahaja';
  if (flagOn(currentStoreConfig?.hide_review_times)) {
    return date.toLocaleDateString('ms-MY', { day:'numeric', month:'short', year:'numeric' });
  }
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return 'Baru sahaja';
  if (seconds < 3600) return Math.floor(seconds / 60) + ' minit yang lalu';
  if (seconds < 86400) return Math.floor(seconds / 3600) + ' jam yang lalu';
  if (seconds < 2592000) return Math.floor(seconds / 86400) + ' hari yang lalu';
  return date.toLocaleDateString('ms-MY', { day:'numeric', month:'short', year:'numeric' });
}
let unsubscribeReviews = null;
let latestReviewStatsData = [];
function reviewRecordTime(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  const time = new Date(value || '').getTime();
  return Number.isFinite(time) ? time : 0;
}
function publicReviewRecords(list = []) {
  return list.filter(item => !['hidden', 'rejected', 'pending', 'trash'].includes(String(item.moderationStatus || 'published').trim().toLowerCase()));
}
function orderedReviewShowcaseRecords(list = []) {
  return publicReviewRecords(list).slice().sort((a, b) => {
    const priority = Number(b.pinned === true) - Number(a.pinned === true);
    if (priority) return priority;
    if (a.pinned === true) {
      const pinnedTime = reviewRecordTime(b.pinnedAt) - reviewRecordTime(a.pinnedAt);
      if (pinnedTime) return pinnedTime;
    }
    return reviewRecordTime(b.diciptaPada || b.timestamp || b.date) - reviewRecordTime(a.diciptaPada || a.timestamp || a.date);
  });
}
function uniqueReviewRecords(list = []) {
  const seen = new Set();
  return list.filter(item => {
    const time = reviewRecordTime(item.diciptaPada || item.timestamp || item.date);
    // Only collapse exact duplicates submitted in the same minute. Older legitimate reviews stay untouched.
    if (!time) return true;
    const key = [
      String(item.nama || item.name || '').trim().toLowerCase(),
      Number(item.bintang ?? item.rating ?? 0),
      String(item.ulasan || item.komen || item.comment || item.feedback || '').trim().toLowerCase(),
      Math.floor(time / 60000)
    ].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function isReviewMaintenanceActive(config = currentStoreConfig) {
  return flagOn(config.review_maintenance)
    || flagOn(config.maintenance_review)
    || flagOn(config.ulasan_maintenance)
    || flagOn(config.reviews_maintenance);
}
function shouldHideReviewTime(item = {}) {
  return item?.hideReviewTime === true;
}
function isReviewAreaVisible(config = currentStoreConfig) {
  const value = config.reviews_section_visible ?? config.review_section_visible ?? config.show_reviews_section;
  return value === undefined ? true : !flagOff(value);
}
function applyReviewAreaVisibility() {
  const section = document.getElementById('reviews');
  if (!section) return true;
  const visible = isReviewAreaVisible();
  section.classList.toggle('reviews-actions-only', !visible);
  section.setAttribute('data-review-content-visible', visible ? 'true' : 'false');
  if (!visible) {
    clearReviewShowcaseTimer();
    hideReviewShowcasePopup();
    if (unsubscribeReviews) {
      unsubscribeReviews();
      unsubscribeReviews = null;
    }
  }
  return visible;
}
function showReviewMaintenanceNotice() {
  const grid = document.getElementById('testi-grid');
  if (!grid) return;
  clearReviewShowcaseTimer();
  hideReviewShowcasePopup();
  grid.hidden = false;
  grid.classList.remove('review-showcase-grid');
  const message = currentStoreConfig.review_maintenance_message
    || currentStoreConfig.review_maintenance_msg
    || 'Feature ulasan sedang diproses dan dikemas semula. Kemungkinan besar sistem ulasan akan berfungsi kembali dalam sekitar 2 hari lagi.';
  const notice = document.createElement('div');
  notice.className = 'testi-loading review-maintenance-box';
  const icon = document.createElement('i');
  icon.className = 'fa-solid fa-screwdriver-wrench';
  icon.setAttribute('aria-hidden', 'true');
  icon.style.marginRight = '8px';
  const messageEl = document.createElement('span');
  window.H4SXClosureMessage.render(messageEl, message);
  notice.append(icon, messageEl);
  grid.replaceChildren(notice);
}
function updateMainReviewStats(list = []) {
  const avgEl = document.getElementById('mainReviewAverage');
  const countEl = document.getElementById('mainReviewCount');
  const starsEl = document.getElementById('mainReviewStars');
  if (!avgEl || !countEl || !starsEl) return;

  const ratings = list
    .filter(item => item.hideRating !== true)
    .map(item => Number.parseInt(item.bintang ?? item.rating, 10))
    .filter(value => Number.isFinite(value) && value >= 1 && value <= 5);
  const count = ratings.length;
  const avg = count ? ratings.reduce((sum, value) => sum + value, 0) / count : 0;
  const roundedStars = Math.round(avg);

  if (!count) {
    avgEl.textContent = 'Belum ada';
    countEl.textContent = list.length ? String(list.length) : 'Belum ada';
    starsEl.classList.add('review-summary-pending');
    starsEl.textContent = 'Rating akan dipaparkan di sini';
    return;
  }
  starsEl.classList.remove('review-summary-pending');

  avgEl.textContent = count ? avg.toFixed(1) : '—';
  countEl.textContent = String(list.length);
  starsEl.innerHTML = Array(5).fill(0).map((_, i) =>
    '<i class="fa-solid fa-star" style="color:' + (i < roundedStars ? '#fbbf24' : 'rgba(148,163,184,.42)') + '"></i>'
  ).join('');
}
function refreshReviewMaintenanceUi() {
  if (!applyReviewAreaVisibility()) return;
  if (isReviewMaintenanceActive()) {
    showReviewMaintenanceNotice();
    if (isReviewsViewOpen()) renderReviewsView(true);
    return;
  }
  const grid = document.getElementById('testi-grid');
  const showingNotice = !!grid?.querySelector('.review-maintenance-box');
  if (showingNotice && latestReviewStatsData.length) {
    renderReviews(latestReviewStatsData);
  } else if (showingNotice && !unsubscribeReviews) {
    loadReviews();
  }
}
async function loadReviews() {
  const grid = document.getElementById('testi-grid');
  reviewsLoadAttempted = true;
  if (!kedaiConfigLoaded) {
    if (grid) grid.innerHTML = '<div class="testi-loading"><i class="fa-solid fa-spinner fa-spin" style="margin-right:8px"></i>Checking review status...</div>';
    await checkStore();
  }
  if (!applyReviewAreaVisibility()) return;
  if (unsubscribeReviews) { unsubscribeReviews(); unsubscribeReviews = null; }
  let active = true;
  let fetching = false;
  const loadPublicReviews = async (forceFresh = false) => {
    if (fetching) return { ok: false, count: latestReviewStatsData.length };
    fetching = true;
    const prevCount = latestReviewStatsData.length;
    try {
      const url = forceFresh ? `/api/review-submit?publicReviews=1&_t=${Date.now()}` : '/api/review-submit?publicReviews=1';
      const response = await fetch(url, { cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!active) return { ok: false, count: prevCount };
      if (!response.ok || !Array.isArray(payload.reviews)) {
        throw new Error(payload.error || 'Gagal memuatkan ulasan.');
      }
      const data = uniqueReviewRecords(orderedReviewShowcaseRecords(payload.reviews));
      latestReviewStatsData = data;
      updateMainReviewStats(data);
      if (isReviewMaintenanceActive()) {
        if (isReviewsViewOpen()) renderReviewsView(true, reviewsViewShown);
        return { ok: true, count: data.length, diff: data.length - prevCount };
      }
      renderReviews(data);
      renderHomeTopReviews(data);
      if (isReviewsViewOpen()) renderReviewsView(true, Math.max(reviewsViewShown || 0, 12));
      setTimeout(initScrollReveal, 100);
      return { ok: true, count: data.length, diff: data.length - prevCount };
    } catch (error) {
      if (!active) return { ok: false, count: prevCount };
      console.error('Public reviews fetch error:', error);
      if (!latestReviewStatsData.length) {
        updateMainReviewStats([]);
        if (grid) grid.innerHTML = '<div class="testi-loading">Ulasan belum dapat dimuat.</div>';
      }
      return { ok: false, count: prevCount };
    } finally {
      fetching = false;
    }
  };
  window.H4SXReloadPublicReviews = loadPublicReviews;
  loadPublicReviews(true);
  const onVisibleRefresh = () => {
    if (!document.hidden && active && isReviewsViewOpen()) loadPublicReviews(true);
  };
  document.addEventListener('visibilitychange', onVisibleRefresh);
  const refreshTimer = setInterval(() => {
    if (!document.hidden && active) loadPublicReviews(true);
  }, 25000);
  unsubscribeReviews = () => {
    active = false;
    clearInterval(refreshTimer);
    document.removeEventListener('visibilitychange', onVisibleRefresh);
    if (window.H4SXReloadPublicReviews === loadPublicReviews) window.H4SXReloadPublicReviews = null;
  };
}
async function refreshReviewsSection(button) {
  const icon = button?.querySelector('i');
  if (button) button.disabled = true;
  if (icon) icon.classList.add('fa-spin');
  try {
    if (typeof window.H4SXReloadPublicReviews !== 'function') {
      await loadReviews();
      if (typeof toast === 'function') toast('Ulasan dikemas kini!');
      return;
    }
    const res = await window.H4SXReloadPublicReviews(true);
    if (typeof toast === 'function') {
      if (!res?.ok) toast('Gagal menyemak ulasan baharu.', true);
      else if (res.diff > 0) toast(`${res.diff} ulasan baharu masuk!`);
      else toast('Ulasan sudah terkini.');
    }
  } finally {
    if (button) button.disabled = false;
    if (icon) icon.classList.remove('fa-spin');
  }
}
window.refreshReviewsSection = refreshReviewsSection;
function clearReviewShowcaseTimer() {
  if (reviewShowcaseTimer) clearTimeout(reviewShowcaseTimer);
  reviewShowcaseTimer = null;
}

function getStoredReviewPopupPosition() {
  try {
    const value = JSON.parse(localStorage.getItem(REVIEW_SHOWCASE_POSITION_KEY) || 'null');
    return Number.isFinite(value?.left) && Number.isFinite(value?.top) ? value : null;
  } catch (error) {
    return null;
  }
}

function applyReviewPopupDefaultPosition() {
  const popup = document.getElementById('review-showcase-popup');
  if (!popup || getStoredReviewPopupPosition()) return;
  popup.classList.remove('position-top-left', 'position-top-right', 'position-bottom-left', 'position-bottom-right', 'has-custom-position');
  popup.classList.add('position-' + reviewShowcaseConfig.position);
  popup.style.left = '';
  popup.style.top = '';
}

function restoreReviewPopupPosition(popup) {
  const saved = getStoredReviewPopupPosition();
  if (!saved) {
    applyReviewPopupDefaultPosition();
    return;
  }
  popup.classList.add('has-custom-position');
  popup.style.left = saved.left + 'px';
  popup.style.top = saved.top + 'px';
  requestAnimationFrame(clampReviewPopupToViewport);
}

function getReviewShowcasePopup() {
  let popup = document.getElementById('review-showcase-popup');
  if (popup) return popup;
  popup = document.createElement('div');
  popup.id = 'review-showcase-popup';
  popup.className = 'review-showcase-popup';
  popup.classList.toggle('is-compact', reviewShowcaseCompact);
  popup.setAttribute('aria-live', 'polite');
  document.body.appendChild(popup);
  restoreReviewPopupPosition(popup);
  popup.addEventListener('mouseenter', () => {
    clearReviewShowcaseTimer();
    popup.classList.add('is-hover-paused');
  });
  popup.addEventListener('mouseleave', () => {
    popup.classList.remove('is-hover-paused');
    renderReviews(latestReviewStatsData);
  });
  popup.addEventListener('focusin', () => {
    clearReviewShowcaseTimer();
    popup.classList.add('is-hover-paused');
  });
  popup.addEventListener('focusout', () => {
    if (!popup.contains(document.activeElement)) {
      popup.classList.remove('is-hover-paused');
      renderReviews(latestReviewStatsData);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && document.getElementById('review-showcase-popup')?.classList.contains('is-visible')) {
      reviewShowcaseDismissed = true;
      clearReviewShowcaseTimer();
      hideReviewShowcasePopup();
    }
  });
  let swipeStartX = null, swipeStartY = null;
  popup.addEventListener('touchstart', event => {
    if (event.touches.length !== 1 || event.target.closest('.review-popup-drag, .review-popup-controls')) return;
    swipeStartX = event.touches[0].clientX;
    swipeStartY = event.touches[0].clientY;
  }, { passive:true });
  popup.addEventListener('touchend', event => {
    if (swipeStartX == null) return;
    const dx = event.changedTouches[0].clientX - swipeStartX;
    const dy = event.changedTouches[0].clientY - swipeStartY;
    swipeStartX = swipeStartY = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.4 * Math.abs(dy)) changeReviewShowcase(dx < 0 ? 1 : -1);
  }, { passive:true });
  popup.addEventListener('click', event => {
    if (event.target.closest('.review-popup-close')) {
      event.preventDefault();
      reviewShowcaseDismissed = true;
      clearReviewShowcaseTimer();
      hideReviewShowcasePopup();
      return;
    }

    // Navigasi hanya melalui butang Review supaya kawalan lain tidak tersalah tekan.
    if (event.target.closest('.review-popup-drag, .review-popup-controls, .message-link')) return;
  });
  popup.addEventListener('pointerdown', startReviewPopupDrag);
  window.addEventListener('resize', clampReviewPopupToViewport);
  return popup;
}

function clampReviewPopupToViewport() {
  const popup = document.getElementById('review-showcase-popup');
  if (!popup || !popup.classList.contains('has-custom-position')) return;
  const rect = popup.getBoundingClientRect();
  const margin = 8;
  popup.style.left = Math.min(Math.max(margin, rect.left), Math.max(margin, window.innerWidth - rect.width - margin)) + 'px';
  popup.style.top = Math.min(Math.max(margin, rect.top), Math.max(margin, window.innerHeight - rect.height - margin)) + 'px';
}

function startReviewPopupDrag(event) {
  const handle = event.target.closest('.review-popup-drag');
  if (!handle || event.button > 0) return;
  const popup = event.currentTarget;
  const rect = popup.getBoundingClientRect();
  const offsetX = event.clientX - rect.left;
  const offsetY = event.clientY - rect.top;
  const margin = 8;
  popup.classList.add('is-dragging', 'has-custom-position');
  popup.style.left = rect.left + 'px';
  popup.style.top = rect.top + 'px';
  handle.setPointerCapture?.(event.pointerId);
  event.preventDefault();

  const move = moveEvent => {
    const maxLeft = Math.max(margin, window.innerWidth - popup.offsetWidth - margin);
    const maxTop = Math.max(margin, window.innerHeight - popup.offsetHeight - margin);
    popup.style.left = Math.min(Math.max(margin, moveEvent.clientX - offsetX), maxLeft) + 'px';
    popup.style.top = Math.min(Math.max(margin, moveEvent.clientY - offsetY), maxTop) + 'px';
  };
  const stop = () => {
    popup.classList.remove('is-dragging');
    const finalRect = popup.getBoundingClientRect();
    try {
      localStorage.setItem(REVIEW_SHOWCASE_POSITION_KEY, JSON.stringify({ left:Math.round(finalRect.left), top:Math.round(finalRect.top) }));
    } catch (error) {}
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

function hideReviewShowcasePopup() {
  const popup = document.getElementById('review-showcase-popup');
  if (popup) popup.classList.remove('is-visible');
}

function showReviewShowcasePopup(item, total) {
  if (reviewShowcaseDismissed) return;
  const popup = getReviewShowcasePopup();
  const announcementConfig = reviewAnnouncementConfig(item);
  popup.classList.toggle('is-announcement', announcementConfig.enabled);
  popup.style.setProperty('--announcement-bg', announcementConfig.background);
  popup.style.setProperty('--announcement-border', announcementConfig.border);
  popup.style.setProperty('--announcement-label-bg', announcementConfig.labelColor);
  popup.style.setProperty('--announcement-label-text', announcementConfig.labelTextColor);
  const rating = clampRating(item.bintang ?? item.rating);
  const name = item.nama || item.name || 'Pelanggan';
  const text = (item.ulasan || item.komen || item.comment || item.feedback || 'Memberikan rating kepada H4SX STORE.').replace(/^cdg\s*[-:]\s*/i, '');
  const initials = name.split(' ').map(word => word[0]).join('').toUpperCase().slice(0, 2) || '?';
  const officialAdminReview = reviewPresentation().isOfficialAdmin(item);
  const profileImageUrl = reviewIdentityProfileImageUrl(item);
  const useCuteAnimal = !profileImageUrl && reviewPresentation().hasOnlyAutoEmoji?.(item) && typeof reviewPresentation().animalAvatarDataUrl === 'function';
  const avatar = profileImageUrl
    ? '<img src="' + escapeHtml(profileImageUrl) + '" style="' + window.H4ReviewMedia.profileZoomStyle(item.profileZoom ?? 100,item.profileOffsetY ?? 0) + '" alt="' + (officialAdminReview ? 'H4SX Admin' : 'Profil ' + escapeHtml(name)) + '">'
    : useCuteAnimal
      ? '<img src="' + reviewPresentation().animalAvatarDataUrl(name) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" alt="Avatar ' + escapeHtml(name) + '">'
      : escapeHtml(item.emojiProfil || initials);
  const avatarStyle = (!useCuteAnimal && item.warnaProfil) ? ' style="background:' + escapeHtml(item.warnaProfil) + '"' : '';
  const roleMarkup = reviewIdentityRole(item);
  const stars = Array(5).fill(0).map((_, index) => '<i class="fa-solid fa-star" style="color:' + (index < rating ? '#fbbf24' : 'rgba(148,163,184,.38)') + '"></i>').join('');
  const videoButton=item.feedbackVideo?'<button id="review-popup-video" type="button" title="Lihat video feedback" aria-label="Lihat video feedback"><i class="fa-solid fa-video"></i></button>':'';
  const imageButton = item.feedbackImg ? '<button id="review-popup-image" type="button" title="Lihat gambar ulasan" aria-label="Lihat gambar ulasan"><i class="fa-solid fa-image"></i></button>' : '';
  const pauseIcon = reviewShowcasePaused ? 'fa-play' : 'fa-pause';
  const pauseLabel = reviewShowcasePaused ? 'Sambung automatik' : 'Pause automatik';
  const sizeIcon = reviewShowcaseCompact ? 'fa-expand' : 'fa-window-minimize';
  const sizeLabel = reviewShowcaseCompact ? 'Besarkan notis' : 'Kecilkan notis';
  const itemBought = String(item.itemDibeli || '').replace(/\s+/g, ' ').trim();
  const longText = Array.from(text).length > 80;
  reviewShowcaseTextExpanded = false;
  const readMore = longText ? '<button class="review-popup-more" type="button" aria-expanded="false" onclick="toggleReviewPopupText()">Baca lagi</button>' : '';

  popup.classList.remove('is-visible', 'is-leaving');
  popup.classList.toggle('is-paused', reviewShowcasePaused);
  popup.classList.toggle('is-compact', reviewShowcaseCompact);
  popup.classList.toggle('text-expanded', reviewShowcaseTextExpanded);
  popup.style.setProperty('--review-popup-duration', reviewShowcaseConfig.intervalSeconds + 's');
  popup.innerHTML = '<div class="review-popup-head">' +
    '<span class="review-popup-kicker"><i></i> ULASAN BARU</span>' +
    '<b class="review-popup-counter">' + (reviewShowcaseIndex + 1) + '/' + total + '</b>' +
    '<button class="review-popup-drag" type="button" title="Gerakkan notis" aria-label="Gerakkan notis"><i class="fa-solid fa-up-down-left-right"></i></button>' +
    '<button class="review-popup-close" type="button" title="Tutup notis" aria-label="Tutup notis"><i class="fa-solid fa-xmark"></i></button>' +
    '</div>' +
    '<div class="review-popup-link">' +
    '<span class="review-popup-avatar' + (officialAdminReview ? ' is-official-admin' : '') + '"' + avatarStyle + '>' + avatar + (officialAdminReview ? '<span class="rv-avatar-shield" aria-label="Admin rasmi"><i class="fa-solid fa-shield-halved"></i></span>' : '') + '</span>' +
    '<span class="review-popup-copy">' +
    reviewAnnouncementLabel(announcementConfig) + (item.identityBackplateEnabled === true ? '<span class="review-identity-backplate" style="' + reviewIdentityBackplateStyle(item) + '">' : '') + '<span class="review-popup-name">' + customNameEmojiHTML(item.nameEmoji) + reviewPresentation().nameMarkup(item, name, officialAdminReview) + reviewIdentityCheck(item) + '</span>' + (roleMarkup ? '<span class="review-popup-roles">' + roleMarkup + '</span>' : '') + (itemBought ? '<span class="review-popup-item-bought"><i class="fa-solid fa-bag-shopping"></i> ' + escapeHtml(itemBought) + '</span>' : '') + (item.identityBackplateEnabled === true ? '</span>' : '') + (item.hideRating === true ? '' : '<span class="review-popup-stars">' + stars + '</span>') + (item.announcementGifEnabled !== false && item.announcementGif ? '<span class="review-popup-announcement" style="--announcement-gif-size:' + reviewAnnouncementGifSize(item.announcementGifSize) * 0.32 + 'px" aria-label="GIF pengumuman">' + reviewAnnouncementGifHTML(item.announcementGif) + '</span>' : '') +
    '<span class="review-popup-text">' + formatReviewMessageText(text) + '</span>' + readMore + (shouldHideReviewTime(item) ? '' : '<small>' + toReviewTime(item.diciptaPada || item.timestamp || item.date) + '</small>') + reviewAnnouncementAction(announcementConfig) + '</span></div>' +
    '<span class="review-popup-controls">' + imageButton + videoButton +
    '<button class="review-popup-open" type="button" onclick="openReviewShowcaseWebsite()" title="Buka H4SX Review" aria-label="Buka H4SX Review"><i class="fa-solid fa-arrow-up-right-from-square"></i><span>Review</span></button>' +
    (total > 1 ? '<button type="button" onclick="toggleReviewShowcasePause()" title="' + pauseLabel + '" aria-label="' + pauseLabel + '"><i class="fa-solid ' + pauseIcon + '"></i></button>' : '') +
    '<button type="button" onclick="toggleReviewShowcaseSize()" title="' + sizeLabel + '" aria-label="' + sizeLabel + '"><i class="fa-solid ' + sizeIcon + '"></i></button>' +
    (total > 1 ? '<button type="button" onclick="changeReviewShowcase(-1)" title="Ulasan sebelumnya" aria-label="Ulasan sebelumnya"><i class="fa-solid fa-chevron-left"></i></button><button type="button" onclick="changeReviewShowcase(1)" title="Ulasan seterusnya" aria-label="Ulasan seterusnya"><i class="fa-solid fa-chevron-right"></i></button>' : '') + '</span>' +
    '<span class="review-popup-progress"></span>';
  popup.querySelector('.review-announcement-action')?.addEventListener('click', event => event.stopPropagation());
  void popup.offsetWidth;
  popup.classList.add('is-visible');
  document.getElementById('review-popup-video')?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();window.H4ReviewMedia.showFeedbackVideo(item.id);});
  document.getElementById('review-popup-image')?.addEventListener('click', event => {
    event.preventDefault();
    openTestimonialImage(item.feedbackImg);
  });
}

function scheduleReviewShowcase(list) {
  clearReviewShowcaseTimer();
  if (reviewShowcaseDismissed || reviewShowcasePaused || !reviewShowcaseConfig.active || list.length < 2 || document.hidden) return;
  reviewShowcaseTimer = setTimeout(() => {
    const popup = document.getElementById('review-showcase-popup');
    popup?.classList.add('is-leaving');
    reviewShowcaseTimer = setTimeout(() => {
      reviewShowcaseIndex = (reviewShowcaseIndex + 1) % list.length;
      renderReviews(list);
    }, 280);
  }, reviewShowcaseConfig.intervalSeconds * 1000);
}

function toggleReviewPopupText() {
  const popup = document.getElementById('review-showcase-popup');
  const more = popup?.querySelector('.review-popup-more');
  if (!popup || !more) return;
  reviewShowcaseTextExpanded = !reviewShowcaseTextExpanded;
  popup.classList.toggle('text-expanded', reviewShowcaseTextExpanded);
  more.textContent = reviewShowcaseTextExpanded ? 'Sembunyi' : 'Baca lagi';
  more.setAttribute('aria-expanded', reviewShowcaseTextExpanded ? 'true' : 'false');
  if (reviewShowcaseTextExpanded) {
    // Jangan tukar ulasan semasa pembaca sedang baca teks panjang.
    clearReviewShowcaseTimer();
    popup.classList.add('is-hover-paused');
  } else {
    // Render semula supaya progress bar dan label kembali ke keadaan asal.
    popup.classList.remove('is-hover-paused');
    renderReviews(latestReviewStatsData);
    if (popup.matches(':hover')) {
      clearReviewShowcaseTimer();
      popup.classList.add('is-hover-paused');
    }
  }
}
window.toggleReviewPopupText = toggleReviewPopupText;

function toggleReviewShowcasePause() {
  reviewShowcasePaused = !reviewShowcasePaused;
  if (reviewShowcasePaused) clearReviewShowcaseTimer();
  renderReviews(latestReviewStatsData);
}
window.toggleReviewShowcasePause = toggleReviewShowcasePause;

function openReviewShowcaseWebsite() {
  showReviewWebsiteConfirm();
}
window.openReviewShowcaseWebsite = openReviewShowcaseWebsite;

function toggleReviewShowcaseSize() {
  reviewShowcaseCompact = !reviewShowcaseCompact;
  try {
    localStorage.setItem(REVIEW_SHOWCASE_SIZE_KEY, reviewShowcaseCompact ? '1' : '0');
  } catch (error) {}
  renderReviews(latestReviewStatsData);
  requestAnimationFrame(clampReviewPopupToViewport);
}
window.toggleReviewShowcaseSize = toggleReviewShowcaseSize;

function changeReviewShowcase(direction) {
  const list = latestReviewStatsData;
  if (!list.length) return;
  reviewShowcaseIndex = (reviewShowcaseIndex + direction + list.length) % list.length;
  renderReviews(list);
}
window.changeReviewShowcase = changeReviewShowcase;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearReviewShowcaseTimer();
  else if (isReviewAreaVisible() && latestReviewStatsData.length) renderReviews(latestReviewStatsData);
});

const REVIEWS_VIEW_BATCH = 6;
let reviewsViewShown = 0;
let reviewsLoadAttempted = false;
let reviewsCardEventsBound = false;

function reviewCardInitials(name) {
  return String(name || '').trim().split(/\s+/).map(word => word[0] || '').join('').toUpperCase().slice(0, 2) || '?';
}

function formatReviewMessageText(str) {
  return escapeHtml(str ?? '')
    .replace(/\s+(?=\d+\s*:\s*H4SX-)/gi, '\n')
    .replace(/https?:\/\/[^\s<>"']+/gi, rawUrl => {
      const trailing = rawUrl.match(/[),.!?]+$/)?.[0] || '';
      const url = rawUrl.slice(0, rawUrl.length - trailing.length);
      if (!/^https?:\/\//i.test(url)) return rawUrl;
      return '<a class="message-link" href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>' + trailing;
    });
}
/* STORE REVIEW LIVE BACKGROUND START */
function reviewChatImageUrl(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 2048) return '';
  let url;
  try { url = new URL(raw); } catch (error) { return ''; }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return '';
  return gameNameEmojiImages(url.href)[0] || '';
}
function reviewChatVideoUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol === 'https:' && !url.username && !url.password && /\.(mp4|webm)$/i.test(url.pathname)) return url.href;
  } catch (error) {}
  return '';
}
function reviewChatBackgroundConfig(data = {}) {
  const type = ['image', 'video'].includes(data.chatBackgroundType) ? data.chatBackgroundType : 'none';
  const url = type === 'image' ? reviewChatImageUrl(data.chatBackgroundUrl) : (type === 'video' ? reviewChatVideoUrl(data.chatBackgroundUrl) : '');
  const overlay = Number(data.chatBackgroundOverlay);
  return {
    type,
    url,
    target: data.chatBackgroundTarget === 'message' ? 'message' : 'card',
    enabled: type !== 'none' && Boolean(url),
    motion: data.chatBackgroundMotion === true,
    shade: warnaHexSah(data.chatBackgroundShade, '#ffffff'),
    textColor: warnaHexSah(data.chatBackgroundTextColor, '#173d56'),
    overlay: data.chatBackgroundOverlay == null || !Number.isFinite(overlay) ? 75 : Math.max(0, Math.min(95, overlay))
  };
}
function reviewChatBackgroundVars(config) {
  return '--chat-shade:' + config.shade + ';--chat-overlay:' + (config.overlay / 100) + ';--chat-text:' + config.textColor + ';';
}
function reviewChatBackgroundLayers(config) {
  if (!config.enabled) return '';
  const safeUrl = escapeHtml(config.url).replace(/"/g, '&quot;');
  const media = config.type === 'video'
    ? '<video class="rv-chat-media" data-rv-video-src="' + safeUrl + '" muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video>'
    : '<span class="rv-chat-media"><img src="' + safeUrl + '" alt="" loading="lazy" decoding="async"></span>';
  return media + '<span class="rv-chat-shade" aria-hidden="true"></span>';
}
/* STORE REVIEW LIVE BACKGROUND END */

let reviewChatVideoObserver = null;
function bindReviewChatVideos() {
  if (reviewChatVideoObserver) reviewChatVideoObserver.disconnect();
  const videos = document.querySelectorAll('#reviews-list video[data-rv-video-src]');
  if (!videos.length || typeof IntersectionObserver === 'undefined') return;
  reviewChatVideoObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      const video = entry.target;
      if (entry.isIntersecting && !document.hidden) {
        video.muted = true;
        if (!video.getAttribute('src')) video.src = video.dataset.rvVideoSrc;
        const playing = video.play();
        if (playing && playing.catch) playing.catch(() => {});
      } else {
        video.pause();
      }
    });
  }, { threshold: 0.25 });
  videos.forEach(video => reviewChatVideoObserver.observe(video));
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) document.querySelectorAll('#reviews-list video[data-rv-video-src]').forEach(video => video.pause());
  else bindReviewChatVideos();
});

function renderHomeTopReviews(rawList = []) {
  const section = document.getElementById('home-top-reviews');
  const grid = document.getElementById('home-tr-grid');
  const summary = document.getElementById('home-tr-summary');
  if (!section || !grid) return;
  const list = Array.isArray(rawList) ? rawList.filter(item => item && item.hideRating !== true && !reviewPresentation().isOfficialAdmin(item)) : [];
  if (!list.length) {
    section.hidden = true;
    return;
  }
  const scored = list.filter(item => {
    const txt = String(item.ulasan || item.komen || item.comment || item.feedback || '').trim();
    if (txt.length < 8) return false;
    if (/tiada ulasan|memberikan rating|no review|no comment|^\s*-+\s*$/i.test(txt)) return false;
    return true;
  });
  const pool = scored.length >= 3 ? scored : list;
  const top3 = [...pool].sort((a, b) => {
    const av = a.verifiedOrder === true ? 1 : 0;
    const bv = b.verifiedOrder === true ? 1 : 0;
    if (bv !== av) return bv - av;
    const ar = clampRating(a.bintang ?? a.rating);
    const br = clampRating(b.bintang ?? b.rating);
    if (br !== ar) return br - ar;
    return reviewSortTime(b) - reviewSortTime(a);
  }).slice(0, 3);
  if (!top3.length) {
    section.hidden = true;
    return;
  }
  const rated = list.map(item => clampRating(item.bintang ?? item.rating)).filter(n => n >= 1 && n <= 5);
  if (summary && rated.length) {
    const avg = (rated.reduce((s, n) => s + n, 0) / rated.length).toFixed(1);
    summary.innerHTML = '<i class="fa-solid fa-star" aria-hidden="true"></i> ' + avg + '/5 <span>(' + rated.length + ' ulasan)</span>';
    summary.hidden = false;
  }
  grid.innerHTML = top3.map(item => {
    const name = String(item.nama || item.name || 'Pelanggan');
    const rating = clampRating(item.bintang ?? item.rating);
    const text = String(item.ulasan || item.komen || item.comment || item.feedback || 'Memberikan rating kepada H4SX STORE.')
      .replace(/^cdg\s*[-:]\s*/i, '').trim();
    const stars = Array(5).fill(0).map((_, i) =>
      '<i class="fa-solid fa-star" style="color:' + (i < rating ? '#f59e0b' : '#cbd5e1') + '"></i>'
    ).join('');
    const verified = item.verifiedOrder === true
      ? '<span class="home-tr-verified"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> Pembeli Disahkan</span>'
      : '';
    const itemBought = String(item.itemDibeli || '').replace(/\s+/g, ' ').trim();
    const bought = (item.verifiedOrder === true && itemBought)
      ? '<span class="home-tr-bought"><i class="fa-solid fa-bag-shopping" aria-hidden="true"></i> ' + escapeHtml(itemBought) + '</span>'
      : '';
    const time = shouldHideReviewTime(item) ? '' : '<span class="home-tr-time">' + escapeHtml(toReviewTime(item.diciptaPada || item.timestamp || item.date)) + '</span>';
    return '<article class="home-tr-card">'
      + '<div class="home-tr-top"><span class="home-tr-stars" aria-label="' + rating + ' daripada 5 bintang">' + stars + '</span>' + verified + '</div>'
      + '<p class="home-tr-quote">"' + escapeHtml(text) + '"</p>'
      + bought
      + '<div class="home-tr-foot"><span class="home-tr-name">' + escapeHtml(name) + '</span>' + time + '</div>'
      + '</article>';
  }).join('');
  section.hidden = false;
}

function reviewCardHTML(item) {
  const name = String(item.nama || item.name || 'Pelanggan');
  const rating = clampRating(item.bintang ?? item.rating);
  const text = String(item.ulasan || item.komen || item.comment || item.feedback || 'Memberikan rating kepada H4SX STORE.')
    .replace(/^cdg\s*[-:]\s*/i, '').trim();
  const zoomStyle = window.H4ReviewMedia?.profileZoomStyle
    ? window.H4ReviewMedia.profileZoomStyle(item.profileZoom ?? 100, item.profileOffsetY ?? 0)
    : 'object-fit:cover';
  const officialAdminReview = reviewPresentation().isOfficialAdmin(item);
  const profileImageUrl = reviewIdentityProfileImageUrl(item);
  const useCuteAnimal = !profileImageUrl && reviewPresentation().hasOnlyAutoEmoji?.(item) && typeof reviewPresentation().animalAvatarDataUrl === 'function';
  const avatar = profileImageUrl
    ? '<img src="' + escapeHtml(profileImageUrl) + '" style="' + zoomStyle + '" alt="' + (officialAdminReview ? 'H4SX Admin' : 'Profil ' + escapeHtml(name)) + '" loading="lazy" decoding="async">'
    : useCuteAnimal
      ? '<img src="' + reviewPresentation().animalAvatarDataUrl(name) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" alt="Avatar ' + escapeHtml(name) + '" loading="lazy" decoding="async">'
      : escapeHtml(item.emojiProfil || reviewCardInitials(name));
  const avatarStyle = (!useCuteAnimal && item.warnaProfil) ? ' style="background:' + escapeHtml(item.warnaProfil) + '"' : '';
  const stars = item.hideRating === true
    ? ''
    : '<span class="rv-card-stars">' + Array(5).fill(0).map((_, index) =>
        '<i class="fa-solid fa-star" style="color:' + (index < rating ? '#fbbf24' : 'rgba(148,163,184,.4)') + '"></i>'
      ).join('') + '</span>';
  const roleMarkup = reviewIdentityRole(item);
  const itemBought = String(item.itemDibeli || '').replace(/\s+/g, ' ').trim();
  const announcement = reviewAnnouncementConfig(item);
  const longText = Array.from(text).length > 150;
  const chatBackground = reviewChatBackgroundConfig(item);
  const cardBackground = chatBackground.enabled && chatBackground.target === 'card';
  const messageBackground = chatBackground.enabled && chatBackground.target === 'message';
  const cardClasses = ['rv-card'];
  if (announcement.enabled) cardClasses.push('is-announcement');
  if (cardBackground) cardClasses.push('has-chat-bg');
  if (cardBackground && chatBackground.motion) cardClasses.push('has-motion');
  const cardVars = [];
  if (announcement.enabled || announcement.actionEnabled) cardVars.push(reviewAnnouncementStyle(announcement));
  if (cardBackground) cardVars.push(reviewChatBackgroundVars(chatBackground));
  const cardAttrs = ' class="' + cardClasses.join(' ') + '"' + (cardVars.length ? ' style="' + escapeHtml(cardVars.join('')) + '"' : '');
  const textParagraph = '<p class="rv-card-text">' + formatReviewMessageText(text) + '</p>';
  const textBlock = messageBackground
    ? '<div class="rv-chat-bg' + (chatBackground.motion ? ' has-motion' : '') + '" style="' + escapeHtml(reviewChatBackgroundVars(chatBackground)) + '">' + reviewChatBackgroundLayers(chatBackground) + textParagraph + '</div>'
    : textParagraph;
  const image = item.feedbackImg
    ? '<button type="button" class="rv-media-thumb" data-rv-action="image" data-src="' + escapeHtml(item.feedbackImg).replace(/"/g, '&quot;') + '" aria-label="Lihat gambar ulasan"><img src="' + escapeHtml(item.feedbackImg).replace(/"/g, '&quot;') + '" alt="Gambar ulasan" loading="lazy" decoding="async"><i class="fa-solid fa-expand" aria-hidden="true"></i></button>'
    : '';
  const video = item.feedbackVideo
    ? '<button type="button" class="rv-media-video" data-rv-action="video" data-id="' + escapeHtml(item.id).replace(/"/g, '&quot;') + '"><i class="fa-solid fa-video" aria-hidden="true"></i> Video feedback</button>'
    : '';
  const media = (image || video) ? '<div class="rv-card-media">' + image + video + '</div>' : '';
  const gif = item.announcementGifEnabled !== false && item.announcementGif
    ? '<span class="rv-announcement-gif" style="--announcement-gif-size:' + reviewAnnouncementGifSize(item.announcementGifSize) * 0.3 + 'px" aria-label="GIF pengumuman">' + reviewAnnouncementGifHTML(item.announcementGif) + '</span>'
    : '';
  const time = shouldHideReviewTime(item) ? '' : '<time>' + escapeHtml(toReviewTime(item.diciptaPada || item.timestamp || item.date)) + '</time>';
  const action = reviewAnnouncementAction(announcement);
  const reportLink = item.reportDisabled === true || !item.id ? ''
    : '<a class="rv-report-link" href="/review?reviewId=' + encodeURIComponent(String(item.id)) + '&report=1"><i class="fa-regular fa-flag" aria-hidden="true"></i> Lapor</a>';
  const backplate = item.identityBackplateEnabled === true;
  const nameBlock = customNameEmojiHTML(item.nameEmoji)
    + reviewPresentation().nameMarkup(item, name, officialAdminReview)
    + reviewIdentityCheck(item);
  return '<article' + cardAttrs + '>' + (cardBackground ? reviewChatBackgroundLayers(chatBackground) : '')
    + '<div class="rv-card-head">'
    + '<span class="rv-avatar' + (officialAdminReview ? ' is-official-admin' : '') + '"' + avatarStyle + '>' + avatar + (officialAdminReview ? '<span class="rv-avatar-shield" aria-label="Admin rasmi"><i class="fa-solid fa-shield-halved"></i></span>' : '') + '</span>'
    + '<div class="rv-card-id">'
    + ((item.featured === true || (item.pinned === true && item.hidePinLabel !== true))
        ? '<span class="rv-card-titles">'
          + (item.featured === true ? '<span class="rv-title-pill is-featured"><i class="fa-solid fa-award" aria-hidden="true"></i> Pilihan H4SX</span>' : '')
          + (item.pinned === true && item.hidePinLabel !== true ? '<span class="rv-title-pill is-pinned"><i class="fa-solid fa-thumbtack" aria-hidden="true"></i> Disematkan</span>' : '')
          + '</span>'
        : '')
    + (backplate ? '<span class="review-identity-backplate" style="' + reviewIdentityBackplateStyle(item) + '">' : '')
    + '<span class="rv-card-name">' + nameBlock + '</span>'
    + (roleMarkup ? '<span class="rv-card-roles">' + roleMarkup + '</span>' : '')
    + (item.verifiedOrder === true && itemBought ? '<span class="rv-card-bought"><i class="fa-solid fa-bag-shopping" aria-hidden="true"></i> ' + escapeHtml(itemBought) + '</span>' : '')
    + (backplate ? '</span>' : '')
    + '</div></div>'
    + reviewAnnouncementLabel(announcement)
    + stars
    + textBlock
    + (longText ? '<button type="button" class="rv-card-more" data-rv-action="more">Baca lagi</button>' : '')
    + gif
    + media
    + ((time || action || reportLink) ? '<div class="rv-card-foot">' + time + reportLink + action + '</div>' : '')
    + '</article>';
}

function bindReviewCardActions() {
  if (reviewsCardEventsBound) return;
  reviewsCardEventsBound = true;
  document.addEventListener('click', event => {
    const sortBtn = event.target.closest('[data-rv-sort]');
    if (sortBtn) { event.preventDefault(); setReviewsSort(sortBtn.dataset.rvSort); return; }
    const starBtn = event.target.closest('[data-rv-star]');
    if (starBtn) { event.preventDefault(); setReviewsStar(starBtn.dataset.rvStar); return; }
    const action = event.target.closest('[data-rv-action]');
    if (!action) return;
    const type = action.dataset.rvAction;
    if (type === 'more') {
      const card = action.closest('.rv-card');
      if (!card) return;
      const open = card.classList.toggle('is-open');
      action.textContent = open ? 'Sembunyi' : 'Baca lagi';
      return;
    }
    if (type === 'image') {
      event.preventDefault();
      openTestimonialImage(action.dataset.src);
      return;
    }
    if (type === 'video') {
      event.preventDefault();
      window.H4ReviewMedia?.showFeedbackVideo(action.dataset.id);
    }
  });
}

let reviewsViewSort = 'newest';
let reviewsViewStar = 'all';
try {
  const savedSort = localStorage.getItem('h4sx_reviews_sort');
  if (savedSort === 'oldest' || savedSort === 'newest') reviewsViewSort = savedSort;
} catch (error) {}

function reviewSortTime(item) {
  return reviewRecordTime(item.diciptaPada || item.timestamp || item.date);
}

function reviewsViewItemList(list = latestReviewStatsData, star = reviewsViewStar) {
  return filterReviewsByStar(reviewPresentation().orderReviews(uniqueReviewRecords(list), reviewsViewSort), star);
}

function setReviewsSortButtons() {
  document.querySelectorAll('[data-rv-sort]').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.rvSort === reviewsViewSort);
  });
}

function setReviewsSort(mode) {
  reviewsViewSort = mode === 'oldest' ? 'oldest' : 'newest';
  try { localStorage.setItem('h4sx_reviews_sort', reviewsViewSort); } catch (error) {}
  setReviewsSortButtons();
  renderReviewsView(true);
}

/* STORE REVIEW STAR FILTER START */
function filterReviewsByStar(list = [], star = 'all') {
  const wanted = Number.parseInt(star, 10);
  if (!(wanted >= 1 && wanted <= 5)) return list;
  return list.filter(item => item.hideRating !== true && clampRating(item.bintang ?? item.rating) === wanted);
}
function reviewStarCounts(list = []) {
  const counts = { all: list.length, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  list.forEach(item => {
    if (item.hideRating !== true) counts[clampRating(item.bintang ?? item.rating)]++;
  });
  return counts;
}
/* STORE REVIEW STAR FILTER END */

function updateReviewsStarButtons(list = []) {
  const counts = reviewStarCounts(list);
  document.querySelectorAll('[data-rv-star]').forEach(button => {
    const key = button.dataset.rvStar;
    const active = key === reviewsViewStar;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
    const count = button.querySelector('b');
    if (count) count.textContent = String(counts[key] ?? 0);
  });
}

function setReviewsStar(value) {
  reviewsViewStar = ['1', '2', '3', '4', '5'].includes(String(value)) ? String(value) : 'all';
  reviewsViewShown = 0;
  renderReviewsView(true);
}
window.setReviewsStar = setReviewsStar;

function scrollToReviewsTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateReviewsTopButton() {
  const btn = document.getElementById('rv-top');
  if (!btn) return;
  btn.hidden = !(isReviewsViewOpen() && window.scrollY > 380);
}
window.setReviewsSort = setReviewsSort;
window.scrollToReviewsTop = scrollToReviewsTop;
window.addEventListener('scroll', updateReviewsTopButton, { passive: true });

function isReviewsViewOpen() {
  const view = document.getElementById('reviews-view');
  return !!view && !view.classList.contains('hidden');
}

function updateReviewsViewStats(list = []) {
  const avgEl = document.getElementById('rvAverage');
  const countEl = document.getElementById('rvCount');
  const starsEl = document.getElementById('rvStars');
  if (!avgEl || !countEl || !starsEl) return;
  const ratings = list
    .filter(item => item.hideRating !== true)
    .map(item => Number.parseInt(item.bintang ?? item.rating, 10))
    .filter(value => Number.isFinite(value) && value >= 1 && value <= 5);
  const count = ratings.length;
  const avg = count ? ratings.reduce((sum, value) => sum + value, 0) / count : 0;
  avgEl.textContent = count ? avg.toFixed(1) : '—';
  countEl.textContent = String(list.length);
  starsEl.innerHTML = Array(5).fill(0).map((_, index) =>
    '<i class="fa-solid fa-star" style="color:' + (count && index < Math.round(avg) ? '#fbbf24' : 'rgba(148,163,184,.4)') + '"></i>'
  ).join('');
}

function renderReviewsView(reset = false, keep = 0) {
  setReviewsSortButtons();
  const list = document.getElementById('reviews-list');
  if (!list) return;
  bindReviewCardActions();
  const allItems = reviewsViewItemList(latestReviewStatsData, 'all');
  const items = reviewsViewItemList();
  updateReviewsViewStats(allItems);
  updateReviewsStarButtons(allItems);
  const more = document.getElementById('rv-more');
  const status = document.getElementById('rv-status');

  if (reset) {
    const keepCount = Math.min(Math.max(Number(keep) || reviewsViewShown, 0), items.length);
    list.innerHTML = keepCount ? items.slice(0, keepCount).map(item => reviewCardHTML(item)).join('') : '';
    reviewsViewShown = keepCount;
  }

  if (!isReviewAreaVisible() || reviewShowcaseConfig.active === false) {
    reviewsViewShown = 0;
    const reshowBtn = isH4sxAdminUser(orderAuth?.currentUser)
      ? '<button type="button" class="rv-more" onclick="toggleReviewsVisibilityFromTab(this)"><i class="fa-solid fa-eye" aria-hidden="true"></i> Tunjuk semula ulasan</button>'
      : '';
    list.innerHTML = reviewShowcaseConfig.active === false
      ? '<div class="rv-empty"><i class="fa-solid fa-eye-slash" aria-hidden="true"></i><strong>Paparan ulasan dimatikan</strong><span>Admin sedang mematikan paparan ulasan buat sementara.</span>' + reshowBtn + '</div>'
      : '<div class="rv-empty"><i class="fa-solid fa-eye-slash" aria-hidden="true"></i><strong>Paparan ulasan ditutup</strong><span>Bahagian ulasan sedang disembunyikan oleh admin.</span></div>';
    if (more) more.hidden = true;
    if (status) status.textContent = '';
    return;
  }
  if (isReviewMaintenanceActive()) {
    reviewsViewShown = 0;
    list.innerHTML = '<div class="rv-empty"><i class="fa-solid fa-screwdriver-wrench" aria-hidden="true"></i><strong>Ulasan sedang diselenggara</strong><span>Kami sedang kemas kini sistem ulasan. Cuba lagi nanti.</span></div>';
    if (more) more.hidden = true;
    if (status) status.textContent = '';
    return;
  }
  if (!items.length) {
    reviewsViewShown = 0;
    list.innerHTML = (allItems.length && reviewsViewStar !== 'all')
      ? '<div class="rv-empty"><i class="fa-regular fa-star" aria-hidden="true"></i><strong>Tiada ulasan ' + reviewsViewStar + ' bintang</strong><span>Cuba pilih bintang lain atau tekan Semua.</span></div>'
      : reviewsLoadAttempted
      ? '<div class="rv-empty"><i class="fa-regular fa-comment-dots" aria-hidden="true"></i><strong>Belum ada ulasan</strong><span>Ulasan pelanggan akan muncul di sini.</span></div>'
      : '<div class="rv-empty"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><strong>Memuatkan ulasan</strong><span>Sekejap ya, kami tarik ulasan terkini.</span></div>';
    if (more) more.hidden = true;
    if (status) status.textContent = '';
    return;
  }

  const slice = items.slice(reviewsViewShown, reviewsViewShown + REVIEWS_VIEW_BATCH);
  if (slice.length) {
    list.insertAdjacentHTML('beforeend', slice.map(item => reviewCardHTML(item)).join(''));
    reviewsViewShown += slice.length;
  }
  bindReviewChatVideos();
  syncReviewReadMoreButtons(list);
  if (more) more.hidden = reviewsViewShown >= items.length;
  if (status) {
    status.textContent = reviewsViewShown >= items.length
      ? items.length + ' ulasan dipaparkan.'
      : 'Menunjukkan ' + reviewsViewShown + ' daripada ' + items.length + ' ulasan.';
  }
}

let reviewReadMoreResizeBound = false;
function syncReviewReadMoreButtons(root = document.getElementById('reviews-list')) {
  if (!root) return;
  const update = () => {
    root.querySelectorAll('.rv-card').forEach(card => {
      const btn = card.querySelector('.rv-card-more');
      const textEl = card.querySelector('.rv-card-text');
      if (!btn || !textEl) return;
      if (card.classList.contains('is-open')) {
        btn.hidden = false;
        return;
      }
      const isClipped = textEl.scrollHeight > textEl.clientHeight + 2;
      btn.hidden = !isClipped;
    });
  };
  requestAnimationFrame(update);
  if (!reviewReadMoreResizeBound) {
    reviewReadMoreResizeBound = true;
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => syncReviewReadMoreButtons(), 120);
    }, { passive: true });
  }
}

function loadMoreReviews() {
  renderReviewsView(false);
}

function openReviewsView() {
  markCoachSeen();
  showView('reviews-view');
  setReviewsSortButtons();
  updateReviewsTopButton();
  if (!latestReviewStatsData.length && !unsubscribeReviews) loadReviews();
  renderReviewsView(true);
}
window.openReviewsView = openReviewsView;
window.loadMoreReviews = loadMoreReviews;

/* ===== Notis petunjuk custom (boleh admin edit) ===== */
const COACH_CONFIG_COLLECTION = 'config';
const COACH_CONFIG_ID = 'coach_mark';
const COACH_TARGETS = ['tab-reviews-btn','tab-submit-review-btn','tab-home-btn','nav-search-btn','nav-cart-btn','nav-support-btn'];
const DEFAULT_COACH = {
  active: true,
  title: 'Ulasan dah pindah!',
  message: 'Semua ulasan pembeli sekarang ada di tab Ulasan. Tekan butang tu untuk tengok.',
  target: 'tab-reviews-btn',
  frequency: 'once',
  updatedAt: 0
};
let coachConfig = null;
let coachConfigLoaded = false;
let coachConfigUnsubscribe = null;
let coachTimer = null;

function normaliseCoachConfig(data = {}) {
  const target = String(data.target || '').trim();
  return {
    active: data.active === true,
    title: String(data.title || '').trim().slice(0, 60),
    message: String(data.message || '').trim().slice(0, 160),
    target: COACH_TARGETS.includes(target) ? target : 'tab-reviews-btn',
    frequency: data.frequency === 'always' ? 'always' : 'once',
    updatedAt: Number(data.updatedAt?.toMillis ? data.updatedAt.toMillis() : data.updatedAt || 0)
  };
}

function coachMarkConfig() {
  if (!coachConfigLoaded) return null;
  return coachConfig || DEFAULT_COACH;
}

function coachSeenKey() {
  const cfg = coachMarkConfig();
  return 'h4sx_coach_seen_' + ((cfg && cfg.updatedAt) || 'default');
}

function coachSeen() {
  try { return localStorage.getItem(coachSeenKey()) === '1'; } catch (error) { return true; }
}

function hideCoachMark() {
  if (coachTimer) { clearTimeout(coachTimer); coachTimer = null; }
  const coach = document.getElementById('reviews-coach');
  if (coach) {
    coach.hidden = true;
    coach.setAttribute('aria-hidden', 'true');
    coach._target = null;
  }
  document.querySelectorAll('.rv-coach-pulse').forEach(el => el.classList.remove('rv-coach-pulse'));
}

function markCoachSeen() {
  try { localStorage.setItem(coachSeenKey(), '1'); } catch (error) {}
  hideCoachMark();
}
window.markCoachSeen = markCoachSeen;

function coachTargetEl(cfg) {
  const el = document.getElementById(cfg.target);
  if (!el || el.hidden) return null;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? el : null;
}

function positionCoachMark() {
  const coach = document.getElementById('reviews-coach');
  const bubble = coach?.querySelector('.rv-coach-bubble');
  const target = coach?._target;
  if (!coach || !bubble || !target || coach.hidden) return;
  const rect = target.getBoundingClientRect();
  const above = rect.top > window.innerHeight / 2;
  coach.classList.toggle('is-above', above);
  const bw = bubble.offsetWidth;
  const bh = bubble.offsetHeight;
  const gap = 12;
  let left = rect.left + rect.width / 2 - bw / 2;
  left = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - bw - 8));
  let top = above ? rect.top - bh - gap : rect.bottom + gap;
  top = Math.min(Math.max(8, top), Math.max(8, window.innerHeight - bh - 8));
  bubble.style.left = left + 'px';
  bubble.style.top = top + 'px';
  const arrowX = Math.min(Math.max(18, rect.left + rect.width / 2 - left), Math.max(18, bw - 18));
  bubble.style.setProperty('--arrow-x', arrowX + 'px');
}

function showCoachMark() {
  const cfg = coachMarkConfig();
  if (!cfg || cfg.active !== true) return;
  if (cfg.frequency !== 'always' && coachSeen()) return;
  if (cfg.target === 'tab-reviews-btn' && isReviewsViewOpen()) return;
  const target = coachTargetEl(cfg);
  const coach = document.getElementById('reviews-coach');
  if (!coach || !target) return;
  const titleEl = document.getElementById('coach-title-text');
  const msgEl = document.getElementById('coach-message-text');
  if (titleEl) titleEl.textContent = cfg.title || DEFAULT_COACH.title;
  if (msgEl) msgEl.textContent = cfg.message || DEFAULT_COACH.message;
  coach.hidden = false;
  coach.setAttribute('aria-hidden', 'false');
  coach._target = target;
  target.classList.add('rv-coach-pulse');
  try { target.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (error) {}
  positionCoachMark();
  requestAnimationFrame(positionCoachMark);
  setTimeout(() => { if (!coach.hidden) positionCoachMark(); }, 350);
  if (coachTimer) { clearTimeout(coachTimer); coachTimer = null; }
  target.addEventListener('click', markCoachSeen, { once: true });
}

function scheduleCoachMark() {
  const run = () => setTimeout(showCoachMark, 1400);
  if (document.documentElement.classList.contains('h4sx-opening-active')) {
    const started = Date.now();
    const timer = setInterval(() => {
      if (!document.documentElement.classList.contains('h4sx-opening-active') || Date.now() - started > 8000) {
        clearInterval(timer);
        run();
      }
    }, 300);
  } else {
    run();
  }
}

function syncCoachAdmin() {
  const active = document.getElementById('coach-admin-active');
  const title = document.getElementById('coach-admin-title');
  const message = document.getElementById('coach-admin-message');
  const target = document.getElementById('coach-admin-target');
  const frequency = document.getElementById('coach-admin-frequency');
  if (active) active.checked = coachConfig ? coachConfig.active === true : true;
  if (title) title.value = coachConfig ? coachConfig.title : DEFAULT_COACH.title;
  if (message) message.value = coachConfig ? coachConfig.message : DEFAULT_COACH.message;
  if (target) target.value = coachConfig ? coachConfig.target : DEFAULT_COACH.target;
  if (frequency) frequency.value = coachConfig ? coachConfig.frequency : 'once';
  const status = document.getElementById('coach-admin-status');
  if (!status) return;
  if (!isH4sxAdminUser(orderAuth?.currentUser)) {
    status.textContent = 'Log masuk sebagai admin untuk urus notis.';
    status.className = 'vote-admin-status';
    return;
  }
  status.textContent = coachConfig
    ? (coachConfig.active ? 'Notis sedang aktif di website.' : 'Notis disimpan tetapi dimatikan.')
    : 'Belum ada notis custom. Notis lalai digunakan.';
  status.className = 'vote-admin-status' + (coachConfig && coachConfig.active ? ' success' : '');
}

function loadCoachConfig(force = false) {
  if (!db) { coachConfigLoaded = true; scheduleCoachMark(); return; }
  if (coachConfigUnsubscribe && !force) { syncCoachAdmin(); return; }
  if (coachConfigUnsubscribe) coachConfigUnsubscribe();
  // Fallback: kalau Firestore lambat/offline, guna notis lalai selepas 4 saat.
  setTimeout(() => {
    if (coachConfigLoaded) return;
    coachConfigLoaded = true;
    coachConfig = null;
    syncCoachAdmin();
    scheduleCoachMark();
  }, 4000);
  coachConfigUnsubscribe = db.collection(COACH_CONFIG_COLLECTION).doc(COACH_CONFIG_ID)
    .onSnapshot(snapshot => {
      coachConfigLoaded = true;
      coachConfig = snapshot.exists ? normaliseCoachConfig(snapshot.data()) : null;
      syncCoachAdmin();
      hideCoachMark();
      scheduleCoachMark();
    }, error => {
      console.warn('Coach config gagal dimuatkan:', error);
      coachConfigLoaded = true;
      coachConfig = null;
      syncCoachAdmin();
      scheduleCoachMark();
    });
}

async function saveCoachConfig(event) {
  event?.preventDefault();
  if (!db || !isH4sxAdminUser(orderAuth?.currentUser)) return toast('Log masuk sebagai admin dahulu.', true);
  const active = document.getElementById('coach-admin-active')?.checked === true;
  const title = String(document.getElementById('coach-admin-title')?.value || '').trim().slice(0, 60);
  const message = String(document.getElementById('coach-admin-message')?.value || '').trim().slice(0, 160);
  const targetInput = String(document.getElementById('coach-admin-target')?.value || 'tab-reviews-btn');
  const target = COACH_TARGETS.includes(targetInput) ? targetInput : 'tab-reviews-btn';
  const frequency = document.getElementById('coach-admin-frequency')?.value === 'always' ? 'always' : 'once';
  if (active && !title) return toast('Isi tajuk notis dahulu.', true);
  if (active && !message) return toast('Isi mesej notis dahulu.', true);
  try {
    await db.collection(COACH_CONFIG_COLLECTION).doc(COACH_CONFIG_ID).set({
      active,
      title,
      message,
      target,
      frequency,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: orderAuth.currentUser.email || 'admin'
    }, { merge: true });
    toast(active ? 'Notis petunjuk dihidupkan.' : 'Notis petunjuk dimatikan.');
  } catch (error) {
    console.error('Coach config save error:', error);
    toast('Tak dapat simpan notis. Semak Firestore Rules.', true);
  }
}

window.loadCoachConfig = loadCoachConfig;
window.saveCoachConfig = saveCoachConfig;

loadCoachConfig();
window.addEventListener('resize', () => {
  const coach = document.getElementById('reviews-coach');
  if (coach && !coach.hidden) positionCoachMark();
});

if (window.H4SX_INITIAL_VIEW === 'reviews') {
  const startReviewsFromUrl = () => setTimeout(() => {
    try { openReviewsView(); } catch (error) { console.warn('Reviews deep link gagal:', error); }
  }, 250);
  if (document.readyState === 'complete') startReviewsFromUrl();
  else window.addEventListener('load', startReviewsFromUrl, { once: true });
}

function renderReviews(list = []) {
  list = orderedReviewShowcaseRecords(list);
  const pinOrder = JSON.stringify(list.filter(item => item.pinned === true).map(item => item.id));
  if (pinOrder !== reviewShowcasePinOrder) reviewShowcasePinOrder = pinOrder;
  clearReviewShowcaseTimer();
  hideReviewShowcasePopup();
  bindReviewCardActions();
  // Ulasan hanya dipaparkan dalam tab khas, bukan bercampur di halaman utama.
  if (isReviewsViewOpen()) renderReviewsView(true, reviewsViewShown);
}
function openTestimonialImage(src) {
  if (!src) return;
  let modal = document.getElementById('testimonial-image-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'testimonial-image-modal';
    modal.className = 'testimonial-image-modal';
    modal.innerHTML = '<div class="testimonial-image-box"><div class="testimonial-image-head"><span>Gambar Feedback</span><button type="button" class="testimonial-image-close">×</button></div><img class="testimonial-image-img" alt="Gambar feedback"></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', e => {
      if (e.target === modal || e.target.classList.contains('testimonial-image-close')) {
        modal.classList.remove('show');
        modal.querySelector('img').src = '';
      }
    });
  }
  modal.querySelector('img').src = src;
  modal.classList.add('show');
}
async function startCountdown() {
  const strip = document.getElementById('cd-strip'), labelEl = document.getElementById('cd-label'), subEl = document.getElementById('cd-sub');
  let aktif = true, label = 'Flash Sale Aktif', sub = 'Tawaran terhad — habis bila habis!', durationMs = 8 * 3600000;
  const d = await fetchKedaiJson();
  if (d && d.flash_sale) { const fs = d.flash_sale; if (fs.aktif === false) aktif = false; if (fs.label) label = fs.label; if (fs.sub) sub = fs.sub; if (typeof fs.duration_hours === 'number') { if (fs.duration_hours <= 0) aktif = false; else durationMs = fs.duration_hours * 3600000; } }
  if (!aktif) { if (strip) strip.style.display = 'none'; return; }
  if (labelEl) labelEl.textContent = label; if (subEl) subEl.textContent = sub;
  const KEY = 'h4sx-cd-' + label.replace(/\s+/g,'_');
  let target = parseInt(sessionStorage.getItem(KEY) || '0');
  if (!target || target <= Date.now()) { target = Date.now() + durationMs; sessionStorage.setItem(KEY, String(target)); }
  function tick() {
    const diff = Math.max(0, target - Date.now());
    const hEl = document.getElementById('cd-h'), mEl = document.getElementById('cd-m'), sEl = document.getElementById('cd-s');
    if (hEl) hEl.textContent = String(Math.floor(diff/3600000)).padStart(2,'0');
    if (mEl) mEl.textContent = String(Math.floor((diff%3600000)/60000)).padStart(2,'0');
    if (sEl) sEl.textContent = String(Math.floor((diff%60000)/1000)).padStart(2,'0');
    if (diff > 0) setTimeout(tick, 1000);
    else { if (strip) strip.style.opacity='0.5'; if (labelEl) labelEl.textContent='? Sale Tamat'; if (subEl) subEl.textContent='Nantikan sale akan datang!'; }
  }
  tick();
}
function runWhenIdle(fn, timeout = 1800) {
  if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout });
  else setTimeout(fn, Math.min(timeout, 1000));
}

let deferredPwaInstallPrompt = null;
function pwaIsInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
function pwaIsIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}
function syncPwaInstallButton() {
  const button = document.getElementById('pwa-install-btn');
  if (!button) return;
  button.hidden = pwaIsInstalled();
}
async function installH4sxApp() {
  if (pwaIsInstalled()) return;
  if (deferredPwaInstallPrompt) {
    const prompt = deferredPwaInstallPrompt;
    deferredPwaInstallPrompt = null;
    prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice?.outcome === 'accepted') toast('H4SX App sedang dipasang.');
    syncPwaInstallButton();
    return;
  }
  if (pwaIsIos()) {
    toast('iPhone/iPad: tekan Share, kemudian pilih Add to Home Screen.');
    return;
  }
  toast('Tekan menu browser dan pilih Install app atau Add to Home screen.');
}
function initPwaInstall() {
  const button = document.getElementById('pwa-install-btn');
  if (button) button.addEventListener('click', installH4sxApp);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPwaInstallPrompt = event;
    syncPwaInstallButton();
  });
  window.addEventListener('appinstalled', () => {
    deferredPwaInstallPrompt = null;
    syncPwaInstallButton();
    toast('H4SX App berjaya dipasang!');
  });
  syncPwaInstallButton();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js', { scope:'./' })
      .then(registration => {
        bindServiceWorkerUpdateListeners(registration);
        return registration.update();
      })
      .catch(error => console.warn('PWA service worker gagal didaftarkan:', error));
  }
}

let customerLeaderboardState = { config:{ active:false }, entries:[] };
let customerLeaderboardPeriod = 'daily';
let customerLeaderboardListening = false;
const CUSTOMER_LEADERBOARD_PERIODS = new Set(['daily', 'weekly', 'monthly']);

function leaderboardMoney(value) {
  return new Intl.NumberFormat('ms-MY', { style:'currency', currency:'MYR', minimumFractionDigits:2 }).format(Math.max(0, Number(value || 0)));
}
function leaderboardInitials(name) {
  return String(name || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?';
}
function leaderboardColor(name) {
  const colors = ['#0ea5e9','#7c3aed','#14b8a6','#f59e0b','#ec4899','#2563eb','#10b981'];
  const score = Array.from(String(name || '')).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return colors[score % colors.length];
}
function normalizedLeaderboardEntries(value) {
  const source = value && typeof value === 'object' ? value : {};
  return Object.entries(source).map(([id, entry]) => ({ id, ...(entry || {}) }))
    .filter(entry => entry.active !== false && CUSTOMER_LEADERBOARD_PERIODS.has(String(entry.period || '')) && String(entry.name || '').trim() && Number.isFinite(Number(entry.amount)) && Number(entry.amount) >= 0);
}
function renderCustomerLeaderboard() {
  const section = document.getElementById('customer-leaderboard');
  const divider = document.getElementById('leaderboard-divider');
  const content = document.getElementById('leaderboard-content');
  if (!section || !content) return;
  const config = customerLeaderboardState.config || {};
  const active = config.active === true || String(config.active).toLowerCase() === 'true';
  section.hidden = !active;
  if (divider) divider.hidden = !active;
  if (!active) return;
  const title = document.getElementById('leaderboard-title');
  const subtitle = document.getElementById('leaderboard-subtitle');
  if (title) title.textContent = String(config.title || 'Top Pelanggan H4SX');
  if (subtitle) subtitle.textContent = String(config.subtitle || 'Terima kasih kepada pelanggan yang terus menyokong H4SX STORE.');
  document.querySelectorAll('[data-leaderboard-period]').forEach(button => {
    const selected = button.dataset.leaderboardPeriod === customerLeaderboardPeriod;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-selected', String(selected));
  });
  const entries = customerLeaderboardState.entries
    .filter(entry => entry.period === customerLeaderboardPeriod)
    .sort((a, b) => Number(b.amount) - Number(a.amount) || String(a.name).localeCompare(String(b.name)));
  if (!entries.length) {
    content.classList.remove('has-ranking-list');
    content.innerHTML = '<div class="leaderboard-empty"><i class="fa-solid fa-ranking-star"></i><strong>Ranking belum tersedia</strong><span>Senarai ' + ({daily:'harian',weekly:'mingguan',monthly:'bulanan'}[customerLeaderboardPeriod] || '') + ' akan dipaparkan di sini.</span></div>';
    return;
  }
  const podium = entries.slice(0, 3).map((entry, index) => {
    const rank = index + 1;
    return '<article class="leaderboard-podium rank-' + rank + '">' +
      '<span class="leaderboard-crown"><i class="fa-solid ' + (rank === 1 ? 'fa-crown' : 'fa-medal') + '"></i></span>' +
      '<div class="leaderboard-avatar" style="--leader-color:' + leaderboardColor(entry.name) + '">' + escapeHtml(leaderboardInitials(entry.name)) + '</div>' +
      '<div class="leaderboard-rank">#' + rank + '</div><strong>' + escapeHtml(entry.name) + '</strong><span>' + leaderboardMoney(entry.amount) + '</span>' +
    '</article>';
  }).join('');
  const remaining = entries.slice(3).map((entry, index) => '<article class="leaderboard-row"><b>#' + (index + 4) + '</b><div class="leaderboard-mini-avatar" style="--leader-color:' + leaderboardColor(entry.name) + '">' + escapeHtml(leaderboardInitials(entry.name)) + '</div><strong>' + escapeHtml(entry.name) + '</strong><span>' + leaderboardMoney(entry.amount) + '</span></article>').join('');
  content.classList.toggle('has-ranking-list', !!remaining);
  content.innerHTML = '<div class="leaderboard-podium-grid">' + podium + '</div>' + (remaining ? '<div class="leaderboard-list">' + remaining + '</div>' : '');
}
function selectLeaderboardPeriod(period) {
  if (!CUSTOMER_LEADERBOARD_PERIODS.has(period)) return;
  customerLeaderboardPeriod = period;
  renderCustomerLeaderboard();
}
function startCustomerLeaderboardSync() {
  if (!realtimeDb || customerLeaderboardListening) return;
  customerLeaderboardListening = true;
  realtimeDb.ref(REALTIME_STORE_ROOT + '/config/customerLeaderboard').on('value', snapshot => {
    const value = snapshot.val() || {};
    const config = value.config && typeof value.config === 'object' ? value.config : {};
    const defaultPeriod = String(config.defaultPeriod || 'daily');
    if (CUSTOMER_LEADERBOARD_PERIODS.has(defaultPeriod) && !customerLeaderboardState.entries.length) customerLeaderboardPeriod = defaultPeriod;
    customerLeaderboardState = { config, entries:normalizedLeaderboardEntries(value.entries) };
    renderCustomerLeaderboard();
  }, error => {
    console.warn('Leaderboard realtime gagal:', error);
    document.getElementById('customer-leaderboard')?.setAttribute('hidden', '');
    document.getElementById('leaderboard-divider')?.setAttribute('hidden', '');
  });
}

function bootStoreApp() {
  cleanHardRefreshParam();
  applyPrimaryWhatsAppNumber(storeConfig);
  applyWebsiteTheme(storeConfig);
  initPwaInstall();
  restoreCart();
  updateBadge();
  initCartEventDelegation();
  loadGames().then(renderGames);
  loadInv().then(renderPurchasePopup);
  startRealtimeConfigSync();
  checkStore().catch(error => {
    console.warn('Store status check failed:', error);
    if (!isPreviewBypass()) showClosure('Status Kedai Belum Dapat Disahkan', 'SEMENTARA DITUTUP', 'Sambungan ke status kedai terganggu. Sila cuba semula sebentar lagi.', 'closed');
  });
  startPurchasePopupSync();
  startWebsiteIntroConfigSync();
  startCustomerHubConfigSync();
  startFlashDropSync();
  startPriceDropAlertSync();
  startCustomerLeaderboardSync();
  startCountdown();
  updateBusinessClock();
  window.setInterval(updateBusinessClock, 30000);
  initScrollReveal();
  runWhenIdle(loadReviews, 1200);
  runWhenIdle(animateCounters, 1600);
  runWhenIdle(initChangelog, 2200);
  watchSiteUpdates();
  // Initialize payment UI with config
  setTimeout(updatePaymentUI, 500);
  setTimeout(updateWarnBoxUI, 500);
  setTimeout(syncCustomerOrderFeature, 650);
  setTimeout(resumeCustomerOrderFromUrl, 900);
}

function startRealtimeConfigSync() {
  if (!realtimeDb || realtimeConfigListening) return;
  realtimeConfigListening = true;
  realtimeDb.ref(REALTIME_STORE_ROOT + '/config').on('value', snapshot => {
    if (!snapshot.exists()) { checkStore(null); return; }
    const cfg = snapshot.val();
    const rawV = cfg?.vouchers;
    storeVouchers = Array.isArray(rawV) ? rawV.filter(Boolean) : (rawV && typeof rawV === 'object' ? Object.values(rawV).filter(Boolean) : []);
    if (document.getElementById('customer-order-modal')?.classList.contains('show')) syncCustomerOrderTotal();
    applyWebsiteTheme(cfg);
    checkStore(cfg).then(() => {
      // Ulasan dimuatkan hanya apabila tab Ulasan dibuka (jimat data & CPU).
      if (isReviewsViewOpen() && isReviewAreaVisible() && db && !unsubscribeReviews) loadReviews();
    }).catch(error => console.warn('Realtime store config refresh failed:', error));
  }, error => {
    console.warn('Realtime config listener failed:', error);
    checkStore(null);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootStoreApp, { once: true });
} else {
  bootStoreApp();
}
function stockState(item) {
  const s = Number(item.stock);
  if (item.stock == null || !Number.isFinite(s)) return { type:'unknown', label:'Ready' };
  if (s <= 0) return { type:'out', label:'Out of Stock' };
  if (s === 1) return { type:'last', label:'Last Unit' };
  if (s <= 3) return { type:'critical', label:'Tinggal ' + s };
  if (s <= 5) return { type:'low', label:'Limited ' + s };
  return { type:'ready', label:'Ready Stock' };
}
function getUpdatedText(item) {
  const raw = item.updatedAt || item.lastUpdated || item.updateDate || item.updated || item.dikemaskini;
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 28);
  return d.toLocaleDateString('ms-MY', { day:'numeric', month:'short' });
}
function badgeIconHTML(value, icon) {
  return customNameEmojiHTML(value) || '<i class="fa-solid ' + icon + '"></i>';
}
function productMiniStatusHTML(item) {
  const chips = [];
  const state = stockState(item);
  if (state.type !== 'unknown') chips.push('<span class="pstatus-chip ' + state.type + '">' + badgeIconHTML(item.stockEmoji, 'fa-box') + escapeHtml(state.label) + '</span>');
  if (item.promoLabel || productPromoConfig(item) || (item.originalPrice && item.originalPrice > item.price)) chips.push('<span class="pstatus-chip promo">' + badgeIconHTML(item.promoEmoji, 'fa-tag') + 'Promo</span>');
  if (isVideoMediaUrl(productMediaUrl(item), item)) chips.push('<span class="pstatus-chip video">' + badgeIconHTML(item.videoEmoji, 'fa-play') + 'Video</span>');
  const updated = getUpdatedText(item);
  if (updated || item.recentlyUpdated) chips.push('<span class="pstatus-chip updated">' + badgeIconHTML(item.updatedEmoji, 'fa-clock-rotate-left') + escapeHtml(updated || 'Updated') + '</span>');
  return chips.length ? '<div class="pstatus-row">' + chips.slice(0, 3).join('') + '</div>' : '';
}
function productVariants(item) {
  const source = Array.isArray(item?.variants) ? item.variants : (Array.isArray(item?.types) ? item.types : []);
  return source.filter(variant => variant && variant.active !== false).map((variant, index) => ({
    ...variant,
    id: String(variant.id ?? variant.value ?? variant.name ?? index).trim(),
    name: String(variant.name ?? variant.label ?? ('Pilihan ' + (index + 1))).trim(),
    price: Number.isFinite(Number(variant.price)) ? Number(variant.price) : Number(item?.price || 0),
    originalPrice: Number.isFinite(Number(variant.originalPrice)) ? Number(variant.originalPrice) : Number(item?.originalPrice || 0),
    stock: variant.stock == null ? item?.stock : Number(variant.stock),
    hasOwnImg: Boolean(variant.img || variant.image),
    img: variant.img || variant.image || item?.img,
    poster: variant.poster || variant.img || variant.image || item?.poster
  }));
}
function getProductVariant(item, variantId) {
  return productVariants(item).find(variant => variant.id === String(variantId || '')) || null;
}
function effectiveProductItem(item, variantId) {
  const variant = getProductVariant(item, variantId);
  if (!variant) return item;
  return { ...item, ...variant, id: item.id, name: item.name, variantName: variant.name, variantId: variant.id };
}
function formatVariantPrice(value) {
  return 'RM' + Math.max(0, Number(value || 0)).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}
function productVariantPriceState(item, variant) {
  const variantItem = effectiveProductItem(item, variant?.id);
  const storedCode = storedProductPromoCode(variantItem);
  const result = productPromoResult(variantItem, storedCode);
  const discounted = Boolean(
    result.valid &&
    promoRedeemedOnThisDevice(variantItem, result.promo) &&
    promoPhoneReady(variantItem, result.promo)
  );
  return {
    base: result.base,
    final: discounted ? result.final : Math.max(0, Number(variantItem?.price || 0)),
    discounted
  };
}
function productVariantPriceHTML(item, variant) {
  const price = productVariantPriceState(item, variant);
  return price.discounted
    ? '<span class="pm-variant-price has-promo"><s>' + formatVariantPrice(price.base) + '</s><strong>' + formatVariantPrice(price.final) + '</strong></span>'
    : '<span class="pm-variant-price"><strong>' + formatVariantPrice(price.final) + '</strong></span>';
}
function syncProductModalVariantPrices(item) {
  if (!item) return;
  document.querySelectorAll('#product-modal-variants .pm-variant[data-variant-id]').forEach(button => {
    const variant = getProductVariant(item, button.dataset.variantId);
    const price = button.querySelector('.pm-variant-price');
    if (variant && price) price.outerHTML = productVariantPriceHTML(item, variant);
  });
}
function cartEntryKey(id, variantId = '') { return String(id) + '::' + String(variantId || ''); }
function cartEntryName(item, cartItem) {
  const variant = getProductVariant(item, cartItem?.variantId);
  return variant ? item.name + ' - ' + variant.name : item.name;
}
function modalEffectiveItem(item) { return effectiveProductItem(item, modalVariantId); }
function isOutOfStock(item, variantId = '') {
  const variants = productVariants(item);
  if (!variantId && variants.length) return variants.every(variant => isOutOfStock(item, variant.id));
  item = effectiveProductItem(item, variantId);
  if (item.stock == null) return false;
  const cartItem = cartItems.find(ci => cartEntryKey(ci.id, ci.variantId) === cartEntryKey(item.id, variantId));
  const currentQty = cartItem ? cartItem.qty : 0;
  return currentQty >= item.stock; 
}
function getCartQtyForItem(id, variantId = null) {
  return cartItems.filter(ci => ci.id === id && (variantId === null || String(ci.variantId || '') === String(variantId || ''))).reduce((sum, ci) => sum + Number(ci.qty || 0), 0);
}
let productModalPromoTimer = null;
function promoStartTimestamp(item) {
  const timestamp = Date.parse(String(item?.promoStartsAt ?? item?.promoStartAt ?? '').trim());
  return Number.isFinite(timestamp) ? timestamp : 0;
}
function promoExpiryTimestamp(item) {
  const explicit = Date.parse(String(item?.promoExpiresAt || '').trim());
  return Number.isFinite(explicit) ? explicit : 0;
}
function promoDurationMs(item) {
  // A duration on a promoCodes entry overrides the item-wide fallback duration.
  const years = Number(item?.promoDurationYears ?? item?.durationYears ?? 0);
  const days = Number(item?.promoDurationDays ?? item?.durationDays ?? 0);
  const hours = Number(item?.promoDurationHours ?? item?.durationHours ?? 0);
  const minutes = Number(item?.promoDurationMinutes ?? item?.promoDurationMins ?? item?.durationMinutes ?? 0);
  if (Number.isFinite(years) && years > 0) return years * 365.25 * 24 * 60 * 60000;
  if (Number.isFinite(days) && days > 0) return days * 24 * 60 * 60000;
  if (Number.isFinite(hours) && hours > 0) return hours * 60 * 60000;
  return Number.isFinite(minutes) && minutes > 0 ? minutes * 60000 : 0;
}
function formatPromoCountdown(milliseconds) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return (hours ? String(hours).padStart(2, '0') + ':' : '') + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
}
function productPromoConfig(item, requestedCode = '') {
  const requested = String(requestedCode || '').trim().toUpperCase();
  const sources = Array.isArray(item?.promoCodes) && item.promoCodes.length ? item.promoCodes : [item];
  const promos = sources.map(source => {
    const allowedVariantIds = Array.isArray(source?.variantIds)
      ? source.variantIds.map(value => String(value)).filter(Boolean)
      : [];
    if (allowedVariantIds.length && !allowedVariantIds.includes(String(item?.variantId || ''))) return null;
    const config = { ...item, ...(source || {}) };
    const rawCode = String(config?.code ?? config?.promoCode ?? config?.discountCode ?? '').trim();
    const rawDiscount = Number(config?.discount ?? config?.promoDiscount ?? 0);
    if (!rawCode || !Number.isFinite(rawDiscount) || rawDiscount <= 0) return null;
    if (config?.active === false || config?.promoActive === false || String(config?.promoActive).toLowerCase() === 'false') return null;
    const type = String(config?.type ?? config?.promoType ?? 'percent').trim().toLowerCase() === 'fixed' ? 'fixed' : 'percent';
    const startsAt = promoStartTimestamp(config);
    const expiresAt = promoExpiryTimestamp(config);
    const usageLimit = Math.max(1, Math.floor(Number(config?.usageLimit ?? config?.promoUsageLimit ?? config?.promoLimit ?? 1) || 1));
    return {
      code: rawCode.toUpperCase(),
      amount: type === 'percent' ? Math.min(100, rawDiscount) : rawDiscount,
      type,
      label: config?.text || config?.promoText || (type === 'fixed' ? 'RM' + rawDiscount.toFixed(2) + ' off' : rawDiscount + '% off'),
      usageLimit,
      startsAt,
      expiresAt,
      durationMs: promoDurationMs(config),
      // OTP is opt-in. Promo biasa terus boleh ditebus tanpa nombor telefon.
      requirePhone: config?.promoRequirePhone === true || String(config?.promoRequirePhone).toLowerCase() === 'true',
      notStarted: Boolean(startsAt && Date.now() < startsAt),
      expired: Boolean(expiresAt && Date.now() >= expiresAt)
    };
  }).filter(Boolean);
  return promos.find(promo => promo.code === requested) || promos[0] || null;
}
function productPromoResult(item, suppliedCode) {
  const flashPrice = flashDropPrice(item);
  if (flashPrice != null) {
    const base = Math.max(0, Number(item.price || 0));
    return { valid:true, automatic:true, base, final:flashPrice, discount:base - flashPrice, expiresAt:flashDropConfig.endsAt, promo:{ code:'FLASH DROP', automatic:true, requirePhone:false, expiresAt:flashDropConfig.endsAt } };
  }
  const entered = String(suppliedCode || '').trim().toUpperCase();
  const promo = productPromoConfig(item, entered);
  const base = Math.max(0, Number(item?.price || 0));
  const expiresAt = promo ? effectivePromoExpiry(item, promo) : 0;
  const notStarted = Boolean(promo?.startsAt && Date.now() < promo.startsAt);
  const expired = Boolean(expiresAt && Date.now() >= expiresAt);
  if (!promo || !entered || entered !== promo.code || notStarted || expired) return { valid: false, base, final: base, promo, expiresAt, reason: notStarted ? 'not-started' : (expired ? 'expired' : 'invalid') };
  const discount = promo.type === 'fixed' ? Math.min(base, promo.amount) : base * (promo.amount / 100);
  return { valid: true, base, final: Math.max(0, base - discount), promo, expiresAt, discount };
}
function promoPhoneVerificationRequired(item, promo) {
  if (promo?.automatic) return false;
  return Boolean(productPromoConfig(item, promo?.code)?.requirePhone);
}
function promoPhoneUser() {
  return promoAuth?.currentUser?.uid ? promoAuth.currentUser : null;
}
function promoPhoneReady(item, promo) {
  if (!promoPhoneVerificationRequired(item, promo)) return true;
  const user = promoPhoneUser();
  const state = promoRedemptionState(item, promo);
  return Boolean(user && state?.userId === user.uid);
}
function promoOtpVerificationKey(item, promo) {
  return PROMO_OTP_VERIFIED_PREFIX + promoRedemptionId(item, promo);
}
function promoOtpVerifiedFor(item, promo) {
  if (!promoPhoneVerificationRequired(item, promo)) return true;
  const user = promoPhoneUser();
  if (!user || !promo) return false;
  try {
    const saved = JSON.parse(localStorage.getItem(promoOtpVerificationKey(item, promo)) || 'null');
    return saved?.userId === user.uid && saved?.code === promo.code;
  } catch (_) {
    return false;
  }
}
function markPromoOtpVerified(item, promo) {
  const user = promoPhoneUser();
  if (!user || !promo) return;
  localStorage.setItem(promoOtpVerificationKey(item, promo), JSON.stringify({
    userId: user.uid,
    code: promo.code,
    verifiedAt: Date.now()
  }));
}
function promoPhoneVerificationReady(item, promo) {
  return promoPhoneReady(item, promo) || promoOtpVerifiedFor(item, promo);
}
function normalizePromoPhoneNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('60')) return '+' + digits;
  if (digits.startsWith('0')) return '+60' + digits.slice(1);
  return '+' + digits;
}
function setPromoOtpStatus(text, type = '') {
  const status = document.getElementById('product-modal-promo-otp-status');
  if (!status) return;
  status.textContent = text || '';
  status.className = 'product-modal-promo-otp-status' + (type ? ' is-' + type : '');
}
function showPromoOtpPanel(item, promo, focusPhone = false) {
  const panel = document.getElementById('product-modal-promo-otp');
  const phoneRow = document.getElementById('product-modal-promo-phone-row');
  const codeRow = document.getElementById('product-modal-promo-code-row');
  const phoneInput = document.getElementById('product-modal-promo-phone');
  if (!panel || !phoneRow || !codeRow) return;
  if (!promoPhoneVerificationRequired(item, promo) || promoPhoneVerificationReady(item, promo)) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  phoneRow.hidden = Boolean(promoPhoneConfirmation);
  codeRow.hidden = !promoPhoneConfirmation;
  if (focusPhone && !promoPhoneConfirmation) setTimeout(() => phoneInput?.focus(), 30);
}
function clearPromoOtpSession() {
  promoPhoneConfirmation = null;
  const codeInput = document.getElementById('product-modal-promo-otp-code');
  if (codeInput) codeInput.value = '';
}
async function ensurePromoRecaptcha() {
  if (!promoAuth || !window.firebase) throw new Error('promo-auth-unavailable');
  if (promoRecaptchaVerifier) return promoRecaptchaVerifier;
  promoRecaptchaVerifier = new firebase.auth.RecaptchaVerifier('product-modal-promo-recaptcha', { size: 'invisible' }, promoAuth.app);
  await promoRecaptchaVerifier.render();
  return promoRecaptchaVerifier;
}
function resetPromoTurnstile() {
  if (promoTurnstileTimeout) {
    clearTimeout(promoTurnstileTimeout);
    promoTurnstileTimeout = null;
  }
  promoTurnstileResolver = null;
  promoTurnstileRejecter = null;
  if (promoTurnstileWidgetId !== null && window.turnstile?.reset) {
    try { window.turnstile.reset(promoTurnstileWidgetId); } catch (_) {}
  }
}
let promoTurnstileLoadPromise = null;
function loadPromoTurnstile() {
  if (window.turnstile) return Promise.resolve();
  if (promoTurnstileLoadPromise) return promoTurnstileLoadPromise;
  promoTurnstileLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => window.turnstile ? resolve() : reject(new Error('turnstile-not-ready'));
    script.onerror = () => reject(new Error('turnstile-not-ready'));
    document.head.appendChild(script);
  }).catch(error => { promoTurnstileLoadPromise = null; throw error; });
  return promoTurnstileLoadPromise;
}
function ensurePromoTurnstile() {
  const container = document.getElementById('product-modal-promo-turnstile');
  if (!container || !window.turnstile) throw new Error('turnstile-not-ready');
  if (promoTurnstileWidgetId !== null) return promoTurnstileWidgetId;
  promoTurnstileWidgetId = window.turnstile.render(container, {
    sitekey: TURNSTILE_SITE_KEY,
    size: 'invisible',
    execution: 'execute',
    action: 'promo_otp',
    callback(token) {
      if (promoTurnstileTimeout) clearTimeout(promoTurnstileTimeout);
      promoTurnstileTimeout = null;
      const resolve = promoTurnstileResolver;
      promoTurnstileResolver = null;
      promoTurnstileRejecter = null;
      resolve?.(token);
    },
    'expired-callback'() { promoTurnstileRejecter?.(new Error('turnstile-expired')); },
    'error-callback'() { promoTurnstileRejecter?.(new Error('turnstile-error')); }
  });
  return promoTurnstileWidgetId;
}
async function verifyPromoTurnstile() {
  await loadPromoTurnstile();
  const widgetId = ensurePromoTurnstile();
  resetPromoTurnstile();
  const token = await new Promise((resolve, reject) => {
    promoTurnstileResolver = resolve;
    promoTurnstileRejecter = reject;
    promoTurnstileTimeout = setTimeout(() => reject(new Error('turnstile-timeout')), 18000);
    try { window.turnstile.execute(widgetId); }
    catch (_) { reject(new Error('turnstile-execute')); }
  });
  try {
    const response = await fetch('/api/verify-turnstile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, action: 'promo_otp' })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = String(payload?.error || '');
      if (response.status === 503) throw new Error('turnstile-secret-missing');
      if (response.status === 403) throw new Error('turnstile-rejected');
      if (response.status === 400) throw new Error('turnstile-token-invalid');
      throw new Error('turnstile-server:' + message);
    }
  } finally {
    resetPromoTurnstile();
  }
}
function setupProductPromoOtp(item) {
  const panel = document.getElementById('product-modal-promo-otp');
  const phoneInput = document.getElementById('product-modal-promo-phone');
  const sendButton = document.getElementById('product-modal-promo-send-otp');
  const otpInput = document.getElementById('product-modal-promo-otp-code');
  const verifyButton = document.getElementById('product-modal-promo-verify-otp');
  if (!panel || !phoneInput || !sendButton || !otpInput || !verifyButton) return;
  const activeItem = () => modalEffectiveItem(item);
  clearPromoOtpSession();
  panel.hidden = true;
  setPromoOtpStatus('');
  otpInput.oninput = () => { otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 6); };
  sendButton.onclick = async () => {
    const promoItem = activeItem();
    const result = productPromoResult(promoItem, document.getElementById('product-modal-promo-input')?.value);
    if (!result.valid) { setPromoOtpStatus('Masukkan kod promo yang sah dahulu.', 'error'); return; }
    const phone = normalizePromoPhoneNumber(phoneInput.value);
    if (!/^\+\d{8,15}$/.test(phone)) { setPromoOtpStatus('Masukkan nombor telefon yang betul.', 'error'); return; }
    try {
      sendButton.disabled = true;
      setPromoOtpStatus('Menghantar OTP ke ' + phone + '...');
      const verifier = await ensurePromoRecaptcha();
      promoPhoneConfirmation = await promoAuth.signInWithPhoneNumber(phone, verifier);
      showPromoOtpPanel(promoItem, result.promo);
      setPromoOtpStatus('OTP sudah dihantar. Masukkan 6 digit untuk sahkan.', 'success');
      setTimeout(() => otpInput.focus(), 40);
    } catch (error) {
      console.warn('Promo phone OTP error:', error);
      if (promoRecaptchaVerifier) { try { promoRecaptchaVerifier.clear(); } catch (_) {} promoRecaptchaVerifier = null; }
      clearPromoOtpSession();
      showPromoOtpPanel(promoItem, result.promo);
      const errorCode = String(error?.code || error?.message || '');
      let message = 'OTP tidak dapat dihantar. Cuba semula sebentar lagi.';
      if (errorCode.includes('turnstile-secret-missing')) {
        message = 'Cloudflare belum siap: letak TURNSTILE_SECRET_KEY di Vercel, kemudian redeploy.';
      } else if (errorCode.includes('turnstile-rejected')) {
        message = 'Cloudflare menolak semakan ini. Semak hostname widget dan cuba semula.';
      } else if (errorCode.includes('turnstile-not-ready') || errorCode.includes('turnstile-timeout')) {
        message = 'Semakan Cloudflare belum sedia. Refresh halaman dan cuba semula.';
      } else if (errorCode.includes('auth/invalid-phone-number')) {
        message = 'Format nombor tidak sah. Cuba 01XXXXXXXXX atau +601XXXXXXXXX.';
      } else if (errorCode.includes('auth/too-many-requests')) {
        message = 'Terlalu banyak cubaan OTP. Tunggu sebentar sebelum cuba lagi.';
      } else if (errorCode.includes('auth/operation-not-allowed')) {
        message = 'Firebase Phone Auth belum diaktifkan untuk projek ini.';
      } else if (errorCode.includes('auth/unauthorized-domain')) {
        message = 'Domain belum dibenarkan di Firebase Auth. Tambah www.h4sxmy.xyz di Authorized domains.';
      }
      setPromoOtpStatus(message, 'error');
    } finally {
      sendButton.disabled = false;
    }
  };
  verifyButton.onclick = async () => {
    if (!promoPhoneConfirmation) { setPromoOtpStatus('Sila hantar OTP dahulu.', 'error'); return; }
    const code = otpInput.value.trim();
    if (code.length !== 6) { setPromoOtpStatus('Masukkan 6 digit OTP.', 'error'); return; }
    try {
      verifyButton.disabled = true;
      setPromoOtpStatus('Mengesahkan nombor telefon...');
      await promoPhoneConfirmation.confirm(code);
      setPromoOtpStatus('Semakan keselamatan terakhir...');
      await verifyPromoTurnstile();
      const promoItem = activeItem();
      const verifiedPromo = productPromoResult(promoItem, document.getElementById('product-modal-promo-input')?.value).promo;
      markPromoOtpVerified(promoItem, verifiedPromo);
      clearPromoOtpSession();
      const current = productPromoResult(promoItem, document.getElementById('product-modal-promo-input')?.value);
      showPromoOtpPanel(promoItem, current.promo);
      syncProductModalPromo(item);
      setPromoOtpStatus('Nombor disahkan. Tekan Guna untuk aktifkan promo.', 'success');
    } catch (error) {
      console.warn('Promo OTP verify error:', error);
      const errorCode = String(error?.code || error?.message || '');
      if (errorCode.includes('turnstile-secret-missing')) {
        setPromoOtpStatus('Nombor sudah disahkan, tetapi Cloudflare belum siap di Vercel.', 'error');
      } else if (errorCode.includes('turnstile-rejected')) {
        setPromoOtpStatus('Nombor sudah disahkan, tetapi Cloudflare menolak semakan. Cuba refresh.', 'error');
      } else if (errorCode.includes('turnstile-not-ready') || errorCode.includes('turnstile-timeout')) {
        setPromoOtpStatus('Nombor sudah disahkan, tetapi Cloudflare belum sedia. Refresh dan cuba semula.', 'error');
      } else {
        setPromoOtpStatus('Kod OTP tidak betul atau sudah tamat.', 'error');
      }
    } finally {
      verifyButton.disabled = false;
    }
  };
}
function promoDraftStorageKey(item) {
  return PROMO_DRAFT_PREFIX + String(item?.id || 'item');
}
function savedProductPromoCode(item) {
  if (flashDropPrice(item) != null) return '';
  const saved = storedProductPromoCode(item);
  const result = productPromoResult(item, saved);
  const usableHere = result.valid && promoRedeemedOnThisDevice(item, result.promo) && promoPhoneReady(item, result.promo);
  if (usableHere) return saved;
  if (saved) {
    // Variant-specific codes share one product storage key. Keep the redeemed code
    // when it belongs to another variant instead of deleting it on every switch.
    const baseItem = inventory.find(entry => String(entry.id) === String(item?.id)) || item;
    const usableOnAnotherVariant = productVariants(baseItem).some(variant => {
      const variantItem = effectiveProductItem(baseItem, variant.id);
      const variantResult = productPromoResult(variantItem, saved);
      return variantResult.valid && promoRedeemedOnThisDevice(variantItem, variantResult.promo) && promoPhoneReady(variantItem, variantResult.promo);
    });
    if (!usableOnAnotherVariant) localStorage.removeItem(promoDraftStorageKey(item));
  }
  return '';
}
function storedProductPromoCode(item) {
  return String(localStorage.getItem(promoDraftStorageKey(item)) || '').trim().toUpperCase();
}
function saveProductPromoDraft(item, code) {
  const result = productPromoResult(item, code);
  if (result.valid && !result.automatic && promoRedeemedOnThisDevice(item, result.promo)) localStorage.setItem(promoDraftStorageKey(item), result.promo.code);
  else if (!String(code || '').trim() || result.reason === 'expired' || result.reason === 'not-started') localStorage.removeItem(promoDraftStorageKey(item));
  return result;
}
function cancelProductPromo(item) {
  if (!item?.id) return;
  localStorage.removeItem(promoDraftStorageKey(item));
  clearPromoOtpSession();
  const input = document.getElementById('product-modal-promo-input');
  if (input) {
    input.value = '';
    input.disabled = false;
    input.focus();
  }
  cartItems.forEach(cartItem => {
    if (String(cartItem.id) === String(item.id)) delete cartItem.promoCode;
  });
  saveCart();
  renderCart();
  syncProductPromoCard(item);
  syncProductModalPromo(item);
  toast('Kod promo dibatalkan. Anda boleh cuba kod lain.', false);
}
function expireProductPromo(item) {
  if (!item?.id) return;
  localStorage.removeItem(promoDraftStorageKey(item));
  cartItems.forEach(cartItem => {
    if (String(cartItem.id) === String(item.id)) delete cartItem.promoCode;
  });
  saveCart();
  renderCart();
}
function syncProductPromoCard(item) {
  if (!item?.id) return;
  const result = productPromoResult(item, savedProductPromoCode(item));
  const cards = [];
  const mainCard = document.getElementById('product-' + String(item.id));
  if (mainCard) cards.push(mainCard);
  document.querySelectorAll('[data-product-id]').forEach(media => {
    if (String(media.dataset.productId) === String(item.id)) {
      const card = media.closest('.pc');
      if (card && !cards.includes(card)) cards.push(card);
    }
  });
  cards.forEach(card => {
    const price = card.querySelector('.pprice');
    const oldPrice = card.querySelector('.pprice-old');
    if (price) price.textContent = 'RM' + result.final.toFixed(2);
    if (oldPrice) oldPrice.textContent = result.valid ? 'RM' + result.base.toFixed(2) : ((item.originalPrice && item.originalPrice > item.price) ? 'RM' + item.originalPrice : '');
  });
}
function getCartPromoResult(item, cartItem) {
  return productPromoResult(effectiveProductItem(item, cartItem?.variantId), cartItem?.promoCode);
}
function getCartUnitPrice(item, cartItem) {
  return getCartPromoResult(item, cartItem).final;
}
function getProductModalPromoCode() {
  const item = inventory.find(entry => String(entry.id) === String(modalItemId));
  const value = document.getElementById('product-modal-promo-input')?.value || savedProductPromoCode(item);
  return productPromoResult(modalEffectiveItem(item), value).valid ? value.trim().toUpperCase() : '';
}
function syncProductModalPromo(item) {
  item = modalEffectiveItem(item);
  const wrap = document.getElementById('product-modal-promo');
  const input = document.getElementById('product-modal-promo-input');
  const status = document.getElementById('product-modal-promo-status');
  const title = document.getElementById('product-modal-promo-title');
  const priceEl = document.getElementById('product-modal-price');
  const oldPriceEl = document.getElementById('product-modal-price-old');
  if (!wrap || !input || !status) return;
  const result = productPromoResult(item, input.value);
  const promo = result.promo || productPromoConfig(item);
  wrap.hidden = !promo || result.automatic;
  if (result.automatic) {
    if (priceEl) priceEl.textContent = 'RM' + result.final.toFixed(2);
    if (oldPriceEl) oldPriceEl.textContent = 'RM' + result.base.toFixed(2);
    syncProductModalVariantPrices(inventory.find(entry => String(entry.id) === String(modalItemId)) || item);
    return;
  }
  if (!promo) {
    syncProductModalVariantPrices(inventory.find(entry => String(entry.id) === String(modalItemId)) || item);
    return;
  }
  const redeemed = result.valid && promoRedeemedOnThisDevice(item, result.promo);
  if (title) title.textContent = redeemed ? 'Kod promo aktif' : 'Ada kod promo?';
  const needsPhone = result.valid && !redeemed && promoPhoneVerificationRequired(item, result.promo) && !promoPhoneVerificationReady(item, result.promo);
  status.className = 'product-modal-promo-status';
  if (result.valid && redeemed) {
    status.classList.add('is-valid');
    status.innerHTML = '<i class="fa-solid fa-circle-check"></i> Promo aktif. Jimat RM' + result.discount.toFixed(2) + '.<span id="product-modal-promo-clock"></span>';
    if (priceEl) priceEl.textContent = 'RM' + result.final.toFixed(2);
    if (oldPriceEl) oldPriceEl.textContent = 'RM' + result.base.toFixed(2);
  } else if (needsPhone) {
    status.innerHTML = '<i class="fa-solid fa-mobile-screen-button"></i> Kod sah. Sahkan nombor telefon untuk aktifkan harga promo.<span id="product-modal-promo-clock"></span>';
    if (priceEl) priceEl.textContent = 'RM' + result.base.toFixed(2);
    if (oldPriceEl) oldPriceEl.textContent = (item.originalPrice && item.originalPrice > item.price) ? 'RM' + item.originalPrice : '';
  } else if (result.valid) {
    status.innerHTML = '<i class="fa-solid fa-ticket"></i> Kod sah. Tekan Guna untuk redeem dan mulakan tempoh promo.<span id="product-modal-promo-clock"></span>';
    if (priceEl) priceEl.textContent = 'RM' + result.base.toFixed(2);
    if (oldPriceEl) oldPriceEl.textContent = (item.originalPrice && item.originalPrice > item.price) ? 'RM' + item.originalPrice : '';
  } else {
    status.innerHTML = result.reason === 'not-started'
      ? '<i class="fa-solid fa-clock"></i> Promo ini belum bermula.<span id="product-modal-promo-clock"></span>'
      : (result.reason === 'expired'
        ? '<i class="fa-solid fa-clock"></i> Promo ini telah tamat.<span id="product-modal-promo-clock"></span>'
        : (input.value.trim() ? 'Kod tidak sah untuk item ini.' : 'Masukkan kod untuk aktifkan harga promo.') + '<span id="product-modal-promo-clock"></span>');
    if (input.value.trim() || result.reason === 'expired' || result.reason === 'not-started') status.classList.add('is-error');
    if (priceEl) priceEl.textContent = 'RM' + Number(item.price || 0).toFixed(2);
    if (oldPriceEl) oldPriceEl.textContent = (item.originalPrice && item.originalPrice > item.price) ? 'RM' + item.originalPrice : '';
  }
  const expiresAt = effectivePromoExpiry(item, promo);
  const clock = document.getElementById('product-modal-promo-clock');
  if (clock && redeemed && expiresAt) clock.innerHTML = ' <strong class="promo-countdown"><i class="fa-solid fa-hourglass-half"></i> Tamat dalam ' + formatPromoCountdown(expiresAt - Date.now()) + '</strong>';
  syncProductModalVariantPrices(inventory.find(entry => String(entry.id) === String(modalItemId)) || item);
}
function setupProductModalPromo(item) {
  const wrap = document.getElementById('product-modal-promo');
  const input = document.getElementById('product-modal-promo-input');
  const apply = document.getElementById('product-modal-promo-apply');
  const cancel = document.getElementById('product-modal-promo-cancel');
  if (!wrap || !input || !apply) return;
  if (productModalPromoTimer) { clearInterval(productModalPromoTimer); productModalPromoTimer = null; }
  const activeItem = () => modalEffectiveItem(item);
  input.value = savedProductPromoCode(activeItem());
  input.disabled = false;
  setupProductPromoOtp(item);
  const sync = () => syncProductModalPromo(item);
  input.oninput = () => {
    input.value = input.value.toUpperCase().replace(/\s+/g, '');
    const promoItem = activeItem();
    const candidate = productPromoResult(promoItem, input.value);
    sync();
    // Surface OTP as soon as a valid protected code is typed, not only after pressing Guna.
    if (candidate.valid && promoPhoneVerificationRequired(promoItem, candidate.promo) && !promoPhoneVerificationReady(promoItem, candidate.promo)) {
      showPromoOtpPanel(promoItem, candidate.promo, true);
      setPromoOtpStatus('Sahkan nombor telefon untuk aktifkan harga promo.');
    } else if (!input.value.trim()) {
      clearPromoOtpSession();
      const otpPanel = document.getElementById('product-modal-promo-otp');
      if (otpPanel) otpPanel.hidden = true;
      setPromoOtpStatus('');
    }
  };
  input.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); sync(); } };
  if (cancel) cancel.onclick = () => cancelProductPromo(item);
  apply.onclick = async () => {
    const promoItem = activeItem();
    const code = input.value;
    const candidate = productPromoResult(promoItem, code);
    if (candidate.valid && promoPhoneVerificationRequired(promoItem, candidate.promo) && !promoPhoneVerificationReady(promoItem, candidate.promo)) {
      showPromoOtpPanel(promoItem, candidate.promo, true);
      setPromoOtpStatus('Sahkan nombor telefon dahulu untuk guna kod ini.');
      return;
    }
    apply.disabled = true;
    const claimed = await claimProductPromo(promoItem, code);
    if (claimed) saveProductPromoDraft(promoItem, code);
    sync();
    syncProductPromoCard(item);
    const claimedPromo = input.value.trim() ? productPromoConfig(promoItem, input.value) : null;
    const claimedExpiry = effectivePromoExpiry(promoItem, claimedPromo);
    if (claimed && claimedExpiry && !productModalPromoTimer) {
      productModalPromoTimer = setInterval(() => {
        if (modalItemId !== item.id) return;
        const timerItem = activeItem();
        const activePromo = productPromoConfig(timerItem, input.value);
        const activeExpiry = effectivePromoExpiry(timerItem, activePromo);
        if (activeExpiry && Date.now() >= activeExpiry) {
          expireProductPromo(item);
          input.value = '';
          input.disabled = false;
          apply.disabled = false;
          syncProductModalPromo(item);
          syncProductPromoCard(item);
          clearInterval(productModalPromoTimer);
          productModalPromoTimer = null;
        } else {
          syncProductModalPromo(item);
        }
      }, 1000);
    }
    const nextItem = activeItem();
    const nextPromo = input.value.trim() ? productPromoConfig(nextItem, input.value) : null;
    apply.disabled = Boolean(nextPromo && effectivePromoExpiry(nextItem, nextPromo) && Date.now() >= effectivePromoExpiry(nextItem, nextPromo));
  };
  const initialItem = activeItem();
  const promo = input.value.trim() ? productPromoConfig(initialItem, input.value) : null;
  const initialExpiry = effectivePromoExpiry(initialItem, promo);
  const initialRedeemed = promo && promoRedeemedOnThisDevice(initialItem, promo);
  input.disabled = false;
  apply.disabled = Boolean(initialExpiry && Date.now() >= initialExpiry);
  sync();
  if (initialRedeemed && initialExpiry && Date.now() < initialExpiry) {
    productModalPromoTimer = setInterval(() => {
      if (modalItemId !== item.id) return;
      const timerItem = activeItem();
      const nextPromo = input.value.trim() ? productPromoConfig(timerItem, input.value) : null;
      const nextExpiry = effectivePromoExpiry(timerItem, nextPromo);
      if (nextExpiry && Date.now() >= nextExpiry) {
        expireProductPromo(item);
        input.value = '';
        input.disabled = false;
        apply.disabled = false;
        sync();
        syncProductPromoCard(item);
        clearInterval(productModalPromoTimer);
        productModalPromoTimer = null;
      } else {
        const clock = document.getElementById('product-modal-promo-clock');
        if (clock && nextExpiry && promoRedeemedOnThisDevice(item, nextPromo)) clock.innerHTML = ' <strong class="promo-countdown"><i class="fa-solid fa-hourglass-half"></i> Tamat dalam ' + formatPromoCountdown(nextExpiry - Date.now()) + '</strong>';
      }
    }, 1000);
  }
}
function getPromoDeviceId() {
  let id = localStorage.getItem(PROMO_DEVICE_KEY);
  if (!id) {
    const random = typeof crypto !== 'undefined' && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint32Array(2))).map(value => value.toString(36)).join('')
      : Math.random().toString(36).slice(2);
    id = 'promo_' + Date.now().toString(36) + '_' + random.slice(0, 14);
    localStorage.setItem(PROMO_DEVICE_KEY, id);
  }
  return id;
}
function promoRedemptionId(item, promo) {
  return String(item?.id || 'item') + '_' + String(promo?.code || '').replace(/[^A-Z0-9_-]/gi, '_').slice(0, 60);
}
function promoRedemptionState(item, promo) {
  if (!promo) return null;
  const raw = localStorage.getItem(PROMO_REDEMPTION_PREFIX + promoRedemptionId(item, promo));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch (_) {}
  return { deviceId: raw, expiresAt: 0 };
}
function promoRedeemedOnThisDevice(item, promo) {
  if (promo?.automatic) return true;
  const state = promoRedemptionState(item, promo);
  if (!state) return false;
  const user = promoPhoneUser();
  if (state.userId && user?.uid) return state.userId === user.uid;
  return Boolean(state.deviceId && state.deviceId === getPromoDeviceId());
}
function effectivePromoExpiry(item, promo) {
  if (promo?.automatic) return promo.expiresAt;
  if (!promo) return 0;
  const state = promoRedemptionState(item, promo);
  const personalExpiry = Number(state?.expiresAt || 0);
  const globalExpiry = Number(promo.expiresAt || 0);
  if (personalExpiry && globalExpiry) return Math.min(personalExpiry, globalExpiry);
  return personalExpiry || globalExpiry || 0;
}
async function claimProductPromo(item, promoCode) {
  const result = productPromoResult(item, promoCode);
  if (result.automatic || !promoCode) return true;
  if (!result.valid) {
    toast(result.reason === 'not-started' ? 'Promo ini belum bermula.' : (result.reason === 'expired' ? 'Promo ini telah tamat.' : 'Kod promo tidak sah.'), true);
    return false;
  }
  const promo = result.promo;
  if (!promoDb || !window.firebase) {
    toast('Kod promo perlukan sambungan Firebase. Cuba semula sebentar lagi.', true);
    return false;
  }
  const phoneUser = promoPhoneUser();
  if (promoPhoneVerificationRequired(item, promo) && !promoPhoneVerificationReady(item, promo)) {
    showPromoOtpPanel(item, promo, true);
    setPromoOtpStatus('Sahkan nombor telefon dahulu untuk aktifkan promo.');
    return false;
  }
  // Firebase Auth can need a moment to attach the freshly verified phone token to Firestore.
  if (promoPhoneVerificationRequired(item, promo)) {
    try {
      await phoneUser?.getIdToken(true);
    } catch (error) {
      console.warn('Promo phone token refresh error:', error);
      showPromoOtpPanel(item, promo, true);
      setPromoOtpStatus('Sahkan nombor telefon sekali lagi sebelum guna kod ini.', 'error');
      return false;
    }
  }
  const deviceId = getPromoDeviceId();
  const ownerId = phoneUser?.uid || deviceId;
  const promoId = promoRedemptionId(item, promo);
  const redemptionId = promoId + '_' + String(ownerId).replace(/[^A-Z0-9_-]/gi, '_').slice(0, 80);
  const localKey = PROMO_REDEMPTION_PREFIX + promoId;
  const previous = promoRedemptionState(item, promo);
  const previouslyRedeemed = phoneUser ? previous?.userId === phoneUser.uid : previous?.deviceId === deviceId;
  if (previouslyRedeemed) {
    if (promo.durationMs && !Number(previous.expiresAt || 0)) {
      const migratedExpiry = Date.now() + promo.durationMs;
      localStorage.setItem(localKey, JSON.stringify({ deviceId, ...(phoneUser ? { userId: phoneUser.uid } : {}), expiresAt: migratedExpiry }));
      return true;
    }
    if (effectivePromoExpiry(item, promo) && Date.now() >= effectivePromoExpiry(item, promo)) {
      toast('Tempoh promo untuk peranti ini sudah tamat.', true);
      return false;
    }
    return true;
  }
  const redemptionRef = promoDb.collection(PROMO_REDEMPTIONS_COLLECTION).doc(redemptionId);
  const usageRef = promoDb.collection(PROMO_USAGE_COLLECTION).doc(promoId);
  try {
    let redeemedExpiry = 0;
    await promoDb.runTransaction(async transaction => {
      const [redemptionSnapshot, usageSnapshot] = await Promise.all([
        transaction.get(redemptionRef),
        transaction.get(usageRef)
      ]);
      if (redemptionSnapshot.exists) {
        const existingExpiry = redemptionSnapshot.data()?.expiresAt?.toDate ? redemptionSnapshot.data().expiresAt.toDate().getTime() : 0;
        if (existingExpiry && Date.now() >= existingExpiry) throw new Error('promo-expired');
        redeemedExpiry = existingExpiry;
        return;
      }
      const usage = usageSnapshot.exists ? (usageSnapshot.data() || {}) : {};
      const expiry = promo.expiresAt;
      if (expiry && Date.now() >= expiry) throw new Error('promo-expired');
      const maxUses = Math.max(1, Number(promo.usageLimit));
      const used = Math.max(0, Number(usage.useCount || 0));
      if (used >= maxUses) throw new Error('promo-used');
      const usagePayload = {
        code: promo.code,
        itemId: String(item.id),
        maxUses,
        useCount: used + 1,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        ...(promo.expiresAt ? { expiresAt: new Date(promo.expiresAt) } : {})
      };
      if (usageSnapshot.exists) transaction.update(usageRef, usagePayload);
      else transaction.set(usageRef, usagePayload);
      transaction.set(redemptionRef, {
        code: promo.code,
        itemId: String(item.id),
        deviceId,
        ...(phoneUser ? { userId: phoneUser.uid, phoneVerified: true } : {}),
        redeemedAt: firebase.firestore.FieldValue.serverTimestamp(),
        ...(promo.durationMs ? { expiresAt: new Date(Date.now() + promo.durationMs) } : {})
      });
    });
    const personalExpiry = redeemedExpiry || (promo.durationMs ? Date.now() + promo.durationMs : 0);
    localStorage.setItem(localKey, JSON.stringify({ deviceId, ...(phoneUser ? { userId: phoneUser.uid } : {}), expiresAt: personalExpiry }));
    return true;
  } catch (error) {
    console.warn('Promo redemption error:', error);
    const errorCode = String(error?.code || '').toLowerCase();
    const errorMessage = String(error?.message || '').toLowerCase();
    if (errorCode === 'permission-denied') toast('Firebase Rules promo belum benarkan transaksi ini. Semak Rules sudah Publish.', true);
    else if (errorCode === 'unauthenticated') toast('Pengesahan nombor belum sampai ke Firebase. Cuba OTP sekali lagi.', true);
    else if (errorCode === 'resource-exhausted' || errorMessage.includes('quota exceeded')) toast('Firebase quota sedang penuh. OTP anda sah, cuba lagi selepas quota pulih.', true);
    else if (String(error?.message || '').includes('promo-expired')) toast('Masa promo ini sudah tamat.', true);
    else if (String(error?.message || '').includes('promo-used')) toast('Had penggunaan kod promo ini sudah penuh.', true);
    else toast('Tak dapat sahkan kod promo. Cuba semula sebentar lagi.', true);
    return false;
  }
}
function buildAddBtnHTML(item, oos) {
  if (oos) return '<button class="padd" disabled><i class="fa-solid fa-ban"></i><span class="padd-txt">Habis</span></button>';
  const qty = getCartQtyForItem(item.id);
  const inCart = qty > 0 ? ' in-cart' : '';
  const qtyBadge = qty > 0 ? '<span class="padd-qty">' + qty + '</span>' : '';
  const action = productVariants(item).length ? 'openProductImage(' + item.id + ')' : 'addCart(' + item.id + ', this)';
  return '<button class="padd' + inCart + '" onclick="event.stopPropagation();event.preventDefault();' + action + '"><i class="fa-solid fa-cart-plus"></i><span class="padd-txt">Cart</span>' + qtyBadge + '</button>';
}
let quickPreviewItemId = null;
function quickPreviewButtonHTML(item) {
  return '<button type="button" class="product-quick-preview-trigger" data-product-id="' + escapeHtml(String(item.id)) + '" onclick="event.stopPropagation();event.preventDefault();openProductQuickPreview(this.dataset.productId)" aria-label="Quick preview ' + escapeHtml(item.name || 'produk') + '" title="Quick Preview"><i class="fa-regular fa-eye"></i><span>Quick View</span></button>';
}
function openProductQuickPreview(id) {
  const item = inventory.find(entry => String(entry.id) === String(id));
  if (!item || !isCustomerProductVisible(item) || isPermanentFruitCatalogItem(item)) return;
  quickPreviewItemId = item.id;
  const variants = productVariants(item);
  const prices = variants.length ? variants.map(variant => Number(variant.price || 0)).filter(Number.isFinite) : [Number(item.price || 0)];
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const priceItem = flashDropStartingItem(item);
  const promo = productPromoResult(priceItem, savedProductPromoCode(item));
  const media = document.getElementById('quick-preview-media');
  const game = document.getElementById('quick-preview-game');
  const name = document.getElementById('quick-preview-name');
  const price = document.getElementById('quick-preview-price');
  const stock = document.getElementById('quick-preview-stock');
  const variantsWrap = document.getElementById('quick-preview-variants');
  if (media) media.innerHTML = renderMediaHTML(item, 'quick-preview');
  if (game) game.textContent = gameGroupName(item) || item.platform || 'PRODUK H4SX';
  if (name) name.innerHTML = customNameEmojiHTML(item.nameEmoji) + escapeHtml(item.name || 'Produk');
  if (price) price.innerHTML = (variants.length ? '<small>Dari</small>' : '') + '<strong>RM' + promo.final.toFixed(2) + '</strong>' + (promo.valid ? '<del>RM' + promo.base.toFixed(2) + '</del>' : ((item.originalPrice && Number(item.originalPrice) > Number(item.price)) ? '<del>RM' + Number(item.originalPrice).toFixed(2) + '</del>' : ''));
  const out = isOutOfStock(item);
  const stockLabel = out ? 'Habis stok' : (item.stock != null ? Math.max(0, Number(item.stock)) + ' stok tersedia' : 'Tersedia');
  if (stock) { stock.className = 'quick-preview-stock ' + (out ? 'out' : 'ready'); stock.innerHTML = '<i class="fa-solid ' + (out ? 'fa-box-open' : 'fa-circle-check') + '"></i> ' + escapeHtml(stockLabel); }
  if (variantsWrap) {
    variantsWrap.innerHTML = variants.length
      ? '<small>PILIHAN TYPE</small><div>' + variants.slice(0, 8).map(variant => '<span class="' + (Number(variant.stock) === 0 ? 'sold-out' : '') + '"><b>' + escapeHtml(variant.name) + '</b><em>RM' + productPromoResult(effectiveProductItem(item, variant.id), savedProductPromoCode(item)).final.toFixed(2) + '</em></span>').join('') + '</div>'
      : '<small>Produk ini tiada pilihan tambahan.</small>';
  }
  const modal = document.getElementById('quick-preview-modal');
  if (modal) { modal.classList.add('show'); modal.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden'; }
}
function closeProductQuickPreview() {
  const modal = document.getElementById('quick-preview-modal');
  if (modal) { modal.classList.remove('show'); modal.setAttribute('aria-hidden', 'true'); }
  const media = document.getElementById('quick-preview-media');
  if (media) media.innerHTML = '';
  if (!document.getElementById('product-modal')?.classList.contains('show')) document.body.style.overflow = '';
}
function openQuickPreviewFullDetail() {
  const id = quickPreviewItemId;
  closeProductQuickPreview();
  if (id != null) openProductImage(id);
}
function buyQuickPreviewProduct() {
  const item = inventory.find(entry => String(entry.id) === String(quickPreviewItemId));
  if (!item) return;
  if (productVariants(item).length) return openQuickPreviewFullDetail();
  closeProductQuickPreview();
  buyNowItem(item.id);
}
window.openProductQuickPreview = openProductQuickPreview;
window.closeProductQuickPreview = closeProductQuickPreview;
window.openQuickPreviewFullDetail = openQuickPreviewFullDetail;
window.buyQuickPreviewProduct = buyQuickPreviewProduct;
let currentProductItems = [];
let currentProductBanner = '';
let currentProductFilter = 'all';
let selectedPermanentFruitId = null;
let activeGameConsultationConfig = null;
const PRODUCT_FILTERS = [
  { id:'all', label:'Semua', icon:'fa-border-all', test:() => true },
  { id:'stock', label:'Stok Ada', icon:'fa-box', test:item => !isOutOfStock(item) },
  { id:'promo', label:'Promo', icon:'fa-tags', test:item => !!item.promoLabel || Boolean(productPromoConfig(item)) || (item.originalPrice && item.originalPrice > item.price) },
  { id:'cheap', label:'Murah', icon:'fa-coins', test:item => Number(item.price || 0) <= 5 },
  { id:'video', label:'Video', icon:'fa-play', test:item => isVideoMediaUrl(productMediaUrl(item), item) }
];
function renderProductSkeleton(count = 6) {
  return Array.from({ length: count }).map(() => (
    '<div class="pc product-skeleton">' +
      '<div class="pimg"></div>' +
      '<div class="pbody"><span></span><span></span><span></span><div class="skeleton-row"><span></span><span></span></div></div>' +
    '</div>'
  )).join('');
}
function defaultConsultationMessage(name) {
  const subject = String(name || 'produk ini').replace(/\s+/g, ' ').trim() || 'produk ini';
  return '*Hi H4SX, saya nak tanya ' + subject + '.*';
}
function consultationMessage(name, ...customMessages) {
  return customMessages.map(value => String(value ?? '').trim()).find(Boolean) || defaultConsultationMessage(name);
}
function inventoryConsultationConfig(item) {
  const source = item && (item.consultation ?? item.konsultasi ?? item.consult);
  const enabled = source === true || String(source).toLowerCase() === 'true' || (source && typeof source === 'object' && !Array.isArray(source));
  if (!enabled) return null;
  const raw = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  return {
    active: raw.active !== false && String(raw.active).toLowerCase() !== 'false',
    label: raw.label || raw.badge || item.badge || 'Konsultasi',
    buttonText: raw.buttonText || item.consultationButton || 'Konsultasi WhatsApp',
    whatsapp: raw.whatsapp || item.whatsapp || item.phone || WA_NUMBER,
    message: consultationMessage(item.name, raw.message, item.consultationMessage)
  };
}
function isPromotedEnabled(item) {
  const value = item?.promoted;
  return !(value === false || String(value).trim().toLowerCase() === 'false');
}
function promoterWhatsAppTarget(value) {
  const raw = String(value || '').trim();
  const linkMatch = raw.match(/^https?:\/\/(?:www\.)?wa\.me\/(\+?[\d\s().-]+)(?:[?#].*)?$/i);
  const phone = linkMatch ? linkMatch[1].trim() : raw;
  if (!/^\+?[\d\s().-]+$/.test(phone)) return '';
  const target = normalizeWhatsAppTarget(phone, '');
  return /^\d{8,15}$/.test(target) ? target : '';
}
function promoterWhatsAppUrl(item) {
  if (!isPromotedProduct(item)) return '';
  const target = promoterWhatsAppTarget(item?.promoterPhone);
  return target ? 'https://wa.me/' + encodeURIComponent(target) : '';
}
function isPromotedProduct(item) {
  return isPromotedEnabled(item) && Boolean(String(item?.promotedBy || '').trim() && promoterWhatsAppTarget(item?.promoterPhone));
}
function paymentCatalogUrl(config = {}) {
  if (config.showPaymentCatalog === false) return '';
  const customUrl = config.paymentCatalogUrl || config.paymentCatalog || storeConfig?.payment?.catalogUrl;
  const value = String(customUrl || H4SX_PAYMENT_CATALOG_URL).trim();
  return value.replace(new RegExp('(https?://(?:www\\.)?wa\\.me/)' + DEFAULT_WA_NUMBER + '(?=\\D|$)', 'i'), '$1' + WA_NUMBER);
}
function showConsultationConfirm(config = {}) {
  const phone = normalizeWhatsAppTarget(config.whatsapp || WA_NUMBER, WA_NUMBER);
  const destinationUrl = String(config.destinationUrl || '').trim();
  const isReviewDestination = config.variant === 'review';
  const oldModal = document.getElementById('consultation-confirm-modal');
  if (oldModal) (oldModal._closeConsultation || (() => oldModal.remove()))();
  const modal = document.createElement('div');
  modal.id = 'consultation-confirm-modal';
  modal.className = 'consult-confirm-modal' + (isReviewDestination ? ' is-review' : '');
  const title = escapeHtml(String(config.title || 'Konsultasi H4SX'));
  const description = escapeHtml(String(config.description || 'Admin akan bantu semak pilihan dan harga semasa.'));
  const kicker = escapeHtml(String(config.kicker || 'KONSULTASI H4SX'));
  const buttonText = escapeHtml(String(config.buttonText || 'Pergi WhatsApp'));
  const iconClass = escapeHtml(String(config.iconClass || (isReviewDestination ? 'fa-solid fa-comments' : 'fa-brands fa-whatsapp')));
  const loadingTitle = escapeHtml(String(config.loadingTitle || (isReviewDestination ? 'Sedang membuka H4SX Review' : 'Sedang membuka WhatsApp')));
  const loadingText = escapeHtml(String(config.loadingText || (isReviewDestination ? 'Laman review dibuka automatik dalam' : 'Chat dibuka automatik dalam')));
  const guideText = isReviewDestination ? 'Lihat rating dan pengalaman pelanggan H4SX.' : 'Semak pilihan, harga dan cara pembelian terus dengan admin.';
  const skipText = isReviewDestination ? 'Terus ke laman review' : 'Terus ke WhatsApp sekarang';
  const paymentUrl = paymentCatalogUrl(config);
  const paymentButton = paymentUrl
    ? '<button type="button" class="consult-confirm-payment"><i class="fa-solid fa-qrcode"></i> Lihat QR Pembayaran</button>'
    : '';
  modal.innerHTML = '<div class="consult-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="consult-confirm-title">' +
    '<button type="button" class="consult-confirm-close" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button>' +
    '<div class="consult-confirm-icon"><i class="' + iconClass + '"></i></div>' +
    '<span class="consult-confirm-kicker">' + kicker + '</span>' +
    '<h3 id="consult-confirm-title">' + title + '</h3>' +
    '<p>' + description + '</p>' +
    '<div class="consult-confirm-guide"><i class="fa-solid fa-circle-check"></i><span>' + guideText + '</span></div>' +
    '<div class="consult-confirm-loading" aria-live="polite" hidden><div class="consult-confirm-loader-icon"><i class="' + iconClass + '"></i></div><div><strong>' + loadingTitle + '</strong><span>' + loadingText + ' <b>5</b> saat</span></div><div class="consult-confirm-progress"><i></i></div><button type="button" class="consult-confirm-skip">' + skipText + ' <i class="fa-solid fa-arrow-right"></i></button></div>' +
    '<div class="consult-confirm-actions' + (paymentButton ? ' has-payment' : '') + '">' + paymentButton + '<button type="button" class="consult-confirm-cancel">Batal</button><button type="button" class="consult-confirm-go' + (isReviewDestination ? ' review-confirm-go' : ' whatsapp-buy') + '"><i class="' + iconClass + '"></i> ' + buttonText + '</button></div>' +
  '</div>';
  const dialog = modal.querySelector('.consult-confirm-dialog');
  const loading = modal.querySelector('.consult-confirm-loading');
  const loadingSeconds = loading?.querySelector('b');
  const loadingBar = loading?.querySelector('.consult-confirm-progress i');
  let redirectTimer = null;
  let progressTimer = null;
  let redirectStarted = false;
  const targetUrl = destinationUrl || ('https://wa.me/' + phone + '?text=' + encodeURIComponent(boldWhatsAppMessage(config.message || defaultConsultationMessage(config.title))));
  const close = () => {
    if (redirectTimer) clearTimeout(redirectTimer);
    if (progressTimer) clearInterval(progressTimer);
    modal.remove();
  };
  modal._closeConsultation = close;
  const navigateNow = () => {
    if (redirectStarted) return;
    redirectStarted = true;
    if (redirectTimer) clearTimeout(redirectTimer);
    if (progressTimer) clearInterval(progressTimer);
    modal.querySelector('.consult-confirm-skip').disabled = true;
    close();
    window.location.assign(targetUrl);
  };
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  modal.querySelector('.consult-confirm-close').addEventListener('click', close);
  modal.querySelector('.consult-confirm-cancel').addEventListener('click', close);
  modal.querySelector('.consult-confirm-payment')?.addEventListener('click', () => {
    window.open(paymentUrl, '_blank', 'noopener');
    close();
  });
  modal.querySelector('.consult-confirm-skip').addEventListener('click', navigateNow);
  modal.querySelector('.consult-confirm-go').addEventListener('click', () => {
    const goButton = modal.querySelector('.consult-confirm-go');
    if (redirectTimer || !goButton) return;
    dialog?.classList.add('is-loading');
    if (loading) loading.hidden = false;
    modal.querySelectorAll('.consult-confirm-actions button').forEach(button => {
      if (!button.classList.contains('consult-confirm-cancel')) button.disabled = true;
    });
    const startedAt = Date.now();
    const duration = 5000;
    const updateProgress = () => {
      const elapsed = Math.min(duration, Date.now() - startedAt);
      const remaining = Math.max(0, Math.ceil((duration - elapsed) / 1000));
      if (loadingSeconds) loadingSeconds.textContent = String(remaining);
      if (loadingBar) loadingBar.style.width = ((elapsed / duration) * 100).toFixed(1) + '%';
    };
    updateProgress();
    progressTimer = setInterval(updateProgress, 100);
    redirectTimer = setTimeout(navigateNow, duration);
  });
  document.body.appendChild(modal);
  requestAnimationFrame(() => modal.classList.add('show'));
}

function showReviewWebsiteConfirm() {
  showConsultationConfirm({
    variant: 'review',
    kicker: 'ULASAN PELANGGAN',
    title: 'Buka Website Review?',
    description: 'Anda akan dibawa ke H4SX Review untuk melihat semua rating dan ulasan pelanggan.',
    buttonText: 'Pergi ke Review',
    destinationUrl: 'https://www.h4sxmy.xyz/review',
    showPaymentCatalog: false
  });
}
function openInventoryConsultation(id) {
  const item = inventory.find(entry => String(entry.id) === String(id));
  const config = inventoryConsultationConfig(item);
  if (!config || !config.active) return;
  showConsultationConfirm({ ...config, title: item.name || 'Konsultasi H4SX', description: item.desc || 'Admin akan bantu semak pilihan dan harga semasa.' });
}
function isProductPinned(item) {
  return item && (item.pinned === true || String(item.pinned).toLowerCase() === 'true');
}
function productDisplayPosition(item) {
  const value = String(item && item.displayPosition || 'middle').toLowerCase();
  return ['top', 'middle', 'bottom'].includes(value) ? value : 'middle';
}
function sortProductsForDisplay(items) {
  const rank = { top: 0, middle: 1, bottom: 2 };
  return items.map((item, index) => ({ item, index })).sort((a, b) =>
    Number(isProductPinned(b.item)) - Number(isProductPinned(a.item)) ||
    rank[productDisplayPosition(a.item)] - rank[productDisplayPosition(b.item)] ||
    isOutOfStock(a.item) - isOutOfStock(b.item) ||
    a.index - b.index
  ).map(entry => entry.item);
}
function productCardHTML(item) {
  const consultation = inventoryConsultationConfig(item);
  const pinnedLabel = isProductPinned(item) ? '<div class="product-pinned-label">' + badgeIconHTML(item.pinEmoji, 'fa-thumbtack') + ' PIN</div>' : '';
  if (consultation && consultation.active) {
    const badge = '<div class="ptag consultation-item-badge">' + badgeIconHTML(item.badgeEmoji, 'fa-headset') + escapeHtml(consultation.label) + '</div>';
    return '<div class="pc reveal consultation-inventory-card" id="product-' + item.id + '">' + badge +
      '<div class="pimg" role="button" tabindex="0" onclick="openInventoryConsultation(\'' + String(item.id).replace(/'/g, "\\\\'") + '\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();openInventoryConsultation(\'' + String(item.id).replace(/'/g, "\\\\'") + '\')}">' + renderMediaHTML(item, 'card') + '</div>' +
      '<div class="pbody">' + pinnedLabel + '<div class="pname">' + customNameEmojiHTML(item.nameEmoji) + escapeHtml(item.name || 'Konsultasi') + '</div><p class="pdesc">' + escapeHtml(item.desc || 'Tanya admin untuk pilihan gamepass dan harga semasa.') + '</p><div class="pactions"><button class="pbuy whatsapp-buy" onclick="event.stopPropagation();openInventoryConsultation(\'' + String(item.id).replace(/'/g, "\\\\'") + '\')"><i class="fa-brands fa-whatsapp"></i> ' + escapeHtml(consultation.buttonText) + '</button></div></div></div>';
  }
  const oos = isOutOfStock(item);
  // Determine badge position/align with per-item override support.
  // Per-item overrides supported fields (any of these):
  // - productBadge: { position: 'top'|'center'|'bottom', align: 'left'|'center'|'right' }
  // - badgePosition (string), badgeAlign (string)
  // - promoPosition (string), promoAlign (string)
  
  const globalBadge = (storeConfig && storeConfig.productBadge) || {};
  const itemBadgeObj = item && item.productBadge ? item.productBadge : null;
  const badgePos = (itemBadgeObj && (itemBadgeObj.position || itemBadgeObj.pos)) || item.badgePosition || item.promoPosition || globalBadge.position || 'top';
  const badgeAlign = (itemBadgeObj && (itemBadgeObj.align || itemBadgeObj.horizontalAlign)) || item.badgeAlign || item.promoAlign || globalBadge.align || 'left';
  const newBadgeClass = /^(new|baru)$/i.test(String(item.promoLabel || '').trim()) ? ' ptag-new' : '';
  const promo = item.promoLabel ? '<div class="ptag' + newBadgeClass + ' ptag-pos-' + escapeHtml(String(badgePos)) + ' ptag-align-' + escapeHtml(String(badgeAlign)) + '">' + customNameEmojiHTML(item.badgeEmoji) + escapeHtml(item.promoLabel) + '</div>' : '';
  let promotedByHTML = '';
  if (isPromotedEnabled(item) && item.promotedBy) {
    promotedByHTML = '<div class="product-promoted"><i class="fa-solid fa-star"></i>Promoted by ' + escapeHtml(item.promotedBy) + '</div>';
  }
  let itemQRHTML = '';
  const isPromotedItem = isPromotedProduct(item);
  if (isPromotedItem) {
    itemQRHTML = '<div class="product-promoter-box"><small>Hubungi Promoter</small><a href="' + escapeHtml(promoterWhatsAppUrl(item)) + '" target="_blank" rel="noopener noreferrer"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a></div>';
  } else if (item.qrDuitNow || item.qrTng) {
    itemQRHTML = '<div class="product-qr-mini">';
    if (item.qrDuitNow && storeConfig.payment.duitNow.enabled) {
      itemQRHTML += '<div><small>DuitNow</small><img src="' + escapeHtml(item.qrDuitNow) + '" alt="DuitNow QR"></div>';
    }
    if (item.qrTng && storeConfig.payment.tng.enabled) {
      itemQRHTML += '<div><small>TNG eWallet</small><img src="' + escapeHtml(item.qrTng) + '" alt="TNG QR"></div>';
    }
    itemQRHTML += '</div>';
  }
  const variants = productVariants(item);
  const startingPrice = variants.length ? Math.min(...variants.map(variant => Number(variant.price || 0))) : Number(item.price || 0);
  const priceItem = flashDropStartingItem(item);
  const appliedPromo = productPromoResult(priceItem, savedProductPromoCode(item));
  const pHTML = (variants.length ? '<span class="pprice-prefix">Dari</span>' : '') + (appliedPromo.valid
    ? '<span class="pprice">RM' + appliedPromo.final.toFixed(2) + '</span><span class="pprice-old">RM' + appliedPromo.base.toFixed(2) + '</span>'
    : ((item.originalPrice && item.originalPrice > item.price)
      ? '<span class="pprice">RM' + Number(item.price).toFixed(2) + '</span><span class="pprice-old">RM' + escapeHtml(item.originalPrice) + '</span>'
      : '<span class="pprice">RM' + startingPrice.toFixed(2) + '</span>'));
  const cartQty = getCartQtyForItem(item.id);
  const cartHint = cartQty > 0 ? '<span class="pcart-hint show"><i class="fa-solid fa-check-circle"></i> ' + cartQty + ' in cart</span>' : '<span class="pcart-hint" data-item-id="' + item.id + '"><i class="fa-solid fa-check-circle"></i> in cart</span>';
  const addBtn = buildAddBtnHTML(item, oos);
  const shareBtn = '<button class="pshare" type="button" onclick="event.stopPropagation();event.preventDefault();shareProductItem(' + item.id + ')" title="Kongsi item" aria-label="Kongsi ' + escapeHtml(item.name) + '"><i class="fa-solid fa-share-nodes"></i></button>';
  const buyAction = productVariants(item).length ? 'openProductImage(' + item.id + ')' : 'openProductImage(' + item.id + ')';
  const buyBtn = oos ? '<button class="pbuy" disabled><i class="fa-solid fa-box-open"></i> Habis</button>' : '<button class="pbuy" onclick="event.stopPropagation();event.preventDefault();' + buyAction + '"><i class="fa-solid fa-bag-shopping"></i> Buy now</button>';
  const copyDescBtn = '<button class="pdesc-copy" type="button" onclick="event.stopPropagation();event.preventDefault();copyProductDescriptionById(' + item.id + ')" title="Copy description"><i class="fa-regular fa-copy"></i> Copy Description</button>';
  const copyLinkBtn = '<button class="pdesc-copy pcard-copy-link" type="button" onclick="event.stopPropagation();event.preventDefault();copyProductLinkById(' + item.id + ')" title="Copy link produk" aria-label="Copy link ' + escapeHtml(item.name) + '"><i class="fa-solid fa-link"></i> Copy Link</button>';
  return '<div class="pc reveal" style="' + (oos?'opacity:0.65':'') + '" id="product-' + item.id + '">' + promo + '<div class="pimg" role="button" tabindex="0" data-product-id="' + item.id + '" onclick="openProductImage(' + item.id + ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();openProductImage(' + item.id + ')}">' + renderMediaHTML(item, 'card') + quickPreviewButtonHTML(item) + '</div><div class="pbody">' + pinnedLabel + promotedByHTML + productMiniStatusHTML(item) + '<div class="pname">' + customNameEmojiHTML(item.nameEmoji) + escapeHtml(item.name) + '</div><p class="pdesc">' + escapeHtml(item.desc || '') + '</p><div class="pcard-utility-actions">' + copyDescBtn + copyLinkBtn + '</div><div class="pfoot"><div class="pfoot-top"><div style="display:flex;align-items:baseline;gap:4px;min-width:0">' + pHTML + '</div>' + cartHint + '</div><div class="pactions product-card-actions">' + buyBtn + addBtn + shareBtn + '</div></div>' + itemQRHTML + '</div></div>';
}
function productFilterCount(filter) {
  return currentProductItems.filter(filter.test).length;
}
function orderedProductSubcategories(items = currentProductItems) {
  const subcats = [...new Set(items.map(productSubcategory).filter(Boolean))];
  return subcats.sort((a, b) => {
    const score = s => /akun|joki/i.test(s) ? 0 : (/^(buah|fruit)\/?(buah|fruit)?$/i.test(s) ? 1 : (/permanent|kekal/i.test(s) ? 99 : 2));
    return score(a) - score(b) || a.localeCompare(b);
  });
}
function activeProductFilters() {
  const base = [...PRODUCT_FILTERS];
  const subcats = orderedProductSubcategories();
  if (subcats.length > 1) {
    const subFilters = subcats.map(sub => ({
        id: 'sub:' + normalizeKey(sub),
        label: sub,
        icon: /buah|fruit/i.test(sub) ? 'fa-apple-whole' : 'fa-list',
        emoji: currentProductItems.find(item => productSubcategory(item) === sub && item.subcategoryEmoji)?.subcategoryEmoji || '',
        test: item => productSubcategory(item) === sub
    }));
    return [base[0], ...subFilters, ...base.slice(1)];
  }
  return base;
}
function renderProductFilters() {
  const bar = document.getElementById('product-filter-bar');
  if (!bar) return;
  const filters = activeProductFilters()
    .map(f => ({ ...f, count: productFilterCount(f) }))
    .filter(f => f.id === 'all' || f.count > 0);
  bar.innerHTML = filters.map(f =>
    '<button class="product-filter-chip' + (currentProductFilter === f.id ? ' active' : '') + '" onclick="setProductFilter(\'' + f.id + '\')">' + (f.emoji ? customNameEmojiHTML(f.emoji) : '<i class="fa-solid ' + f.icon + '"></i>') + '<span>' + escapeHtml(f.label) + '</span><b>' + f.count + '</b></button>'
  ).join('');
}
function setProductFilter(filter) {
  currentProductFilter = filter || 'all';
  renderProductGrid();
}
function isPermanentFruitFilter(filterId = currentProductFilter) {
  return false;
}
function selectPermanentFruit(itemId) {
  selectedPermanentFruitId = String(itemId || '');
  renderProductGrid();
}
function permanentFruitPickerHTML(items, selected) {
  return '';
}
const DEFAULT_PERMANENT_FRUIT_CONFIG = {
  active: false,
  title: 'Permanent Fruit / Gamepass',
  image: '',
  description: 'Nak beli Permanent Fruit atau Gamepass Blox Fruits? Chat admin untuk semak harga dan cara urusan.',
  buttonText: 'Konsultasi WhatsApp',
  whatsapp: '',
  message: ''
};
let permanentFruitConfig = { ...DEFAULT_PERMANENT_FRUIT_CONFIG };

function applyPermanentFruitConfig(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  permanentFruitConfig = { ...DEFAULT_PERMANENT_FRUIT_CONFIG, ...data, active: false };
  if (isBloxFruitsGame(currentGame)) renderProductGrid();
}

function getGameConsultationConfig(gameName = currentGame) {
  const game = gamesList.find(entry => entry && (entry.name === gameName || gameGroupName(entry) === gameName));
  const source = game && (game.consultation ?? game.konsultasi ?? game.consult);
  const enabled = source === true || String(source).toLowerCase() === 'true' || (source && typeof source === 'object' && !Array.isArray(source));
  if (!enabled) return null;
  const raw = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  return {
    active: raw.active !== false && String(raw.active).toLowerCase() !== 'false',
    label: raw.label || raw.badge || game.consultationLabel || 'Konsultasi',
    title: raw.title || game.consultationTitle || ('Konsultasi ' + gameName),
    image: raw.image || raw.img || raw.poster || game.img || game.image || '',
    description: raw.description || raw.desc || game.consultationDescription || ('Chat admin untuk tanya servis dan item khas ' + gameName + '.'),
    buttonText: raw.buttonText || raw.button_text || raw.cta || game.consultationButton || 'Chat WhatsApp',
    whatsapp: raw.whatsapp || raw.phone || raw.number || game.whatsapp || game.phone || '',
    message: consultationMessage(gameName, raw.message, raw.text, game.consultationMessage)
  };
}

function gameConsultationSectionHTML(config) {
  if (!config || !config.active) return '';
  const label = escapeHtml(String(config.label || 'Konsultasi'));
  const title = escapeHtml(String(config.title || 'Konsultasi'));
  const image = escapeHtml(String(config.image || 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png'));
  const description = escapeHtml(String(config.description || 'Chat admin untuk maklumat lanjut.'));
  const buttonText = escapeHtml(String(config.buttonText || 'Chat WhatsApp'));
  return '<section class="product-subsection game-consult-section reveal">' +
    '<div class="product-subhead"><div><i class="fa-solid fa-headset"></i><span>' + label + '</span></div><b>Chat Admin</b></div>' +
    '<div class="product-subgrid">' +
      '<article class="pc game-consult-card" role="button" tabindex="0" onclick="openGameConsultation()" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();openGameConsultation()}">' +
        '<div class="pimg"><img src="' + image + '" alt="' + title + '" loading="lazy"><span class="permanent-consult-badge"><i class="fa-solid fa-headset"></i> ' + label + '</span></div>' +
        '<div class="pbody"><div class="pname">' + title + '</div><p class="pdesc">' + description + '</p><div class="pactions"><button type="button" class="pbuy whatsapp-buy" onclick="event.stopPropagation();openGameConsultation()"><i class="fa-brands fa-whatsapp"></i> ' + buttonText + '</button></div></div>' +
      '</article>' +
    '</div>' +
  '</section>';
}

function openGameConsultation(gameName = '') {
  const config = gameName ? getGameConsultationConfig(gameName) : activeGameConsultationConfig;
  if (!config || !config.active) return;
  showConsultationConfirm(config);
}

function permanentFruitConsultationSectionHTML() {
  return '';
}
function openPermanentFruitConsultation() {
  return;
}
function renderProductSubsection(label, items) {
  const icon = /pin/i.test(label) ? 'fa-thumbtack' : (/atas/i.test(label) ? 'fa-arrow-up' : (/bawah/i.test(label) ? 'fa-arrow-down' : (/buah|fruit/i.test(label) ? 'fa-apple-whole' : (/akun|joki/i.test(label) ? 'fa-user-gear' : 'fa-boxes-stacked'))));
  const categoryEmoji = currentProductItems.find(item => productSubcategory(item) === label && item.subcategoryEmoji)?.subcategoryEmoji || '';
  return '<section class="product-subsection reveal">' +
    '<div class="product-subhead"><div>' + (categoryEmoji ? customNameEmojiHTML(categoryEmoji) : '<i class="fa-solid ' + icon + '"></i>') + '<span>' + escapeHtml(label) + '</span></div><b>' + items.length + ' item</b></div>' +
    '<div class="product-subgrid">' + items.map(productCardHTML).join('') + '</div>' +
  '</section>';
}
function renderProductGrid() {
  const grid = document.getElementById('inventory-grid');
  if (!grid) return;
  const filters = activeProductFilters();
  const active = filters.find(f => f.id === currentProductFilter) || filters[0];
  const items = currentProductItems.filter(active.test);
  grid.classList.toggle('filtered-results', currentProductFilter !== 'all');
  activeGameConsultationConfig = null;
  const consultationSection = '';
  document.getElementById('pv-count').textContent = items.length + ' item tersedia' + (currentProductFilter !== 'all' ? ' - ' + active.label : '');
  renderProductFilters();
  if (!items.length) {
    grid.innerHTML = currentProductBanner + (consultationSection || '<p class="product-empty">Tiada item untuk filter ini.</p>');
    return;
  }
  if (currentProductFilter === 'all') {
    const pinnedItems = items.filter(isProductPinned);
    const regularItems = items.filter(item => !isProductPinned(item));
    const topItems = regularItems.filter(item => productDisplayPosition(item) === 'top');
    const middleItems = regularItems.filter(item => productDisplayPosition(item) === 'middle');
    const bottomItems = regularItems.filter(item => productDisplayPosition(item) === 'bottom');
    const sections = [];
    if (pinnedItems.length) sections.push(renderProductSubsection('Produk Pin', pinnedItems));
    if (topItems.length) sections.push(renderProductSubsection('Posisi Atas', topItems));
    const middleSubcats = orderedProductSubcategories(middleItems);
    if (middleSubcats.length > 1) {
      middleSubcats.forEach(sub => sections.push(renderProductSubsection(sub, middleItems.filter(item => productSubcategory(item) === sub))));
    } else if (middleItems.length) {
      sections.push(renderProductSubsection(middleSubcats[0] || 'Posisi Tengah', middleItems));
    }
    if (bottomItems.length) sections.push(renderProductSubsection('Posisi Bawah', bottomItems));
    grid.innerHTML = currentProductBanner + consultationSection + sections.join('');
  } else {
    grid.innerHTML = currentProductBanner + consultationSection + items.map(productCardHTML).join('');
  }
  setTimeout(initScrollReveal, 100);
}
function flyToCart(originEl) {
  if (!originEl) return;
  const cartBtn = document.querySelector('.cart-btn') || document.querySelector('.bn-cart');
  if (!cartBtn) return;
  const from = originEl.getBoundingClientRect();
  const to = cartBtn.getBoundingClientRect();
  const dot = document.createElement('div');
  dot.className = 'fly-dot';
  dot.style.left = (from.left + from.width / 2 - 9) + 'px';
  dot.style.top = (from.top + from.height / 2 - 9) + 'px';
  dot.style.setProperty('--fly-x', (to.left - from.left) + 'px');
  dot.style.setProperty('--fly-y', (to.top - from.top) + 'px');
  document.body.appendChild(dot);
  cartBtn.style.transform = 'scale(1.12)';
  setTimeout(() => { cartBtn.style.transform = ''; }, 300);
  dot.addEventListener('animationend', () => dot.remove());
}
function updateModalCartBtn(item) {
  const btn = document.getElementById('product-modal-cart-btn');
  if (!btn || !item) return;
  const oos = isOutOfStock(item, modalVariantId);
  const qty = getCartQtyForItem(item.id, modalVariantId);
  btn.disabled = oos;
  btn.classList.toggle('in-cart', qty > 0);
  btn.innerHTML = oos
    ? '<i class="fa-solid fa-ban"></i><span>Habis Stok</span>'
    : '<i class="fa-solid fa-cart-plus"></i><span>Troli</span>' + (qty > 0 ? '<b class="pm-qty">' + qty + '</b>' : '');
}
function getGameBadgeMeta(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  const key = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom';
  return { text, key };
}
const BROOKHAVEN_PURCHASE_NOTICE = {
  title: 'Semak sebelum membuat pesanan',
  lines: [
    'Setiap gamepass hanya boleh dimiliki sekali bagi satu akaun Roblox.',
    'Semak username dan profil penerima sebelum meneruskan pesanan.',
    'Gamepass yang telah dihantar ke akaun pilihan tidak boleh dipindahkan atau dibayar balik.'
  ]
};
function gamePurchaseNotice(name) {
  const game = configuredGameByName(name) || {};
  const hasSetting = Object.prototype.hasOwnProperty.call(game, 'purchaseNoticeEnabled');
  if (!hasSetting && normalizeKey(name) === 'brookhaven') return BROOKHAVEN_PURCHASE_NOTICE;
  const enabled = game.purchaseNoticeEnabled === true || String(game.purchaseNoticeEnabled).toLowerCase() === 'true';
  if (!enabled) return null;
  const lines = String(game.purchaseNoticeBody || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 8);
  if (!lines.length) return null;
  return { title: String(game.purchaseNoticeTitle || 'Semak sebelum membuat pesanan').trim(), lines };
}
function renderGamePurchaseNotice(name) {
  const notice = gamePurchaseNotice(name);
  if (!notice) return '';
  return '<aside class="game-purchase-notice" role="note"><div class="game-purchase-notice-icon"><i class="fa-solid fa-circle-info"></i></div><div class="game-purchase-notice-copy"><h3>' + escapeHtml(notice.title) + '</h3><ul>' + notice.lines.map(line => '<li><span>' + escapeHtml(line) + '</span></li>').join('') + '</ul></div></aside>';
}
const GAME_NAME_EMOJI_PRESETS = {
  cube: 'roblox-cube', fruit: 'game-fruit', fishing: 'game-fishing',
  home: 'home', trophy: 'customers'
};
function gameNameEmojiChoice(game) {
  const choice = String(game?.nameEmoji || 'auto').trim();
  if (choice !== 'auto') return choice;
  const name = String(game?.name || '');
  if (/blox\s*fruits?/i.test(name)) return 'fruit';
  if (/fish\s*it/i.test(name)) return 'fishing';
  if (/brookhaven/i.test(name)) return 'home';
  if (/robux|roblox/i.test(name)) return 'cube';
  return 'none';
}
function gameNameEmojiImages(value) {
  const url = String(value || '').trim();
  if (!/^https:\/\/[^\s]+$/i.test(url)) return [];
  const page = url.match(/^https:\/\/(?:www\.)?emoji\.gg\/emoji\/([a-z0-9-]+)\/?(?:[?#].*)?$/i)
    || url.match(/^https:\/\/cdn3\.emoji\.gg\/emojis\/([a-z0-9-]+)\.(?:gif|png|webp)(?:[?#].*)?$/i);
  return page ? ['/api/emoji?name=' + encodeURIComponent(page[1])] : [url];
}
function advanceGameNameEmojiImage(image) {
  const next = image.dataset.fallbackPng || image.dataset.fallbackWebp;
  if (image.dataset.fallbackPng) image.dataset.fallbackPng = '';
  else image.dataset.fallbackWebp = '';
  if (next) image.src = next;
  else { image.closest('.game-name-emoji').hidden = true; image.closest('.review-identity-check')?.classList.remove('is-gif'); }
}
function reviewIdentityBackplateStyle(data = {}) {
  const hex = warnaHexSah(data.identityBackplateColor, '#0b2238').slice(1);
  const opacity = Number(data.identityBackplateOpacity);
  const alpha = data.identityBackplateOpacity == null || !Number.isFinite(opacity) ? 0.85 : Math.max(0, Math.min(100, opacity)) / 100;
  return '--identity-backplate:rgba(' + [0,2,4].map(index => parseInt(hex.slice(index, index + 2),16)).join(',') + ',' + alpha + ');';
}
function reviewAnnouncementConfig(data = {}) {
  let actionUrl = '';
  try {
    const url = new URL(String(data.announcementActionUrl || '').trim());
    if (url.protocol === 'https:' && !url.username && !url.password) actionUrl = url.href;
  } catch (_) {}
  return {
    enabled: data.announcementEnabled === true,
    label: String(data.announcementLabel || 'Pengumuman H4SX').trim().slice(0, 60),
    background: warnaHexSah(data.announcementBackground, '#effbff'),
    border: warnaHexSah(data.announcementBorder, '#88dbf5'),
    labelColor: warnaHexSah(data.announcementLabelColor, '#008ebd'),
    labelTextColor: warnaHexSah(data.announcementLabelTextColor, '#ffffff'),
    actionEnabled: data.announcementActionEnabled === true,
    actionText: String(data.announcementActionText || 'Lihat lanjut').trim().slice(0, 40),
    actionUrl
  };
}
function reviewAnnouncementStyle(config) {
  return '--announcement-bg:' + config.background + ';--announcement-border:' + config.border + ';--announcement-label-bg:' + config.labelColor + ';--announcement-label-text:' + config.labelTextColor + ';';
}
function reviewAnnouncementLabel(config) {
  return config.enabled ? '<span class="review-announcement-label"><i class="fa-solid fa-bullhorn" aria-hidden="true"></i> ' + escapeHtml(config.label) + '</span>' : '';
}
function reviewAnnouncementAction(config) {
  return config.actionEnabled && config.actionUrl ? '<a class="review-announcement-action" href="' + escapeHtml(config.actionUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(config.actionText) + ' <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>' : '';
}
function reviewAnnouncementGifSize(value) {
  const size = Number(value);
  return Number.isFinite(size) && size > 0 ? Math.max(50, Math.min(200, size)) : 100;
}
function reviewAnnouncementGifHTML(value) {
  const raw = String(value || '');
  if (/^data:image\/(?:gif|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(raw) && raw.length <= 550000) return '<span class="game-name-emoji"><img src="' + escapeHtml(raw) + '" alt="" decoding="async" onerror="this.closest(\'.game-name-emoji\').hidden=true"></span>';
  return customNameEmojiHTML(value);
}
function customNameEmojiHTML(value) {
  const urls = gameNameEmojiImages(value);
  if (!urls.length) return '';
  return '<span class="game-name-emoji custom" aria-hidden="true"><img src="' + escapeHtml(urls[0]) + '" data-fallback-png="' + escapeHtml(urls[1] || '') + '" data-fallback-webp="' + escapeHtml(urls[2] || '') + '" alt="" loading="lazy" decoding="async" onerror="advanceGameNameEmojiImage(this)"></span>';
}
function gameNameEmojiHTML(game) {
  const choice = gameNameEmojiChoice(game);
  if (choice === 'none') return '';
  const preset = GAME_NAME_EMOJI_PRESETS[choice];
  if (preset) {
    const base = 'assets/animated-nav/' + preset;
    return '<span class="game-name-emoji" aria-hidden="true"><picture><source media="(prefers-reduced-motion: reduce)" srcset="' + base + '.png"><img src="' + base + '.webp" alt="" loading="lazy" decoding="async" onerror="this.closest(\'.game-name-emoji\').hidden=true"></picture></span>';
  }
  return customNameEmojiHTML(choice);
}
function renderGames() {
  renderPlatformFilters();
  const shopSection = document.getElementById('shop-section');
  const gameGrid = document.getElementById('game-grid');
  const visibleGames = catalogGames().sort((a, b) => Number(Boolean(a.oos)) - Number(Boolean(b.oos)));
  if (shopSection) {
    shopSection.classList.toggle('platform-open', platformGamesOpen);
    shopSection.classList.toggle('platform-picker-mode', !platformGamesOpen);
  }
  if (gameGrid && gameGrid.parentNode) {
    let subHead = document.getElementById('platform-subgames-head');
    if (!subHead) {
      subHead = document.createElement('div');
      subHead.id = 'platform-subgames-head';
      subHead.className = 'platform-subgames-head';
      gameGrid.parentNode.insertBefore(subHead, gameGrid);
    }
    if (platformGamesOpen) {
      const totalItems = visibleGames.reduce((sum, g) => sum + (Number(g.count) || 0), 0);
      subHead.innerHTML =
        '<button type="button" class="platform-back-btn" onclick="closePlatformGames()"><i class="fa-solid fa-arrow-left"></i> Semua Platform</button>' +
        '<div class="platform-open-info"><strong>' + escapeHtml(activePlatform) + '</strong><span>' + visibleGames.length + ' pilihan • ' + totalItems + ' item</span></div>';
    } else {
      subHead.innerHTML = '';
    }
  }
  document.getElementById('game-grid').innerHTML = visibleGames.map(g => {
    const badgeMeta = getGameBadgeMeta(g.badge || g.badgeTitle || g.badgeText || g.titleBadge || g.label);
    const badge = badgeMeta ? '<div class="gc-badge ' + badgeMeta.key + '">' + customNameEmojiHTML(g.badgeEmoji) + escapeHtml(badgeMeta.text) + '</div>' : '';
    const consultation = getGameConsultationConfig(g.name);
    if (consultation && consultation.active) {
      const consultationBadge = '<div class="gc-badge consultation">' + customNameEmojiHTML(g.badgeEmoji) + escapeHtml(consultation.label || 'Konsultasi') + '</div>';
      return '<div class="gc reveal consultation-game-card" onclick="openGameConsultation(\'' + g.name.replace(/'/g,"\\'") + '\')"><div class="gc-icon-wrap">' + consultationBadge + renderMediaHTML(g, 'game') + '</div><div class="gc-name">' + gameNameEmojiHTML(g) + '<span>' + escapeHtml(g.name.toUpperCase()) + '</span></div></div>';
    }
    if (g.oos) return '<div class="gc oos reveal"><div class="gc-icon-wrap">' + badge + renderMediaHTML(g, 'game') + '<div class="oos-pill">' + customNameEmojiHTML(g.badgeEmoji) + 'Soon</div></div><div class="gc-name">' + gameNameEmojiHTML(g) + '<span>' + escapeHtml(g.name.toUpperCase()) + '</span></div></div>';
    return '<div class="gc reveal" onclick="openGame(\'' + g.name.replace(/'/g,"\\'") + '\')"><div class="gc-icon-wrap">' + badge + renderMediaHTML(g, 'game') + '</div><div class="gc-name">' + gameNameEmojiHTML(g) + '<span>' + escapeHtml(g.name.toUpperCase()) + '</span></div></div>';
  }).join('');
  initScrollReveal();
}
function openGame(name, options = {}) {
  if (!isCatalogGameVisible(name)) { showHome(); toast('Game ini sedang disembunyikan.', true); return; }
  currentGame = name;
  if (!options.fromUrl) updateGameUrl(name);
  // Highlight active game
  document.querySelectorAll('.gc').forEach(el => el.classList.remove('active'));
  let items = inventory.filter(i => isCustomerProductVisible(i) && gameGroupName(i) === name && !isPermanentFruitCatalogItem(i));
  items = sortProductsForDisplay(items);
  document.getElementById('pv-title').innerHTML = gameNameEmojiHTML(configuredGameByName(name) || { name }) + '<span>' + escapeHtml(name) + '</span>';
  document.getElementById('pv-count').textContent = items.length + ' item tersedia';
  const grid = document.getElementById('inventory-grid');
  if (grid) grid.innerHTML = renderProductSkeleton(6);
  let banner = '';
  if (name === 'Robux Via Log in') {
    banner = '<div style="grid-column:1/-1;background:rgba(245,158,11,0.06);border:1px solid var(--border2);border-radius:var(--radius);padding:16px 20px;margin-bottom:10px;display:flex;gap:12px;align-items:flex-start;"><i class="fa-solid fa-circle-info" style="color:var(--sky);font-size:16px;flex-shrink:0;margin-top:2px"></i><div><div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--sky);margin-bottom:6px"><i class="fa-solid fa-circle-info"></i> Cara Top Up Via Log In</div><div style="font-size:13px;color:var(--ink);line-height:1.9;font-weight:300"><i class="fa-brands fa-whatsapp"></i> <strong>Hubungi Admin</strong> via WhatsApp dan hantar username & password Roblox.<br><i class="fa-solid fa-clock"></i> Proses antara <strong>1-25 minit</strong>.<br><i class="fa-solid fa-shield-halved"></i> Akaun dipulangkan segera selepas top up selesai.<br><i class="fa-solid fa-lock"></i> Pastikan tiada <strong>2FA</strong> aktif.</div><a href="https://wa.me/' + WA_NUMBER + '" target="_blank" style="display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:8px 14px;background:var(--sky);color:#fff;border-radius:8px;font-size:12px;font-weight:700;text-decoration:none;"><i class="fa-brands fa-whatsapp"></i> DM Admin</a></div></div>';
  }
  banner += renderGamePurchaseNotice(name);
  currentProductItems = items;
  currentProductBanner = banner;
  currentProductFilter = 'all';
  renderProductFilters();
  showView('product-view');
  setTimeout(() => {
    renderProductGrid();
    if (options.itemId != null && options.itemId !== '') {
      setTimeout(() => openProductImage(options.itemId, {
        fromUrl: true,
        variantId: options.variantId,
        promoCode: options.promoCode,
        autoRedeem: options.autoRedeem
      }), 80);
    }
  }, 90);
}
function openSearch() { document.getElementById('search-overlay').classList.add('show'); document.body.style.overflow='hidden'; setTimeout(()=>document.getElementById('search-input').focus(),100); }
function closeSearch() { document.getElementById('search-overlay').classList.remove('show'); document.body.style.overflow=''; document.getElementById('search-input').value=''; document.getElementById('search-results').innerHTML=''; }
function quickSearch(text) {
  const input = document.getElementById('search-input');
  if (!input) return;
  input.value = text;
  doSearch(text);
  input.focus();
}
function searchTextForItem(item) {
  return [
    item.name, item.game, gameGroupName(item), item.desc, item.promoLabel,
    item.platform, item.subcategory, item.gameGroup, item.category,
    item.badge, item.badgeTitle, Number(item.price || 0).toFixed(2)
  ].filter(Boolean).join(' ').toLowerCase();
}
function parseSearchIntent(q) {
  const text = q.toLowerCase().trim();
  const maxMatch = text.match(/(?:bawah|under|<=|max)\s*(?:rm)?\s*(\d+(?:\.\d+)?)/i) || text.match(/rm\s*(\d+(?:\.\d+)?)\s*(?:bawah|under)/i);
  return {
    text,
    wantsStock: /\b(stok|stock|ready|ada|available)\b/.test(text),
    wantsPromo: /\b(promo|sale|discount|offer)\b/.test(text),
    wantsCheap: /\b(murah|cheap|budget)\b/.test(text),
    wantsVideo: /\b(video|vid)\b/.test(text),
    maxPrice: maxMatch ? Number(maxMatch[1]) : null
  };
}
function doSearch(q) {
  const res = document.getElementById('search-results');
  if (!q.trim()) { res.innerHTML=''; return; }
  const intent = parseSearchIntent(q);
  const plainTerms = intent.text
    .replace(/\b(stok|stock|ready|ada|available|promo|sale|discount|offer|murah|cheap|budget|video|vid|bawah|under|max|rm)\b/g, ' ')
    .replace(/[<=>]/g, ' ')
    .split(/\s+/)
    .filter(t => t && !/^\d+(\.\d+)?$/.test(t));
  let hits = inventory.filter(item => {
    if (!isCustomerProductVisible(item)) return false;
    if (isPermanentFruitCatalogItem(item)) return false;
    const hay = searchTextForItem(item);
    const textMatch = !plainTerms.length || plainTerms.every(t => hay.includes(t));
    if (!textMatch) return false;
    if (intent.wantsStock && isOutOfStock(item)) return false;
    if (intent.wantsPromo && !(item.promoLabel || (item.originalPrice && item.originalPrice > item.price))) return false;
    if (intent.wantsCheap && Number(item.price || 0) > 5) return false;
    if (intent.wantsVideo && !isVideoMediaUrl(productMediaUrl(item), item)) return false;
    if (intent.maxPrice != null && Number(item.price || 0) > intent.maxPrice) return false;
    return true;
  });
  hits.sort((a, b) => {
    const stockDiff = isOutOfStock(a) - isOutOfStock(b);
    if (stockDiff) return stockDiff;
    return 0;
  });
  if (!hits.length) { res.innerHTML='<p class="sr-empty">Tiada produk untuk "' + escapeHtml(q) + '". Cuba cari nama game, "stok ada", "promo", "murah", atau "under rm10".</p>'; return; }
  res.innerHTML = '<div class="search-summary"><b>' + hits.length + '</b> result untuk "' + escapeHtml(q) + '"</div>' + hits.slice(0,8).map(item => {
    const appliedPromo = productPromoResult(item, savedProductPromoCode(item));
    const pHTML = appliedPromo.valid
      ? '<span class="pprice" style="font-size:15px">RM' + appliedPromo.final.toFixed(2) + '</span><span class="pprice-old" style="font-size:10px">RM' + appliedPromo.base.toFixed(2) + '</span>'
      : ((item.originalPrice && item.originalPrice > item.price)
        ? '<span class="pprice" style="font-size:15px">RM' + Number(item.price).toFixed(2) + '</span><span class="pprice-old" style="font-size:10px">RM' + item.originalPrice + '</span>'
        : '<span class="pprice" style="font-size:15px">RM' + Number(item.price).toFixed(2) + '</span>');
    const oos = isOutOfStock(item);
    const buyBtn = oos ? '<button class="pbuy whatsapp-buy" disabled style="height:26px;font-size:9px">HABIS</button>' : '<button class="pbuy whatsapp-buy" style="height:26px;font-size:9px" onclick="event.stopPropagation();closeSearch();buyNowItem(' + item.id + ')"><i class="fa-brands fa-whatsapp"></i> WA</button>';
    return '<div class="pc search-card" onclick="closeSearch();openGame(\'' + gameGroupName(item).replace(/'/g,"\\'") + '\')"><div class="pimg" style="height:110px" role="button" tabindex="0" data-product-id="' + item.id + '" onclick="event.stopPropagation();openProductImage(' + item.id + ')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();event.stopPropagation();openProductImage(' + item.id + ')}">' + renderMediaHTML(item, 'search') + '</div><div class="pbody" style="padding:10px">' + productMiniStatusHTML(item) + '<div class="pname" style="font-size:13px">' + customNameEmojiHTML(item.nameEmoji) + escapeHtml(item.name) + '</div><div class="psold" style="font-size:10px;margin-bottom:6px">' + escapeHtml(gameGroupName(item)) + '</div><div style="display:flex;align-items:center;justify-content:space-between;gap:6px"><div>' + pHTML + '</div>' + buyBtn + '</div></div></div>';
  }).join('');
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeSearch(); closeQR(); closeProductImage();
    closeAiHelper();
    if (document.getElementById('changelog-modal')?.classList.contains('show')) dismissChangelog();
  }
});
function initScrollReveal() {
  const obs = new IntersectionObserver(entries => { entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target); } }); }, { threshold:0.1 });
  document.querySelectorAll('.reveal:not(.visible)').forEach(el => obs.observe(el));
}
function animateCounters() {
  document.querySelectorAll('[data-target]').forEach(el => {
    const target = parseInt(el.dataset.target), prefix = el.dataset.prefix||'', suffix = el.dataset.suffix||'';
    el.textContent = prefix + target + suffix;
  });
}
function getCartCount() { return cartItems.reduce((s,ci)=>s+ci.qty,0); }
function getMaxPurchase(item) { 
  if (!item) return null; 
  if (Number.isFinite(item.maxPurchase) && item.maxPurchase > 0) return Math.floor(item.maxPurchase); 
  if (Number.isFinite(item.stock) && item.stock > 0) return item.stock;
  if (item.game === 'Brookhaven') return 1; 
  return null; 
}
function boolFromItem(item, keys) {
  for (const k of keys) {
    if (item[k] === true) return true;
    if (typeof item[k] === 'string' && item[k].toLowerCase() === 'true') return true;
  }
  return false;
}
function numberFromItem(item, keys) {
  for (const k of keys) {
    const v = Number(item[k]);
    if (Number.isFinite(v) && v >= 0) return Math.floor(v);
  }
  return null;
}
function getCheckoutRequirement(item) {
  if (!item) return { requireLogin:false, requirePassword:false, backupCodeCount:0 };
  const isRobux = item.game === 'Robux Via Log in';
  const requireLogin = boolFromItem(item, ['requireLogin', 'requiresLogin', 'needLogin', 'needCredentials']) || isRobux;
  const requirePassword = boolFromItem(item, ['requirePassword', 'requiresPassword', 'needPassword']) || isRobux;
  const backupFromNumber = numberFromItem(item, ['backupCodeCount', 'backupCodesCount', 'backup_count']);
  const requireBackup = boolFromItem(item, ['requireBackupCodes', 'needBackupCodes', 'requiresBackupCodes']) || isRobux;
  const backupCodeCount = backupFromNumber != null ? backupFromNumber : (requireBackup ? 2 : 0);
  return { requireLogin, requirePassword, backupCodeCount: Math.max(0, Math.min(2, backupCodeCount)) };
}
function resolveCheckoutRequirements() {
  return cartItems.reduce((acc, ci) => {
    const item = inventory.find(i => i.id === ci.id);
    const r = getCheckoutRequirement(item);
    return {
      requireLogin: acc.requireLogin || r.requireLogin,
      requirePassword: acc.requirePassword || r.requirePassword,
      backupCodeCount: Math.max(acc.backupCodeCount, r.backupCodeCount)
    };
  }, { requireLogin:false, requirePassword:false, backupCodeCount:0 });
}
function updateCredentialFields() {
  const block = document.getElementById('account-cred-block');
  const userLabel = document.getElementById('login-user-label');
  const passLabel = document.getElementById('login-pass-label');
  const back1 = document.getElementById('backup-wrap-1');
  const back2 = document.getElementById('backup-wrap-2');
  if (!block || !userLabel || !passLabel || !back1 || !back2) return;
  const showBlock = checkoutReq.requireLogin || checkoutReq.requirePassword || checkoutReq.backupCodeCount > 0;
  block.classList.toggle('hidden', !showBlock);
  userLabel.style.display = checkoutReq.requireLogin ? 'block' : 'none';
  document.getElementById('login-username').style.display = checkoutReq.requireLogin ? 'block' : 'none';
  passLabel.style.display = checkoutReq.requirePassword ? 'block' : 'none';
  document.getElementById('login-password').style.display = checkoutReq.requirePassword ? 'block' : 'none';
  back1.classList.toggle('hidden', checkoutReq.backupCodeCount < 1);
  back2.classList.toggle('hidden', checkoutReq.backupCodeCount < 2);
}
function posterRoundRect(ctx, x, y, width, height, radius, fill, stroke = '') {
  ctx.beginPath(); ctx.roundRect(x, y, width, height, radius);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
function posterWrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
  const words = String(text || '').split(/\s+/); let line = ''; let used = 0;
  for (let index = 0; index < words.length && used < maxLines; index++) {
    const test = line ? line + ' ' + words[index] : words[index];
    if (ctx.measureText(test).width > maxWidth && line) { ctx.fillText(line, x, y + used * lineHeight); line = words[index]; used++; }
    else line = test;
  }
  if (used < maxLines && line) { if (words.length && ctx.measureText(line).width > maxWidth) line = line.slice(0, Math.max(1, line.length - 3)) + '...'; ctx.fillText(line, x, y + used * lineHeight); used++; }
  return y + used * lineHeight;
}
function loadPosterCanvasImage(url) {
  return new Promise(resolve => {
    if (!url) return resolve(null);
    const image = new Image(); const timer = setTimeout(() => resolve(null), 6000);
    image.crossOrigin = 'anonymous';
    image.onload = () => { clearTimeout(timer); resolve(image); };
    image.onerror = () => { clearTimeout(timer); resolve(null); };
    image.src = url;
  });
}
async function generateProductPromoPoster(item) {
  if (!item) return;
  const button = document.getElementById('product-modal-poster-btn');
  const original = button?.innerHTML || '';
  if (button) { button.disabled = true; button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Membuat...'; }
  try {
    toast('Poster promo sedang dibuat...');
    const variants = productVariants(item).filter(variant => Number(variant.stock) !== 0).slice(0, 12);
    const variantPrices = variants.map(variant => Number(variant.price || 0)).filter(Number.isFinite);
    const basePrice = variantPrices.length ? Math.min(...variantPrices) : Number(item.price || 0);
    const priceItem = flashDropStartingItem(item);
    const promo = productPromoResult(priceItem, savedProductPromoCode(item));
    const desc = String(item.desc || item.description || 'Produk digital H4SX STORE.').replace(/\s+/g, ' ').trim().slice(0, 260);
    const stock = isOutOfStock(item) ? 'HABIS STOK' : (item.stock != null ? Number(item.stock) + ' STOK TERSEDIA' : 'TERSEDIA');
    const image = productPosterUrl(item) || getProductScreenshotFallback();
    const oldPrice = promo.valid ? promo.base : ((item.originalPrice && Number(item.originalPrice) > Number(item.price)) ? Number(item.originalPrice) : 0);
    const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    const background = ctx.createLinearGradient(0, 0, 1080, 1080); background.addColorStop(0, '#eaf8ff'); background.addColorStop(.55, '#ffffff'); background.addColorStop(1, '#e8f5ff'); ctx.fillStyle = background; ctx.fillRect(0, 0, 1080, 1080);
    ctx.strokeStyle = '#cce9f6'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(24, 24, 1032, 1032, 38); ctx.stroke();
    ctx.fillStyle = '#078bc1'; ctx.font = '900 34px Arial'; ctx.fillText('H4SX STORE', 58, 83);
    ctx.fillStyle = '#68859a'; ctx.font = '700 14px Arial'; ctx.fillText('PRODUK DIGITAL MALAYSIA', 59, 111);
    const category = String(gameGroupName(item) || item.platform || 'H4SX').toUpperCase().slice(0, 28); ctx.font = '800 16px Arial'; const categoryWidth = Math.min(320, ctx.measureText(category).width + 44); posterRoundRect(ctx, 1022 - categoryWidth, 61, categoryWidth, 48, 24, '#102c47'); ctx.fillStyle = '#ffffff'; ctx.fillText(category, 1044 - categoryWidth, 92);
    posterRoundRect(ctx, 54, 145, 972, 808, 34, 'rgba(255,255,255,.94)', '#d3ebf5');
    posterRoundRect(ctx, 78, 170, 430, 758, 26, '#eaf8ff');
    const posterImage = await loadPosterCanvasImage(image);
    if (posterImage) {
      const maxW = 382, maxH = 650, ratio = Math.min(maxW / posterImage.naturalWidth, maxH / posterImage.naturalHeight); const drawW = posterImage.naturalWidth * ratio, drawH = posterImage.naturalHeight * ratio;
      ctx.drawImage(posterImage, 293 - drawW / 2, 200 + (650 - drawH) / 2, drawW, drawH);
    } else {
      ctx.fillStyle = '#0ea5e9'; ctx.font = '1000 86px Arial'; ctx.textAlign = 'center'; ctx.fillText('H4SX', 293, 525); ctx.textAlign = 'left';
    }
    posterRoundRect(ctx, 110, 850, Math.min(330, ctx.measureText(stock).width + 50), 48, 24, isOutOfStock(item) ? '#ef4444' : '#10b981'); ctx.fillStyle = '#fff'; ctx.font = '900 14px Arial'; ctx.fillText(stock, 134, 880);
    const copyX = 548; ctx.fillStyle = '#0ea5e9'; ctx.font = '900 14px Arial'; ctx.fillText('READY TO ORDER', copyX, 214);
    ctx.fillStyle = '#102c47'; ctx.font = '900 42px Arial'; let cursorY = posterWrapText(ctx, item.name || 'Produk H4SX', copyX, 266, 425, 48, 3) + 10;
    ctx.fillStyle = '#627d91'; ctx.font = '500 18px Arial'; cursorY = posterWrapText(ctx, desc, copyX, cursorY, 425, 28, 4) + 17;
    ctx.fillStyle = '#7891a4'; ctx.font = '800 13px Arial'; ctx.fillText(variants.length ? 'HARGA DARI' : 'HARGA', copyX, cursorY); cursorY += 48;
    ctx.fillStyle = '#069bd5'; ctx.font = '1000 52px Arial'; ctx.fillText('RM' + promo.final.toFixed(2), copyX, cursorY);
    if (oldPrice > promo.final) { ctx.fillStyle = '#9cafbb'; ctx.font = '700 18px Arial'; ctx.fillText('dulu RM' + oldPrice.toFixed(2), copyX + 245, cursorY - 3); }
    cursorY += 44;
    if (variants.length) {
      ctx.fillStyle = '#7891a4'; ctx.font = '900 12px Arial'; ctx.fillText('PILIHAN TYPE', copyX, cursorY); cursorY += 17;
      variants.forEach((variant, index) => { const col = index % 2, row = Math.floor(index / 2), x = copyX + col * 218, y = cursorY + row * 54; posterRoundRect(ctx, x, y, 205, 44, 11, '#f7fcff', '#d8ebf4'); ctx.fillStyle = '#294a62'; ctx.font = '800 12px Arial'; ctx.fillText(String(variant.name || 'Type').slice(0, 17), x + 11, y + 18); ctx.fillStyle = '#079bd1'; ctx.font = '900 12px Arial'; ctx.fillText('RM' + Number(variant.price || 0).toFixed(2), x + 11, y + 35); });
    }
    ctx.fillStyle = '#4f7188'; ctx.font = '800 16px Arial'; ctx.fillText('✓ Transaksi Telus', 60, 1012); ctx.fillText('⚡ Proses Pantas', 260, 1012); ctx.fillStyle = '#0a8fc5'; ctx.font = '900 24px Arial'; ctx.fillText('www.h4sxmy.xyz', 814, 1013);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Poster tidak dapat dijana');
    try {
      if (!navigator.clipboard || !window.ClipboardItem) throw new Error('Clipboard gambar tidak disokong');
      await Promise.race([
        navigator.clipboard.write([new ClipboardItem({ 'image/png':blob })]),
        new Promise((resolve, reject) => setTimeout(() => reject(new Error('Clipboard tidak memberi respons')), 4500))
      ]);
      toast('Poster promo sudah disalin ke clipboard!');
    } catch (clipboardError) {
      const link = document.createElement('a');
      link.download = 'h4sx-poster-' + String(item.name || 'produk').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
      toast('Poster promo dimuat turun.');
    }
  } catch (error) {
    console.error('Poster promo gagal:', error);
    toast('Tak dapat buat poster. Cuba semula selepas gambar siap dimuatkan.', true);
  } finally {
    if (button) { button.disabled = false; button.innerHTML = original; }
  }
}
function generateModalProductPoster() {
  const item = inventory.find(entry => String(entry.id) === String(modalItemId));
  if (item) generateProductPromoPoster(item);
}
window.generateModalProductPoster = generateModalProductPoster;

async function takeScreenshot() {
  try {
    const ssBtn = document.getElementById('pv-ss-btn');
    if (ssBtn) { ssBtn.disabled = true; ssBtn.style.opacity = '0.55'; }
    
    toast('Screenshot produk sedang dibuat...', false);

    const filters = activeProductFilters();
    const activeFilter = filters.find(f => f.id === currentProductFilter) || filters[0];
    let items = currentProductItems
      .filter(activeFilter.test)
      .sort((a, b) => isOutOfStock(a) - isOutOfStock(b));
    /* Permanent Fruit special handling disabled. */
    if (!items.length) {
      toast('Tiada produk untuk screenshot', true);
      return;
    }

    const board = document.createElement('div');
    board.className = 'product-ss-board';
    const maxCols = items.length <= 5 ? items.length : 5;
    const ssCols = Math.max(1, maxCols);
    const ssCardWidth = items.length <= 2 ? 270 : 230;
    const ssGap = 10;
    const ssPadding = 48;
    const ssGridWidth = (ssCols * ssCardWidth) + ((ssCols - 1) * ssGap);
    const ssBoardWidth = Math.max(560, Math.min(1280, ssGridWidth + ssPadding));
    board.style.setProperty('--ss-cols', String(ssCols));
    board.style.setProperty('--ss-card-width', `${ssCardWidth}px`);
    board.style.setProperty('--ss-board-width', `${ssBoardWidth}px`);
    board.innerHTML = `
      <div class="product-ss-head">
        <img src="https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png" alt="H4SX">
        <div>
          <div class="product-ss-brand">H4SX STORE</div>
          <div class="product-ss-title">${escapeForHtml(currentGame || 'Produk')}${currentProductFilter !== 'all' ? ' — ' + escapeForHtml(activeFilter.label) : ''}</div>
        </div>
        <div class="product-ss-count">${items.length} item</div>
      </div>
      <div class="product-ss-grid">
        ${items.map(item => {
          const oos = isOutOfStock(item);
          const posterClass = '';
          const price = Number(item.price || 0).toFixed(2);
          const oldPrice = item.originalPrice && item.originalPrice > item.price
            ? `<span class="product-ss-old">RM${escapeForHtml(item.originalPrice)}</span>`
            : '';
          return `
            <div class="product-ss-card${oos ? ' is-oos' : ''}">
              <div class="product-ss-img">
                <img class="${posterClass.trim()}" src="${escapeForHtml(productPosterUrl(item) || getProductScreenshotFallback())}" alt="${escapeForHtml(item.name || '')}" crossorigin="anonymous" onerror="this.onerror=null;this.src='${escapeForHtml(getProductScreenshotFallback())}'">
                ${oos ? '<span class="product-ss-stock out">Habis</span>' : getStockLabelForScreenshot(item)}
              </div>
              <div class="product-ss-body">
                <div class="product-ss-name">${escapeForHtml(item.name || 'Item')}</div>
                <div class="product-ss-price"><span>RM${price}</span>${oldPrice}</div>
              </div>
            </div>`;
        }).join('')}
      </div>
      <div class="product-ss-foot">www.h4sxmy.xyz</div>`;
    document.body.appendChild(board);
    await waitForBoardImages(board);
    await ensureHtml2Canvas();

    const canvas = await html2canvas(board, {
      backgroundColor: null,
      scale: 2,
      useCORS: true,
      allowTaint: false,
      logging: false
    });
    board.remove();
    
    // Convert canvas to blob and copy to clipboard
    canvas.toBlob(async (blob) => {
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          const item = new ClipboardItem({ 'image/png': blob });
          await navigator.clipboard.write([item]);
          toast('Screenshot produk disalin ke clipboard!', false);
        } else {
          // Fallback: download if clipboard not supported
          const link = document.createElement('a');
          link.download = `h4sx-${(currentGame || 'produk').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${Date.now()}.png`;
          link.href = canvas.toDataURL('image/png');
          link.click();
          toast('Clipboard tidak disokong, muat turun screenshot...', false);
        }
      } catch (clipErr) {
        console.error('Clipboard error:', clipErr);
        // Fallback: download
        const link = document.createElement('a');
        link.download = `h4sx-${(currentGame || 'produk').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${Date.now()}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        toast('Clipboard tidak disokong, muat turun screenshot...', false);
      }
    });
    
  } catch (err) {
    toast('Gagal mengambil screenshot', true);
    console.error(err);
  } finally {
    const ssBtn = document.getElementById('pv-ss-btn');
    if (ssBtn) { ssBtn.disabled = false; ssBtn.style.opacity = '1'; }
  }
}
function escapeForHtml(value) {
  return cleanUiMojibakeText(String(value ?? ''))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
function escapeCssUrl(value) {
  return escapeForHtml(String(value ?? '').replace(/['"\\\n\r]/g, ''));
}
function getStockLabelForScreenshot(item) {
  const stock = Number(item.stock);
  if (Number.isFinite(stock) && stock > 0 && stock <= 3) {
    return '<span class="product-ss-stock low">Stok ' + stock + '</span>';
  }
  return '<span class="product-ss-stock ok">Ready</span>';
}
function getProductScreenshotFallback() {
  const game = catalogGames(true).find(g => g.name === currentGame);
  return cleanUrl(game?.img || 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png');
}
function waitForBoardImages(root) {
  const imgs = [...root.querySelectorAll('img')];
  if (!imgs.length) return Promise.resolve();
  return Promise.race([
    Promise.all(imgs.map(img => new Promise(resolve => {
      if (img.complete && img.naturalWidth > 0) return resolve();
      img.addEventListener('load', resolve, { once:true });
      img.addEventListener('error', () => setTimeout(resolve, 350), { once:true });
    }))),
    new Promise(resolve => setTimeout(resolve, 5000))
  ]);
}
function updateAddButtons() {
  document.querySelectorAll('.pc').forEach(card => {
    const imgEl = card.querySelector('[data-product-id]');
    if (!imgEl) return;
    const itemId = parseInt(imgEl.getAttribute('data-product-id'));
    const item = inventory.find(i => i.id === itemId);
    if (!item) return;
    const oos = isOutOfStock(item);
    const qty = getCartQtyForItem(itemId);
    const addBtn = card.querySelector('.padd');
    const buyBtn = card.querySelector('.pbuy');
    const cartHint = card.querySelector('.pcart-hint');

    if (addBtn) {
      addBtn.disabled = oos;
      addBtn.classList.toggle('in-cart', qty > 0 && !oos);
      if (oos) {
        addBtn.innerHTML = '<i class="fa-solid fa-ban"></i><span class="padd-txt">Habis</span>';
      } else {
        addBtn.innerHTML = '<i class="fa-solid fa-cart-plus"></i><span class="padd-txt">Cart</span>' + (qty > 0 ? '<span class="padd-qty">' + qty + '</span>' : '');
      }
    }
    if (buyBtn) buyBtn.disabled = oos;
    if (cartHint) {
      cartHint.classList.toggle('show', qty > 0);
      if (qty > 0) cartHint.innerHTML = '<i class="fa-solid fa-check-circle"></i> ' + qty + ' in cart';
    }
    card.style.opacity = oos ? '0.65' : '1';
  });

  document.querySelectorAll('#search-results .pc').forEach(card => {
    const imgEl = card.querySelector('[data-product-id]');
    if (!imgEl) return;
    const itemId = parseInt(imgEl.getAttribute('data-product-id'));
    const item = inventory.find(i => i.id === itemId);
    if (!item) return;
    const buyBtn = card.querySelector('.pbuy');
    if (buyBtn) buyBtn.disabled = isOutOfStock(item);
  });

  if (modalItemId) {
    const modalItem = inventory.find(i => i.id === modalItemId);
    if (modalItem) updateModalCartBtn(modalItem);
  }
}
function addCart(input, originEl, options = {}) {
  if (blockOrderInClosedCatalogView()) return;
  let item, name;
  if (typeof input === 'number') {
    item = inventory.find(i=>i.id===input);
    if (!item || !isCustomerProductVisible(item)) return toast('Produk ini sedang disembunyikan.', true);
    name = item.name;
  } else {
    // For PS servers
    name = input;
    item = { id: name, name: name, price: 0, game: 'PS' }; 
  }
  const variantId = typeof input === 'number' ? String(options.variantId || '') : '';
  const variant = typeof input === 'number' ? getProductVariant(item, variantId) : null;
  if (typeof input === 'number' && productVariants(item).length && !variant) { openProductImage(item.id); toast('Pilih type dahulu'); return; }
  const effectiveItem = typeof input === 'number' ? effectiveProductItem(item, variantId) : item;
  const requestedQty = Math.max(1, Math.floor(Number(options.qty || 1)));
  if (typeof input === 'number' && isOutOfStock(item, variantId)) { toast('Barang habis stok!',true); return; }
  if (getCartCount()>=20) { toast('Cart penuh (max 20)',true); return; }
  
  const targetId = typeof input === 'number' ? input : name;
  const ex = cartItems.find(ci => cartEntryKey(ci.id, ci.variantId) === cartEntryKey(targetId, variantId));
  const max = (typeof input === 'number') ? getMaxPurchase(effectiveItem) : 1;
  
  if (max && ((ex?.qty || 0) + requestedQty) > max) {
    toast('Limit pembelian item ini: ' + max + 'x', true); 
    return; 
  }
  const requestedPromo = typeof input === 'number' ? productPromoResult(effectiveItem, options.promoCode) : { valid: false };
  if (ex) {
    ex.qty += requestedQty;
    if (requestedPromo.valid && !requestedPromo.automatic) ex.promoCode = requestedPromo.promo.code;
  } else {
    cartItems.push({ id: targetId, qty: requestedQty, ...(variant ? { variantId: variant.id, variantName: variant.name } : {}), ...(requestedPromo.valid && !requestedPromo.automatic ? { promoCode: requestedPromo.promo.code } : {}) });
  }
  
  persistCart();
  updateBadge();
  updateAddButtons();
  if (originEl) flyToCart(originEl);
  
  // Spam counter logic
  if (!spamCounts[name]) spamCounts[name] = 0;
  spamCounts[name]++;
  if (spamCounts[name] > 20) spamCounts[name] = 20;
  
  toast('Added to cart ?', false, name, spamCounts[name]);
  clearTimeout(toastTimeouts[name]);
  toastTimeouts[name] = setTimeout(() => { spamCounts[name] = 0; }, 3000);
}
function changeQty(key, delta) {
  const ci = cartItems.find(c => cartEntryKey(c.id, c.variantId) === String(key)); if (!ci) return;
  const item = inventory.find(i=>i.id===ci.id); const max = getMaxPurchase(effectiveProductItem(item, ci.variantId));
  if (delta > 0 && max && ci.qty >= max) { toast('Limit: ' + max + 'x', true); return; }
  ci.qty += delta; if (ci.qty<=0) cartItems = cartItems.filter(c => cartEntryKey(c.id, c.variantId) !== String(key));
  persistCart();
  updateBadge(); 
  renderCart();
  updateAddButtons();
}
function removeItem(key) {
  cartItems = cartItems.filter(c => cartEntryKey(c.id, c.variantId) !== key);
  cartSelectedKeys.delete(String(key));
  persistCart();
  updateBadge(); 
  renderCart();
  updateAddButtons();
}
function clearCart() { 
  if (!cartItems.length) return; 
  cartItems=[];
  cartSelectedKeys.clear();
  persistCart();
  updateBadge(); 
  renderCart(); 
  updateAddButtons();
  toast('Cart cleared');
}
function updateBadge() {
  const count = getCartCount();
  const b = document.getElementById('cart-badge'), p = document.getElementById('cart-pill'), bnb = document.getElementById('bn-badge');
  if (b) { b.textContent=count; b.style.display=count?'flex':'none'; }
  if (p) p.textContent=count;
  if (bnb) { bnb.textContent=count; bnb.style.display=count?'flex':'none'; }
}
function persistCart() {
  try {
    const cleanCart = cartItems
      .filter(item => item && item.id !== undefined && Number.isFinite(Number(item.qty)) && Number(item.qty) > 0)
      .map(item => ({ id: item.id, qty: Math.max(1, Math.min(20, Math.floor(Number(item.qty)))), ...(item.variantId ? { variantId:String(item.variantId), variantName:String(item.variantName || '') } : {}), ...(String(item.promoCode || '').trim() ? { promoCode: String(item.promoCode).trim().toUpperCase() } : {}) }));
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cleanCart));
  } catch (error) {
    console.warn('Cart tidak dapat disimpan', error);
  }
}
function restoreCart() {
  try {
    const savedCart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || '[]');
    if (!Array.isArray(savedCart)) return;
    cartItems = savedCart
      .filter(item => item && item.id !== undefined && Number.isFinite(Number(item.qty)) && Number(item.qty) > 0)
      .slice(0, 20)
      .map(item => ({ id: typeof item.id === 'number' ? item.id : Number(item.id), qty: Math.max(1, Math.min(20, Math.floor(Number(item.qty)))), ...(item.variantId ? { variantId:String(item.variantId), variantName:String(item.variantName || '') } : {}), ...(String(item.promoCode || '').trim() ? { promoCode: String(item.promoCode).trim().toUpperCase() } : {}) }))
      .filter(item => Number.isFinite(item.id));
  } catch (error) {
    localStorage.removeItem(CART_STORAGE_KEY);
    cartItems = [];
  }
}
function selectedCartItems() {
  if (!document.getElementById('cart-select-all')) return cartItems;
  return cartItems.filter(item => cartSelectedKeys.has(cartEntryKey(item.id, item.variantId)));
}
function toggleCartSelectAll(checked) {
  cartSelectedKeys = checked ? new Set(cartItems.map(item => cartEntryKey(item.id, item.variantId))) : new Set();
  renderCart();
}
function toggleCartItemSelection(key, checked) {
  if (checked) cartSelectedKeys.add(String(key));
  else cartSelectedKeys.delete(String(key));
  renderCart();
}
function toggleCart() {
  const overlay = document.getElementById('cart-overlay');
  const opening = !overlay.classList.contains('show');
  if (opening) cartSelectedKeys = new Set(cartItems.map(item => cartEntryKey(item.id, item.variantId)));
  overlay.classList.toggle('show');
  renderCart();
}
function ocClose(e) { if (e.target===document.getElementById('cart-overlay')) toggleCart(); }
function renderCart() {
  const body = document.getElementById('cart-body');
  const shareButton = document.getElementById('cart-share-btn');
  const checkoutButton = document.getElementById('cart-checkout-btn');
  if (shareButton) shareButton.disabled = !cartItems.length;
  if (checkoutButton) checkoutButton.disabled = !cartItems.length;
  if (!cartItems.length) { body.innerHTML = '<div class="cart-empty"><i class="fa-solid fa-bag-shopping" style="font-size:28px;color:var(--border2);margin-bottom:10px;display:block"></i>Cart kosong</div>'; document.getElementById('cart-total').textContent = 'RM0.00'; return; }
  let tot = 0;
  const fragment = document.createDocumentFragment();
  cartItems.forEach(ci => {
    const item = inventory.find(i=>i.id===ci.id); if (!item) return;
    const displayItem = effectiveProductItem(item, ci.variantId);
    const displayName = cartEntryName(item, ci);
    const key = cartEntryKey(ci.id, ci.variantId);
    const promo = getCartPromoResult(item, ci);
    const unitPrice = promo.final;
    const line = (unitPrice * ci.qty).toFixed(2);
    tot += unitPrice * ci.qty;
    const max = getMaxPurchase(displayItem); const limited = max && ci.qty >= max;
    const promoLabel = promo.valid ? ' <span class="cart-promo-tag"><i class="fa-solid fa-ticket"></i>' + escapeHtml(promo.promo.code) + '</span>' : '';
     
    const row = document.createElement('div');
    row.className = 'cart-row';
    row.innerHTML = '<img class="cr-img" src="' + escapeHtml(productPosterUrl(displayItem)) + '" alt="' + escapeHtml(displayName) + '" onerror="this.style.display=\'none\'"><div class="cr-i"><div class="cr-n">' + escapeHtml(displayName) + promoLabel + '</div><div class="cr-p">RM' + unitPrice.toFixed(2) + ' x ' + ci.qty + ' = <strong style="color:var(--sky)">RM' + line + '</strong></div></div><div class="cr-qty"><button class="cr-qty-btn" data-action="qty" data-key="' + escapeHtml(String(key)) + '" data-delta="-1">−</button><span class="cr-qty-num">' + ci.qty + '</span>' + (limited ? '<button class="cr-qty-btn" disabled style="opacity:.4;cursor:not-allowed">+</button>' : '<button class="cr-qty-btn" data-action="qty" data-key="' + escapeHtml(String(key)) + '" data-delta="1">+</button>') + '</div><button class="cr-del" data-action="remove" data-key="' + escapeHtml(String(key)) + '" title="Buang item"><i class="fa-solid fa-trash-can"></i></button>';
    fragment.appendChild(row);
  });
  body.innerHTML = '';
  body.appendChild(fragment);
  document.getElementById('cart-total').textContent = 'RM' + tot.toFixed(2);
}
function initCartEventDelegation() {
  const body = document.getElementById('cart-body');
  if (!body) return;
  body.addEventListener('click', e => {
   const btn = e.target.closest('[data-action]');
   if (!btn) return;
   const action = btn.dataset.action;
   const key = btn.dataset.key;
   if (action === 'qty') {
     const delta = Number(btn.dataset.delta);
     changeQty(key, delta);
   } else if (action === 'select-item') {
     toggleCartItemSelection(key, btn.checked);
   } else if (action === 'remove') {
     removeItem(key);
   }
  });
}
let robloxLookupTimer = null;
let robloxLookupSequence = 0;
let robloxProfileState = { status:'idle', username:'', user:null };

function robloxApiErrorText(value, fallback = 'Profil Roblox tidak dijumpai.') {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object') {
    const nested = value.message || value.error || value.code;
    if (typeof nested === 'string' && nested.trim()) return nested.trim();
  }
  return fallback;
}
async function fetchRobloxProfiles(username) {
  const encoded = encodeURIComponent(username);
  const endpoints = [
    '/api/roblox-user?username=' + encoded,
    '/api/verify-turnstile?action=roblox-user&username=' + encoded
  ];
  let lastError = 'Servis semakan Roblox belum tersedia.';
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, { headers:{ Accept:'application/json' } });
      const raw = await response.text();
      let payload = {};
      try { payload = raw ? JSON.parse(raw) : {}; }
      catch (_) { payload = { error:raw }; }
      if (response.ok && payload.success) return payload;
      lastError = robloxApiErrorText(payload.error, response.status === 404 ? 'Endpoint semakan Roblox belum dipublish.' : lastError);
    } catch (error) {
      lastError = robloxApiErrorText(error, lastError);
    }
  }
  throw new Error(lastError);
}

function productRequiresRobloxLookup(item) {
  const value = item?.robloxUsernameLookup ?? item?.verifyRobloxUsername ?? item?.robloxProfileLookup;
  return value === true || String(value).toLowerCase() === 'true';
}
function checkoutRequiresRobloxLookup() {
  return cartItems.some(cartItem => productRequiresRobloxLookup(inventory.find(item => String(item.id) === String(cartItem.id))));
}
function renderRobloxProfileCheck() {
  const box = document.getElementById('roblox-profile-check');
  if (!box) return;
  const required = checkoutRequiresRobloxLookup();
  box.hidden = !required || robloxProfileState.status === 'idle';
  if (box.hidden) { box.innerHTML = ''; return; }
  if (robloxProfileState.status === 'loading') {
    box.className = 'roblox-profile-check is-loading';
    box.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i><span><strong>Mencari profil Roblox...</strong><small>Semak username dengan Roblox</small></span>';
    return;
  }
  if (robloxProfileState.status === 'error') {
    box.className = 'roblox-profile-check is-error';
    box.innerHTML = '<i class="fa-solid fa-circle-xmark"></i><span><strong>Profil tidak dijumpai</strong><small>' + escapeHtml(robloxProfileState.error || 'Periksa ejaan username dan cuba lagi.') + '</small></span>';
    return;
  }
  if (robloxProfileState.status === 'choices') {
    box.className = 'roblox-profile-check is-choices';
    box.innerHTML = '<div class="roblox-profile-choice-title"><i class="fa-solid fa-users"></i><span><strong>Pilih profil Roblox yang betul</strong><small>Carian “' + escapeHtml(robloxProfileState.query || '') + '” menjumpai beberapa akaun</small></span></div><div class="roblox-profile-options">' + robloxProfileState.users.map((user, index) => {
      const avatar = user.avatarUrl ? '<img src="' + escapeHtml(user.avatarUrl) + '" alt="">' : '<i class="fa-solid fa-user"></i>';
      return '<button type="button" data-roblox-profile-index="' + index + '">' + avatar + '<span><strong>' + escapeHtml(user.displayName) + '</strong><small>@' + escapeHtml(user.username) + ' • ID ' + escapeHtml(user.id) + '</small></span><i class="fa-solid fa-chevron-right"></i></button>';
    }).join('') + '</div>';
    box.querySelectorAll('[data-roblox-profile-index]').forEach(button => button.addEventListener('click', () => {
      const user = robloxProfileState.users[Number(button.dataset.robloxProfileIndex)];
      if (!user) return;
      const input = document.getElementById('roblox-username');
      if (input) input.value = user.username;
      robloxProfileState = { status:'found', username:user.username.toLowerCase(), user };
      renderRobloxProfileCheck();
      valCO();
    }));
    return;
  }
  const user = robloxProfileState.user;
  if (!user) return;
  box.className = 'roblox-profile-check is-found';
  const avatar = user.avatarUrl ? '<img src="' + escapeHtml(user.avatarUrl) + '" alt="Avatar Roblox">' : '<i class="fa-solid fa-user"></i>';
  const verified = user.hasVerifiedBadge ? ' <i class="fa-solid fa-circle-check roblox-verified" title="Verified"></i>' : '';
  box.innerHTML = avatar + '<span><strong>' + escapeHtml(user.displayName) + verified + '</strong><small>@' + escapeHtml(user.username) + ' • ID ' + escapeHtml(user.id) + '</small></span><a href="' + escapeHtml(user.profileUrl) + '" target="_blank" rel="noopener">Buka profil <i class="fa-solid fa-arrow-up-right-from-square"></i></a>';
}
function resetRobloxProfileLookup() {
  if (robloxLookupTimer) clearTimeout(robloxLookupTimer);
  robloxLookupTimer = null;
  robloxLookupSequence++;
  robloxProfileState = { status:'idle', username:'', user:null };
  renderRobloxProfileCheck();
}
async function lookupRobloxUsername(username) {
  const sequence = ++robloxLookupSequence;
  robloxProfileState = { status:'loading', username, user:null };
  renderRobloxProfileCheck();
  valCO();
  try {
    const payload = await fetchRobloxProfiles(username);
    if (sequence !== robloxLookupSequence) return;
    const users = Array.isArray(payload.users) ? payload.users : (payload.user ? [payload.user] : []);
    if (!users.length) throw new Error(robloxApiErrorText(payload.error));
    const input = document.getElementById('roblox-username');
    if (!input || input.value.trim().toLowerCase() !== username.toLowerCase()) return;
    if (payload.exact || users.length === 1) {
      input.value = users[0].username;
      robloxProfileState = { status:'found', username:users[0].username.toLowerCase(), user:users[0] };
    } else {
      robloxProfileState = { status:'choices', username:username.toLowerCase(), query:username, users, user:null };
    }
  } catch (error) {
    if (sequence !== robloxLookupSequence) return;
    robloxProfileState = { status:'error', username:username.toLowerCase(), user:null, error:error.message };
  }
  renderRobloxProfileCheck();
  valCO();
}
function handleRobloxUsernameInput() {
  const input = document.getElementById('roblox-username');
  const username = input?.value.trim() || '';
  if (!checkoutRequiresRobloxLookup()) { resetRobloxProfileLookup(); valCO(); return; }
  if (robloxLookupTimer) clearTimeout(robloxLookupTimer);
  robloxLookupSequence++;
  if (!username) {
    robloxProfileState = { status:'idle', username:'', user:null };
  } else if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    robloxProfileState = { status:'error', username:username.toLowerCase(), user:null, error:'Username mesti 3–20 aksara: huruf, nombor atau underscore.' };
  } else {
    robloxProfileState = { status:'loading', username:username.toLowerCase(), user:null };
    robloxLookupTimer = setTimeout(() => lookupRobloxUsername(username), 550);
  }
  renderRobloxProfileCheck();
  valCO();
}
function goCO(focusPayment) {
  if (blockOrderInClosedCatalogView()) return;
  if (!cartItems.length) { toast('Cart is empty',true); return; }
  document.getElementById('cart-overlay').classList.remove('show');
  let tot = 0;
  
  // Check if this is a promoted item
  const firstItem = inventory.find(i=>i.id===cartItems[0].id);
  const isPromotedItem = isPromotedProduct(firstItem);
  document.getElementById('co-items').innerHTML = cartItems.map(ci => {
    const item = inventory.find(i=>i.id===ci.id); if (!item) return '';
    const promo = getCartPromoResult(item, ci);
    const line = promo.final * ci.qty; tot += line;
    return '<div class="order-row"><span class="or-name">' + escapeHtml(cartEntryName(item, ci)) + (ci.qty>1?' x'+ci.qty:'') + '</span><span class="or-price">RM' + line.toFixed(2) + '</span></div>';
  }).join('');
  document.getElementById('co-total').textContent = 'RM' + tot.toFixed(2);
  
  // Show/hide Roblox username field based on config and if it's promoted item
  const usernameBlock = document.getElementById('roblox-username')?.closest('.co-block');
  const robloxLookupRequired = checkoutRequiresRobloxLookup();
  const usernameRequired = !isPromotedItem && (robloxLookupRequired || storeConfig.checkout?.requireRobloxUsername !== false);
  if (usernameBlock) {
    usernameBlock.style.display = usernameRequired ? '' : 'none';
  }
  if (robloxLookupRequired && usernameRequired) handleRobloxUsernameInput();
  else resetRobloxProfileLookup();
  
  // Show/hide payment methods (QR) based on if it's promoted item
  const paymentSection = document.querySelector('.pay-methods');
  const qrModalBtn = document.getElementById('qr-modal-img');
  if (paymentSection) {
    paymentSection.style.display = isPromotedItem ? 'none' : '';
  }
  // Hide QR panels in checkout for promoted items
  const qrPanels = document.querySelectorAll('[id^="panel-"]');
  qrPanels.forEach(p => p.style.display = isPromotedItem ? 'none' : '');
  
  checkoutReq = resolveCheckoutRequirements();
  updateCredentialFields();
  showView('checkout-view');
  
  // For promoted items, hide send button and show contact promoter button
  const sendBtn = document.getElementById('send-btn');
  let promoterBtn = document.getElementById('promoter-contact-btn');
  if (isPromotedItem) {
    if (sendBtn) sendBtn.style.display = 'none';
    if (!promoterBtn) {
      promoterBtn = document.createElement('button');
      promoterBtn.id = 'promoter-contact-btn';
      promoterBtn.style.cssText = 'width:100%;padding:12px;background:#25D366;color:#fff;border:none;border-radius:var(--radius);font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;';
      sendBtn.parentNode.appendChild(promoterBtn);
    }
    promoterBtn.innerHTML = '<i class="fa-brands fa-whatsapp"></i> Hubungi ' + escapeHtml(firstItem.promotedBy);
    promoterBtn.onclick = () => {
      showConsultationConfirm({
        kicker: 'SEMAK PEMBELIAN',
        title: 'Teruskan ke WhatsApp?',
        description: firstItem.name + ' - RM' + Number(firstItem.price).toFixed(2) + '. Anda akan chat promoter untuk semak stok dan urusan.',
        buttonText: 'Pergi WhatsApp',
        whatsapp: firstItem.promoterPhone,
        message: 'Hi! Saya ingin membeli ' + firstItem.name + ' (RM' + Number(firstItem.price).toFixed(2) + ')'
      });
    };
  } else {
    if (sendBtn) sendBtn.style.display = '';
    if (promoterBtn) promoterBtn.remove();
  }
  
  valCO();
  if (focusPayment && !isPromotedItem) {
    setTimeout(() => {
      const paySection = document.querySelector('.pay-methods');
      if (paySection) {
        smoothScrollWithHeader(paySection);
      }
    }, 280);
  }
}
function valCO() {
  const u = document.getElementById('roblox-username').value.trim(); const b = document.getElementById('send-btn');
  const loginUser = document.getElementById('login-username')?.value.trim() || '';
  const loginPass = document.getElementById('login-password')?.value.trim() || '';
  const backup1 = document.getElementById('backup-code-1')?.value.trim() || '';
  const backup2 = document.getElementById('backup-code-2')?.value.trim() || '';
  
  // Check if this is a promoted item
  let isPromotedItem = false;
  if (cartItems.length > 0) {
    const firstItem = inventory.find(i=>i.id===cartItems[0].id);
    isPromotedItem = isPromotedProduct(firstItem);
  }
  
  let tot = 0; cartItems.forEach(ci => { const it = inventory.find(i=>i.id===ci.id); if (it) tot += getCartUnitPrice(it, ci) * ci.qty; });
  // Check if username is required based on config and if it's promoted item
  const robloxLookupRequired = checkoutRequiresRobloxLookup();
  const usernameRequired = !isPromotedItem && (robloxLookupRequired || storeConfig.checkout?.requireRobloxUsername !== false);
  const profileMatches = robloxProfileState.status === 'found' && robloxProfileState.username === u.toLowerCase();
  const usernameOk = !usernameRequired || (u.length >= 3 && (!robloxLookupRequired || profileMatches));
  const loginOk = !checkoutReq.requireLogin || loginUser.length >= 3;
  const passOk = !checkoutReq.requirePassword || loginPass.length >= 3;
  const backup1Ok = checkoutReq.backupCodeCount < 1 || backup1.length >= 3;
  const backup2Ok = checkoutReq.backupCodeCount < 2 || backup2.length >= 3;
  if (usernameOk && loginOk && passOk && backup1Ok && backup2Ok) {
    b.classList.remove('dis'); b.innerHTML = 'Generate Receipt &nbsp;<i class="fa-solid fa-arrow-right"></i>';
    b.onclick = openReceipt;
    b.href = 'javascript:void(0)';
  } else {
    b.classList.add('dis');
    if (!usernameOk && robloxLookupRequired && robloxProfileState.status === 'loading') b.innerHTML = 'Sedang semak profil Roblox...';
    else if (!usernameOk && robloxLookupRequired && robloxProfileState.status === 'choices') b.innerHTML = 'Pilih profil Roblox yang betul';
    else if (!usernameOk && robloxLookupRequired && robloxProfileState.status === 'error') b.innerHTML = 'Username Roblox tidak dijumpai';
    else if (!usernameOk && robloxLookupRequired) b.innerHTML = 'Masukkan username Roblox yang sah';
    else if (!usernameOk) b.innerHTML = 'Enter username first';
    else if (!loginOk) b.innerHTML = 'Isi login username';
    else if (!passOk) b.innerHTML = 'Isi login password';
    else if (!backup1Ok) b.innerHTML = 'Isi backup code 1';
    else if (!backup2Ok) b.innerHTML = 'Isi backup code 2';
    else b.innerHTML = 'Lengkapkan maklumat';
    b.href = 'javascript:void(0)';
    b.onclick = null;
  }
}
function selectPay(method) {
  activePayMethod = method;
  document.querySelectorAll('.pay-method-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('pay-btn-'+method); if (btn) btn.classList.add('active');
  document.querySelectorAll('.pay-panel').forEach(p => p.classList.remove('active'));
  const panel = document.getElementById('panel-'+method); if (panel) panel.classList.add('active');
  valCO();
}
function openQR(method) {
  const m = method || activePayMethod, data = PAY_QR[m]; if (!data) return;
  const img = document.getElementById('qr-modal-img'), name = document.getElementById('qr-modal-name'), sub = document.getElementById('qr-modal-sub');
  if (img) img.src = data.url; if (name) name.textContent = data.name; if (sub) sub.textContent = data.sub;
  
  // Update QR modal subtitle based on payment method
  if (sub) {
    if (m === 'tng') {
      sub.textContent = "Touch 'n Go eWallet";
    } else {
      sub.textContent = 'DuitNow QR';
    }
  }
  
  document.getElementById('qr-modal')?.classList.add('show');
}
function closeQR() { document.getElementById('qr-modal')?.classList.remove('show'); }
function isCleanRobuxVariantMode(item, variants = []) {
  const style = String(item?.variantStyle || '').trim().toLowerCase();
  if (style === 'image') return false;
  if (style === 'clean' || style === 'text' || item?.cleanVariants === true) return true;
  const hay = [item?.name, item?.game, item?.subcategory, item?.id].map(v => String(v || '')).join(' ');
  if (/\brobux\b/i.test(hay)) return true;
  return variants.length > 0 && variants.every(v => !v.hasOwnImg);
}
function renderProductModalSelection(item, refreshMedia = true) {
  const variants = productVariants(item);
  const selected = getProductVariant(item, modalVariantId);
  const displayItem = effectiveProductItem(item, modalVariantId);
  const cleanMode = isCleanRobuxVariantMode(item, variants);
  const choice = document.getElementById('product-modal-choice');
  const variantWrap = document.getElementById('product-modal-variants');
  const quantityWrap = document.getElementById('product-modal-quantity');
  const linkButtonLabel = document.querySelector('#product-modal-link-btn span');
  if (linkButtonLabel) linkButtonLabel.textContent = selected ? 'Copy Link Type' : 'Copy Link';
  if (choice) choice.hidden = !variants.length;
  if (quantityWrap) quantityWrap.hidden = !variants.length;
  if (variantWrap) {
    variantWrap.classList.toggle('is-clean-grid', cleanMode);
    variantWrap.innerHTML = variants.map(variant => {
      const soldOut = Number.isFinite(Number(variant.stock)) && Number(variant.stock) <= 0;
      const active = variant.id === modalVariantId ? ' active' : '';
      if (cleanMode) {
        const match = String(variant.name || '').trim().match(/^([\d,]+)\s*(?:robux|rbx)\b/i);
        const amountLabel = match ? Number(match[1].replace(/,/g, '')).toLocaleString('en-US') : '';
        const topHtml = match
          ? '<span class="pm-rbx-tag">R$</span><strong class="pm-rbx-amt">' + escapeHtml(amountLabel) + '</strong>'
          : '<span class="pm-variant-name">' + escapeHtml(variant.name) + '</span>';
        return '<button type="button" class="pm-variant pm-variant-clean' + active + '" data-variant-id="' + escapeHtml(variant.id) + '" onclick="selectProductVariant(this.dataset.variantId)"' + (soldOut ? ' disabled' : '') + '>' + topHtml + productVariantPriceHTML(item, variant) + '</button>';
      }
      const image = variant.img ? '<img src="' + escapeHtml(variant.img) + '" alt="" loading="lazy">' : '';
      return '<button type="button" class="pm-variant' + active + '" data-variant-id="' + escapeHtml(variant.id) + '" onclick="selectProductVariant(this.dataset.variantId)"' + (soldOut ? ' disabled' : '') + '>' + image + '<span class="pm-variant-copy"><span class="pm-variant-name">' + escapeHtml(variant.name) + '</span>' + productVariantPriceHTML(item, variant) + '</span></button>';
    }).join('');
  }
  const max = getMaxPurchase(displayItem) || 20;
  modalQuantity = Math.max(1, Math.min(modalQuantity, max));
  const quantityValue = document.getElementById('product-modal-quantity-value');
  const stockLeft = document.getElementById('product-modal-stock-left');
  const descEl = document.getElementById('product-modal-desc');
  if (quantityValue) quantityValue.textContent = modalQuantity;
  if (stockLeft) stockLeft.textContent = displayItem.stock == null ? '' : Math.max(0, Number(displayItem.stock) - getCartQtyForItem(item.id, modalVariantId)) + ' barang tersedia';
  if (descEl) descEl.textContent = displayItem.desc || displayItem.description || item.desc || item.description || 'Tiada description.';
  if (refreshMedia) {
    const mediaWrap = document.getElementById('product-modal-media');
    if (mediaWrap) mediaWrap.innerHTML = renderMediaHTML(cleanMode ? item : displayItem, 'modal');
  }
  const priceEl = document.getElementById('product-modal-price');
  const oldPriceEl = document.getElementById('product-modal-price-old');
  const promo = productPromoResult(displayItem, document.getElementById('product-modal-promo-input')?.value || savedProductPromoCode(displayItem));
  if (priceEl) priceEl.textContent = 'RM' + promo.final.toFixed(2);
  if (oldPriceEl) oldPriceEl.textContent = promo.valid ? 'RM' + promo.base.toFixed(2) : ((displayItem.originalPrice && displayItem.originalPrice > displayItem.price) ? 'RM' + Number(displayItem.originalPrice).toFixed(2) : '');
  const summaryEl = document.getElementById('product-modal-summary');
  if (summaryEl) {
    const saving = displayItem.originalPrice && displayItem.originalPrice > displayItem.price ? Math.max(0, Number(displayItem.originalPrice) - Number(displayItem.price || 0)) : 0;
    const stockText = isOutOfStock(item, modalVariantId) ? 'Habis stok' : (displayItem.stock != null ? displayItem.stock + ' stok' : 'Tersedia');
    summaryEl.innerHTML = '<div><span>Type</span><strong>' + escapeHtml(selected?.name || item.game || '-') + '</strong></div>' +
      '<div><span>Status</span><strong>' + escapeHtml(stockText) + '</strong></div>' +
      '<div><span>Jimat</span><strong>' + (saving ? 'RM' + saving.toFixed(2) : 'Harga Net') + '</strong></div>';
  }
  const metaEl = document.getElementById('product-modal-meta');
  if (metaEl) {
    const chips = [];
    if (selected) chips.push('<span class="pm-chip"><i class="fa-solid fa-layer-group"></i>' + escapeHtml(selected.name) + '</span>');
    if (item.promoLabel) chips.push('<span class="pm-chip hot"><i class="fa-solid fa-tag"></i>' + escapeHtml(item.promoLabel) + '</span>');
    if (isOutOfStock(item, modalVariantId)) chips.push('<span class="pm-chip out"><i class="fa-solid fa-box-open"></i>Habis Stok</span>');
    else if (displayItem.stock != null) chips.push('<span class="pm-chip stock"><i class="fa-solid fa-box"></i>' + displayItem.stock + ' stok</span>');
    metaEl.innerHTML = chips.join('');
  }
  syncProductModalPromo(item);
  updateModalCartBtn(item);
}
function selectProductVariant(variantId) {
  const item = inventory.find(entry => String(entry.id) === String(modalItemId));
  if (!item || !getProductVariant(item, variantId)) return;
  modalVariantId = String(variantId);
  modalQuantity = 1;
  updateProductUrl(item, modalVariantId);
  const promoInput = document.getElementById('product-modal-promo-input');
  if (promoInput) promoInput.value = savedProductPromoCode(modalEffectiveItem(item));
  renderProductModalSelection(item);
}
function changeProductModalQuantity(delta) {
  const item = inventory.find(entry => String(entry.id) === String(modalItemId));
  if (!item) return;
  const displayItem = effectiveProductItem(item, modalVariantId);
  const max = Math.max(1, (getMaxPurchase(displayItem) || 20) - getCartQtyForItem(item.id, modalVariantId));
  modalQuantity = Math.max(1, Math.min(max, modalQuantity + Number(delta || 0)));
  renderProductModalSelection(item, false);
}
function resetModalProductDescription() {
  const card = document.querySelector('.product-modal-description-card');
  const button = document.getElementById('product-modal-desc-toggle');
  card?.classList.remove('expanded');
  if (button) button.innerHTML = '<i class="fa-solid fa-chevron-down"></i> Baca penuh';
}
function toggleModalProductDescription() {
  const card = document.querySelector('.product-modal-description-card');
  const button = document.getElementById('product-modal-desc-toggle');
  if (!card || !button) return;
  const expanded = card.classList.toggle('expanded');
  button.innerHTML = expanded
    ? '<i class="fa-solid fa-chevron-up"></i> Tutup'
    : '<i class="fa-solid fa-chevron-down"></i> Baca penuh';
}
const H4SX_IMAGE_SLIDER_KEY = 'h4sx_image_slider_enabled';
let h4SliderIndex = 0;
let h4SliderTotal = 0;
function isImageSliderEnabled() {
  if (typeof currentStoreConfig === 'object' && currentStoreConfig && typeof currentStoreConfig.imageSliderEnabled === 'boolean') {
    return currentStoreConfig.imageSliderEnabled;
  }
  try {
    const saved = localStorage.getItem(H4SX_IMAGE_SLIDER_KEY);
    return saved === null ? true : saved === '1';
  } catch (e) { return true; }
}
function syncImageSliderAdminUI() {
  const enabled = isImageSliderEnabled();
  const btn = document.getElementById('admin-image-slider-toggle');
  const status = document.getElementById('admin-image-slider-status');
  const icon = document.getElementById('admin-image-slider-icon');
  if (btn) btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  if (status) status.textContent = enabled ? 'Mod slide gambar sedang ON.' : 'Mod slide gambar sedang OFF.';
  if (icon) icon.className = enabled ? 'fa-solid fa-toggle-on' : 'fa-solid fa-toggle-off';
}
async function toggleImageSliderFromProfile() {
  const next = !isImageSliderEnabled();
  try { localStorage.setItem(H4SX_IMAGE_SLIDER_KEY, next ? '1' : '0'); } catch (e) {}
  if (typeof currentStoreConfig === 'object' && currentStoreConfig) currentStoreConfig.imageSliderEnabled = next;
  syncImageSliderAdminUI();
  if (realtimeDb && isH4sxAdminUser(orderAuth?.currentUser)) {
    try { await realtimeDb.ref(REALTIME_STORE_ROOT + '/config/imageSliderEnabled').set(next); } catch (e) {}
  }
  toast(next ? 'Image Slider diaktifkan (ON).' : 'Image Slider dinyahaktifkan (OFF).');
}
function collectProductSliderImages(item) {
  const list = [];
  const push = url => {
    const clean = String(url || '').trim();
    if (clean && /^https?:\/\//i.test(clean) && !list.includes(clean)) list.push(clean);
  };
  if (item) {
    push(item.img);
    push(item.image);
    if (Array.isArray(item.images)) item.images.forEach(push);
    productVariants(item).forEach(v => {
      push(v.img);
      push(v.image);
      if (Array.isArray(v.images)) v.images.forEach(push);
    });
  }
  return list;
}
function goH4Slider(index) {
  if (h4SliderTotal <= 1) return;
  h4SliderIndex = (index + h4SliderTotal) % h4SliderTotal;
  const track = document.getElementById('h4-slider-track');
  const counter = document.getElementById('h4-slider-counter');
  if (track) track.style.transform = 'translateX(-' + (h4SliderIndex * 100) + '%)';
  if (counter) counter.textContent = (h4SliderIndex + 1) + ' / ' + h4SliderTotal;
  document.querySelectorAll('#h4-slider-dots .h4-slider-dot').forEach((dot, i) => {
    dot.classList.toggle('active', i === h4SliderIndex);
  });
}
function moveH4Slider(delta) {
  goH4Slider(h4SliderIndex + delta);
}
function renderProductModalMediaWithSlider(mediaWrap, item) {
  if (!mediaWrap) return;
  const images = collectProductSliderImages(item);
  if (!isImageSliderEnabled() || images.length <= 1) {
    mediaWrap.innerHTML = renderMediaHTML(item, 'modal');
    h4SliderTotal = 0;
    h4SliderIndex = 0;
    return;
  }
  h4SliderTotal = images.length;
  h4SliderIndex = 0;
  mediaWrap.innerHTML =
    '<div class="h4-slider-wrap" id="h4-slider-wrap">' +
      '<span class="h4-slider-counter" id="h4-slider-counter">1 / ' + images.length + '</span>' +
      '<div class="h4-slider-track" id="h4-slider-track">' +
        images.map((url, idx) => '<div class="h4-slider-slide"><img src="' + escapeHtml(url) + '" alt="' + escapeHtml((item.name || 'Item') + ' #' + (idx + 1)) + '" loading="eager" decoding="async"></div>').join('') +
      '</div>' +
      '<button type="button" class="h4-slider-nav h4-slider-prev" onclick="moveH4Slider(-1)" aria-label="Gambar sebelum"><i class="fa-solid fa-chevron-left"></i></button>' +
      '<button type="button" class="h4-slider-nav h4-slider-next" onclick="moveH4Slider(1)" aria-label="Gambar seterusnya"><i class="fa-solid fa-chevron-right"></i></button>' +
      '<div class="h4-slider-dots" id="h4-slider-dots">' +
        images.map((_, idx) => '<button type="button" class="h4-slider-dot' + (idx === 0 ? ' active' : '') + '" onclick="goH4Slider(' + idx + ')" aria-label="Slide ' + (idx + 1) + '"></button>').join('') +
      '</div>' +
    '</div>';
  const wrap = document.getElementById('h4-slider-wrap');
  let startX = 0;
  wrap?.addEventListener('touchstart', e => { startX = e.touches[0]?.clientX || 0; }, { passive: true });
  wrap?.addEventListener('touchend', e => {
    const endX = e.changedTouches[0]?.clientX || 0;
    const diff = endX - startX;
    if (Math.abs(diff) > 36) moveH4Slider(diff < 0 ? 1 : -1);
  }, { passive: true });
}
window.toggleImageSliderFromProfile = toggleImageSliderFromProfile;
window.moveH4Slider = moveH4Slider;
window.goH4Slider = goH4Slider;
setTimeout(syncImageSliderAdminUI, 400);

function openProductImage(id, options = {}) {
  const item = inventory.find(i => String(i.id) === String(id));
  if (!item || !isCustomerProductVisible(item) || isPermanentFruitCatalogItem(item)) return;
  modalItemId = item.id;
  const variants = productVariants(item);
  const requestedVariant = variants.find(variant => variant.id === String(options.variantId || ''));
  modalVariantId = requestedVariant?.id || variants.find(variant => Number(variant.stock) !== 0)?.id || variants[0]?.id || '';
  modalQuantity = 1;
  resetModalProductDescription();
  if (!options.fromUrl) updateProductUrl(item, modalVariantId);
  const mediaWrap = document.getElementById('product-modal-media');
  renderProductModalMediaWithSlider(mediaWrap, item);
  const gameEl = document.getElementById('product-modal-game');
  const nameEl = document.getElementById('product-modal-name');
  const metaEl = document.getElementById('product-modal-meta');
  const priceEl = document.getElementById('product-modal-price');
  const oldPriceEl = document.getElementById('product-modal-price-old');
  const descEl = document.getElementById('product-modal-desc');
  const summaryEl = document.getElementById('product-modal-summary');
  if (gameEl) gameEl.textContent = item.game || '';
  if (nameEl) nameEl.innerHTML = customNameEmojiHTML(item.nameEmoji) + escapeHtml(item.name || 'Item');
  if (priceEl) priceEl.textContent = 'RM' + Number(item.price || 0).toFixed(2);
  if (oldPriceEl) oldPriceEl.textContent = (item.originalPrice && item.originalPrice > item.price) ? 'RM' + item.originalPrice : '';
  if (descEl) descEl.textContent = item.desc || 'Tiada description.';
  if (summaryEl) {
    const saving = item.originalPrice && item.originalPrice > item.price ? Math.max(0, Number(item.originalPrice) - Number(item.price || 0)) : 0;
    const stockText = isOutOfStock(item) ? 'Habis stok' : (item.stock != null ? item.stock + ' stok' : 'Tersedia');
    summaryEl.innerHTML =
      '<div><span>Kategori</span><strong>' + escapeHtml(item.game || '-') + '</strong></div>' +
      '<div><span>Status</span><strong>' + escapeHtml(stockText) + '</strong></div>' +
      '<div><span>Jimat</span><strong>' + (saving ? 'RM' + saving.toFixed(2) : 'Harga Net') + '</strong></div>';
  }
  if (metaEl) {
    const oos = isOutOfStock(item);
    const chips = [];
    if (item.promoLabel) chips.push('<span class="pm-chip hot"><i class="fa-solid fa-tag"></i>' + item.promoLabel + '</span>');
    if (oos) chips.push('<span class="pm-chip out"><i class="fa-solid fa-box-open"></i>Habis Stok</span>');
    else if (item.stock != null) chips.push('<span class="pm-chip stock"><i class="fa-solid fa-box"></i>' + item.stock + ' stok</span>');
    else chips.push('<span class="pm-chip stock"><i class="fa-solid fa-circle-check"></i>Tersedia</span>');
    metaEl.innerHTML = chips.join('');
  }
  setupProductModalPromo(item);
  renderProductModalSelection(item);
  if (options.promoCode) {
    const promoInput = document.getElementById('product-modal-promo-input');
    if (promoInput) {
      promoInput.value = String(options.promoCode).trim().toUpperCase();
      syncProductModalPromo(item);
      if (options.autoRedeem) {
        toast('Kod ' + promoInput.value + ' dijumpai. Mengaktifkan promo...');
        setTimeout(() => {
          const apply = document.getElementById('product-modal-promo-apply');
          if (apply && !apply.disabled) apply.click();
        }, 260);
      } else {
        setTimeout(() => { promoInput.focus(); promoInput.select(); }, 180);
        toast('Kod ' + promoInput.value + ' sudah diisi. Tekan Guna untuk redeem.');
      }
    }
  }
  const modal = document.getElementById('product-modal');
  if (modal) {
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
  }
}
function closeProductImage() {
  document.getElementById('product-modal')?.classList.remove('show');
  if (productModalPromoTimer) { clearInterval(productModalPromoTimer); productModalPromoTimer = null; }
  const mediaWrap = document.getElementById('product-modal-media');
  if (mediaWrap) mediaWrap.innerHTML = '';
  modalItemId = null;
  modalVariantId = '';
  modalQuantity = 1;
  clearProductUrlItem();
  if (!document.getElementById('cart-overlay')?.classList.contains('show') && !document.getElementById('search-overlay')?.classList.contains('show')) {
    document.body.style.overflow = '';
  }
}
async function modalAddToCart() {
  if (!modalItemId) return;
  const item = inventory.find(entry => String(entry.id) === String(modalItemId));
  if (!item) return;
  const btn = document.getElementById('product-modal-cart-btn');
  const promoCode = getProductModalPromoCode();
  if (!(await claimProductPromo(item, promoCode))) return;
  addCart(modalItemId, btn, { promoCode, variantId: modalVariantId, qty: modalQuantity });
}
async function modalBuyNow() {
  if (!modalItemId) return;
  const itemId = modalItemId;
  const variantId = modalVariantId;
  const quantity = modalQuantity;
  const item = inventory.find(entry => String(entry.id) === String(itemId));
  const promoCode = getProductModalPromoCode();
  if (!item || !(await claimProductPromo(item, promoCode))) return;
  closeProductImage();
  buyNowItem(itemId, promoCode, { variantId, qty: quantity });
}
function showRobloxUsernamePrompt(item, onConfirmed) {
  document.getElementById('roblox-username-modal')?.remove();
  const modal = document.createElement('div');
  modal.id = 'roblox-username-modal';
  modal.className = 'roblox-username-modal';
  modal.innerHTML = '<div class="roblox-username-dialog" role="dialog" aria-modal="true" aria-labelledby="roblox-username-title">' +
    '<button type="button" class="roblox-username-close" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button>' +
    '<div class="roblox-username-icon"><i class="fa-solid fa-user-check"></i></div>' +
    '<span class="roblox-username-kicker">SEMAK AKAUN ROBLOX</span>' +
    '<h3 id="roblox-username-title">Masukkan username dahulu</h3>' +
    '<p>Item <strong>' + escapeHtml(item.name || 'ini') + '</strong> memerlukan profil Roblox yang betul sebelum ke WhatsApp.</p>' +
    '<label>Username atau nama Roblox<input type="text" class="roblox-username-modal-input" maxlength="20" autocomplete="off" placeholder="Contoh: Builderman atau Adam"></label>' +
    '<div class="roblox-username-modal-results" aria-live="polite"></div>' +
    '<div class="roblox-username-modal-actions"><button type="button" class="roblox-username-cancel">Cancel</button><button type="button" class="roblox-username-continue" disabled><i class="fa-brands fa-whatsapp"></i> Teruskan</button></div>' +
  '</div>';
  const input = modal.querySelector('.roblox-username-modal-input');
  const results = modal.querySelector('.roblox-username-modal-results');
  const continueButton = modal.querySelector('.roblox-username-continue');
  let selectedUser = null;
  let timer = null;
  let sequence = 0;
  const close = () => { if (timer) clearTimeout(timer); sequence++; modal.remove(); };
  const selectUser = user => {
    selectedUser = user;
    input.value = user.username;
    continueButton.disabled = false;
    const avatar = user.avatarUrl ? '<img src="' + escapeHtml(user.avatarUrl) + '" alt="Avatar Roblox">' : '<i class="fa-solid fa-user"></i>';
    results.innerHTML = '<div class="roblox-modal-selected">' + avatar + '<span><strong>' + escapeHtml(user.displayName) + '</strong><small>@' + escapeHtml(user.username) + ' • ID ' + escapeHtml(user.id) + '</small></span><i class="fa-solid fa-circle-check"></i></div>';
  };
  const search = async query => {
    const current = ++sequence;
    selectedUser = null;
    continueButton.disabled = true;
    results.innerHTML = '<div class="roblox-modal-status"><i class="fa-solid fa-circle-notch fa-spin"></i> Mencari profil Roblox...</div>';
    try {
      const payload = await fetchRobloxProfiles(query);
      if (current !== sequence) return;
      const users = Array.isArray(payload.users) ? payload.users : (payload.user ? [payload.user] : []);
      if (!users.length) throw new Error(robloxApiErrorText(payload.error));
      if (payload.exact || users.length === 1) { selectUser(users[0]); return; }
      results.innerHTML = '<div class="roblox-modal-status"><i class="fa-solid fa-users"></i> Pilih profil yang betul</div><div class="roblox-profile-options">' + users.map((user, index) => {
        const avatar = user.avatarUrl ? '<img src="' + escapeHtml(user.avatarUrl) + '" alt="">' : '<i class="fa-solid fa-user"></i>';
        return '<button type="button" data-modal-roblox-index="' + index + '">' + avatar + '<span><strong>' + escapeHtml(user.displayName) + '</strong><small>@' + escapeHtml(user.username) + ' • ID ' + escapeHtml(user.id) + '</small></span><i class="fa-solid fa-chevron-right"></i></button>';
      }).join('') + '</div>';
      results.querySelectorAll('[data-modal-roblox-index]').forEach(button => button.addEventListener('click', () => selectUser(users[Number(button.dataset.modalRobloxIndex)])));
    } catch (error) {
      if (current !== sequence) return;
      results.innerHTML = '<div class="roblox-modal-status is-error"><i class="fa-solid fa-circle-xmark"></i> ' + escapeHtml(error.message) + '</div>';
    }
  };
  input.addEventListener('input', () => {
    if (timer) clearTimeout(timer);
    sequence++;
    selectedUser = null;
    continueButton.disabled = true;
    const query = input.value.trim();
    if (!query) { results.innerHTML = ''; return; }
    if (!/^[A-Za-z0-9_]{3,20}$/.test(query)) {
      results.innerHTML = '<div class="roblox-modal-status is-error"><i class="fa-solid fa-circle-xmark"></i> Gunakan 3–20 huruf, nombor atau underscore.</div>';
      return;
    }
    results.innerHTML = '<div class="roblox-modal-status"><i class="fa-solid fa-keyboard"></i> Tunggu sebentar...</div>';
    timer = setTimeout(() => search(query), 500);
  });
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  modal.querySelector('.roblox-username-close').addEventListener('click', close);
  modal.querySelector('.roblox-username-cancel').addEventListener('click', close);
  continueButton.addEventListener('click', () => {
    if (!selectedUser) return;
    const profile = selectedUser;
    close();
    onConfirmed(profile);
  });
  document.body.appendChild(modal);
  requestAnimationFrame(() => modal.classList.add('show'));
  setTimeout(() => input.focus(), 80);
}
function buyNowItem(id, promoCode = '', options = {}) {
  if (blockOrderInClosedCatalogView()) return;
  const baseItem = inventory.find(i => i.id === id);
  if (!baseItem || !isCustomerProductVisible(baseItem)) return toast('Produk ini sedang disembunyikan.', true);
  if (productRequiresRobloxLookup(baseItem) && !options.robloxProfile) {
    showRobloxUsernamePrompt(baseItem, robloxProfile => buyNowItem(id, promoCode, { ...options, robloxProfile }));
    return;
  }
  const variantId = String(options.variantId || '');
  if (productVariants(baseItem).length && !getProductVariant(baseItem, variantId)) { openProductImage(id); toast('Pilih type dahulu'); return; }
  const item = effectiveProductItem(baseItem, variantId);
  const quantity = Math.max(1, Math.floor(Number(options.qty || 1)));
  if (isOutOfStock(baseItem, variantId)) { toast('Barang habis stok!', true); return; }
  // A redeemed code stays active for this device, including when Buy WhatsApp is pressed from a card.
  const activePromoCode = String(promoCode || '').trim().toUpperCase() || savedProductPromoCode(item);
  const promo = productPromoResult(item, activePromoCode);
  const finalPrice = promo.final;
  const phone = normalizeWhatsAppTarget(isPromotedProduct(item) ? item.promoterPhone : WA_NUMBER, WA_NUMBER);
  const stock = item.stock == null ? 'Semak dengan admin' : (Number(item.stock) > 0 ? item.stock + ' stok' : 'Habis stok');
  const robloxProfile = options.robloxProfile || null;
  const message = [
    'Hi H4SX, saya berminat dengan item ini:',
    '',
    'Item: ' + baseItem.name + (item.variantName ? ' - ' + item.variantName : ''),
    'Game: ' + (item.game || item.gameGroup || '-'),
    'Kuantiti: ' + quantity,
    'Harga katalog: RM' + finalPrice.toFixed(2) + ' x ' + quantity + ' = RM' + (finalPrice * quantity).toFixed(2),
    ...(promo.valid ? [promo.automatic ? 'Flash Drop: harga promo automatik (hingga ' + new Date(promo.expiresAt).toLocaleString('ms-MY', { timeZone:'Asia/Kuala_Lumpur' }) + ')'  : 'Kod promo: ' + promo.promo.code + ' (' + promo.promo.label + ')'] : []),
    ...(robloxProfile ? ['Username Roblox: @' + robloxProfile.username, 'Display Name: ' + robloxProfile.displayName, 'Roblox ID: ' + robloxProfile.id, 'Profil: ' + robloxProfile.profileUrl] : []),
    'Stok: ' + stock,
    '',
    'Boleh bantu semak dan teruskan urusan?'
  ].join('\n');
  showConsultationConfirm({
    kicker: 'SEMAK PEMBELIAN',
    title: 'Teruskan ke WhatsApp?',
    description: baseItem.name + (item.variantName ? ' (' + item.variantName + ')' : '') + ' - RM' + (finalPrice * quantity).toFixed(2) + (promo.valid ? ' selepas kod ' + promo.promo.code + '.' : '.') + ' Admin akan semak stok sebelum urusan diteruskan.',
    buttonText: 'Pergi WhatsApp',
    showPaymentCatalog: isPromotedEnabled(item),
    whatsapp: phone,
    message
  });
}
function sendCartToWhatsApp() {
  const checkoutItems = selectedCartItems();
  if (!checkoutItems.length) { toast('Pilih sekurang-kurangnya satu item', true); return; }
  let total = 0;
  const lines = checkoutItems.map(ci => {
    const item = inventory.find(entry => entry.id === ci.id);
    if (!item) return '';
    const quantity = Math.max(1, Number(ci.qty || 1));
    const promo = getCartPromoResult(item, ci);
    const subtotal = promo.final * quantity;
    total += subtotal;
    return '- ' + cartEntryName(item, ci) + (promo.valid ? ' [' + promo.promo.code + ']' : '') + ' x' + quantity + ' (RM' + subtotal.toFixed(2) + ')';
  }).filter(Boolean);
  if (!lines.length) { toast('Item dalam troli tidak dijumpai', true); return; }
  const message = [
    'Hi H4SX, saya ingin semak troli ini:',
    '',
    ...lines,
    '',
    'Jumlah katalog: RM' + total.toFixed(2),
    'Boleh semak stok dan teruskan urusan?'
  ].join('\n');
  showConsultationConfirm({
    kicker: 'SEMAK CART H4SX',
    title: 'Teruskan ke WhatsApp?',
    description: lines.length + ' item dalam cart, jumlah katalog RM' + total.toFixed(2) + '. Admin akan semak stok sebelum urusan diteruskan.',
    buttonText: 'Pergi WhatsApp',
    whatsapp: WA_NUMBER,
    message
  });
}
async function shareCartItems() {
  const checkoutItems = selectedCartItems();
  if (!checkoutItems.length) { toast('Pilih sekurang-kurangnya satu item', true); return; }
  let total = 0;
  const lines = checkoutItems.map((ci, index) => {
    const item = inventory.find(entry => entry.id === ci.id);
    if (!item) return '';
    const quantity = Math.max(1, Number(ci.qty || 1));
    const promo = getCartPromoResult(item, ci);
    const subtotal = promo.final * quantity;
    total += subtotal;
    return (index + 1) + '. ' + cartEntryName(item, ci) + (promo.valid ? ' [' + promo.promo.code + ']' : '') + ' x' + quantity + ' - RM' + subtotal.toFixed(2) + '\n' + shareableProductLink(item);
  }).filter(Boolean);
  if (!lines.length) { toast('Item dalam troli tidak dijumpai', true); return; }
  const storeUrl = new URL(window.location.href);
  ['preview', 'refresh', 'game', 'part', 'item', 'promo'].forEach(param => storeUrl.searchParams.delete(param));
  const text = ['Pilihan item saya dari H4SX STORE:', '', ...lines, '', 'Jumlah katalog: RM' + total.toFixed(2)].join('\n');
  await shareStoreContent({
    title: 'Cart H4SX STORE',
    text,
    url: storeUrl.toString()
  }, 'Senarai item dalam cart sudah disalin!', 'Copy senarai item ini:');
}
function toast(msg, err, name, count) {
  const container = document.getElementById('toasts');
  if (!container) return;
  const key = JSON.stringify([String(msg), Boolean(err), String(name || '')]);
  let card = container.querySelector('.toast');
  const repeated = card?.dataset.toastKey === key;
  if (!repeated) {
    if (card) {
      clearTimeout(card._dismissTimer);
      clearTimeout(card._removeTimer);
    }
    container.replaceChildren();
    card = document.createElement('div');
    card.className = 'toast' + (err ? ' err' : '');
    card.dataset.toastKey = key;
    card._repeatCount = 0;
    const icon = document.createElement('i');
    icon.className = 'fa-solid ' + (err ? 'fa-circle-exclamation' : 'fa-check') + ' t-ic';
    card.appendChild(icon);
    const message = document.createElement('span');
    message.className = 'toast-message';
    if (name) {
      const item = document.createElement('strong');
      item.textContent = name;
      message.appendChild(item);
      message.appendChild(document.createTextNode(' '));
    }
    message.appendChild(document.createTextNode(String(msg)));
    card.appendChild(message);
    container.appendChild(card);
  }
  card._repeatCount += 1;
  const explicitCount = Number(count);
  const displayCount = Number.isFinite(explicitCount) && explicitCount > 1 ? explicitCount : card._repeatCount;
  let badge = card.querySelector('.toast-count');
  if (displayCount > 1) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'toast-count';
      card.appendChild(badge);
    }
    badge.textContent = displayCount + 'x';
  } else if (badge) badge.remove();
  clearTimeout(card._dismissTimer);
  clearTimeout(card._removeTimer);
  card.style.animation = '';
  card._dismissTimer = setTimeout(() => {
    card.style.animation = 'tout 0.3s ease forwards';
    card._removeTimer = setTimeout(() => card.remove(), 300);
  }, 2500);
}
// Initialize 3D Background from Config
(() => {
  const container = document.getElementById('earth-3d-container');
  if (!container) return;
  const earthBackground = document.getElementById('earth-bg');
  const hiddenByLayout = !earthBackground || window.getComputedStyle(earthBackground).display === 'none';
  if (hiddenByLayout || window.matchMedia('(max-width: 820px)').matches) {
    container.replaceChildren();
    return;
  }
  // Convert Sketchfab link to Embed link
  let modelId = '';
  if (BACKGROUND_3D_URL.includes('/3d-models/')) {
    modelId = BACKGROUND_3D_URL.split('-').pop();
  } else if (BACKGROUND_3D_URL.includes('/models/')) {
    modelId = BACKGROUND_3D_URL.split('/').filter(p => p).pop();
  }
  if (modelId) {
    const embedUrl = `https://sketchfab.com/models/${modelId}/embed?autostart=1&preload=1&transparent=1&ui_hint=0&scrollwheel=0&double_click=0&camera=0`;
    container.innerHTML = `<iframe src="${embedUrl}" allow="autoplay; fullscreen; vr" style="width:100%; height:100%; border:none;"></iframe>`;
  }
})();
// Mouse parallax for 3D background
(() => {
  const bg = document.getElementById('earth-bg');
  if (!bg) return;
  const canUseParallax = window.matchMedia('(min-width: 900px) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches;
  if (!canUseParallax) return;
  
  let tx = 0, ty = 0, cx = 0, cy = 0, rafId = 0;
  const intensity = 40; 
  window.addEventListener('mousemove', e => {
    tx = (e.clientX / window.innerWidth - 0.5) * intensity;
    ty = (e.clientY / window.innerHeight - 0.5) * intensity;
    if (!rafId) rafId = requestAnimationFrame(tick);
  }, { passive: true });
  function tick() {
    rafId = 0;
    if (document.hidden) return;
    const iframe = bg.querySelector('iframe');
    if (!iframe) return;
    cx += (tx - cx) * 0.08;
    cy += (ty - cy) * 0.08;
    iframe.style.transform = `scale(1.12) translate(${cx}px, ${cy}px)`;
    if (Math.abs(tx - cx) > 0.4 || Math.abs(ty - cy) > 0.4) {
      rafId = requestAnimationFrame(tick);
    }
  }
})();
initReviewSystemPopup();

const H4RF_DIRECT_MODE = new URLSearchParams(window.location.search).get('review') === 'submit';
if (H4RF_DIRECT_MODE) document.documentElement.classList.add('review-submit-direct');
const REVIEW_FORM_LINK = 'https://www.h4sxmy.xyz/?review=submit';

async function copyReviewFormLink() {
  try {
    await navigator.clipboard.writeText(REVIEW_FORM_LINK);
    toast('Link hantar ulasan berjaya disalin.');
  } catch (error) {
    window.prompt('Copy link hantar ulasan ini:', REVIEW_FORM_LINK);
  }
}

window.copyReviewFormLink = copyReviewFormLink;

function reviewsTabLink() {
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'reviews');
  url.hash = '';
  return url.toString();
}

async function copyReviewsTabLink() {
  const link = reviewsTabLink();
  try {
    await navigator.clipboard.writeText(link);
    toast('Link tab ulasan berjaya disalin.');
  } catch (error) {
    window.prompt('Copy link tab ulasan ini:', link);
  }
}

window.copyReviewsTabLink = copyReviewsTabLink;
window.reviewsTabLink = reviewsTabLink;

let activeH4ReviewOrder = null;
const H4SX_RATED_ORDER_PREFIX = 'h4sx_rated_order_';
const H4SX_RATE_PROMPTED_PREFIX = 'h4sx_rate_prompted_';

function isCustomerOrderRated(orderId) {
  if (!orderId) return false;
  try { return localStorage.getItem(H4SX_RATED_ORDER_PREFIX + orderId) === '1'; } catch (e) { return false; }
}
function markCustomerOrderRated(orderId) {
  if (!orderId) return;
  try { localStorage.setItem(H4SX_RATED_ORDER_PREFIX + orderId, '1'); } catch (e) {}
}
function wasCustomerOrderRatePrompted(orderId) {
  if (!orderId) return false;
  try { return localStorage.getItem(H4SX_RATE_PROMPTED_PREFIX + orderId) === '1'; } catch (e) { return false; }
}
function markCustomerOrderRatePrompted(orderId) {
  if (!orderId) return;
  try { localStorage.setItem(H4SX_RATE_PROMPTED_PREFIX + orderId, '1'); } catch (e) {}
}
function syncH4ReviewCodeMode(prefilledCode = '') {
  const codeWrap = document.getElementById('h4rf-code-wrap');
  const codeInput = document.getElementById('h4rf-code');
  const orderBadge = document.getElementById('h4rf-order-badge');
  const orderBadgeText = document.getElementById('h4rf-order-badge-text');
  const webTitle = document.getElementById('h4rf-website-title');
  const headDesc = document.getElementById('h4rf-head-desc');
  const isOrder = Boolean(activeH4ReviewOrder?.orderId && activeH4ReviewOrder?.accessToken);
  const hasPrefill = !isOrder && Boolean(prefilledCode);
  if (codeWrap) codeWrap.hidden = isOrder;
  if (codeInput) {
    codeInput.required = !isOrder;
    codeInput.readOnly = hasPrefill;
    if (hasPrefill) codeInput.value = prefilledCode;
  }
  if (webTitle) webTitle.hidden = !isOrder;
  if (headDesc) {
    headDesc.textContent = isOrder
      ? 'Terima kasih kerana membeli dari website H4SX STORE — ceritakan pengalaman anda.'
      : 'Masukkan kod pembelian dan ceritakan pengalaman anda bersama kami.';
  }
  if (orderBadge) orderBadge.hidden = !(isOrder || hasPrefill);
  if (orderBadgeText && isOrder) orderBadgeText.textContent = 'Pesanan ' + activeH4ReviewOrder.orderId + ' • Beli dari Website (Disahkan automatik)';
  else if (orderBadgeText && hasPrefill) orderBadgeText.textContent = 'Kod ' + prefilledCode + ' diisi automatik dari link — sila lengkapkan nama & ulasan.';
}

function ensureH4ReviewModalMounted() {
  const modal = document.getElementById('h4rf-modal');
  if (modal && modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }
  return modal;
}

function openH4ReviewForm(prefilledCode = '') {
  activeH4ReviewOrder = null;
  const cleanCode = String(prefilledCode || '').trim().toUpperCase();
  const validPrefill = /^[A-Z0-9-]{4,40}$/.test(cleanCode) ? cleanCode : '';
  syncH4ReviewCodeMode(validPrefill);
  const modal = ensureH4ReviewModalMounted();
  if (!modal) return;
  if (typeof window.setH4rfStep === 'function') window.setH4rfStep(1);
  document.body.classList.add('h4rf-open');
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => { if (typeof window.setH4rfStep === 'function') window.setH4rfStep(1); });
  setTimeout(() => document.getElementById(validPrefill ? 'h4rf-name' : 'h4rf-code')?.focus(), 100);
}

function openH4ReviewFormForOrder(orderId, accessToken) {
  const id = String(orderId || '').trim().toUpperCase();
  const token = String(accessToken || '').trim().toLowerCase();
  if (!id || !/^[a-f0-9]{64}$/.test(token)) return openH4ReviewForm();
  activeH4ReviewOrder = { orderId: id, accessToken: token };
  syncH4ReviewCodeMode();
  const modal = ensureH4ReviewModalMounted();
  if (!modal) return;
  document.getElementById('customer-order-modal')?.classList.remove('show');
  if (typeof window.setH4rfStep === 'function') window.setH4rfStep(1);
  document.body.classList.add('h4rf-open');
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => { if (typeof window.setH4rfStep === 'function') window.setH4rfStep(1); });
  setTimeout(() => document.getElementById('h4rf-name')?.focus(), 120);
}

function openH4ReviewFormForCurrentOrder() {
  if (!activeCustomerOrderId || !activeCustomerOrderAccessToken) return toast('Pesanan ini tidak dapat disahkan automatik. Sila guna kod unik.', true);
  if (isCustomerOrderRated(activeCustomerOrderId)) return toast('Anda sudah menghantar ulasan untuk pesanan ini.');
  openH4ReviewFormForOrder(activeCustomerOrderId, activeCustomerOrderAccessToken);
}

function maybeAutoOpenOrderReview(orderId, currentStatus, previousStatus) {
  if (currentStatus !== 'Completed') return;
  if (!orderId || !activeCustomerOrderAccessToken || isCustomerOrderRated(orderId)) return;
  const justCompleted = Boolean(previousStatus && previousStatus !== 'Completed');
  if (!justCompleted && wasCustomerOrderRatePrompted(orderId)) return;
  const modal = document.getElementById('h4rf-modal');
  if (modal?.classList.contains('show')) return;
  markCustomerOrderRatePrompted(orderId);
  setTimeout(() => {
    if (activeCustomerOrderId === orderId && activeCustomerOrder?.status === 'Completed' && !isCustomerOrderRated(orderId)) {
      openH4ReviewFormForOrder(orderId, activeCustomerOrderAccessToken);
      toast('Pesanan selesai! Jemput beri rating & ulasan anda.');
    }
  }, 350);
}

function returnToH4sxHome() {
  const url = new URL(window.location.href);
  url.searchParams.delete('review');
  url.hash = '';
  window.location.assign(url.toString());
}

function closeH4ReviewForm() {
  if (H4RF_DIRECT_MODE) {
    returnToH4sxHome();
    return;
  }
  const modal = document.getElementById('h4rf-modal');
  if (!modal) return;
  document.body.classList.remove('h4rf-open');
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

window.openH4ReviewForm = openH4ReviewForm;
window.openH4ReviewFormForOrder = openH4ReviewFormForOrder;
window.openH4ReviewFormForCurrentOrder = openH4ReviewFormForCurrentOrder;
window.closeH4ReviewForm = closeH4ReviewForm;
window.returnToH4sxHome = returnToH4sxHome;

function showH4ReviewSuccess(reviewId,pending=false,editMinutes=null,anonymousName=null) {
  const popup = document.getElementById('h4rf-success');
  if (!popup) return;
  document.getElementById('h4rf-success-title').textContent=pending?'Ulasan diterima!':'Ulasan berjaya dihantar!';
  const editNotice=editMinutes?` Anda boleh edit menggunakan kod asal dalam browser ini selama ${editMinutes} minit dari penghantaran pertama, sehingga diluluskan admin.`:'';
  document.getElementById('h4rf-success-copy').textContent=(anonymousName?'Nama ulasan anda: '+anonymousName+'. ':'')+(pending?'Ulasan sedang menunggu semakan admin. Jika belum disemak, ia diluluskan selepas 30 minit.':'Ulasan anda sudah dipaparkan di H4SX Review.')+editNotice;
  document.getElementById('h4rf-success-view').href = pending?'https://www.h4sxmy.xyz/review':'https://www.h4sxmy.xyz/review?reviewId=' + encodeURIComponent(reviewId);
  document.querySelector('#h4rf-modal .h4rf-dialog').inert = true;
  popup.hidden = false;
  document.getElementById('h4rf-success-dismiss').focus();
}
function closeH4ReviewSuccess() {
  document.getElementById('h4rf-success').hidden = true;
  document.querySelector('#h4rf-modal .h4rf-dialog').inert = false;
  document.getElementById('h4rf-submit').focus();
}

document.addEventListener('DOMContentLoaded', () => {
  const modal = document.getElementById('h4rf-modal');
  const form = document.getElementById('h4rf-form');
  if (!modal || !form) return;

  const code = document.getElementById('h4rf-code');
  const name = document.getElementById('h4rf-name');
  const anonymousName = document.getElementById('h4rf-anonymous');
  const nameRequired = document.getElementById('h4rf-name-required');
  const generateName = document.getElementById('h4rf-generate');
  const rating = document.getElementById('h4rf-rating');
  const review = document.getElementById('h4rf-review');
  const submit = document.getElementById('h4rf-submit');
  const avatar = document.getElementById('h4rf-avatar');
  const avatarText = avatar.querySelector('span');
  const avatarImg = avatar.querySelector('img');
  const swatches = document.getElementById('h4rf-swatches');
  const emojis = document.getElementById('h4rf-emojis');
  const profileFile = document.getElementById('h4rf-profile-file');
  const profileUrl = document.getElementById('h4rf-profile-url');
  const feedbackFile = document.getElementById('h4rf-feedback-file');
  const feedbackCameraFile = document.getElementById('h4rf-feedback-camera-file');
  const feedbackStatus = document.getElementById('h4rf-feedback-status');
  const charCount = document.getElementById('h4rf-count');
  const colors = ['#2fa8e0', '#7c5cbf', '#22c47a', '#f0a500', '#e05252', '#1a4470', '#48a89e', '#d96fb0'];
  const emojiOptions = [':)', 'B)', 'GG', 'V', '*', '+'];
  const names = ['Aiman', 'Hakim', 'Danish', 'Aqil', 'Farish', 'Arif', 'Nazri', 'Syafiq', 'Ammar', 'Haziq', 'Danial', 'Adam', 'Alya', 'Nadia', 'Sofea', 'Aina', 'Zara', 'Hana'];
  const suffixes = ['X', 'Pro', 'MY', 'GG', 'ID', 'V2', 'OP', 'YT'];
  const suggestions = [
    'Servis laju dan mudah faham. Seller pun bantu sampai selesai, memang puas hati.',
    'Urusan smooth dari mula sampai siap. Item diterima seperti dijanjikan.',
    'Harga okay, proses cepat dan customer service sangat membantu.',
    'First time beli dekat sini dan pengalaman memang baik. Boleh repeat lagi.',
    'Digital item diterima dengan selamat. Terima kasih H4SX STORE.'
  ];
  let selectedColor = null;
  let selectedEmoji = null;
  let profileImage = null;
  const ANIMAL_AVATAR_EMOJIS = ['🐱','🐶','🦊','🐼','🐻','🐰','🐨','🦁','🐯','🐸','🐧','🦉','🦄','🐙','🐬','🐹','🐵','🐺'];
  let defaultAnimalEmoji = ANIMAL_AVATAR_EMOJIS[Math.floor(Math.random() * ANIMAL_AVATAR_EMOJIS.length)];
  let feedbackImage = null;
  let feedbackDraft = null;
  let suggestionUsed = false;

  const message = (text, isError = false) => toast(text, isError);
  const autoColor = value => colors[(String(value || '').trim().length || 0) % colors.length];
  const syncNamePreference = () => {
    name.disabled = anonymousName.checked;
    name.required = !anonymousName.checked;
    generateName.disabled = anonymousName.checked;
    nameRequired.hidden = anonymousName.checked;
  };
  const storeProfileZoom = window.H4ReviewMedia.createProfileZoom(avatar.closest('.h4rf-profile'), () => updateAvatar());
  const updateAvatar = () => {
    const displayName = anonymousName.checked ? 'Pelanggan #N' : name.value;
    const color = selectedColor || autoColor(displayName);
    avatar.style.backgroundColor = color;
    avatarText.textContent = selectedEmoji || defaultAnimalEmoji;
    const previewSrc = profileImage || '';
    avatar.classList.toggle('has-image', Boolean(previewSrc));
    avatarImg.src = previewSrc;
    storeProfileZoom.apply(avatarImg);
  };
  const setProfileImage = (value, keepEmoji = false) => {
    storeProfileZoom.set(100);storeProfileZoom.setOffset(0);
    profileImage = value || null;
    if (!keepEmoji) {
      selectedEmoji = null;
      emojis.querySelectorAll('.h4rf-emoji').forEach(item => item.classList.remove('active'));
    }
    document.getElementById('h4rf-clear-profile').hidden = !profileImage;
    updateAvatar();
  };
  const compressImage = (source, maxSide, quality = .78) => new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      try {
        const side = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
        const width = Math.max(1, Math.round(image.naturalWidth * side));
        const height = Math.max(1, Math.round(image.naturalHeight * side));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(image, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch (error) { reject(error); }
    };
    image.onerror = () => reject(new Error('image-load-failed'));
    image.src = source;
  });
  const readFile = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = event => resolve(event.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const applyProfileFile = async file => {
    if (!file || !file.type?.startsWith('image/')) return message('Pilih fail gambar yang sah.', true);
    if (file.size > 5 * 1024 * 1024) return message('Gambar profil terlalu besar. Maksimum 5MB.', true);
    try {
      setProfileImage(await compressImage(await readFile(file), 160, .76));
      message('Gambar profil dimuatkan.');
    } catch (error) { message('Gagal proses gambar profil.', true); }
  };
  const applyFeedbackFile = async file => {
    if(!file)return;feedbackStatus.textContent='Memproses gambar feedback...';submit.disabled=true;document.getElementById('h4rf-feedback-pick').disabled=true;document.getElementById('h4rf-feedback-camera').disabled=true;
    try{feedbackImage=await window.H4ReviewMedia.compressFile(file,900,.72);feedbackStatus.textContent='Gambar feedback sudah dipilih.';document.getElementById('h4rf-feedback-clear').hidden=false;feedbackDraft?.save();message('Gambar feedback dimuatkan.');}
    catch(error){feedbackStatus.textContent=error.message;message(error.message,true);}
    finally{submit.disabled=false;document.getElementById('h4rf-feedback-pick').disabled=false;document.getElementById('h4rf-feedback-camera').disabled=false;feedbackFile.value='';feedbackCameraFile.value='';}
  };

  colors.forEach(color => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'h4rf-swatch';
    button.dataset.color = color;
    button.style.backgroundColor = color;
    button.addEventListener('click', () => {
      selectedColor = color;
      swatches.querySelectorAll('.h4rf-swatch').forEach(item => item.classList.toggle('active', item === button));
      updateAvatar();
    });
    swatches.appendChild(button);
  });
  emojiOptions.forEach(value => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'h4rf-emoji';
    button.textContent = value;
    button.addEventListener('click', () => {
      selectedEmoji = selectedEmoji === value ? null : value;
      emojis.querySelectorAll('.h4rf-emoji').forEach(item => item.classList.toggle('active', item === button && Boolean(selectedEmoji)));
      if (selectedEmoji) setProfileImage(null, true);
      updateAvatar();
    });
    emojis.appendChild(button);
  });

  name.addEventListener('input', updateAvatar);
  document.getElementById('h4rf-generate').addEventListener('click', () => {
    name.value = names[Math.floor(Math.random() * names.length)] + suffixes[Math.floor(Math.random() * suffixes.length)];
    selectedColor = colors[Math.floor(Math.random() * colors.length)];
    selectedEmoji = null;
    setProfileImage(null);
    swatches.querySelectorAll('.h4rf-swatch').forEach(item => item.classList.toggle('active', item.dataset.color === selectedColor));
    updateAvatar();
  });
  document.getElementById('h4rf-file-pick').addEventListener('click', () => profileFile.click());
  avatar.addEventListener('click', () => profileFile.click());
  profileFile.addEventListener('change', () => applyProfileFile(profileFile.files[0]));
  document.getElementById('h4rf-clear-profile').addEventListener('click', () => { profileFile.value = ''; profileUrl.value = ''; setProfileImage(null); });
  document.getElementById('h4rf-url-load').addEventListener('click', async () => {
    const url = profileUrl.value.trim();
    if (!/^https?:\/\//i.test(url)) return message('Masukkan URL gambar yang betul.', true);
    try { setProfileImage(await compressImage(url, 160, .76)); message('Gambar profil dimuatkan.'); }
    catch (error) { message('URL gambar gagal dimuatkan. Cuba i.imgur.com atau upload fail.', true); }
  });
  document.getElementById('h4rf-paste').addEventListener('click', async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find(value => value.startsWith('image/'));
        if (type) return applyProfileFile(new File([await item.getType(type)], 'clipboard.png', { type }));
      }
      message('Clipboard tiada gambar.', true);
    } catch (error) { message('Tak dapat baca clipboard. Cuba Ctrl+V dalam tab Clipboard.', true); }
  });
  document.querySelectorAll('[data-h4rf-tab]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-h4rf-tab]').forEach(item => item.classList.toggle('active', item === button));
    document.querySelectorAll('[data-h4rf-panel]').forEach(item => item.classList.toggle('active', item.dataset.h4rfPanel === button.dataset.h4rfTab));
  }));
  modal.addEventListener('paste', event => {
    const panel = modal.querySelector('[data-h4rf-panel="clipboard"]');
    if (!panel.classList.contains('active')) return;
    const item = [...(event.clipboardData?.items || [])].find(value => value.type.startsWith('image/'));
    if (item) { event.preventDefault(); applyProfileFile(item.getAsFile()); }
  });
  window.H4ReviewMedia.installFeedbackExtras({container:form,anchor:feedbackStatus,onImage:applyFeedbackFile,onError:error=>message(error.message,true)});
  document.getElementById('h4rf-feedback-pick').addEventListener('click', () => window.H4ReviewMedia.pickFile(feedbackFile,feedbackDraft));
  feedbackFile.addEventListener('change', () => applyFeedbackFile(feedbackFile.files[0]));
  document.getElementById('h4rf-feedback-camera').addEventListener('click',()=>window.H4ReviewMedia.pickFile(feedbackCameraFile,feedbackDraft));
  feedbackCameraFile.addEventListener('change',()=>applyFeedbackFile(feedbackCameraFile.files[0]));
  document.getElementById('h4rf-feedback-clear').addEventListener('click', () => {
    feedbackImage = null; feedbackFile.value = ''; feedbackCameraFile.value=''; feedbackStatus.textContent = ''; document.getElementById('h4rf-feedback-clear').hidden = true;
  });
  review.addEventListener('input', () => {
    charCount.textContent = `${review.value.length} / 500`;
    if (!review.value.trim()) suggestionUsed = false;
  });
  document.getElementById('h4rf-suggest').addEventListener('click', () => {
    review.value = suggestions[Math.floor(Math.random() * suggestions.length)];
    suggestionUsed = true;
    charCount.textContent = `${review.value.length} / 500`;
  });
  modal.addEventListener('click', event => { if (event.target === modal) closeH4ReviewForm(); });
  const successPopup = document.getElementById('h4rf-success');
  document.getElementById('h4rf-success-dismiss').addEventListener('click', closeH4ReviewSuccess);
  document.getElementById('h4rf-success-close').addEventListener('click', closeH4ReviewSuccess);
  successPopup.addEventListener('click', event => { if (event.target === successPopup) closeH4ReviewSuccess(); });
  document.addEventListener('keydown', event => {
    if (!successPopup.hidden) {
      if (event.key === 'Escape') { event.preventDefault(); closeH4ReviewSuccess(); }
      if (event.key === 'Tab') {
        const controls = successPopup.querySelectorAll('button, a[href]');
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
      return;
    }
    if (event.key === 'Escape' && modal.classList.contains('show')) closeH4ReviewForm();
  });

  anonymousName.addEventListener('change', () => {
    if (anonymousName.checked) name.value = '';
    syncNamePreference();
    updateAvatar();
  });
  syncNamePreference();
  feedbackDraft=window.H4ReviewMedia.createDraft({key:'h4sx-store-review-draft-v1',container:form,fields:['h4rf-code','h4rf-name','h4rf-rating','h4rf-review'],isOpen:()=>modal.classList.contains('show'),getExtra:()=>({anonymousName:anonymousName.checked,selectedColor,selectedEmoji,profileImage,profileZoom:storeProfileZoom.get(),profileOffsetY:storeProfileZoom.getOffset(),feedbackImage,feedbackVideoLink:window.H4ReviewMedia.getFeedbackLink(form),suggestionUsed}),restoreExtra:extra=>{anonymousName.checked=extra.anonymousName===true;syncNamePreference();selectedColor=colors.includes(extra.selectedColor)?extra.selectedColor:null;selectedEmoji=emojiOptions.includes(extra.selectedEmoji)?extra.selectedEmoji:null;profileImage=window.H4ReviewMedia.safeImage(extra.profileImage);storeProfileZoom.set(extra.profileZoom ?? 100);storeProfileZoom.setOffset(extra.profileOffsetY ?? 0);feedbackImage=window.H4ReviewMedia.safeImage(extra.feedbackImage);window.H4ReviewMedia.restoreFeedbackLink(form,extra.feedbackVideoLink);suggestionUsed=extra.suggestionUsed===true;updateAvatar();document.getElementById('h4rf-clear-profile').hidden=!profileImage;document.getElementById('h4rf-feedback-clear').hidden=!feedbackImage;feedbackStatus.textContent=feedbackImage?'Gambar feedback sudah dipilih.':'';charCount.textContent=review.value.length+' / 500';},onRestore:data=>{if(data.resume){openH4ReviewForm();message('Draf dipulihkan. Jika gambar kamera belum masuk, pilih gambar semula.');}}});
  feedbackDraft.restore();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const orderAuthCtx = activeH4ReviewOrder?.orderId && activeH4ReviewOrder?.accessToken ? activeH4ReviewOrder : null;
    const reviewCode = orderAuthCtx ? orderAuthCtx.orderId : code.value.trim().toUpperCase();
    const isAnonymous = anonymousName.checked;
    const customerName = isAnonymous ? 'Pelanggan #N' : name.value.trim();
    let reviewText = review.value.trim();
    const blocked = /^(anjing|babi|sial|bodoh|bangang|bangsat|celaka|laknat)$/i.test(customerName) || /(pukimak|kimak|puki|butoh|butuh|kontol|memek|lancau|lanjiao|cibai|jibai|pundek|fuck|shit|bitch|asshole|nigger|nigga|keling)/i.test(customerName);
    const tncBox = document.getElementById('h4rf-tnc');
    if (tncBox && !tncBox.checked) {
      tncBox.focus();
      return message('Sila bersetuju dengan Terma & Syarat ulasan dahulu.', true);
    }
    if (!orderAuthCtx && !reviewCode) return message('Sila masukkan kod pengesahan.', true);
    if (!isAnonymous && !customerName) return message('Sila isi nama atau username.', true);
    if(!isAnonymous && customerName.toUpperCase()===reviewCode)return message('Jangan gunakan kod review sebagai nama. Masukkan nama atau username sendiri.',true);
    const officialReviewAdmin=orderAuth?.currentUser?.uid==='LWRN6IDv4OV1PZd7Vldgp6F9pdH3';
    if (!isAnonymous && (blocked || (!officialReviewAdmin&&customerName.toLowerCase().includes('h4sx')))) return message('Sila guna nama yang sopan dan bukan nama admin.', true);
    if (!db || !window.firebase) return message('Sistem review belum sedia. Cuba semula sebentar lagi.', true);
    reviewText = reviewText.replace(/^cdg\s*[-:]\s*/i, '').trim();
    submit.disabled = true;
    submit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menghantar...';
    try {
      const payload={nama:customerName,anonymous:isAnonymous,bintang:Number(rating.value),ulasan:reviewText||'Tiada ulasan ditinggalkan.',cadanganDigunakan:suggestionUsed};
      if(selectedColor)payload.warnaProfil=selectedColor;if(selectedEmoji)payload.emojiProfil=selectedEmoji;else if(!profileImage)payload.emojiProfil=defaultAnimalEmoji;if(profileImage){payload.profileImg=profileImage;payload.profileZoom=storeProfileZoom.get();payload.profileOffsetY=storeProfileZoom.getOffset();}if(feedbackImage)payload.feedbackImg=feedbackImage;
      const submitBody=orderAuthCtx?{orderId:orderAuthCtx.orderId,accessToken:orderAuthCtx.accessToken,review:payload,official:officialReviewAdmin&&customerName.toLowerCase().includes('h4sx')}:{code:reviewCode,review:payload,official:officialReviewAdmin&&customerName.toLowerCase().includes('h4sx')};
      const submissionResult=await window.H4ReviewSubmit.submit(submitBody,{anchor:submit,adminToken:officialReviewAdmin?await orderAuth.currentUser.getIdToken():null});
      if(orderAuthCtx){markCustomerOrderRated(orderAuthCtx.orderId);activeH4ReviewOrder=null;syncH4ReviewCodeMode();renderCustomerOrderStatus();}
      window.H4SXReloadPublicReviews?.(true);
      feedbackDraft?.clear();
      form.reset();
      syncNamePreference();
      selectedColor = null; selectedEmoji = null; profileImage = null; defaultAnimalEmoji = ANIMAL_AVATAR_EMOJIS[Math.floor(Math.random() * ANIMAL_AVATAR_EMOJIS.length)]; storeProfileZoom.set(100);storeProfileZoom.setOffset(0); feedbackImage = null; suggestionUsed = false;
      avatar.classList.remove('has-image'); avatarImg.src = ''; feedbackStatus.textContent = ''; charCount.textContent = '0 / 500';
      swatches.querySelectorAll('.h4rf-swatch,.h4rf-emoji').forEach(item => item.classList.remove('active'));
      document.getElementById('h4rf-clear-profile').hidden = true; document.getElementById('h4rf-feedback-clear').hidden = true;
      updateAvatar();
      message(submissionResult.status==='pending'?'Ulasan diterima dan menunggu semakan admin.':'Ulasan berjaya diterbitkan. Terima kasih!');
      showH4ReviewSuccess(submissionResult.id,submissionResult.status==='pending',submissionResult.editMinutes,submissionResult.anonymousName);
    } catch (error) {
      console.error('H4SX review submit gagal:', error?.code, error?.message, error);
      if (error.message === 'review-code-invalid'||error.code==='review-code-invalid') {
        message(orderAuthCtx?'Ulasan untuk pesanan ini sudah dihantar.':'Kod pengesahan tidak sah atau telah digunakan.', true);
      } else if (String(error?.code || '').includes('permission-denied')) {
        message('Firebase Rules menolak ulasan. Semak rules ratings dan cuba lagi.', true);
      } else {
        message(error.message||'Gagal hantar ulasan. Cuba lagi.',true);
      }
    } finally {
      submit.disabled = false;
      submit.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Hantar Ulasan';
    }
  });
  updateAvatar();
  const reviewParams = new URLSearchParams(window.location.search);
  const urlReviewCode = String(reviewParams.get('code') || reviewParams.get('token') || '').trim().toUpperCase();
  const validUrlReviewCode = /^[A-Z0-9-]{4,40}$/.test(urlReviewCode) ? urlReviewCode : '';
  if (reviewParams.get('review') === 'submit' || validUrlReviewCode) {
    setTimeout(() => openH4ReviewForm(validUrlReviewCode), 400);
  }
}, { once: true });

function cleanUiMojibakeText(value) {
  return String(value ?? '')
    .replace(/\u00c3\u00a2\u00e2\u201a\u00ac\u00e2\u20ac[\u0093\u0094\u009d\u2013\u2014\u201c\u201d]/g, '-')
    .replace(/\u00e2\u20ac[\u0093\u0094\u009d\u2013\u2014\u201c\u201d]/g, '-')
    .replace(/\u00c3\u00a2\u00e2\u201a\u00ac\u00c2\u00a2/g, '*')
    .replace(/\u00e2\u20ac\u00a2/g, '*')
    .replace(/\u00c3\u0083\u00c2\u0097|\u00c3\u0097/g, 'x')
    .replace(/\u00e2\u2014\u008f/g, '*')
    .replace(/\u00c2\u00a0/g, ' ')
    .replace(/\u00ef\u00bf\u00bd/g, '');
}

function repairMojibakeInPage(root) {
  if (!root) return;
  const repairTextNode = node => {
    const cleaned = cleanUiMojibakeText(node.nodeValue);
    if (cleaned !== node.nodeValue) node.nodeValue = cleaned;
  };
  if (root.nodeType === Node.TEXT_NODE) {
    repairTextNode(root);
    return;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) repairTextNode(node);
}

function startMojibakeRepair() {
  repairMojibakeInPage(document.body);
  new MutationObserver(records => {
    records.forEach(record => {
      if (record.type === 'characterData') repairMojibakeInPage(record.target);
      record.addedNodes.forEach(node => repairMojibakeInPage(node));
    });
  }).observe(document.body, { childList: true, characterData: true, subtree: true });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startMojibakeRepair, { once: true });
else startMojibakeRepair();

// Interactive Star Rating picker synced with hidden #h4rf-rating select
(function initH4rfStarRating() {
  const MOODS = {
    1: { title: '1 / 5 — Lemah', sub: 'Aduh, maaf sangat... bagitau kami apa yang tak kena?' },
    2: { title: '2 / 5 — Kurang Memuaskan', sub: 'Hmm, maaf buat awak kurang puas hati kali ni.' },
    3: { title: '3 / 5 — Sederhana', sub: 'Okay lah — ada apa-apa yang kami boleh perbaiki?' },
    4: { title: '4 / 5 — Baik & Memuaskan', sub: 'Mantap! Terima kasih sudi sokong H4SX Store.' },
    5: { title: '5 / 5 — Sangat Puas Hati!', sub: 'Terima kasih banyak atas sokongan anda kepada H4SX Store!' }
  };
  function apply(value, animate) {
    const score = Math.max(1, Math.min(5, Number(value) || 5));
    const select = document.getElementById('h4rf-rating');
    const field = document.getElementById('h4rf-star-field');
    const label = document.getElementById('h4rf-star-label');
    const sub = document.getElementById('h4rf-star-sub');
    const buttons = document.querySelectorAll('#h4rf-star-picker .h4rf-star-btn');
    const mood = MOODS[score] || MOODS[5];
    if (select && select.value !== String(score)) {
      select.value = String(score);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (field) field.dataset.mood = String(score);
    if (label) label.textContent = mood.title;
    if (sub) sub.textContent = mood.sub;
    buttons.forEach((btn, idx) => {
      const n = Number(btn.dataset.star);
      const active = n <= score;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', n === score ? 'true' : 'false');
      if (animate && active) {
        btn.classList.remove('is-pop');
        void btn.offsetWidth;
        btn.style.setProperty('--pop-delay', `${idx * 45}ms`);
        btn.classList.add('is-pop');
      } else {
        btn.classList.remove('is-pop');
      }
    });
    if (animate && field) {
      field.classList.remove('is-reacting');
      void field.offsetWidth;
      field.classList.add('is-reacting');
    }
    const chibiStage = document.getElementById('h4rf-chibi-stage');
    if (chibiStage && window.H4SXChibiRating) {
      window.H4SXChibiRating.setStar(chibiStage, score);
    }
  }
  function bind() {
    const picker = document.getElementById('h4rf-star-picker');
    if (!picker || picker.dataset.bound === '1') return;
    picker.dataset.bound = '1';
    const select = document.getElementById('h4rf-rating');
    apply(select?.value || 5, false);
    picker.addEventListener('click', e => {
      const btn = e.target.closest('.h4rf-star-btn');
      if (btn) apply(btn.dataset.star, true);
    });
    picker.addEventListener('mouseover', e => {
      const btn = e.target.closest('.h4rf-star-btn');
      if (!btn) return;
      const hoverVal = Number(btn.dataset.star);
      picker.querySelectorAll('.h4rf-star-btn').forEach(b => b.classList.toggle('is-hover', Number(b.dataset.star) <= hoverVal));
    });
    picker.addEventListener('mouseleave', () => {
      picker.querySelectorAll('.h4rf-star-btn').forEach(b => b.classList.remove('is-hover'));
    });
    select?.addEventListener('change', () => apply(select.value, false));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();

// H4SX Rating Studio v2 — 3-Step Wizard controller
(function initH4rfWizard() {
  let currentStep = 1;
  function setStep(step) {
    const next = Math.max(1, Math.min(3, Number(step) || 1));
    currentStep = next;
    const form = document.getElementById('h4rf-form');
    if (!form) return;
    form.querySelectorAll('[data-h4rf-step]').forEach(el => {
      el.classList.toggle('is-step-active', Number(el.dataset.h4rfStep) === next);
    });
    document.querySelectorAll('#h4rf-wizard-tabs [data-h4rf-go]').forEach(btn => {
      const n = Number(btn.dataset.h4rfGo);
      btn.classList.toggle('is-active', n === next);
      btn.classList.toggle('is-done', n < next);
      btn.setAttribute('aria-selected', n === next ? 'true' : 'false');
    });
    const bar = document.getElementById('h4rf-wizard-bar');
    if (bar) bar.style.width = (next * 33.3333) + '%';
    const back = document.getElementById('h4rf-wiz-back');
    const nextBtn = document.getElementById('h4rf-wiz-next');
    const indicator = document.getElementById('h4rf-wiz-indicator');
    if (back) back.hidden = next === 1;
    if (nextBtn) nextBtn.hidden = next === 3;
    if (indicator) indicator.textContent = 'Langkah ' + next + ' / 3';
    form.scrollTop = 0;
  }
  window.setH4rfStep = setStep;
  function bind() {
    const tabs = document.getElementById('h4rf-wizard-tabs');
    const back = document.getElementById('h4rf-wiz-back');
    const nextBtn = document.getElementById('h4rf-wiz-next');
    const form = document.getElementById('h4rf-form');
    if (!tabs || tabs.dataset.bound === '1') return;
    tabs.dataset.bound = '1';
    tabs.addEventListener('click', e => {
      const btn = e.target.closest('[data-h4rf-go]');
      if (btn) setStep(btn.dataset.h4rfGo);
    });
    back?.addEventListener('click', () => setStep(currentStep - 1));
    nextBtn?.addEventListener('click', () => setStep(currentStep + 1));
    form?.addEventListener('invalid', e => {
      const stepWrap = e.target?.closest?.('[data-h4rf-step]');
      if (stepWrap) setStep(stepWrap.dataset.h4rfStep);
    }, true);
    const modal = document.getElementById('h4rf-modal');
    if (modal) {
      let wasShown = modal.classList.contains('show');
      new MutationObserver(() => {
        const isShown = modal.classList.contains('show');
        if (isShown && !wasShown) setStep(1);
        wasShown = isShown;
      }).observe(modal, { attributes: true, attributeFilter: ['class'] });
    }
    setStep(1);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();

// Customer Order Push / Web Notifications Manager (opt-in, deduplicated, cross-browser safe)
window.H4SXNotifications = (function () {
  const DECIDED_KEY = 'h4sx_notif_prompt_decided_v1';
  const ENABLED_KEY = 'h4sx_notif_enabled_v1';
  const SENT_KEY = 'h4sx_notif_sent_events_v1';

  function isSupported() {
    return typeof window !== 'undefined' && 'Notification' in window;
  }
  function isEnabled() {
    if (!isSupported()) return false;
    try { return Notification.permission === 'granted' && localStorage.getItem(ENABLED_KEY) !== '0'; }
    catch (e) { return Notification.permission === 'granted'; }
  }
  function readSentMap() {
    try { return JSON.parse(localStorage.getItem(SENT_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function markSent(key) {
    const map = readSentMap();
    map[key] = Date.now();
    const keys = Object.keys(map);
    if (keys.length > 80) delete map[keys[0]];
    try { localStorage.setItem(SENT_KEY, JSON.stringify(map)); } catch (e) {}
  }
  function syncButton() {
    const btn = document.getElementById('h4sx-notif-btn');
    const txt = document.getElementById('h4sx-notif-btn-text');
    if (!btn || !txt) return;
    if (!isSupported()) {
      txt.textContent = 'Notifikasi (Tak Disokong)';
      btn.classList.remove('is-active');
      return;
    }
    if (Notification.permission === 'denied') {
      txt.textContent = 'Notifikasi Disekat';
      btn.classList.remove('is-active');
      return;
    }
    const active = isEnabled();
    txt.textContent = active ? 'Notifikasi: Aktif' : 'Notifikasi: Tidak Aktif';
    btn.classList.toggle('is-active', active);
  }
  function hidePrompt() {
    const prompt = document.getElementById('h4sx-notif-prompt');
    if (prompt) prompt.hidden = true;
  }
  function maybeShowPrompt() {
    if (!isSupported()) return;
    if (Notification.permission !== 'default') return;
    try { if (localStorage.getItem(DECIDED_KEY) === '1') return; } catch (e) {}
    const prompt = document.getElementById('h4sx-notif-prompt');
    if (prompt) prompt.hidden = false;
  }
  const VAPID_PUBLIC_KEY = 'BJRR_FSYHvTWIVO_9ZDoQLcUMCoN7VW7VQ_MBsdXl0dR33V3Pg09gXxr1LxmJaqKnA8iShSUvVOEZZGp7GZ5wK8';
  const PUSH_SYNCED_KEY = 'h4sx_push_synced_orders_v1';

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  async function syncPushSubscription(orderId, accessToken) {
    const id = String(orderId || '').trim().toUpperCase();
    const token = String(accessToken || '').trim().toLowerCase();
    if (!id || !/^[a-f0-9]{64}$/.test(token)) return false;
    if (!isEnabled()) return false;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    try {
      const reg = await navigator.serviceWorker.ready;
      if (!reg?.pushManager) return false;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
      }
      if (!sub) return false;
      const syncTag = id + '::' + sub.endpoint;
      let synced = {};
      try { synced = JSON.parse(localStorage.getItem(PUSH_SYNCED_KEY) || '{}') || {}; } catch (e) {}
      if (synced[syncTag]) return true;
      const res = await fetch('/api/review-submit?notifyOrder=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push-subscribe',
          orderId: id,
          accessToken: token,
          subscription: sub.toJSON()
        })
      });
      if (res.ok) {
        synced[syncTag] = Date.now();
        const keys = Object.keys(synced);
        if (keys.length > 40) delete synced[keys[0]];
        try { localStorage.setItem(PUSH_SYNCED_KEY, JSON.stringify(synced)); } catch (e) {}
        return true;
      }
    } catch (e) {}
    return false;
  }

  const ADMIN_PUSH_SYNCED_KEY = 'h4sx_admin_push_synced_v1';
  async function syncAdminPushSubscription(force = false) {
    if (!isEnabled()) return false;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    try {
      const user = (typeof orderAuth !== 'undefined' && orderAuth?.currentUser) ? orderAuth.currentUser : null;
      if (!user || !isH4sxAdminUser(user) || typeof user.getIdToken !== 'function') return false;
      const reg = await navigator.serviceWorker.ready;
      if (!reg?.pushManager) return false;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
      }
      if (!sub) return false;
      const syncTag = user.uid + '::' + sub.endpoint;
      if (!force) {
        try {
          if (localStorage.getItem(ADMIN_PUSH_SYNCED_KEY) === syncTag) return true;
        } catch (e) {}
      }
      const token = await user.getIdToken();
      const res = await fetch('/api/review-submit?notifyOrder=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({
          action: 'admin-push-subscribe',
          subscription: sub.toJSON()
        })
      });
      if (res.ok) {
        try { localStorage.setItem(ADMIN_PUSH_SYNCED_KEY, syncTag); } catch (e) {}
        return true;
      }
    } catch (e) {}
    return false;
  }

  async function allow() {
    try { localStorage.setItem(DECIDED_KEY, '1'); } catch (e) {}
    hidePrompt();
    if (!isSupported()) {
      toast('Browser ini tidak menyokong notifikasi web. (iOS memerlukan iOS 16.4+ & tambah ke Home Screen).', true);
      return syncButton();
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        try { localStorage.setItem(ENABLED_KEY, '1'); } catch (e) {}
        toast('Notifikasi pesanan diaktifkan!');
        if (typeof activeCustomerOrderId === 'string' && activeCustomerOrderId) {
          syncPushSubscription(activeCustomerOrderId, activeCustomerOrderAccessToken);
        }
        syncAdminPushSubscription(true);
      } else if (perm === 'denied') {
        toast('Notifikasi disekat oleh browser. Boleh aktifkan semula melalui ikon kunci / Site Settings.', true);
      }
    } catch (e) {
      toast('Gagal mengaktifkan notifikasi.', true);
    }
    syncButton();
  }
  function reject() {
    try { localStorage.setItem(DECIDED_KEY, '1'); localStorage.setItem(ENABLED_KEY, '0'); } catch (e) {}
    hidePrompt();
    syncButton();
  }
  async function toggle() {
    if (!isSupported()) {
      return toast('Browser ini tidak menyokong Web Notification. Di iPhone/iPad, guna Safari iOS 16.4+ & Add to Home Screen.', true);
    }
    if (Notification.permission === 'denied') {
      return toast('Notifikasi disekat. Buka Site Settings / ikon kunci di bar alamat → benarkan Notifications → refresh.', true);
    }
    if (Notification.permission === 'default') {
      return allow();
    }
    const next = !isEnabled();
    try { localStorage.setItem(ENABLED_KEY, next ? '1' : '0'); } catch (e) {}
    toast(next ? 'Notifikasi pesanan diaktifkan.' : 'Notifikasi pesanan dimatikan.');
    if (next && typeof activeCustomerOrderId === 'string' && activeCustomerOrderId) {
      syncPushSubscription(activeCustomerOrderId, activeCustomerOrderAccessToken);
    }
    if (next) syncAdminPushSubscription(true);
    syncButton();
  }
  async function sendBrowserNotification(title, body, tag, url) {
    if (!isEnabled()) return;
    const options = {
      body: String(body || ''),
      icon: 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png',
      badge: 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png',
      tag: String(tag || 'h4sx-order'),
      data: { url: String(url || window.location.href) }
    };
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return;
        }
      }
      new Notification(title, options);
    } catch (e) {}
  }
  function notifyOrderStatus(orderId, newStatus, prevStatus) {
    const id = String(orderId || '').trim();
    const status = String(newStatus || '').trim();
    if (!id || !status || status === prevStatus) return;
    let title = '';
    let body = '';
    let keyPart = '';
    if (status === 'Menunggu Pembayaran' && !prevStatus) {
      keyPart = 'created';
      title = 'Pesanan Diterima • ' + id;
      body = 'Order anda berjaya diterima. Sila selesaikan pembayaran dan hantar resit.';
    } else if (status === 'Sudah Dibayar') {
      keyPart = 'paid';
      title = 'Bayaran Disahkan • ' + id;
      body = 'Pembayaran anda telah disahkan oleh admin. Pesanan akan diproses sebentar lagi.';
    } else if (status === 'Sedang Diproses') {
      keyPart = 'processing';
      title = 'Pesanan Sedang Diproses • ' + id;
      body = 'Admin sedang memproses pesanan anda. Sila tunggu sebentar.';
    } else if (status === 'Completed') {
      keyPart = 'completed';
      title = 'Pesanan Selesai • ' + id;
      body = 'Pesanan anda sudah selesai! Sila berikan rating kepuasan anda di H4SX STORE.';
    } else {
      return;
    }
    const dedupeKey = id + '::' + keyPart;
    if (readSentMap()[dedupeKey]) return;
    markSent(dedupeKey);
    const url = window.location.origin + window.location.pathname + '?order=' + encodeURIComponent(id);
    sendBrowserNotification(title, body, dedupeKey, url);
  }
  function notifyAdminNote(orderId, note, updatedAt) {
    const id = String(orderId || '').trim();
    const text = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!id || !text) return;
    const stamp = String(updatedAt || text.slice(0, 24));
    const dedupeKey = id + '::note::' + stamp;
    if (readSentMap()[dedupeKey]) return;
    markSent(dedupeKey);
    const url = window.location.origin + window.location.pathname + '?order=' + encodeURIComponent(id);
    sendBrowserNotification('Nota Admin • ' + id, text, dedupeKey, url);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { syncButton(); setTimeout(maybeShowPrompt, 2200); setTimeout(() => syncAdminPushSubscription(false), 3000); }, { once: true });
  } else {
    syncButton();
    setTimeout(maybeShowPrompt, 2200);
    setTimeout(() => syncAdminPushSubscription(false), 3000);
  }
  return { isSupported, isEnabled, allow, reject, toggle, syncButton, notifyOrderStatus, notifyAdminNote, syncPushSubscription, syncAdminPushSubscription };
})();

// Share the current store view without carrying preview or cache-buster parameters.
async function shareH4sxStore() {
  const url = new URL(window.location.href);
  url.searchParams.delete('preview');
  url.searchParams.delete('refresh');
  const shareUrl = url.toString();
  const shareData = {
    title: 'H4SX STORE',
    text: 'Jom tengok game, item dan akaun digital dekat H4SX STORE.',
    url: shareUrl
  };

  try {
    if (navigator.share) {
      await navigator.share(shareData);
      toast('Terima kasih sebab kongsi H4SX!');
      return;
    }
    await navigator.clipboard.writeText(shareUrl);
    toast('Link H4SX sudah disalin. Hantar dekat kawan anda!');
  } catch (error) {
    if (error?.name === 'AbortError') return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast('Link H4SX sudah disalin. Hantar dekat kawan anda!');
    } catch (copyError) {
      window.prompt('Copy link H4SX ini:', shareUrl);
    }
  }
}

// --- SUPPORT FORM ---
function openSupportForm() {
  const modal = document.getElementById('support-form-modal');
  if (modal) {
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    document.getElementById('support-name-input')?.focus();
  }
}

function closeSupportForm() {
  const modal = document.getElementById('support-form-modal');
  if (modal) {
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
  }
  // Reset form
  document.getElementById('support-form')?.reset();
}

function submitSupportForm() {
  const form = document.getElementById('support-form');
  if (!form) return;
  
  const nama = document.getElementById('support-name-input')?.value?.trim() || '';
  const phone = document.getElementById('support-phone-input')?.value?.trim() || '';
  const masalah = document.getElementById('support-issue-select')?.value || '';
  const pesan = document.getElementById('support-message-input')?.value?.trim() || '';
  
  // Validate
  if (!nama || !phone || !masalah || !pesan) {
    toast('Sila isi semua field sebelum hantar.', true);
    return;
  }
  
  // Format nomor phone (remove non-digits, add + for WhatsApp if needed)
  let phoneFormatted = phone.replace(/\D/g, '');
  if (!phoneFormatted.startsWith('6')) {
    if (phoneFormatted.startsWith('0')) {
      phoneFormatted = '6' + phoneFormatted.substring(1);
    } else {
      phoneFormatted = '6' + phoneFormatted;
    }
  }
  
  // Build WhatsApp message
  const timestamp = new Date().toLocaleString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur' });
  const waMessage = `*H4SX Store Support Request*\n\n` +
    `*Nama: ${nama}*\n\n` +
    `*No. Phone Pelanggan: ${phoneFormatted}*\n\n` +
    `*Kategori: ${masalah}*\n\n` +
    `*Pesan: ${pesan}*\n\n` +
    `_Dihantar pada: ${timestamp}_`;
  
  // Send to support number (hardcoded)
  const supportNumber = '60137426830';
  const waLink = `https://wa.me/${supportNumber}?text=${encodeURIComponent(waMessage)}`;
  
  // Close modal and send
  closeSupportForm();
  window.open(waLink, '_blank');
  toast('Hantar ke WhatsApp Support...');
}
