import { timingSafeEqual } from 'node:crypto';
import { firebaseServices } from '../api/admin-sessions.js';

const ORIGINS = new Set(['https://www.h4sxmy.xyz', 'https://h4sxmy.xyz']);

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

    const webhookUrl = String(process.env.DISCORD_ORDER_WEBHOOK_URL || '').trim();
    const adminUserId = String(process.env.DISCORD_ADMIN_USER_ID || '').trim();
    if (!/^https:\/\/discord\.com\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(webhookUrl)) {
      return res.status(503).json({ error: 'Discord webhook belum dikonfigurasi.' });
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

      const dedupeRef = database.ref('discord_order_notified/' + orderId);
      const claim = await dedupeRef.transaction(current => (current ? undefined : Date.now()));
      if (!claim.committed) return res.status(200).json({ success: true, duplicate: true });

      const items = Array.isArray(order.items) ? order.items : Object.values(order.items || {});
      const itemLines = items
        .map(item => `• **${safeText(item.name, 120)}** ×${Number(item.qty || 1)} — ${formatMoney(item.lineTotal)}`)
        .join('\n')
        .slice(0, 1000) || '-';

      const orderDate = order.createdAt || priv.createdAt || Date.now();
      const formattedTime = formatOrderTimestamp(orderDate);
      const orderUrl = `${origin}/?order=${encodeURIComponent(orderId)}`;

      const customerLines = [
        `**Nama:** ${safeText(priv.customerName || '-', 60)}`,
        `**WhatsApp:** ${toWhatsAppLink(priv.phone || order.phoneMasked || '')}`
      ];
      if (priv.username) customerLines.push(`**Username:** ${safeText(priv.username, 60)}`);
      if (priv.note) customerLines.push(`**Nota:** ${safeText(priv.note, 300)}`);

      const paymentLines = [
        `**Jumlah:** ${formatMoney(order.total)}`,
        `**Status:** ${paymentStatusLabel(order.status, true)}`
      ];

      const receipt = parseReceiptDataUrl(proofData?.image);
      const filename = receipt ? `resit-${orderId}.${receipt.ext}` : '';

      const validUserId = /^\d{15,22}$/.test(adminUserId) ? adminUserId : '';
      const embed = {
        author: { name: 'H4SX STORE • Bukti Bayaran Diterima' },
        title: `🧾 ${orderId}`,
        url: orderUrl,
        color: 0x2fa8e0,
        description: `Pelanggan telah menghantar resit pembayaran untuk semakan admin.\nMasa pesanan: **${formattedTime}** (MYT).`,
        fields: [
          { name: '📦 Item Pesanan', value: itemLines, inline: false },
          { name: '👤 Maklumat Pelanggan', value: customerLines.join('\n').slice(0, 1000), inline: true },
          { name: '💳 Pembayaran & Status', value: paymentLines.join('\n').slice(0, 1000), inline: true },
          { name: '🕒 Masa Pesanan', value: formattedTime, inline: true },
          { name: '🔎 Tindakan Admin', value: `[Lihat Pesanan di H4SX STORE](${orderUrl})`, inline: false }
        ],
        ...(receipt ? { image: { url: `attachment://${filename}` } } : {}),
        timestamp: new Date(typeof orderDate === 'number' ? orderDate : Date.now()).toISOString(),
        footer: { text: `H4SX STORE • Order ID: ${orderId}` }
      };

      const payload = {
        content: validUserId ? `<@${validUserId}> Bukti bayaran baharu masuk — sila semak resit!` : 'Bukti bayaran baharu masuk — sila semak resit!',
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

      return res.status(200).json({ success: true, hasReceipt: Boolean(receipt) });
    } catch (error) {
      console.error('Notify order error:', error.code || error.message);
      return res.status(500).json({ error: 'Ralat pelayan semasa menghantar notifikasi.' });
    }
  };
}

export default createNotifyOrderHandler();
