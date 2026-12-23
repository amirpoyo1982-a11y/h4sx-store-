const CHANGELOG_DATA = {
  title: 'Katalog 2 Langkah 4 Segi, Sky Blue & Notifikasi Ulasan',
  subtitle: 'Kemas kini v7.2 — pilihan platform & game kini lebih kemas dengan aliran 2 langkah dan kad 4 segi (1:1) di PC serta telefon, ditambah dengan semua penambahbaikan v7.0 & v7.1.',
  date: '23 Disember 2026',
  releasedAt: '2026-12-23T16:54:00+08:00',
  time: 'Update besar v7.2',
  version: 'v7.2',
  sections: [
    {
      type: 'added',
      title: 'Ciri Baharu & Pengalaman Lebih Baik',
      items: [
        { icon: 'fa-layer-group', text: '<strong>Katalog 2 langkah lebih kemas</strong><br>Mula-mula pilih platform dulu (<em>Roblox, Redfinger, Car Parking Multiplayer</em>), tekan barulah keluar senarai game di dalamnya siap butang <em>&larr; Semua Platform</em>.' },
        { icon: 'fa-table-cells-large', text: '<strong>Kad platform &amp; game 4 segi (1:1)</strong><br>Rekaan kad kini berbentuk empat segi sama di PC &amp; grid 2 kolum padat di telefon supaya skrin tak cepat penuh dan lebih kemas.' },
        { icon: 'fa-sparkles', text: '<strong>Rekaan Changelog baharu &amp; tapis kategori</strong><br>Paparan update kini lebih moden dengan warna Putih, Sky Blue &amp; Hijau Lembut, siap butang tapis <em>Semua</em>, <em>Baru</em>, dan <em>Fix</em>.' },
        { icon: 'fa-bell', text: '<strong>Notifikasi status ulasan terus ke telefon</strong><br>Pelanggan boleh aktifkan notifikasi selepas hantar ulasan untuk tahu sebaik sahaja ulasan diluluskan atau ditolak (beserta nota sebab).' },
        { icon: 'fa-clock-rotate-left', text: '<strong>Ulasan terbaru sentiasa di atas</strong><br>Senarai ulasan kini disusun dari yang paling terkini supaya pelanggan mudah melihat maklum balas terbaharu.' },
        { icon: 'fa-sun', text: '<strong>Wajah utama Putih &amp; Sky Blue</strong><br>Bahagian utama (Hero) diperbaharui dengan latar cerah, tulisan lebih jelas, dan butang yang lebih kemas di telefon serta PC.' },
        { icon: 'fa-leaf', text: '<strong>Sentuhan Hijau Lembut pada Panduan &amp; CTA</strong><br>Bahagian <em>Cara Membeli</em> dan jalur ajakan di bawah kini menggunakan hijau lembut yang lebih tenang dan selesa dilihat.' },
        { icon: 'fa-heart', text: '<strong>Bar Status Kedai dengan halo beranimasi</strong><br>Ikon status kini lebih kemas (squircle) dan dikelilingi cahaya animasi mengikut keadaan kedai (Hijau: Open, Jingga: Slow Response, Merah: Closed).' },
        { icon: 'fa-arrows-rotate', text: '<strong>Menu "Update Baharu Dikesan" lebih kemas</strong><br>Kad notis kemas kini laman kini berwajah putih &amp; sky blue dengan ikon refresh beranimasi dan pilihan butang yang lebih jelas.' },
        { icon: 'fa-compass', text: '<strong>Panduan pelawat baharu &amp; Tutorial Phone / PC</strong><br>Pengunjung kali pertama boleh terus ke panduan cara membeli atau menonton video tutorial mengikut peranti.' }
      ]
    },
    {
      type: 'fixed',
      title: 'Prestasi, Ulasan & Pembaikan Pepijat',
      items: [
        { icon: 'fa-wand-magic-sparkles', text: '<strong>Fix jalur gelap &amp; kad game pudar</strong><br>Jalur petak gelap di belakang teks platform dibuang, semua kad game kini terang dan tajam, siap butang <em>Cari item</em> yang jelas di penjuru kanan.' },
        { icon: 'fa-bolt', text: '<strong>Intro Partikel jauh lebih lancar</strong><br>Animasi masuk laman dioptimumkan supaya lebih ringan, cepat dimuatkan, dan tidak tersangkut-sangkut pada telefon.' },
        { icon: 'fa-mobile-screen', text: '<strong>Skrin telefon lebih luas &amp; selesa</strong><br>Bar menu atas tidak lagi melekat semasa menatal di telefon supaya ruang paparan produk lebih lapang.' },
        { icon: 'fa-check-double', text: '<strong>Sistem ulasan &amp; kod pengesahan lebih stabil</strong><br>Penghantaran ulasan menggunakan kod serta pautan auto-isi kini berjalan lebih pantas dan kemas.' },
        { icon: 'fa-comment-dots', text: '<strong>Fix butang "Baca lagi" / "Sembunyi" ulasan</strong><br>Butang kembang/kecilkan ulasan kini hanya muncul pada ulasan yang betul-betul panjang dan dipotong.' },
        { icon: 'fa-user-shield', text: '<strong>Label ulasan privasi lebih kemas</strong><br>Ulasan tanpa nama kini dipaparkan sebagai <em>Pelanggan #N</em> supaya lebih jelas dan profesional.' },
        { icon: 'fa-language', text: '<strong>Bahasa Melayu Malaysia lebih konsisten</strong><br>Istilah kedai diselaraskan termasuk <em>Sejarah Transaksi</em>, <em>akaun</em>, dan <em>peranti</em>.' }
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
  if (type === 'added') return { icon: 'fa-sparkles', faIcon: 'fa-wand-magic-sparkles', label: 'Baru', className: 'added' };
  if (type === 'fixed') return { icon: 'fa-wrench', faIcon: 'fa-wrench', label: 'Fix', className: 'fixed' };
  if (type === 'removed') return { icon: 'fa-trash', faIcon: 'fa-trash', label: 'Buang', className: 'removed' };
  return { icon: 'fa-circle-info', faIcon: 'fa-circle-info', label: 'Info', className: 'info' };
}

function splitChangelogItemText(raw) {
  const text = String(raw || '').trim();
  const match = text.match(/^<strong>([\s\S]*?)<\/strong>\s*(?:<br\s*\/?>\s*)?([\s\S]*)$/i);
  if (match) {
    return {
      heading: match[1].trim(),
      body: match[2].trim()
    };
  }
  return { heading: '', body: text };
}

function filterChangelogSections(type) {
  const body = document.getElementById('changelog-body');
  if (!body) return;
  const target = String(type || 'all');
  body.querySelectorAll('.cl-filter-pill').forEach(btn => {
    const isActive = btn.getAttribute('data-cl-filter') === target;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
  body.querySelectorAll('.cl-release-group').forEach(group => {
    const groupType = group.getAttribute('data-cl-type');
    const show = target === 'all' || groupType === target;
    group.hidden = !show;
  });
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
  const counts = { added: 0, fixed: 0, removed: 0, info: 0 };
  for (const section of sections) {
    const key = Object.prototype.hasOwnProperty.call(counts, section.type) ? section.type : 'info';
    counts[key] += (section.items || []).length;
  }

  let html = '<div class="cl-release-intro">';
  html += '<div class="cl-release-icon" aria-hidden="true"><i class="fa-solid fa-wand-magic-sparkles"></i><span class="cl-release-icon-ring"></span></div>';
  html += '<div class="cl-release-intro-copy">';
  html += '<span class="cl-release-eyebrow"><i class="fa-solid fa-circle-check"></i> RINGKASAN UPDATE</span>';
  html += '<p>' + (data.subtitle || 'Pengalaman H4SX STORE yang lebih baik.') + '</p>';
  html += '</div>';
  html += '<div class="cl-release-count" aria-label="' + totalItems + ' perubahan">';
  html += '<strong>' + totalItems + '</strong>';
  html += '<small>perubahan</small>';
  html += '</div>';
  html += '</div>';

  // Filter tabs + ringkasan kiraan mengikut kategori
  const availableTypes = ['added', 'fixed', 'removed', 'info'].filter(t => counts[t] > 0);
  if (availableTypes.length > 1) {
    html += '<div class="cl-filter-bar" role="tablist" aria-label="Tapis jenis perubahan">';
    html += '<button type="button" class="cl-filter-pill is-active" data-cl-filter="all" aria-pressed="true">Semua <span>' + totalItems + '</span></button>';
    for (const type of availableTypes) {
      const meta = changelogSectionMeta(type);
      html += '<button type="button" class="cl-filter-pill ' + meta.className + '" data-cl-filter="' + type + '" aria-pressed="false">';
      html += '<i class="fa-solid ' + meta.faIcon + '"></i>' + meta.label + ' <span>' + counts[type] + '</span>';
      html += '</button>';
    }
    html += '</div>';
  }

  html += '<div class="cl-release-grid">';
  let cardIndex = 0;
  for (const section of sections) {
    const meta = changelogSectionMeta(section.type);
    const items = section.items || [];
    const safeType = Object.prototype.hasOwnProperty.call(counts, section.type) ? section.type : 'info';
    html += '<section class="cl-release-group ' + meta.className + '" data-cl-type="' + safeType + '">';
    html += '<div class="cl-release-group-head">';
    html += '<h3 class="cl-release-group-title">';
    html += '<span class="cl-group-badge ' + meta.className + '"><i class="fa-solid ' + meta.faIcon + '"></i> ' + meta.label + '</span>';
    html += '<span class="cl-group-name">' + (section.title || meta.label) + '</span>';
    html += '</h3>';
    html += '<span class="cl-group-count">' + items.length + ' item</span>';
    html += '</div>';
    html += '<div class="cl-release-group-items">';
    for (const item of items) {
      const parts = splitChangelogItemText(item.text);
      const delay = Math.min(cardIndex * 35, 280);
      cardIndex += 1;
      html += '<article class="cl-release-card ' + meta.className + '" style="--cl-delay:' + delay + 'ms">';
      html += '<span class="cl-release-card-icon" aria-hidden="true"><i class="' + changelogIconClass(item.icon, meta.faIcon) + '"></i></span>';
      html += '<div class="cl-release-card-copy">';
      if (parts.heading) {
        html += '<strong class="cl-card-title">' + parts.heading + '</strong>';
      }
      if (parts.body) {
        html += '<p class="cl-card-desc">' + parts.body + '</p>';
      }
      html += '</div>';
      html += '</article>';
    }
    html += '</div></section>';
  }
  html += '</div>';

  changelogBody.innerHTML = html;

  changelogBody.querySelectorAll('.cl-filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      filterChangelogSections(btn.getAttribute('data-cl-filter'));
    });
  });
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
