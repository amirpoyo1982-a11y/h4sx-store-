const CHANGELOG_DATA = {
  title: 'Order Sendiri + Slider + Notis Resit Discord + T&C Review',
  subtitle: 'Pembelian kini fokus kepada Order Sendiri, notis Discord dihantar bersama gambar resit selepas bayar, menu rating lebih padat di PC dengan badge Beli dari Website dan Terma & Syarat terbina dalam.',
  date: '21 Disember 2026',
  releasedAt: '2026-12-21T16:45:00+08:00',
  time: 'Update besar v6.7',
  version: 'v6.7',
  sections: [
    {
      type: 'added',
      title: 'Rating, T&C dan link ulasan',
      items: [
        { icon: 'fa-link', text: '<strong>Link review auto-isi kod</strong><br>Admin kini boleh salin link khas dari senarai kod supaya pembeli luar tidak perlu menaip kod secara manual.' },
        { icon: 'fa-globe', text: '<strong>Badge Beli dari Website & susunan PC 2 lajur</strong><br>Modal rating kini lebih kemas pada desktop tanpa perlu scroll, serta memaparkan badge khas <em>Beli dari Website</em> pada borang dan kad ulasan.' },
        { icon: 'fa-file-shield', text: '<strong>Terma & Syarat Review terbina dalam</strong><br>11 perkara Terma & Syarat H4SX STORE dipaparkan dalam panel boleh buka bersama kotak wajib <em>Saya sudah membacanya</em> sebelum ulasan boleh dihantar.' }
      ]
    },
    {
      type: 'added',
      title: 'Notifikasi Discord dengan resit',
      items: [
        { icon: 'fa-receipt', text: '<strong>Resit dihantar selepas tekan Saya Dah Bayar</strong><br>Notis Discord kini hanya masuk selepas pelanggan menghantar bukti bayaran berserta gambar resit terus di dalam embed.' },
        { icon: 'fa-brands fa-whatsapp', text: '<strong>Embed premium & pautan pantas</strong><br>Lengkap dengan masa pesanan waktu Malaysia (MYT), nombor telefon boleh tekan terus ke WhatsApp, dan pautan <em>Lihat Pesanan di H4SX STORE</em>.' }
      ]
    },
    {
      type: 'added',
      title: 'Slider gambar & jadual operasi',
      items: [
        { icon: 'fa-images', text: '<strong>Image Slider produk dengan suis ON/OFF</strong><br>Gambar produk dalam modal kini boleh digerakkan kiri/kanan atau swipe, dan boleh diaktifkan atau dinyahaktifkan melalui Admin Profile.' },
        { icon: 'fa-clock', text: '<strong>Jadual operasi penuh boleh ditekan</strong><br>Bar Status Kedai kini boleh ditekan untuk melihat waktu dibuka, waktu ditutup, hari beroperasi dan hari tidak beroperasi (MYT).' }
      ]
    },
    {
      type: 'fixed',
      title: 'Bahagian Buy & susunan antaramuka',
      items: [
        { icon: 'fa-file-invoice', text: '<strong>Fokus kepada Order Sendiri</strong><br>Pilihan <em>Kongsi WhatsApp</em> dan <em>WhatsApp Buy</em> dibuang supaya aliran pembelian lebih ringkas dan jelas.' },
        { icon: 'fa-download', text: '<strong>Posisi Install H4SX App lebih kemas</strong><br>Butang terapung dipindahkan ke dalam footer dan menu telefon supaya tidak menghalang paparan produk.' }
      ]
    }
  ]
};

function changelogIconClass(icon, fallback) {
  const value = String(icon || fallback || 'fa-circle-info').trim();
  if (/^fa-(solid|regular|brands)\s/.test(value)) return value;
  return 'fa-solid ' + value;
}

function changelogSectionMeta(type) {
  if (type === 'added') return { icon: 'fa-plus-circle', label: 'Baru', className: 'added' };
  if (type === 'fixed') return { icon: 'fa-wrench', label: 'Fix', className: 'fixed' };
  if (type === 'removed') return { icon: 'fa-trash', label: 'Buang', className: 'removed' };
  return { icon: 'fa-circle-info', label: 'Info', className: 'info' };
}

function renderChangelog(data) {
  const changelogBody = document.getElementById('changelog-body');
  if (!changelogBody) return;

  const titleEl = document.getElementById('changelog-title');
  const dateEl = document.getElementById('changelog-date-text');
  const timeEl = document.getElementById('changelog-time-text');
  const versionEl = document.getElementById('changelog-version');

  if (titleEl) titleEl.textContent = data.title || 'Apa Yang Baru - H4SX STORE';
  if (dateEl) dateEl.textContent = data.date || '';
  if (timeEl) timeEl.textContent = data.time || 'Terkini';
  if (versionEl) versionEl.textContent = data.version || '';

  const sections = Array.isArray(data.sections) ? data.sections : [];
  const totalItems = sections.reduce((sum, section) => sum + ((section.items || []).length), 0);
  let html = '<div class="cl-release-intro">';
  html += '<div class="cl-release-icon"><i class="fa-solid fa-wand-magic-sparkles"></i></div>';
  html += '<div><span>UPDATE KEDAI</span><p>' + (data.subtitle || 'Pengalaman H4SX STORE yang lebih baik.') + '</p></div>';
  html += '<strong>' + totalItems + '<small>perubahan</small></strong>';
  html += '</div><div class="cl-release-grid">';
  for (const section of sections) {
    const meta = changelogSectionMeta(section.type);
    html += '<section class="cl-release-group ' + meta.className + '">';
    html += '<h3 class="cl-release-group-title"><i class="fa-solid ' + meta.icon + '"></i>' + (section.title || meta.label) + '</h3>';
    html += '<div class="cl-release-group-items">';
    for (const item of (section.items || [])) {
      html += '<article class="cl-release-card ' + meta.className + '">';
      html += '<span class="cl-release-card-icon"><i class="' + changelogIconClass(item.icon, meta.icon) + '"></i></span>';
      html += '<p>' + (item.text || '') + '</p>';
      html += '</article>';
    }
    html += '</div></section>';
  }
  html += '</div>';

  changelogBody.innerHTML = html;
}

renderChangelog(CHANGELOG_DATA);

// Last-Modified comes from the deployed index.htm, so the publish date updates with each Vercel deployment.
async function loadLastPublishedAt() {
  if (location.protocol === 'file:') return;
  try {
    const url = new URL('./index.htm', location.href);
    const response = await fetch(url, { method:'HEAD', cache:'no-store' });
    if (!response.ok) return;
    const value = response.headers.get('Last-Modified');
    const published = value ? new Date(value) : null;
    if (!published || Number.isNaN(published.getTime()) || published.getTime() > Date.now() + 300000) return;
    window.H4SX_LAST_PUBLISH_AT = published.toISOString();
    const dateEl = document.getElementById('changelog-date-text');
    const timeEl = document.getElementById('changelog-time-text');
    if (dateEl) dateEl.textContent = published.toLocaleDateString('ms-MY', { day:'numeric', month:'long', year:'numeric', timeZone:'Asia/Kuala_Lumpur' });
    if (timeEl) timeEl.textContent = 'Last publish · ' + published.toLocaleTimeString('ms-MY', { hour:'numeric', minute:'2-digit', timeZone:'Asia/Kuala_Lumpur' });
  } catch (error) { console.warn('Tarikh publish tidak dapat disemak:', error); }
}
loadLastPublishedAt();
