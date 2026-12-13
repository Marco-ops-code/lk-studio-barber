/* Intro LK Studio : le logo se dessine (4 s, sans son), une seule fois par visite.
   Jamais pour : une visite déjà commencée, « réduire les animations », l'appareil de l'admin,
   les robots (Yandex, Google…) et les outils de test. ?intro=1 la force (pour la revoir). */
(function () {
  var el = document.getElementById('introSplash');
  if (!el) return;
  var force = /[?&]intro=1(&|$)/.test(location.search);
  var seen = false, admin = false, lang = 'ru';
  try {
    seen = sessionStorage.getItem('lk_intro') === '1';
    admin = !!localStorage.getItem('lk_admin_token');
    lang = localStorage.getItem('lk_lang') || 'ru';
  } catch (e) { /* stockage indisponible */ }
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var bot = navigator.webdriver || /bot|crawl|spider|slurp|yandex|google|bing|lighthouse/i.test(navigator.userAgent);
  var home = location.pathname === '/' || location.pathname === '/index.html';
  if (!force && (seen || reduce || admin || bot || !home)) { el.parentNode.removeChild(el); return; }
  try { sessionStorage.setItem('lk_intro', '1'); } catch (e) { /* ignore */ }

  var skip = document.getElementById('introSkip');
  skip.textContent = { en: 'Skip', fr: 'Passer' }[lang] || 'Пропустить';
  el.hidden = false;
  document.documentElement.classList.add('intro-on');

  var video = document.getElementById('introVideo');
  var done = false;
  function finish() {
    if (done) return;
    done = true;
    el.classList.add('out');
    document.documentElement.classList.remove('intro-on');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 650);
  }
  video.addEventListener('ended', function () { setTimeout(finish, 450); });
  video.addEventListener('error', function () { setTimeout(finish, 1200); });
  skip.addEventListener('click', finish);
  el.addEventListener('click', function (e) { if (e.target === el) finish(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') finish(); });
  // Lecture bloquée (mode économie d'énergie…) : le logo fixe s'affiche brièvement puis l'intro s'efface
  var p = video.play();
  if (p && p.catch) p.catch(function () { setTimeout(finish, 1500); });
  setTimeout(finish, 7000); // sécurité : jamais plus de 7 s
})();
