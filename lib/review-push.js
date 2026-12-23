import webpush from 'web-push';

export async function sendReviewStatusPush(reviewStore, reviewId, resultStatus, reason = '') {
  try {
    if (!['published', 'rejected'].includes(resultStatus)) return;
    const pub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const priv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    const subject = String(process.env.VAPID_SUBJECT || 'mailto:admin@h4sxmy.xyz').trim();
    if (!pub || !priv) return;

    const subRef = reviewStore.doc('review_push_subs/' + reviewId);
    const sub = (await subRef.get()).data()?.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return;
    webpush.setVapidDetails(subject, pub, priv);

    const cleanReason = String(reason || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 180);
    const payload = resultStatus === 'published'
      ? {
          title: '✅ Ulasan Anda Diluluskan!',
          body: 'Terima kasih! Ulasan anda di H4SX STORE telah diluluskan dan kini dipaparkan.',
          tag: 'h4sx-review-status-' + reviewId,
          url: '/review'
        }
      : {
          title: '❌ Ulasan Anda Ditolak',
          body: cleanReason ? `Sebab: ${cleanReason}` : 'Sila semak semula ulasan anda atau hubungi admin H4SX STORE.',
          tag: 'h4sx-review-status-' + reviewId,
          url: '/review'
        };
    await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 86400 });
  } catch (err) {
    if (err?.statusCode === 404 || err?.statusCode === 410) {
      try { await reviewStore.doc('review_push_subs/' + reviewId).delete(); } catch {}
    } else {
      console.warn('Review status push gagal:', err?.statusCode || err?.message);
    }
  }
}
