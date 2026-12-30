import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import { firebaseServices } from '../api/admin-sessions.js';
import { ADMIN_UID } from './review-moderation.js';
import { ALLOWED_ORIGINS as ORIGINS } from './allowed-origins.js';
const ROOT = 'store';
const MAX_RECEIPT_DATA_URL = 450000;
const MAX_RECEIPT_BYTES = 340 * 1024;
const ORDER_COOLDOWN_MS = 20 * 1000;
const UNPAID_ORDER_WINDOW_MS = 15 * 60 * 1000;
const MAX_UNPAID_ORDERS_IN_WINDOW = 4;
const RECEIPT_UPLOAD_COOLDOWN_MS = 15 * 1000;
const RECEIPT_REPLACE_FLAG_THRESHOLD = 3;
const APPEAL_REJECT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function safeText(value, max = 300) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

function normalizePhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = '60' + digits.slice(1);
  if (digits.length < 10 || digits.length > 15) return '';
  return digits;
}

function maskPhone(phone) {
  const clean = normalizePhone(phone);
  if (!clean) return '-';
  if (clean.length <= 6) return clean;
  return clean.slice(0, 4) + '••••' + clean.slice(-3);
}

export function deriveCustomerId(phone) {
  const normalized = normalizePhone(phone);
  if (!normalized) return '';
  return 'CUST-' + createHash('sha256').update('h4sx-cust:' + normalized).digest('hex').slice(0, 12).toUpperCase();
}

function sha256Hex(input) {
  return createHash('sha256').update(input).digest('hex');
}

function hashEndpoint(endpoint) {
  return sha256Hex(String(endpoint || '')).slice(0, 32);
}

function configureWebPush() {
  const pub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:admin@h4sxmy.xyz').trim();
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails(subject, pub, priv);
    return true;
  } catch (e) {
    return false;
  }
}

async function sendAdminPush(database, dedupeKey, title, body, url = './catalog-control.htm') {
  if (!configureWebPush()) return;
  try {
    const lockRef = database.ref(`${ROOT}/anti_abuse_push_locks/${dedupeKey}`);
    const lock = await lockRef.transaction(cur => (cur ? undefined : Date.now()));
    if (!lock.committed) return;
    const subsSnap = await database.ref('admin_order_push').once('value');
    const subs = subsSnap.val() || {};
    const entries = Object.entries(subs);
    if (!entries.length) return;
    const payload = JSON.stringify({ title, body, tag: 'h4sx-abuse-' + dedupeKey, url });
    const cleanup = {};
    await Promise.allSettled(entries.map(async ([subId, sub]) => {
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return;
      try {
        await webpush.sendNotification(sub, payload);
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          cleanup[`admin_order_push/${subId}`] = null;
        }
      }
    }));
    if (Object.keys(cleanup).length) await database.ref().update(cleanup);
  } catch (e) {
    console.error('Admin push error:', e?.message || e);
  }
}

async function queueCustomerNotification(database, customerId, dedupeKey, payload) {
  if (!customerId || !dedupeKey) return;
  const ref = database.ref(`${ROOT}/customer_notifications/${customerId}/${dedupeKey}`);
  const tx = await ref.transaction(cur => (cur ? undefined : {
    type: String(payload.type || 'info'),
    title: safeText(payload.title || 'Notifikasi H4SX STORE', 100),
    message: safeText(payload.message || '', 360),
    createdAt: Date.now(),
    read: false
  }));
  return tx.committed;
}

async function writeAdminLog(database, { adminUid, customerId, action, reason, beforeStatus, afterStatus, meta = null }) {
  const logId = 'LOG-' + Date.now() + '-' + randomBytes(3).toString('hex').toUpperCase();
  await database.ref(`${ROOT}/anti_abuse_logs/${logId}`).set({
    id: logId,
    adminUid: safeText(adminUid || 'system', 64),
    customerId: safeText(customerId || '-', 32),
    action: safeText(action, 40),
    reason: safeText(reason, 300),
    beforeStatus: safeText(beforeStatus || 'active', 40),
    afterStatus: safeText(afterStatus || 'active', 40),
    meta: meta || null,
    createdAt: Date.now()
  });
}

async function raiseAbuseFlag(database, { customerId, orderId = '', type, severity = 'medium', detail, meta = null }) {
  const flagId = 'FLG-' + Date.now() + '-' + randomBytes(3).toString('hex').toUpperCase();
  await database.ref(`${ROOT}/abuse_flags/${flagId}`).set({
    id: flagId,
    customerId: safeText(customerId || 'UNKNOWN', 32),
    orderId: safeText(orderId, 40),
    type: safeText(type, 40),
    severity: ['low', 'medium', 'high'].includes(severity) ? severity : 'medium',
    detail: safeText(detail, 360),
    status: 'open',
    meta: meta || null,
    createdAt: Date.now()
  });
  await sendAdminPush(
    database,
    `flag_${type}_${customerId}_${Math.floor(Date.now() / 60000)}`,
    'Amaran Anti-Abuse • H4SX STORE',
    `${safeText(detail, 140)} (${customerId})`
  );
  return flagId;
}

function detectImageMime(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) return 'image/webp';
  return null;
}

