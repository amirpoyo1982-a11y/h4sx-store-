const CHANGELOG_DATA = {
  title: 'Theme Pro Baru, Tutorial & Notifikasi Lengkap',
  subtitle: 'Wajah baharu Midnight Navy yang lebih kemas, frame panduan untuk pelawat baharu, tab Tutorial Phone & PC, ulasan pilihan di halaman utama, serta notifikasi pesanan yang lebih lengkap.',
  date: '22 Disember 2026',
  releasedAt: '2026-12-22T18:00:00+08:00',
  time: 'Update besar v6.9',
  version: 'v6.9',
  sections: [
    {
      type: 'added',
      title: 'Rekaan & Navigasi Baharu',
      items: [
        { icon: 'fa-wand-magic-sparkles', text: '<strong>Theme Pro Midnight Navy & Electric Cyan</strong><br>Tampilan keseluruhan kedai diperbaharui dengan warna lebih segar, kad bersih, dan susunan produk 2 lajur yang lebih kemas di telefon.' },
        { icon: 'fa-ellipsis-vertical', text: '<strong>Menu atas lebih ringkas (⋮)</strong><br>Butang utiliti tambahan kini dikumpulkan kemas dalam satu menu dropdown supaya navigasi utama kekal lapang dan mudah digunakan.' },
        { icon: 'fa-heart', text: '<strong>Bar Status Kedai kemas di atas</strong><br>Penunjuk waktu operasi kini kekal setempat di bahagian atas laman dengan animasi halus dan ikon baharu.' }
      ]
    },
    {
      type: 'added',
      title: 'Panduan & Tutorial Pembelian',
      items: [
        { icon: 'fa-compass', text: '<strong>Frame sambutan pelawat baharu</strong><br>Pengunjung kali pertama kini menerima pilihan pantas untuk terus ke panduan cara pembelian atau menonton video tutorial (dipaparkan sekali sahaja).' },
        { icon: 'fa-circle-play', text: '<strong>Tutorial Video Phone & PC</strong><br>Tab Tutorial baharu kini menyediakan panduan mengikut peranti — <em>Phone / Mobile</em> serta <em>PC & Laptop</em> terus dalam satu modal.' }
      ]
    },
    {
      type: 'added',
      title: 'Ulasan & Notifikasi Pesanan',
      items: [
        { icon: 'fa-star', text: '<strong>Ulasan Pilihan Pembeli di halaman utama</strong><br>Seksyen baharu memaparkan purata rating keseluruhan dan 3 ulasan pilihan daripada pembeli disahkan.' },
        { icon: 'fa-bell', text: '<strong>Notifikasi status lebih lengkap</strong><br>Pelanggan kini turut menerima notis apabila pesanan berstatus <em>Sedang Diproses</em>, <em>Selesai</em> (berserta peringatan rating kepuasan), serta apabila terdapat nota kemas kini pesanan.' }
      ]
    },
    {
      type: 'fixed',
      title: 'Penambahbaikan & Bahasa',
      items: [
        { icon: 'fa-language', text: '<strong>Penyeragaman Bahasa Melayu Malaysia</strong><br>Istilah kedai kini lebih konsisten di seluruh laman termasuk <em>Sejarah Transaksi</em>, <em>akaun</em>, dan <em>peranti</em>.' },
        { icon: 'fa-calendar-day', text: '<strong>Paparan tarikh ulasan lebih ringkas</strong><br>Format tarikh ulasan kini lebih kemas dan mudah dibaca di semua saiz skrin.' }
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
