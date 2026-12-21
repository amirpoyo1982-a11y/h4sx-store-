const CHANGELOG_DATA = {
  title: 'Auto-Rating Pesanan + Notis Discord + Teks Lebih Bersih',
  subtitle: 'Menu rating kini terbuka automatik apabila pesanan website selesai tanpa perlu kod unik, notifikasi order baharu terus masuk ke Discord, dan semua teks/simbol rosak telah dibaiki.',
  date: '21 Disember 2026',
  releasedAt: '2026-12-21T15:55:00+08:00',
  time: 'Update sistem & pelanggan',
  version: 'v6.6',
  sections: [
    {
      type: 'added',
      title: 'Rating automatik pesanan website',
      items: [
        { icon: 'fa-star', text: '<strong>Buka menu rating secara automatik</strong><br>Apabila admin menandakan pesanan website sebagai <em>Completed</em>, borang rating terus dipaparkan kepada pelanggan secara langsung.' },
        { icon: 'fa-circle-check', text: '<strong>Disahkan tanpa kod unik</strong><br>Pesanan website disahkan secara selamat di pelayan menggunakan Order ID dan token akses pelanggan — tiada lagi keperluan menaip kod unik secara manual.' },
        { icon: 'fa-hand-pointer', text: '<strong>Butang Beri Rating & Ulasan</strong><br>Jika pelanggan menutup popup untuk menyemak resit, mereka masih boleh membuka semula borang rating melalui butang dalam paparan status pesanan.' }
      ]
    },
    {
      type: 'added',
      title: 'Notifikasi order baharu ke Discord',
      items: [
        { icon: 'fa-brands fa-discord', text: '<strong>Notis automatik & tag admin</strong><br>Setiap pesanan baharu di website kini menghantar embed lengkap (Order ID, item, jumlah RM, nama, WhatsApp dan nota) terus ke Discord serta tag akaun admin.' },
        { icon: 'fa-shield-halved', text: '<strong>Selamat melalui API pelayan</strong><br>Webhook Discord disimpan sebagai pemboleh ubah persekitaran di Vercel dan disahkan dengan token pesanan bagi mengelakkan spam atau notis berganda.' }
      ]
    },
    {
      type: 'fixed',
      title: 'Pembetulan teks dan simbol rosak',
      items: [
        { icon: 'fa-font', text: '<strong>Simbol & teks mojibake diperbaiki</strong><br>Semua aksara rosak seperti bintang rating, tanda pangkah, sengkang (—), titik tengah (·) dan tanda petik di halaman utama serta komen CSS telah dikembalikan kepada simbol yang betul.' },
        { icon: 'fa-code', text: '<strong>Fungsi pembersih teks dikemas kini</strong><br>Corak regex dalam <code>fixMojibakeText</code> kini menggunakan escape Unicode (<code>\\uXXXX</code>) supaya tahan ralat pengekodan pada masa hadapan.' }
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
