const CHANGELOG_DATA = {
  title: 'UI Baru Buy Now, Rating & Notifikasi Pesanan',
  subtitle: 'Paparan ulasan kini lengkap dengan Title & Role, menu Beri Rating lebih kemas dengan bintang interaktif, Buy Now moden, status kedai 3 warna, slider gambar produk dan notifikasi pesanan.',
  date: '21 Disember 2026',
  releasedAt: '2026-12-21T20:10:00+08:00',
  time: 'Update besar v6.8',
  version: 'v6.8',
  sections: [
    {
      type: 'added',
      title: 'Ulasan & Menu Beri Rating',
      items: [
        { icon: 'fa-id-badge', text: '<strong>Title & Role sebenar di halaman Ulasan</strong><br>Senarai ulasan kini memaparkan Title, Role dan badge <em>Beli dari Website</em> selaras dengan profil sebenar pengguna.' },
        { icon: 'fa-star', text: '<strong>Bintang rating interaktif & susunan lebih kemas</strong><br>Pemilihan skor kini menggunakan butang bintang moden dengan animasi ringan serta susunan 2 lajur yang tidak terpotong di PC dan telefon.' }
      ]
    },
    {
      type: 'added',
      title: 'Menu Buy Now & Slider Produk',
      items: [
        { icon: 'fa-bag-shopping', text: '<strong>Rekaan baru Buy Now</strong><br>Ringkasan produk, harga seunit, butang kuantiti (- / +) dan jumlah pesanan disusun jelas dan responsif untuk telefon serta PC.' },
        { icon: 'fa-images', text: '<strong>Slider gambar produk</strong><br>Produk dengan lebih daripada satu gambar kini boleh dilihat satu demi satu menggunakan butang kiri/kanan atau swipe.' }
      ]
    },
    {
      type: 'added',
      title: 'Status Kedai & Notifikasi Pesanan',
      items: [
        { icon: 'fa-circle-dot', text: '<strong>Kod warna Status Kedai 3 peringkat</strong><br>Status operasi kini memaparkan warna Hijau (<em>Open</em>), Oren (<em>Slow Response</em>) dan Merah (<em>Closed</em>) berserta jadual waktu penuh apabila ditekan.' },
        { icon: 'fa-bell', text: '<strong>Notifikasi automatik status pesanan</strong><br>Pelanggan boleh mengaktifkan notifikasi untuk menerima makluman apabila pesanan diterima, bayaran disahkan, dan pesanan selesai.' }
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
