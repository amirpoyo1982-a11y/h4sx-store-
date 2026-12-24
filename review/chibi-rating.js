/* H4SX Store — Girl Chibi Rating Mood Helper */
(function () {
  var BASE = '/assets/chibi-rating/';
  function srcFor(star) {
    var s = Math.max(1, Math.min(5, Number(star) || 5));
    return BASE + 'chibi-rating-' + s + '.webp';
  }
  function createStage(initialStar) {
    var s = Math.max(1, Math.min(5, Number(initialStar) || 5));
    var el = document.createElement('div');
    el.className = 'h4chibi-stage';
    el.dataset.star = String(s);
    el.innerHTML =
      '<div class="h4chibi-aura"></div>' +
      '<img class="h4chibi-img mood-' + s + '" src="' + srcFor(s) + '" alt="Rating mood" />' +
      '<div class="h4chibi-fx">' +
        '<span class="h4chibi-p h4chibi-tear t1">💧</span>' +
        '<span class="h4chibi-p h4chibi-tear t2">💧</span>' +
        '<span class="h4chibi-p h4chibi-spark s1">✨</span>' +
        '<span class="h4chibi-p h4chibi-spark s2">💙</span>' +
        '<span class="h4chibi-p h4chibi-spark s3">⭐</span>' +
        '<span class="h4chibi-p h4chibi-spark s4">✨</span>' +
      '</div>';
    return el;
  }
  function setStar(stageEl, star) {
    if (!stageEl) return;
    var s = Math.max(1, Math.min(5, Number(star) || 5));
    stageEl.dataset.star = String(s);
    var img = stageEl.querySelector('.h4chibi-img');
    if (!img) return;
    img.src = srcFor(s);
    img.className = 'h4chibi-img swap-pop';
    void img.offsetWidth;
    setTimeout(function () {
      img.className = 'h4chibi-img mood-' + s;
    }, 300);
  }
  window.H4SXChibiRating = { createStage: createStage, setStar: setStar, srcFor: srcFor };
})();
