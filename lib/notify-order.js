import { createHash, timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import { firebaseServices } from '../api/admin-sessions.js';
import { ADMIN_UID } from './review-moderation.js';

const ORIGINS = new Set(['https://www.h4sxmy.xyz', 'https://h4sxmy.xyz']);

function hashEndpoint(endpoint) {
  return createHash('sha256').update(String(endpoint || '')).digest('hex').slice(0, 32);
}

function getPushCopy(orderId, status) {
  if (status === 'Sudah Dibayar') {
    return {
      key: 'paid',
      title: `Bayaran Disahkan • ${orderId}`,
      body: 'Bayaran anda telah disahkan oleh admin. Pesanan sedang disediakan.'
    };
  }
  if (status === 'Sedang Diproses') {
    return {
      key: 'processing',
      title: `Pesanan Sedang Diproses • ${orderId}`,
      body: 'Admin sedang memproses pesanan anda. Sila tunggu sebentar.'
    };
  }
  if (status === 'Completed') {
    return {
      key: 'completed',
      title: `Pesanan Selesai • ${orderId}`,
      body: 'Pesanan anda sudah selesai! Sila berikan rating kepuasan anda di H4SX STORE.'
    };
  }
  return null;
}

function configureWebPush() {
  const pub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:admin@h4sxmy.xyz').trim();
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  return true;
}

function formatMoney(value) {
  const n = Number(value || 0);
  return 'RM' + (Number.isFinite(n) ? n.toFixed(2) : '0.00');
}

function safeText(value, max = 300) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

function toWhatsAppLink(phone) {
  const raw = safeText(phone, 20);
  let digits = raw.replace(/\D/g, '');
  if (!digits) return raw || '-';
  if (digits.startsWith('0')) digits = '60' + digits.slice(1);
  return `[${raw}](https://wa.me/${digits})`;
}

function formatOrderTimestamp(value) {
  const parsed = typeof value === 'number' ? new Date(value) : new Date(value || Date.now());
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const datePart = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(date);
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).format(date);
  return `${datePart} • ${timePart}`;
}

function paymentStatusLabel(rawStatus, hasClaim) {
  const status = safeText(rawStatus || 'Menunggu Pembayaran', 60);
  if (/menunggu/i.test(status) && hasClaim) return 'Menunggu Pengesahan (Belum disahkan)';
  if (/menunggu/i.test(status)) return `${status} (Belum disahkan)`;
  return status;
}

function parseReceiptDataUrl(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1];
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > 8 * 1024 * 1024) return null;
  return { mime, ext, buffer };
}

