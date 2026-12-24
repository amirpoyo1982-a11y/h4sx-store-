(function (root) {
  const OFFICIAL_ADMIN_UID = 'LWRN6IDv4OV1PZd7Vldgp6F9pdH3';
  const H4SX_LOGO_URL = 'https://res.cloudinary.com/grla0hla/image/upload/v1797855782/image-removebg_r14zsp.png';
  const RAINBOW = 'linear-gradient(90deg,#ff3158,#ff9f1c,#ffe600,#20d67b,#19bfff,#6558ff,#d946ef,#ff3158)';

  function warnaHexSah(value, fallback) {
    return /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
  }

  function isOfficialAdmin(data = {}) {
    return data.adminAuthorUid === OFFICIAL_ADMIN_UID && data.adminIdentityConfirmed === true;
  }

  function badgeStyle(data = {}) {
    const c1 = warnaHexSah(data.badgeColor, '#2fa8e0');
    const c2 = warnaHexSah(data.badgeColor2, '#7c3aed');
    const text = warnaHexSah(data.badgeTextColor, '#ffffff');
    const glow = warnaHexSah(data.badgeGlowColor, c1);
    const rainbow = data.badgeRainbow === true;
    const gradient = data.badgeGradient !== false;
    const size = Number(data.badgeSize);
    const zoom = Number.isFinite(size) && size > 0 ? Math.max(70, Math.min(200, size)) / 100 : 1;
    const bg = rainbow ? RAINBOW : (gradient ? `linear-gradient(120deg, ${c1}, ${c2}, ${c1})` : c1);
    const effectiveGlow = rainbow ? '#7c3aed' : glow;
    return `zoom:${zoom}; background:${bg}; background-size:${rainbow ? '400% 100%' : '230% 230%'}; color:${text}; --badge-glow:${effectiveGlow}; box-shadow:0 4px 16px -8px ${effectiveGlow}, inset 0 1px 0 rgba(255,255,255,.26); border:none;`;
  }

  function nameStyle(data = {}, isReviewAdmin = false) {
    if (data.nameColorEnabled !== true) return isReviewAdmin ? 'color: var(--accent);' : '';
    const c1 = warnaHexSah(data.nameColor, '#2fa8e0');
    const c2 = warnaHexSah(data.nameColor2, '#7c3aed');
    const glow = warnaHexSah(data.nameGlowColor, c1);
    const weight = ['700', '800', '900'].includes(String(data.nameWeight)) ? String(data.nameWeight) : '800';
    const gradient = data.nameGradient !== false;
    const rainbow = data.nameRainbow === true;
    const base = `font-weight:${weight}; text-shadow:0 2px 12px ${glow}55;`;
    if (rainbow) return `${base} color:#ff3158; background:${RAINBOW}; background-size:400% 100%; -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent;`;
    if (!gradient) return `${base} color:${c1};`;
    return `${base} color:${c1}; background:linear-gradient(120deg, ${c1}, ${c2}, ${c1}); background-size:230% 230%; -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent;`;
  }

  function nameClass(data = {}) {
    const rainbow = data.nameColorEnabled === true && data.nameRainbow === true;
    const animated = data.nameColorEnabled === true && (rainbow || (data.nameAnimated !== false && data.nameGradient !== false));
    return 'buyer-name custom-name' + (animated ? ' is-animated' : '') + (rainbow ? ' is-rainbow' : '');
  }

  function profileImageUrl(data = {}) {
    return isOfficialAdmin(data) ? H4SX_LOGO_URL : String(data.profileImg || '');
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);
  }

  function badgeClass(data = {}) {
    const animated = data.badgeAnimated !== false || data.badgeRainbow === true;
    return 'review-identity-role' + (animated ? ' is-animated' : '') + (data.badgeRainbow === true ? ' is-rainbow' : '');
  }

  function badgeMarkup(data = {}, emojiMarkup = '') {
    const text = String(data.badgeText || data.role || '').trim();
    return text
      ? `<span class="${badgeClass(data)}" style="${badgeStyle(data)}">${emojiMarkup}${escapeHtml(text)}</span>`
      : '';
  }

  function nameMarkup(data = {}, text = '', isReviewAdmin = false) {
    return `<strong class="${nameClass(data)}" style="${nameStyle(data, isReviewAdmin)}">${escapeHtml(text)}</strong>`;
  }

  function orderReviews(list = [], sort = 'newest') {
    const direction = sort === 'oldest' ? 1 : -1;
    const recordTime = value => {
      if (typeof value?.toMillis === 'function') return value.toMillis();
      if (typeof value?.toDate === 'function') return value.toDate().getTime();
      const time = new Date(value || '').getTime();
      return Number.isFinite(time) ? time : 0;
    };
    const reviewTime = item => recordTime(item.diciptaPada || item.timestamp || item.date);
    const publicReviews = list.filter(item =>
      !['hidden', 'rejected', 'pending', 'trash'].includes(String(item.moderationStatus || 'published').trim().toLowerCase())
    );
    return publicReviews.slice().sort((a, b) => {
      const priority = Number(b.pinned === true) - Number(a.pinned === true)
        || Number(b.featured === true) - Number(a.featured === true);
      if (priority) return priority;
      if (a.pinned === true) {
        const pinnedTime = recordTime(b.pinnedAt) - recordTime(a.pinnedAt);
        if (pinnedTime) return pinnedTime;
      } else if (a.featured === true) {
        const featuredTime = recordTime(b.featuredAt) - recordTime(a.featuredAt);
        if (featuredTime) return featuredTime;
      }
      const dateDifference = (reviewTime(a) - reviewTime(b)) * direction;
      if (dateDifference) return dateDifference;
      return String(a.id || '').localeCompare(String(b.id || '')) * direction;
    });
  }

  const ANIMAL_AVATARS = [
    { bg1: '#38bdf8', bg2: '#0284c7', body: '#f0f9ff', inner: '#7dd3fc', ear: 'cat', mark: 'whisker' },
    { bg1: '#7dd3fc', bg2: '#0ea5e9', body: '#ffffff', inner: '#bae6fd', ear: 'bunny', mark: 'blush' },
    { bg1: '#0ea5e9', bg2: '#0369a1', body: '#e0f2fe', inner: '#38bdf8', ear: 'round', mark: 'snout' },
    { bg1: '#67e8f9', bg2: '#0284c7', body: '#f8fafc', inner: '#0c4a6e', ear: 'panda', mark: 'panda' },
    { bg1: '#bae6fd', bg2: '#0284c7', body: '#0ea5e9', inner: '#f0f9ff', ear: 'cat', mark: 'fox' },
    { bg1: '#a5f3fc', bg2: '#0ea5e9', body: '#38bdf8', inner: '#bae6fd', ear: 'frog', mark: 'blush' },
    { bg1: '#0284c7', bg2: '#0c4a6e', body: '#1e3a5f', inner: '#f0f9ff', ear: 'penguin', mark: 'penguin' },
    { bg1: '#e0f2fe', bg2: '#38bdf8', body: '#0284c7', inner: '#f0f9ff', ear: 'cat', mark: 'snout' }
  ];

  function hashSeed(value) {
    const str = String(value || 'h4sx').trim().toLowerCase() || 'h4sx';
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h >>> 0);
  }

  function animalAvatarDataUrl(seed = 'h4sx') {
    const idx = hashSeed(seed) % ANIMAL_AVATARS.length;
    const a = ANIMAL_AVATARS[idx];
    let ears = '';
    let face = '';
    if (a.ear === 'cat') {
      ears = `<polygon points="22,42 28,16 44,32" fill="${a.body}"/><polygon points="26,38 30,22 40,32" fill="${a.inner}" opacity=".85"/><polygon points="78,42 72,16 56,32" fill="${a.body}"/><polygon points="74,38 70,22 60,32" fill="${a.inner}" opacity=".85"/>`;
    } else if (a.ear === 'bunny') {
      ears = `<ellipse cx="36" cy="24" rx="8" ry="19" transform="rotate(-10 36 24)" fill="${a.body}"/><ellipse cx="36" cy="25" rx="4" ry="12" transform="rotate(-10 36 25)" fill="${a.inner}" opacity=".9"/><ellipse cx="64" cy="24" rx="8" ry="19" transform="rotate(10 64 24)" fill="${a.body}"/><ellipse cx="64" cy="25" rx="4" ry="12" transform="rotate(10 64 25)" fill="${a.inner}" opacity=".9"/>`;
    } else if (a.ear === 'round') {
      ears = `<circle cx="28" cy="30" r="11" fill="${a.body}"/><circle cx="28" cy="30" r="6" fill="${a.inner}" opacity=".75"/><circle cx="72" cy="30" r="11" fill="${a.body}"/><circle cx="72" cy="30" r="6" fill="${a.inner}" opacity=".75"/>`;
    } else if (a.ear === 'panda') {
      ears = `<circle cx="28" cy="30" r="11" fill="#0c4a6e"/><circle cx="72" cy="30" r="11" fill="#0c4a6e"/>`;
    } else if (a.ear === 'frog') {
      ears = `<circle cx="33" cy="33" r="11" fill="${a.body}"/><circle cx="67" cy="33" r="11" fill="${a.body}"/>`;
    }
    const headY = a.ear === 'bunny' ? 61 : 55;
    const headRx = a.ear === 'frog' ? 28 : 26;
    const headRy = a.ear === 'frog' ? 22 : 24;
    if (a.mark === 'panda') {
      face = `<ellipse cx="39" cy="54" rx="7" ry="6" transform="rotate(-12 39 54)" fill="#0c4a6e"/><ellipse cx="61" cy="54" rx="7" ry="6" transform="rotate(12 61 54)" fill="#0c4a6e"/><circle cx="39" cy="53" r="2.8" fill="#fff"/><circle cx="61" cy="53" r="2.8" fill="#fff"/><ellipse cx="50" cy="61" rx="3.2" ry="2.2" fill="#0c4a6e"/><path d="M44 65 Q50 70 56 65" fill="none" stroke="#0c4a6e" stroke-width="2.2" stroke-linecap="round"/>`;
    } else if (a.mark === 'penguin') {
      face = `<ellipse cx="50" cy="60" rx="20" ry="18" fill="#f0f9ff"/><circle cx="40" cy="52" r="3.4" fill="#0f172a"/><circle cx="60" cy="52" r="3.4" fill="#0f172a"/><circle cx="39" cy="51" r="1.2" fill="#fff"/><circle cx="59" cy="51" r="1.2" fill="#fff"/><polygon points="44,57 56,57 50,64" fill="#38bdf8"/>`;
    } else if (a.mark === 'fox') {
      face = `<path d="M24 58 Q38 56 50 74 Q62 56 76 58 Q74 79 50 79 Q26 79 24 58 Z" fill="#f0f9ff"/><circle cx="39" cy="53" r="3.2" fill="#0c4a6e"/><circle cx="61" cy="53" r="3.2" fill="#0c4a6e"/><circle cx="38" cy="52" r="1.1" fill="#fff"/><circle cx="60" cy="52" r="1.1" fill="#fff"/><ellipse cx="50" cy="62" rx="3" ry="2.2" fill="#0c4a6e"/><path d="M45 66 Q50 70 55 66" fill="none" stroke="#0c4a6e" stroke-width="2" stroke-linecap="round"/>`;
    } else if (a.mark === 'snout') {
      face = `<ellipse cx="50" cy="63" rx="11" ry="8" fill="#f0f9ff"/><circle cx="39" cy="52" r="3.2" fill="#0c4a6e"/><circle cx="61" cy="52" r="3.2" fill="#0c4a6e"/><circle cx="38" cy="51" r="1.1" fill="#fff"/><circle cx="60" cy="51" r="1.1" fill="#fff"/><ellipse cx="50" cy="60" rx="3.2" ry="2.3" fill="#0c4a6e"/><path d="M45 64 Q50 68 55 64" fill="none" stroke="#0c4a6e" stroke-width="2" stroke-linecap="round"/>`;
    } else {
      const eyeY = a.ear === 'frog' ? 35 : (headY - 2);
      const eyeDx = a.ear === 'frog' ? 17 : 11;
      const whisker = a.mark === 'whisker'
        ? `<path d="M22 57 L31 58 M21 62 L30 61 M78 57 L69 58 M79 62 L70 61" stroke="#0284c7" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>`
        : '';
      face = `<circle cx="${50 - eyeDx}" cy="${eyeY}" r="3.2" fill="#0c4a6e"/><circle cx="${50 + eyeDx}" cy="${eyeY}" r="3.2" fill="#0c4a6e"/><circle cx="${49 - eyeDx}" cy="${eyeY - 1}" r="1.1" fill="#fff"/><circle cx="${49 + eyeDx}" cy="${eyeY - 1}" r="1.1" fill="#fff"/><ellipse cx="33" cy="${headY + 5}" rx="4.5" ry="2.8" fill="#38bdf8" opacity=".42"/><ellipse cx="67" cy="${headY + 5}" rx="4.5" ry="2.8" fill="#38bdf8" opacity=".42"/><path d="M44 ${headY + 6} Q50 ${headY + 12} 56 ${headY + 6}" fill="none" stroke="#0c4a6e" stroke-width="2.2" stroke-linecap="round"/>${whisker}`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${a.bg1}"/><stop offset="100%" stop-color="${a.bg2}"/></linearGradient></defs><rect width="100" height="100" rx="50" fill="url(#g)"/><ellipse cx="50" cy="18" rx="34" ry="14" fill="#fff" opacity=".18"/>${ears}<ellipse cx="50" cy="${headY}" rx="${headRx}" ry="${headRy}" fill="${a.body}"/>${face}<rect x="2" y="2" width="96" height="96" rx="48" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function hasOnlyAutoEmoji(data = {}) {
    const em = String(data.emojiProfil || '').trim();
    if (!em) return true;
    const autoSet = ['🐱','🐶','🦊','🐼','🐻','🐰','🐨','🦁','🐯','🐸','🐧','🦉','🦄','🐙','🐬','🐹','🐵','🐺'];
    return autoSet.includes(em);
  }

  root.H4ReviewPresentation = Object.freeze({
    isOfficialAdmin,
    badgeStyle,
    nameStyle,
    nameClass,
    nameMarkup,
    badgeClass,
    badgeMarkup,
    profileImageUrl,
    animalAvatarDataUrl,
    hasOnlyAutoEmoji,
    orderReviews
  });
})(typeof window === 'undefined' ? globalThis : window);