function validateReceiptDataUrl(dataUrl) {
  const raw = String(dataUrl || '');
  if (raw.length > MAX_RECEIPT_DATA_URL) return { ok: false, error: 'Fail resit terlalu besar. Sila mampatkan gambar.' };
  const match = raw.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { ok: false, error: 'Format resit mesti JPEG, PNG, atau WebP yang sah.' };
  const declaredMime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > MAX_RECEIPT_BYTES) {
    return { ok: false, error: 'Saiz gambar resit tidak sah atau melebihi had.' };
  }
  const actualMime = detectImageMime(buffer);
  if (!actualMime) return { ok: false, error: 'Kandungan fail bukan gambar yang sah.' };
  if (declaredMime !== actualMime && !(declaredMime === 'image/jpeg' && actualMime === 'image/jpeg')) {
    return { ok: false, error: 'Jenis fail gambar tidak sepadan dengan kandungan sebenar.' };
  }
  return { ok: true, mime: actualMime, buffer, hash: sha256Hex(buffer), dataUrl: raw };
}

async function resolveModerationState(database, customerId) {
  if (!customerId) return { status: 'active' };
  const modRef = database.ref(`${ROOT}/customer_moderation/${customerId}`);
  const snap = await modRef.once('value');
  const mod = snap.val();
  if (!mod || mod.status === 'active') return { status: 'active', lastUpdatedAt: mod?.updatedAt || 0 };

  const now = Date.now();
  if (mod.status === 'temp_ban' && Number(mod.expiresAt || 0) > 0 && now >= Number(mod.expiresAt)) {
    const expiredBanId = String(mod.banId || mod.updatedAt || 'exp');
    await modRef.update({
      status: 'active',
      expiredAt: now,
      updatedAt: now
    });
    await writeAdminLog(database, {
      adminUid: 'system',
      customerId,
      action: 'temp_ban_expired',
      reason: 'Tempoh sekatan sementara tamat secara automatik.',
      beforeStatus: 'temp_ban',
      afterStatus: 'active'
    });
    await queueCustomerNotification(database, customerId, `unban_auto_${expiredBanId}`, {
      type: 'unban',
      title: 'Sekatan Sementara Tamat',
      message: 'Tempoh sekatan sementara akaun anda telah tamat. Anda kini boleh membuat pesanan semula.'
    });
    return { status: 'active', expiredRecently: true };
  }

  return {
    status: mod.status,
    banId: mod.banId || '',
    reason: safeText(mod.reason || 'Melanggar polisi transaksi kedai.', 260),
    bannedAt: Number(mod.bannedAt || 0),
    expiresAt: mod.status === 'temp_ban' ? Number(mod.expiresAt || 0) : null,
    appealCooldownUntil: Number(mod.appealCooldownUntil || 0)
  };
}

