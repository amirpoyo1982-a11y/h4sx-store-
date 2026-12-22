const CHANGELOG_DATA = {
  title: 'Wajah Baharu Sky Blue, Ulasan & Notis Update',
  subtitle: 'Paparan kedai yang lebih cerah dan sedap mata memandang dengan tema Putih, Sky Blue & Hijau Lembut, notis kemas kini baharu, serta pembaikan ulasan pelanggan.',
  date: '22 Disember 2026',
  releasedAt: '2026-12-22T20:35:00+08:00',
  time: 'Update besar v7.0',
  version: 'v7.0',
  sections: [
    {
      type: 'added',
      title: 'Rekaan Putih, Sky Blue & Hijau Lembut',
      items: [
        { icon: 'fa-sun', text: '<strong>Wajah utama Putih & Sky Blue</strong><br>Bahagian utama (Hero) diperbaharui dengan latar cerah, tulisan lebih jelas, dan butang yang lebih kemas di telefon serta PC.' },
        { icon: 'fa-leaf', text: '<strong>Sentuhan Hijau Lembut pada Panduan & CTA</strong><br>Bahagian <em>Cara Membeli</em> dan jalur ajakan di bawah kini menggunakan hijau lembut yang lebih tenang dan selesa dilihat.' },
        { icon: 'fa-heart', text: '<strong>Bar Status Kedai dengan halo beranimasi</strong><br>Ikon status kini dikelilingi cahaya animasi mengikut keadaan kedai semasa (Hijau: Open, Jingga: Slow Response, Merah: Closed).' }
      ]
    },
    {
      type: 'added',
      title: 'Notis Update & Panduan Pelawat',
      items: [
        { icon: 'fa-arrows-rotate', text: '<strong>Menu "Update Baharu Dikesan" lebih kemas</strong><br>Kad notis kemas kini laman kini berwajah putih &amp; sky blue dengan ikon refresh beranimasi dan pilihan butang yang lebih jelas.' },
        { icon: 'fa-compass', text: '<strong>Panduan pelawat baharu & Tutorial Phone / PC</strong><br>Pengunjung kali pertama boleh terus ke panduan cara membeli atau menonton video tutorial mengikut peranti.' }
      ]
    },
    {
      type: 'fixed',
      title: 'Ulasan & Pembaikan Pepijat',
      items: [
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
