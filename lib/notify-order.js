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

export function createNotifyOrderHandler(getServices = firebaseServices, fetchImpl = fetch) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak dibenarkan.' });
    if (!ORIGINS.has(String(req.headers?.origin || ''))) return res.status(403).json({ error: 'Origin tidak dibenarkan.' });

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
      const [orderSnap, privateSnap] = await Promise.all([
        database.ref('store/customer_orders/' + orderId).once('value'),
        database.ref('customer_order_private/' + orderId).once('value')
      ]);

      const order = orderSnap.val();
      const priv = privateSnap.val();
      if (!order || !priv) return res.status(404).json({ error: 'Pesanan tidak dijumpai.' });

      const storedToken = String(priv.deliveryToken || '').trim().toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(storedToken) || !timingSafeEqual(Buffer.from(storedToken, 'utf8'), Buffer.from(accessToken, 'utf8'))) {
        return res.status(403).json({ error: 'Akses pesanan tidak sah.' });
      }

      const dedupeRef = database.ref('discord_order_notified/' + orderId);
      const claim = await dedupeRef.transaction(current => (current ? undefined : Date.now()));
      if (!claim.committed) return res.status(200).json({ success: true, duplicate: true });

      const items = Array.isArray(order.items) ? order.items : Object.values(order.items || {});
      const itemLines = items.map(item => `• ${safeText(item.name, 120)} ×${Number(item.qty || 1)} (${formatMoney(item.lineTotal)})`).join('\n').slice(0, 1000) || '-';

      const fields = [
        { name: 'Order ID', value: `\`${orderId}\``, inline: true },
        { name: 'Jumlah', value: formatMoney(order.total), inline: true },
        { name: 'Status', value: safeText(order.status || 'Menunggu Pembayaran', 60), inline: true },
        { name: 'Item', value: itemLines, inline: false },
        { name: 'Nama Pelanggan', value: safeText(priv.customerName || '-', 60), inline: true },
        { name: 'WhatsApp', value: safeText(priv.phone || order.phoneMasked || '-', 20), inline: true }
      ];
      if (priv.username) fields.push({ name: 'Username', value: safeText(priv.username, 60), inline: true });
      if (priv.note) fields.push({ name: 'Nota Pelanggan', value: safeText(priv.note, 300), inline: false });

      const validUserId = /^\d{15,22}$/.test(adminUserId) ? adminUserId : '';
      const payload = {
        content: validUserId ? `<@${validUserId}> Order baru masuk di H4SX STORE!` : 'Order baru masuk di H4SX STORE!',
        allowed_mentions: validUserId ? { users: [validUserId] } : { parse: [] },
        embeds: [{
          title: `🛒 Pesanan Baru — ${orderId}`,
          color: 0x2fa8e0,
          fields,
          timestamp: new Date().toISOString(),
          footer: { text: 'H4SX STORE • Notifikasi Automatik' }
        }]
      };

      const discordRes = await fetchImpl(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!discordRes.ok) {
        await dedupeRef.remove().catch(() => {});
        console.error('Discord webhook failed:', discordRes.status);
        return res.status(502).json({ error: 'Gagal menghantar notifikasi Discord.' });
      }

      return res.status(200).json({ success: true });
    } catch (error) {
      console.error('Notify order error:', error.code || error.message);
      return res.status(500).json({ error: 'Ralat pelayan semasa menghantar notifikasi.' });
    }
  };
}

export default createNotifyOrderHandler();