function formatDurationMs(ms) {
  const mins = Math.max(1, Math.round(ms / 60000));
  if (mins < 60) return `${mins} minit`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs} jam`;
  return `${Math.round(hrs / 24)} hari`;
}

async function requireAdmin(req, getServices) {
  const bearer = String(req.headers?.authorization || '').match(/^Bearer (\S+)$/)?.[1];
  if (!bearer) return { ok: false, code: 401, error: 'Pengesahan admin diperlukan.' };
  const services = await getServices();
  const decoded = await services.auth.verifyIdToken(bearer, true);
  if (decoded.uid !== ADMIN_UID) return { ok: false, code: 403, error: 'Akses admin sahaja.' };
  return { ok: true, services, adminUid: decoded.uid };
}

export function createAntiAbuseHandler(getServices = firebaseServices) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak dibenarkan.' });
    const origin = String(req.headers?.origin || '').replace(/\/+$/, '');
    if (!ORIGINS.has(origin)) return res.status(403).json({ error: 'Origin tidak dibenarkan.' });

    const action = String(req.body?.action || '').trim();

    try {
      // ── 1. CHECK CUSTOMER STATUS (Public sanitized view) ──────────────────
      if (action === 'check-status') {
        const rawCustomerId = String(req.body?.customerId || '').trim().toUpperCase();
        const phone = normalizePhone(req.body?.phone);
        const customerId = /^CUST-[A-F0-9]{12}$/.test(rawCustomerId) ? rawCustomerId : deriveCustomerId(phone);
        if (!customerId) return res.status(400).json({ error: 'Nombor WhatsApp atau Customer ID tidak sah.' });

        const { database } = await getServices();
        const mod = await resolveModerationState(database, customerId);
        const [warnSnap, notifSnap, appealSnap] = await Promise.all([
          database.ref(`${ROOT}/customer_warnings/${customerId}`).once('value'),
          database.ref(`${ROOT}/customer_notifications/${customerId}`).once('value'),
          database.ref(`${ROOT}/customer_appeals`).orderByChild('customerId').equalTo(customerId).once('value')
        ]);

        const warnings = Object.values(warnSnap.val() || {})
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
          .slice(0, 5)
          .map(w => ({ id: w.id, reason: safeText(w.reason, 220), createdAt: w.createdAt }));
        const notifications = Object.values(notifSnap.val() || {})
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
          .slice(0, 10);
        const appeals = Object.values(appealSnap.val() || {})
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
          .slice(0, 3)
          .map(a => ({
            id: a.id,
            status: a.status,
            reason: safeText(a.reason, 240),
            decisionReason: safeText(a.decisionReason || '', 240),
            createdAt: a.createdAt,
            resolvedAt: a.resolvedAt || null
          }));

        return res.status(200).json({
          customerId,
          moderation: mod,
          warnings,
          notifications,
          appeals
        });
      }

      // ── 2. CREATE ORDER (Backend-enforced anti-abuse + ban check) ─────────
      if (action === 'create-order') {
        const { database } = await getServices();
        const phone = normalizePhone(req.body?.phone);
        const customerName = safeText(req.body?.customerName, 60);
        const username = safeText(req.body?.username, 80);
        const note = safeText(req.body?.note, 400);
        const clientHint = safeText(req.body?.clientHint, 64);
        const item = req.body?.item;

        if (!phone) return res.status(400).json({ error: 'Nombor WhatsApp tidak sah.' });
        if (!customerName) return res.status(400).json({ error: 'Sila isi nama anda.' });
        if (!item || !item.productId || !item.name) return res.status(400).json({ error: 'Pilih produk dahulu.' });

        const isCustomRequest = Boolean(item.isCustomRequest === true || String(item.productId) === '__custom_request__');
        const qty = Math.max(1, Math.min(20, Math.floor(Number(item.qty || 1))));
        const unitPrice = Number(item.unitPrice);
        if (!Number.isFinite(unitPrice) || unitPrice < (isCustomRequest ? 1 : 0) || (isCustomRequest && unitPrice > 50000)) {
          return res.status(400).json({ error: isCustomRequest ? 'Harga request mesti antara RM1 hingga RM50,000.' : 'Harga produk tidak sah.' });
        }
        const now = Date.now();
        const originalTotal = Number((unitPrice * qty).toFixed(2));
        let appliedVoucher = null;
        let voucherCode = '';
        let voucherDiscount = 0;
        let total = originalTotal;

        const requestedVoucherCode = safeText(req.body?.voucherCode, 40).toUpperCase().replace(/\s+/g, '');
        const buyerEmail = safeText(req.body?.buyerEmail, 120).toLowerCase();
        const buyerName = safeText(req.body?.buyerName, 80).toLowerCase();
        const normPhoneDigits = (val) => {
          let d = String(val || '').replace(/\D+/g, '');
          if (d.startsWith('60') && d.length >= 10) d = '0' + d.slice(2);
          return d;
        };

        if (requestedVoucherCode) {
          const vSnap = await database.ref(`${ROOT}/config/vouchers`).once('value');
          const rawVouchers = vSnap.val();
          const vList = Array.isArray(rawVouchers) ? rawVouchers.filter(Boolean) : (rawVouchers && typeof rawVouchers === 'object' ? Object.values(rawVouchers).filter(Boolean) : []);
          const found = vList.find(v => String(v?.code || '').trim().toUpperCase() === requestedVoucherCode);
          if (!found) {
            return res.status(400).json({ error: `Kod voucher "${requestedVoucherCode}" tidak sah.` });
          }
          const active = !(found.active === false || String(found.active).toLowerCase() === 'false');
          if (!active) {
            return res.status(400).json({ error: `Voucher ${requestedVoucherCode} tidak aktif.` });
          }
          const startsTs = Date.parse(String(found.startsAt || ''));
          if (Number.isFinite(startsTs) && now < startsTs) {
            return res.status(400).json({ error: `Voucher ${requestedVoucherCode} belum bermula.` });
          }
          const expiresTs = Date.parse(String(found.expiresAt || ''));
          if (Number.isFinite(expiresTs) && now >= expiresTs) {
            return res.status(400).json({ error: `Voucher ${requestedVoucherCode} telah tamat tempoh.` });
          }
          const limit = Math.max(0, Math.floor(Number(found.usageLimit || 0)));
          const used = Math.max(0, Math.floor(Number(found.usedCount || 0)));
          if (limit > 0 && used >= limit) {
            return res.status(400).json({ error: `Kuota voucher ${requestedVoucherCode} telah habis.` });
          }
          const minSpend = Math.max(0, Number(found.minSpend || 0));
          if (originalTotal < minSpend) {
            return res.status(400).json({ error: `Minima belanja RM${minSpend.toFixed(2)} diperlukan untuk voucher ${requestedVoucherCode}.` });
          }
          const tEmail = String(found.targetEmail || '').trim().toLowerCase();
          const tName = String(found.targetName || '').trim().toLowerCase();
          const tPhone = normPhoneDigits(found.targetPhone || '');
          const hasTarget = Boolean(tEmail || tName || tPhone);
          if (hasTarget) {
            const pDigits = normPhoneDigits(phone);
            const cNameLow = customerName.toLowerCase();
            const matchEmail = Boolean(tEmail && buyerEmail && tEmail === buyerEmail);
            const matchPhone = Boolean(tPhone && pDigits && (tPhone === pDigits || (tPhone.length >= 8 && pDigits.length >= 8 && pDigits.endsWith(tPhone.slice(-8)))));
            const matchName = Boolean(tName && ((buyerName && tName === buyerName) || (cNameLow && tName === cNameLow)));
            if (!matchEmail && !matchPhone && !matchName) {
              return res.status(400).json({ error: `Voucher ${requestedVoucherCode} bukan untuk akaun ini.` });
            }
          }
        }

        const customerId = deriveCustomerId(phone);
        if (requestedVoucherCode) {
          const ordersSnap = await database.ref(`${ROOT}/customer_orders`).orderByChild('customerId').equalTo(customerId).once('value').catch(() => null);
          const existingOrders = ordersSnap && ordersSnap.exists() ? Object.values(ordersSnap.val() || {}) : [];
          const alreadyUsed = existingOrders.some(o => {
            if (!o || String(o.voucherCode || '').trim().toUpperCase() !== requestedVoucherCode) return false;
            const st = String(o.status || '').trim().toLowerCase();
            return st !== 'dibatalkan' && st !== 'cancelled' && st !== 'canceled';
          });
          if (alreadyUsed) {
            return res.status(400).json({ error: `Anda sudah menggunakan voucher ${requestedVoucherCode} sebelum ini (had 1× setiap akaun).` });
          }
          const vSnap2 = await database.ref(`${ROOT}/config/vouchers`).once('value');
          const rawV2 = vSnap2.val();
          const vList2 = Array.isArray(rawV2) ? rawV2.filter(Boolean) : (rawV2 && typeof rawV2 === 'object' ? Object.values(rawV2).filter(Boolean) : []);
          appliedVoucher = vList2.find(v => String(v?.code || '').trim().toUpperCase() === requestedVoucherCode) || null;
          if (appliedVoucher) {
            const vType = String(appliedVoucher.type || 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
            const vVal = Math.max(0, Number(appliedVoucher.discount || 0));
            const rawDisc = vType === 'fixed' ? vVal : (originalTotal * Math.min(100, vVal) / 100);
            voucherDiscount = Number(Math.min(originalTotal, Math.max(0, rawDisc)).toFixed(2));
            total = Number(Math.max(0, originalTotal - voucherDiscount).toFixed(2));
            voucherCode = requestedVoucherCode;
          }
        }

        const mod = await resolveModerationState(database, customerId);
        if (mod.status === 'perm_ban' || mod.status === 'temp_ban') {
          return res.status(403).json({
            error: mod.status === 'perm_ban'
              ? 'Akaun ini telah disekat secara kekal daripada membuat pesanan baharu.'
              : 'Akaun ini sedang disekat sementara daripada membuat pesanan baharu.',
            code: 'CUSTOMER_BANNED',
            customerId,
            moderation: mod
          });
        }

        const now2 = Date.now();

        // Block ban-evasion attempts on the same browser/device (clientHint)
        if (clientHint && /^[a-zA-Z0-9_-]{8,64}$/.test(clientHint)) {
          const hintKey = sha256Hex('hint:' + clientHint).slice(0, 20);
          const hintSnap = await database.ref(`${ROOT}/customer_hint_links/${hintKey}`).once('value');
          const linked = hintSnap.val() || {};
          const otherIds = Object.keys(linked).filter(id => id !== customerId);
          for (const otherId of otherIds.slice(0, 8)) {
            const otherMod = await resolveModerationState(database, otherId);
            if (otherMod.status === 'temp_ban' || otherMod.status === 'perm_ban') {
              await raiseAbuseFlag(database, {
                customerId,
                type: 'ban_evasion_blocked',
                severity: 'high',
                detail: `Cubaan buat order guna nombor lain disekat (browser berkait dengan ${otherId}).`,
                meta: { linkedBannedCustomerId: otherId }
              });
              return res.status(403).json({
                error: otherMod.status === 'perm_ban'
                  ? 'Peranti / browser ini berkait dengan akaun yang telah disekat secara kekal.'
                  : 'Peranti / browser ini berkait dengan akaun yang sedang disekat sementara.',
                code: 'CUSTOMER_BANNED',
                customerId: otherId,
                moderation: otherMod
              });
            }
          }
          await database.ref(`${ROOT}/customer_hint_links/${hintKey}/${customerId}`).set(now2);
        }

        // Rate limit & unpaid order spam protection
        const rlRef = database.ref(`${ROOT}/rate_limits/orders/${customerId}`);
        const rlSnap = await rlRef.once('value');
        const rl = rlSnap.val() || { lastAt: 0, attempts: [] };
        if (now2 - Number(rl.lastAt || 0) < ORDER_COOLDOWN_MS) {
          const waitSec = Math.ceil((ORDER_COOLDOWN_MS - (now2 - Number(rl.lastAt || 0))) / 1000);
          return res.status(429).json({
            error: `Sila tunggu ${waitSec} saat sebelum membuat pesanan baharu.`,
            code: 'RATE_LIMITED',
            retryAfterSec: waitSec
          });
        }
        const recentAttempts = (Array.isArray(rl.attempts) ? rl.attempts : [])
          .filter(ts => now2 - Number(ts || 0) < UNPAID_ORDER_WINDOW_MS);
        if (recentAttempts.length >= MAX_UNPAID_ORDERS_IN_WINDOW) {
          await raiseAbuseFlag(database, {
            customerId,
            type: 'order_spam',
            severity: 'high',
            detail: `Percubaan membuat ${recentAttempts.length + 1} pesanan dalam tempoh 15 minit.`
          });
          return res.status(429).json({
            error: 'Terlalu banyak pesanan dibuat dalam masa singkat. Sila selesaikan pembayaran atau tunggu sebentar.',
            code: 'ORDER_SPAM_LIMIT'
          });
        }

        // Generate unique Order ID
        const day = new Date(now2).toISOString().slice(0, 10).replace(/-/g, '');
        let orderId = '';
        for (let attempt = 0; attempt < 8; attempt++) {
          const rand = randomBytes(4).readUInt32BE(0).toString(36).toUpperCase().slice(0, 5).padStart(5, '0');
          const candidate = `H4SX-${day}-${rand}`;
          const existsSnap = await database.ref(`${ROOT}/customer_orders/${candidate}`).once('value');
          if (!existsSnap.exists()) { orderId = candidate; break; }
        }
        if (!orderId) return res.status(500).json({ error: 'Gagal menjana Order ID unik. Cuba semula.' });

        const deliveryToken = randomBytes(32).toString('hex');
        const publicOrder = {
          id: orderId,
          customerId,
          ...(isCustomRequest ? { orderType: 'request' } : {}),
          items: [{
            productId: String(item.productId),
            variantId: String(item.variantId || ''),
            name: safeText(item.name, 140),
            qty,
            unitPrice,
            lineTotal: originalTotal,
            ...(isCustomRequest ? { isCustomRequest: true } : {})
          }],
          originalTotal,
          ...(voucherCode ? { voucherCode, voucherDiscount } : {}),
          total,
          status: 'Menunggu Pembayaran',
          phoneMasked: maskPhone(phone),
          createdAt: now2,
          updatedAt: now2
        };
        const liveChatSid = /^lc_[a-zA-Z0-9_-]{8,64}$/.test(String(req.body?.liveChatSid || '')) ? String(req.body?.liveChatSid) : '';
        const privateOrder = {
          customerId,
          customerName,
          phone,
          username,
          note,
          deliveryToken,
          ...(liveChatSid ? { liveChatSid } : {}),
          createdAt: now
        };

        const updates = {};
        updates[`${ROOT}/customer_orders/${orderId}`] = publicOrder;
        updates[`customer_order_private/${orderId}`] = privateOrder;
        updates[`${ROOT}/rate_limits/orders/${customerId}`] = {
          lastAt: now,
          attempts: [...recentAttempts, now]
        };
        await database.ref().update(updates);

        return res.status(200).json({
          success: true,
          orderId,
          customerId,
          deliveryToken,
          publicOrder
        });
      }

      // ── 3. UPLOAD / REPLACE SINGLE ACTIVE RECEIPT ─────────────────────────
      if (action === 'upload-receipt') {
        const { database } = await getServices();
        const orderId = String(req.body?.orderId || '').trim().toUpperCase();
        const accessToken = String(req.body?.accessToken || '').trim().toLowerCase();
        const isReplace = Boolean(req.body?.replace);

        if (!/^[A-Z0-9-]{4,40}$/.test(orderId) || !/^[a-f0-9]{64}$/.test(accessToken)) {
          return res.status(400).json({ error: 'Maklumat akses pesanan tidak sah.' });
        }

        const [orderSnap, privSnap] = await Promise.all([
          database.ref(`${ROOT}/customer_orders/${orderId}`).once('value'),
          database.ref(`customer_order_private/${orderId}`).once('value')
        ]);
        if (!orderSnap.exists()) return res.status(404).json({ error: 'Pesanan tidak dijumpai.' });
        const order = orderSnap.val() || {};
        const priv = privSnap.val() || {};
        const storedToken = String(priv.deliveryToken || '').trim().toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(storedToken) || !timingSafeEqual(Buffer.from(storedToken, 'utf8'), Buffer.from(accessToken, 'utf8'))) {
          return res.status(403).json({ error: 'Akses pesanan tidak sah.' });
        }

        const customerId = order.customerId || priv.customerId || deriveCustomerId(priv.phone);
        const mod = await resolveModerationState(database, customerId);
        if (mod.status === 'perm_ban' || mod.status === 'temp_ban') {
          return res.status(403).json({
            error: 'Akaun ini sedang disekat daripada menghantar atau menggantikan resit pembayaran.',
            code: 'CUSTOMER_BANNED',
            customerId,
            moderation: mod
          });
        }
        const clientHint = safeText(req.body?.clientHint, 64);
        if (clientHint && /^[a-zA-Z0-9_-]{8,64}$/.test(clientHint)) {
          const hintKey = sha256Hex('hint:' + clientHint).slice(0, 20);
          const hintSnap = await database.ref(`${ROOT}/customer_hint_links/${hintKey}`).once('value');
          const linked = hintSnap.val() || {};
          const otherIds = Object.keys(linked).filter(id => id !== customerId);
          for (const otherId of otherIds.slice(0, 8)) {
            const otherMod = await resolveModerationState(database, otherId);
            if (otherMod.status === 'temp_ban' || otherMod.status === 'perm_ban') {
              await raiseAbuseFlag(database, {
                customerId,
                orderId,
                type: 'ban_evasion_blocked',
                severity: 'high',
                detail: `Cubaan hantar/ganti resit disekat (browser berkait dengan ${otherId}).`,
                meta: { linkedBannedCustomerId: otherId }
              });
              return res.status(403).json({
                error: 'Peranti / browser ini berkait dengan akaun yang sedang disekat daripada menghantar resit.',
                code: 'CUSTOMER_BANNED',
                customerId: otherId,
                moderation: otherMod
              });
            }
          }
        }

        if (order.status !== 'Menunggu Pembayaran') {
          return res.status(409).json({ error: 'Status pesanan tidak lagi membenarkan muat naik resit.' });
        }

        const validated = validateReceiptDataUrl(req.body?.image);
        if (!validated.ok) return res.status(400).json({ error: validated.error });

        const now = Date.now();

        // Rate limit per order/customer
        const rlRef = database.ref(`${ROOT}/rate_limits/receipts/${orderId}`);
        const rlSnap = await rlRef.once('value');
        const rl = rlSnap.val() || { lastAt: 0, count: 0 };
        if (now - Number(rl.lastAt || 0) < RECEIPT_UPLOAD_COOLDOWN_MS) {
          const waitSec = Math.ceil((RECEIPT_UPLOAD_COOLDOWN_MS - (now - Number(rl.lastAt || 0))) / 1000);
          return res.status(429).json({
            error: `Sila tunggu ${waitSec} saat sebelum menghantar atau menggantikan resit semula.`,
            code: 'RATE_LIMITED',
            retryAfterSec: waitSec
          });
        }

        const existingProofSnap = await database.ref(`${ROOT}/customer_payment_proofs/${orderId}`).once('value');
        const existingProof = existingProofSnap.val();
        const hadPreviousProof = Boolean(existingProof?.image);
        const nextCount = Number(rl.count || 0) + 1;

        // Check SHA-256 duplicate image hash across OTHER orders
        const hashSnap = await database.ref(`${ROOT}/receipt_hashes/${validated.hash}`).once('value');
        const hashOwners = hashSnap.val() || {};
        const otherOrders = Object.keys(hashOwners).filter(id => id !== orderId);
        let duplicateDetected = false;
        if (otherOrders.length > 0) {
          duplicateDetected = true;
          await raiseAbuseFlag(database, {
            customerId,
            orderId,
            type: 'duplicate_receipt_hash',
            severity: 'high',
            detail: `Resit SHA-256 sama digunakan pada order lain: ${otherOrders.slice(0, 3).join(', ')}`,
            meta: { hash: validated.hash.slice(0, 16), otherOrders: otherOrders.slice(0, 5) }
          });
        }

        // Flag abnormal replacement frequency (never auto-ban)
        if (hadPreviousProof && nextCount >= RECEIPT_REPLACE_FLAG_THRESHOLD) {
          await raiseAbuseFlag(database, {
            customerId,
            orderId,
            type: 'frequent_receipt_replace',
            severity: 'medium',
            detail: `Penggantian resit ke-${nextCount} pada order ${orderId}. Perlu semakan admin.`,
            meta: { replaceCount: nextCount }
          });
        }

        const histId = 'RH-' + now + '-' + randomBytes(2).toString('hex').toUpperCase();
        const updates = {};
        // Always keep ONLY ONE active receipt image per order
        updates[`${ROOT}/customer_payment_proofs/${orderId}`] = {
          orderId,
          customerId,
          image: validated.dataUrl,
          sha256: validated.hash,
          mime: validated.mime,
          byteSize: validated.buffer.length,
          attemptCount: nextCount,
          replacedPrevious: hadPreviousProof,
          duplicateFlag: duplicateDetected,
          submittedAt: now
        };
        updates[`${ROOT}/customer_payment_claims/${orderId}`] = {
          orderId,
          customerId,
          claimedAt: now,
          hasProof: true,
          replaced: hadPreviousProof || isReplace,
          attemptCount: nextCount,
          duplicateFlag: duplicateDetected
        };
        updates[`${ROOT}/receipt_history/${orderId}/${histId}`] = {
          id: histId,
          orderId,
          customerId,
          action: hadPreviousProof ? 'replaced' : 'uploaded',
          sha256: validated.hash.slice(0, 16),
          mime: validated.mime,
          byteSize: validated.buffer.length,
          duplicateFlag: duplicateDetected,
          createdAt: now
        };
        updates[`${ROOT}/receipt_hashes/${validated.hash}/${orderId}`] = {
          customerId,
          at: now
        };
        updates[`${ROOT}/rate_limits/receipts/${orderId}`] = {
          lastAt: now,
          count: nextCount
        };
        if (hadPreviousProof && existingProof?.sha256) {
          updates[`${ROOT}/receipt_history/${orderId}/${histId}/prevSha256`] = String(existingProof.sha256).slice(0, 16);
        }

        await database.ref().update(updates);

        return res.status(200).json({
          success: true,
          orderId,
          customerId,
          replaced: hadPreviousProof,
          attemptCount: nextCount,
          duplicateFlag: duplicateDetected
        });
      }

      // ── 4. SUBMIT APPEAL (Request Unban) ──────────────────────────────────
      if (action === 'submit-appeal') {
        const { database } = await getServices();
        const phone = normalizePhone(req.body?.phone);
        const rawCustomerId = String(req.body?.customerId || '').trim().toUpperCase();
        const customerId = /^CUST-[A-F0-9]{12}$/.test(rawCustomerId) ? rawCustomerId : deriveCustomerId(phone);
        const reason = safeText(req.body?.reason, 500);

        if (!customerId) return res.status(400).json({ error: 'Nombor WhatsApp atau Customer ID tidak sah.' });
        if (reason.length < 10) return res.status(400).json({ error: 'Sila tulis alasan rayuan sekurang-kurangnya 10 aksara.' });

        const mod = await resolveModerationState(database, customerId);
        if (mod.status !== 'temp_ban' && mod.status !== 'perm_ban') {
          return res.status(400).json({ error: 'Akaun ini tidak sedang dikenakan sekatan.' });
        }

        const now = Date.now();
        if (mod.appealCooldownUntil && now < mod.appealCooldownUntil) {
          return res.status(429).json({
            error: `Rayuan sebelum ini telah ditolak. Anda boleh menghantar rayuan baharu selepas ${formatDurationMs(mod.appealCooldownUntil - now)}.`,
            code: 'APPEAL_COOLDOWN',
            cooldownUntil: mod.appealCooldownUntil
          });
        }

        const existingSnap = await database.ref(`${ROOT}/customer_appeals`).orderByChild('customerId').equalTo(customerId).once('value');
        const pendingAppeal = Object.values(existingSnap.val() || {}).find(a => a.status === 'pending');
        if (pendingAppeal) {
          return res.status(409).json({ error: 'Anda masih mempunyai rayuan yang menunggu semakan admin.' });
        }

        const appealId = 'APL-' + now + '-' + randomBytes(2).toString('hex').toUpperCase();
        await database.ref(`${ROOT}/customer_appeals/${appealId}`).set({
          id: appealId,
          customerId,
          banType: mod.status,
          banReason: mod.reason || '',
          reason,
          status: 'pending',
          createdAt: now
        });

        await sendAdminPush(
          database,
          `appeal_${appealId}`,
          'Rayuan Buka Ban • H4SX STORE',
          `${customerId} menghantar rayuan untuk ${mod.status === 'perm_ban' ? 'Permanent Ban' : 'Temporary Ban'}.`
        );

        return res.status(200).json({ success: true, appealId, status: 'pending' });
      }

      // ── ADMIN ENDPOINTS (Bearer ID Token + ADMIN_UID required) ────────────
      const authCheck = await requireAdmin(req, getServices);
      if (!authCheck.ok) return res.status(authCheck.code).json({ error: authCheck.error });
      const { services: { database }, adminUid } = authCheck;

      if (action === 'admin-list') {
        const [modSnap, warnSnap, flagSnap, appealSnap, logSnap, histSnap] = await Promise.all([
          database.ref(`${ROOT}/customer_moderation`).once('value'),
          database.ref(`${ROOT}/customer_warnings`).once('value'),
          database.ref(`${ROOT}/abuse_flags`).once('value'),
          database.ref(`${ROOT}/customer_appeals`).once('value'),
          database.ref(`${ROOT}/anti_abuse_logs`).once('value'),
          database.ref(`${ROOT}/receipt_history`).once('value')
        ]);

        // Auto-expire any temp bans on load
        const modRaw = modSnap.val() || {};
        const moderations = [];
        for (const [cid, data] of Object.entries(modRaw)) {
          const resolved = await resolveModerationState(database, cid);
          moderations.push({ customerId: cid, ...data, ...resolved });
        }

        const warnings = [];
        for (const [cid, group] of Object.entries(warnSnap.val() || {})) {
          for (const w of Object.values(group || {})) warnings.push({ customerId: cid, ...w });
        }
        warnings.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

        const flags = Object.values(flagSnap.val() || {}).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)).slice(0, 80);
        const appeals = Object.values(appealSnap.val() || {}).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)).slice(0, 60);
        const logs = Object.values(logSnap.val() || {}).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)).slice(0, 100);

        const receiptHistory = [];
        for (const [oid, group] of Object.entries(histSnap.val() || {})) {
          for (const h of Object.values(group || {})) receiptHistory.push({ orderId: oid, ...h });
        }
        receiptHistory.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

        return res.status(200).json({
          moderations: moderations.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0)),
          warnings: warnings.slice(0, 80),
          flags,
          appeals,
          logs,
          receiptHistory: receiptHistory.slice(0, 80)
        });
      }

      if (action === 'admin-warn') {
        const inputTarget = String(req.body?.customerId || req.body?.phone || '').trim();
        const customerId = /^CUST-[A-F0-9]{12}$/i.test(inputTarget) ? inputTarget.toUpperCase() : deriveCustomerId(inputTarget);
        const reason = safeText(req.body?.reason, 300);
        if (!customerId) return res.status(400).json({ error: 'Masukkan Customer ID atau nombor WhatsApp yang sah.' });
        if (!reason) return res.status(400).json({ error: 'Sebab amaran diperlukan.' });

        const now = Date.now();
        const warnId = 'WRN-' + now + '-' + randomBytes(2).toString('hex').toUpperCase();
        await database.ref(`${ROOT}/customer_warnings/${customerId}/${warnId}`).set({
          id: warnId,
          customerId,
          reason,
          adminUid,
          createdAt: now
        });
        await writeAdminLog(database, {
          adminUid,
          customerId,
          action: 'warning',
          reason,
          beforeStatus: 'active',
          afterStatus: 'warned'
        });
        await queueCustomerNotification(database, customerId, `warn_${warnId}`, {
          type: 'warning',
          title: 'Amaran daripada Admin H4SX STORE',
          message: `Sebab: ${reason}. Sila patuhi peraturan transaksi bagi mengelakkan sekatan.`
        });
        return res.status(200).json({ success: true, warnId, customerId });
      }

      if (action === 'admin-ban') {
        const inputTarget = String(req.body?.customerId || req.body?.phone || '').trim();
        const customerId = /^CUST-[A-F0-9]{12}$/i.test(inputTarget) ? inputTarget.toUpperCase() : deriveCustomerId(inputTarget);
        const banType = req.body?.banType === 'perm_ban' ? 'perm_ban' : 'temp_ban';
        const reason = safeText(req.body?.reason, 300);
        const durationMinutes = Math.max(1, Math.min(525600, Math.floor(Number(req.body?.durationMinutes || 60))));

        if (!customerId) return res.status(400).json({ error: 'Masukkan Customer ID atau nombor WhatsApp yang sah.' });
        if (!reason) return res.status(400).json({ error: 'Sebab sekatan diperlukan.' });
        if (banType === 'perm_ban' && req.body?.confirmed !== true) {
          return res.status(400).json({ error: 'Permanent Ban memerlukan pengesahan admin.' });
        }

        const before = await resolveModerationState(database, customerId);
        const now = Date.now();
        const banId = 'BAN-' + now + '-' + randomBytes(2).toString('hex').toUpperCase();
        const expiresAt = banType === 'temp_ban' ? now + durationMinutes * 60 * 1000 : null;

        await database.ref(`${ROOT}/customer_moderation/${customerId}`).set({
          customerId,
          banId,
          status: banType,
          reason,
          adminUid,
          bannedAt: now,
          expiresAt,
          updatedAt: now,
          appealCooldownUntil: 0
        });
        await writeAdminLog(database, {
          adminUid,
          customerId,
          action: banType,
          reason,
          beforeStatus: before.status,
          afterStatus: banType,
          meta: banType === 'temp_ban' ? { durationMinutes, expiresAt } : null
        });
        await queueCustomerNotification(database, customerId, `ban_${banId}`, {
          type: banType,
          title: banType === 'perm_ban' ? 'Sekatan Kekal (Permanent Ban)' : 'Sekatan Sementara (Temporary Ban)',
          message: banType === 'perm_ban'
            ? `Sebab: ${reason}. Anda masih boleh melihat order lama dan menghantar rayuan.`
            : `Sebab: ${reason}. Tempoh: ${formatDurationMs(durationMinutes * 60 * 1000)}. Anda masih boleh melihat order lama dan menghantar rayuan.`
        });
        await sendAdminPush(
          database,
          `admin_ban_${banId}`,
          banType === 'perm_ban' ? 'Permanent Ban Dikenakan' : 'Temporary Ban Dikenakan',
          `${customerId} disekat • ${reason}`
        );
        return res.status(200).json({ success: true, banId, customerId, status: banType, expiresAt });
      }

      if (action === 'admin-unban') {
        const customerId = String(req.body?.customerId || '').trim().toUpperCase();
        const reason = safeText(req.body?.reason || 'Dibuka secara manual oleh admin.', 300);
        if (!/^CUST-[A-F0-9]{12}$/.test(customerId)) return res.status(400).json({ error: 'Customer ID tidak sah.' });

        const before = await resolveModerationState(database, customerId);
        const now = Date.now();
        await database.ref(`${ROOT}/customer_moderation/${customerId}`).update({
          status: 'active',
          unbannedAt: now,
          unbannedBy: adminUid,
          unbanReason: reason,
          expiresAt: null,
          updatedAt: now
        });
        await writeAdminLog(database, {
          adminUid,
          customerId,
          action: 'manual_unban',
          reason,
          beforeStatus: before.status,
          afterStatus: 'active'
        });
        await queueCustomerNotification(database, customerId, `unban_manual_${now}`, {
          type: 'unban',
          title: 'Sekatan Akaun Dibuka',
          message: `Sekatan anda telah dibuka oleh admin. Nota: ${reason}`
        });
        return res.status(200).json({ success: true, customerId });
      }

      if (action === 'admin-resolve-appeal') {
        const appealId = String(req.body?.appealId || '').trim();
        const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
        const decisionReason = safeText(req.body?.decisionReason, 300);
        if (!appealId) return res.status(400).json({ error: 'ID rayuan tidak sah.' });

        const appealRef = database.ref(`${ROOT}/customer_appeals/${appealId}`);
        const snap = await appealRef.once('value');
        if (!snap.exists()) return res.status(404).json({ error: 'Rayuan tidak dijumpai.' });
        const appeal = snap.val();
        const customerId = appeal.customerId;
        const now = Date.now();

        await appealRef.update({
          status: decision,
          decisionReason: decisionReason || (decision === 'approved' ? 'Rayuan diluluskan oleh admin.' : 'Rayuan ditolak oleh admin.'),
          resolvedBy: adminUid,
          resolvedAt: now
        });

        const before = await resolveModerationState(database, customerId);
        if (decision === 'approved') {
          await database.ref(`${ROOT}/customer_moderation/${customerId}`).update({
            status: 'active',
            unbannedAt: now,
            unbannedBy: adminUid,
            unbanReason: decisionReason || 'Rayuan diluluskan.',
            expiresAt: null,
            appealCooldownUntil: 0,
            updatedAt: now
          });
          await queueCustomerNotification(database, customerId, `appeal_ok_${appealId}`, {
            type: 'appeal_approved',
            title: 'Rayuan Diluluskan',
            message: 'Rayuan anda telah diluluskan dan sekatan telah dibuka. Rekod asal tetap disimpan untuk semakan.'
          });
        } else {
          const cooldownUntil = now + APPEAL_REJECT_COOLDOWN_MS;
          await database.ref(`${ROOT}/customer_moderation/${customerId}`).update({
            appealCooldownUntil: cooldownUntil,
            updatedAt: now
          });
          await queueCustomerNotification(database, customerId, `appeal_no_${appealId}`, {
            type: 'appeal_rejected',
            title: 'Rayuan Ditolak',
            message: `Sekatan dikekalkan. Sebab: ${decisionReason || 'Bukti belum mencukupi.'} Rayuan baharu boleh dihantar selepas 24 jam.`
          });
        }

        await writeAdminLog(database, {
          adminUid,
          customerId,
          action: decision === 'approved' ? 'appeal_approved' : 'appeal_rejected',
          reason: decisionReason || appeal.reason,
          beforeStatus: before.status,
          afterStatus: decision === 'approved' ? 'active' : before.status
        });

        return res.status(200).json({ success: true, appealId, decision, customerId });
      }

      if (action === 'admin-dismiss-flag') {
        const flagId = String(req.body?.flagId || '').trim();
        if (!flagId) return res.status(400).json({ error: 'ID flag tidak sah.' });
        const flagRef = database.ref(`${ROOT}/abuse_flags/${flagId}`);
        const snap = await flagRef.once('value');
        if (!snap.exists()) return res.status(404).json({ error: 'Flag tidak dijumpai.' });
        const flag = snap.val();
        await flagRef.update({ status: 'reviewed', reviewedBy: adminUid, reviewedAt: Date.now() });
        await writeAdminLog(database, {
          adminUid,
          customerId: flag.customerId || '-',
          action: 'flag_reviewed',
          reason: flag.detail || 'Flag telah disemak.',
          beforeStatus: 'open',
          afterStatus: 'reviewed'
        });
        return res.status(200).json({ success: true, flagId });
      }

      return res.status(400).json({ error: 'Tindakan anti-abuse tidak dikenali.' });
    } catch (error) {
      console.error('Anti-abuse error:', error?.code || error?.message || error);
      return res.status(500).json({ error: 'Ralat sistem keselamatan. Cuba semula.' });
    }
  };
}

export default createAntiAbuseHandler();