export function createNotifyOrderHandler(getServices = firebaseServices, fetchImpl = fetch) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak dibenarkan.' });
    const origin = String(req.headers?.origin || '').replace(/\/+$/, '');
    if (!ORIGINS.has(origin)) return res.status(403).json({ error: 'Origin tidak dibenarkan.' });

    const action = String(req.body?.action || '').trim();

    if (action === 'push-subscribe') {
      const orderId = String(req.body?.orderId || '').trim().toUpperCase();
      const accessToken = String(req.body?.accessToken || '').trim().toLowerCase();
      const sub = req.body?.subscription;
      if (!/^[A-Z0-9-]{4,40}$/.test(orderId) || !/^[a-f0-9]{64}$/.test(accessToken)) {
        return res.status(400).json({ error: 'Data pesanan tidak sah.' });
      }
      if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//i.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) {
        return res.status(400).json({ error: 'Langganan notifikasi tidak sah.' });
      }
      try {
        const { database } = await getServices();
        const tokenSnap = await database.ref('customer_order_private/' + orderId + '/deliveryToken').once('value');
        const storedToken = String(tokenSnap.val() || '').trim().toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(storedToken) || !timingSafeEqual(Buffer.from(storedToken, 'utf8'), Buffer.from(accessToken, 'utf8'))) {
          return res.status(403).json({ error: 'Akses pesanan tidak sah.' });
        }
        const subId = hashEndpoint(sub.endpoint);
        await database.ref(`customer_order_push/${orderId}/${subId}`).set({
          endpoint: sub.endpoint.slice(0, 1200),
          keys: {
            p256dh: String(sub.keys.p256dh).slice(0, 200),
            auth: String(sub.keys.auth).slice(0, 120)
          },
          savedAt: Date.now()
        });
        return res.status(200).json({ success: true });
      } catch (error) {
        console.error('Push subscribe error:', error.code || error.message);
        return res.status(500).json({ error: 'Gagal menyimpan langganan notifikasi.' });
      }
    }

    if (action === 'admin-push-subscribe') {
      const sub = req.body?.subscription;
      if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//i.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) {
        return res.status(400).json({ error: 'Langganan notifikasi admin tidak sah.' });
      }
      try {
        const bearer = String(req.headers?.authorization || '').match(/^Bearer (\S+)$/)?.[1];
        if (!bearer) return res.status(401).json({ error: 'Pengesahan admin diperlukan.' });
        const { auth, database } = await getServices();
        const decoded = await auth.verifyIdToken(bearer, true);
        if (decoded.uid !== ADMIN_UID) return res.status(403).json({ error: 'Akses admin sahaja.' });
        const subId = hashEndpoint(sub.endpoint);
        await database.ref(`admin_order_push/${subId}`).set({
          endpoint: sub.endpoint.slice(0, 1200),
          keys: {
            p256dh: String(sub.keys.p256dh).slice(0, 200),
            auth: String(sub.keys.auth).slice(0, 120)
          },
          savedAt: Date.now()
        });
        return res.status(200).json({ success: true });
      } catch (error) {
        console.error('Admin push subscribe error:', error.code || error.message);
        return res.status(500).json({ error: 'Gagal menyimpan langganan notifikasi admin.' });
      }
    }

    if (action === 'push-send') {
      const orderId = String(req.body?.orderId || '').trim().toUpperCase();
      const status = String(req.body?.status || '').trim();
      const noteText = safeText(req.body?.note || '', 140);
      const isNotePush = status === 'AdminNote' && Boolean(noteText);
      const copy = isNotePush
        ? {
            key: 'note-' + createHash('sha256').update(noteText).digest('hex').slice(0, 10),
            title: `Nota Admin • ${orderId}`,
            body: noteText
          }
        : getPushCopy(orderId, status);
      if (!/^[A-Z0-9-]{4,40}$/.test(orderId) || !copy) {
        return res.status(200).json({ success: true, skipped: true });
      }
      try {
        const bearer = String(req.headers?.authorization || '').match(/^Bearer (\S+)$/)?.[1];
        if (!bearer) return res.status(401).json({ error: 'Pengesahan admin diperlukan.' });
        const { auth, database } = await getServices();
        const decoded = await auth.verifyIdToken(bearer, true);
        if (decoded.uid !== ADMIN_UID) return res.status(403).json({ error: 'Akses admin sahaja.' });

        const subsSnap = await database.ref(`customer_order_push/${orderId}`).once('value');
        const subsObj = subsSnap.val();
        if (!subsObj || typeof subsObj !== 'object') {
          return res.status(200).json({ success: true, sent: 0 });
        }
        if (!configureWebPush()) return res.status(200).json({ success: true, skipped: 'vapid-not-configured' });
        const dedupeRef = database.ref(`customer_order_push_sent/${orderId}/${copy.key}`);
        const claim = await dedupeRef.transaction(current => (current ? undefined : Date.now()));
        if (!claim.committed) return res.status(200).json({ success: true, duplicate: true });
        const payload = JSON.stringify({
          title: copy.title,
          body: copy.body,
          tag: `h4sx-${orderId}-${copy.key}`,
          url: `${origin}/?order=${encodeURIComponent(orderId)}`
        });
        let sent = 0;
        const cleanup = {};
        await Promise.all(Object.entries(subsObj).map(async ([subId, sub]) => {
          if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return;
          try {
            await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, { TTL: 86400 });
            sent++;
          } catch (err) {
            if (err?.statusCode === 404 || err?.statusCode === 410) {
              cleanup[`customer_order_push/${orderId}/${subId}`] = null;
            }
          }
        }));
        if (Object.keys(cleanup).length) await database.ref().update(cleanup).catch(() => {});
        if (!sent) await dedupeRef.remove().catch(() => {});
        return res.status(200).json({ success: true, sent });
      } catch (error) {
        console.error('Push send error:', error.code || error.message);
        return res.status(500).json({ error: 'Gagal menghantar push notification.' });
      }
    }

    const orderId = String(req.body?.orderId || '').trim().toUpperCase();
    const accessToken = String(req.body?.accessToken || '').trim().toLowerCase();
    if (!/^[A-Z0-9-]{4,40}$/.test(orderId) || !/^[a-f0-9]{64}$/.test(accessToken)) {
      return res.status(400).json({ error: 'Data pesanan tidak sah.' });
    }

    try {
      const { database } = await getServices();
      const [orderSnap, privateSnap, claimSnap, proofSnap] = await Promise.all([
        database.ref('store/customer_orders/' + orderId).once('value'),
        database.ref('customer_order_private/' + orderId).once('value'),
        database.ref('store/customer_payment_claims/' + orderId).once('value'),
        database.ref('store/customer_payment_proofs/' + orderId).once('value')
      ]);

      const order = orderSnap.val();
      const priv = privateSnap.val();
      const claimData = claimSnap.val();
      const proofData = proofSnap.val();
      if (!order || !priv) return res.status(404).json({ error: 'Pesanan tidak dijumpai.' });

      const storedToken = String(priv.deliveryToken || '').trim().toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(storedToken) || !timingSafeEqual(Buffer.from(storedToken, 'utf8'), Buffer.from(accessToken, 'utf8'))) {
        return res.status(403).json({ error: 'Akses pesanan tidak sah.' });
      }

      if (!claimData) {
        return res.status(409).json({ error: 'Bukti pembayaran belum dihantar oleh pelanggan.' });
      }

      let adminPushSent = 0;
      if (configureWebPush()) {
        const adminSubsSnap = await database.ref('admin_order_push').once('value');
        const adminSubs = adminSubsSnap.val();
        if (adminSubs && typeof adminSubs === 'object' && Object.keys(adminSubs).length) {
          const adminClaimRef = database.ref('admin_order_push_sent/' + orderId);
          const adminClaim = await adminClaimRef.transaction(current => (current ? undefined : Date.now()));
          if (adminClaim.committed) {
            const adminPanelUrl = `${origin}/catalog-control.htm?tab=livechat`;
            const adminPayload = JSON.stringify({
              title: `Pesanan Baharu • ${orderId}`,
              body: `${safeText(priv.customerName || 'Pelanggan', 50)} — ${formatMoney(order.total)} (bukti bayaran diterima)`,
              tag: `h4sx-admin-order-${orderId}`,
              url: adminPanelUrl
            });
            const adminCleanup = {};
            await Promise.all(Object.entries(adminSubs).map(async ([subId, sub]) => {
              if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return;
              try {
                await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, adminPayload, { TTL: 86400 });
                adminPushSent++;
              } catch (err) {
                if (err?.statusCode === 404 || err?.statusCode === 410) adminCleanup[`admin_order_push/${subId}`] = null;
              }
            }));
            if (Object.keys(adminCleanup).length) await database.ref().update(adminCleanup).catch(() => {});
            if (!adminPushSent) await adminClaimRef.remove().catch(() => {});
          }
        }
      }

      const webhookUrl = String(process.env.DISCORD_ORDER_WEBHOOK_URL || '').trim();
      const adminUserId = String(process.env.DISCORD_ADMIN_USER_ID || '').trim();
      if (!/^https:\/\/discord\.com\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(webhookUrl)) {
        return res.status(200).json({ success: true, adminPushSent, discordSkipped: 'not-configured' });
      }

      const dedupeRef = database.ref('discord_order_notified/' + orderId);
      const claim = await dedupeRef.transaction(current => (current ? undefined : Date.now()));
      if (!claim.committed) return res.status(200).json({ success: true, duplicate: true });

      const items = Array.isArray(order.items) ? order.items : Object.values(order.items || {});
      const itemLines = items
        .map(item => `• **${safeText(item.name, 120)}** ×${Number(item.qty || 1)} — ${formatMoney(item.lineTotal)}`)
        .join('\n')
        .slice(0, 1000) || '-';

      const orderDate = order.createdAt || priv.createdAt || Date.now();
      const proofDate = proofData?.submittedAt || claimData?.claimedAt || Date.now();
      const proofUnix = Math.floor((typeof proofDate === 'number' ? proofDate : Date.now()) / 1000);
      const formattedOrderTime = formatOrderTimestamp(orderDate);
      const formattedProofTime = formatOrderTimestamp(proofDate);
      const orderUrl = `${origin}/?order=${encodeURIComponent(orderId)}`;
      const adminPanelUrl = `${origin}/catalog-control.htm`;
      const paymentMethod = safeText(order.paymentMethod || priv.paymentMethod || 'DuitNow QR / TNG eWallet', 80);

      const rawStatus = String(order.status || '').trim();
      let statusBadge = '🟠 Menunggu Pengesahan';
      let embedColor = 0xf59e0b;
      if (/sudah dibayar|disahkan|completed|selesai/i.test(rawStatus)) {
        statusBadge = '🟢 Pembayaran Disahkan';
        embedColor = 0x10b981;
      } else if (/tolak|batal|rejected|cancelled/i.test(rawStatus)) {
        statusBadge = '🔴 Bukti Ditolak';
        embedColor = 0xef4444;
      }

      const rawDigits = String(priv.phone || order.phoneMasked || '').replace(/\D/g, '');
      const waDigits = rawDigits.startsWith('0') ? '60' + rawDigits.slice(1) : rawDigits;
      const waUrl = waDigits ? `https://wa.me/${waDigits}` : '';

      const customerLines = [
        `**Nama:** ${safeText(priv.customerName || '-', 60)}`,
        `**WhatsApp:** ${toWhatsAppLink(priv.phone || order.phoneMasked || '')}`
      ];
      if (priv.username) customerLines.push(`**Username:** ${safeText(priv.username, 60)}`);
      if (priv.note) customerLines.push(`**Nota:** ${safeText(priv.note, 300)}`);

      const paymentLines = [
        `**Jumlah Keseluruhan:** ${formatMoney(order.total)}`,
        `**Kaedah Bayaran:** ${paymentMethod}`,
        `**Status:** ${statusBadge}`
      ];

      const timeLines = [
        `**Masa Pesanan:** ${formattedOrderTime}`,
        `**Bukti Diterima:** ${formattedProofTime}`,
        `**Dihantar:** <t:${proofUnix}:R>`
      ];

      const actionLinks = [
        `[🔎 Lihat Pesanan](${orderUrl})`,
        `[🧾 Lihat Bukti Bayaran](${adminPanelUrl})`
      ];
      if (waUrl) actionLinks.push(`[💬 Buka WhatsApp Pelanggan](${waUrl})`);

      const receipt = parseReceiptDataUrl(proofData?.image);
      const filename = receipt ? `resit-${orderId}.${receipt.ext}` : '';

      const validUserId = /^\d{15,22}$/.test(adminUserId) ? adminUserId : '';
      const embed = {
        author: { name: 'H4SX STORE • Bukti Bayaran Diterima' },
        title: `🧾 ${orderId}`,
        url: orderUrl,
        color: embedColor,
        description: `**${statusBadge}**\nPelanggan telah menghantar resit pembayaran untuk semakan admin (<t:${proofUnix}:R>).`,
        fields: [
          { name: '📦 Item Pesanan', value: itemLines, inline: false },
          { name: '👤 Maklumat Pelanggan', value: customerLines.join('\n').slice(0, 1000), inline: true },
          { name: '💳 Pembayaran & Status', value: paymentLines.join('\n').slice(0, 1000), inline: true },
          { name: '🕒 Rekod Masa', value: timeLines.join('\n'), inline: false },
          { name: '⚡ Tindakan Pantas', value: actionLinks.join('  •  '), inline: false }
        ],
        ...(receipt ? { image: { url: `attachment://${filename}` } } : {}),
        timestamp: new Date(typeof proofDate === 'number' ? proofDate : Date.now()).toISOString(),
        footer: { text: `H4SX STORE • Anti-Duplicate Aktif • Order ID: ${orderId}` }
      };

      const payload = {
        content: validUserId ? `<@${validUserId}> ${statusBadge} — bukti bayaran baharu masuk!` : `${statusBadge} — bukti bayaran baharu masuk!`,
        allowed_mentions: validUserId ? { users: [validUserId] } : { parse: [] },
        embeds: [embed]
      };

      let discordRes;
      if (receipt) {
        const form = new FormData();
        form.append('payload_json', JSON.stringify(payload));
        form.append('files[0]', new Blob([receipt.buffer], { type: receipt.mime }), filename);
        discordRes = await fetchImpl(webhookUrl, { method: 'POST', body: form });
      } else {
        discordRes = await fetchImpl(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }

      if (!discordRes.ok) {
        await dedupeRef.remove().catch(() => {});
        console.error('Discord webhook failed:', discordRes.status);
        return res.status(502).json({ error: 'Gagal menghantar notifikasi Discord.' });
      }

      return res.status(200).json({ success: true, hasReceipt: Boolean(receipt), adminPushSent });
    } catch (error) {
      console.error('Notify order error:', error.code || error.message);
      return res.status(500).json({ error: 'Ralat pelayan semasa menghantar notifikasi.' });
    }
  };
}

export default createNotifyOrderHandler();
