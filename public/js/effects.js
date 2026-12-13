/* ═══════════════════════════════════════════════════════════
   LK Studio — effets d'interface (sans bibliothèque)
   1. Tilt 3D des photos de la galerie (souris et doigt)
   2. Apparition des sections au défilement (scroll reveal)
   3. Barre du haut qui se rétracte + verre dépoli au défilement
   4. Bouton « retour en haut »
   5. Vague (ripple) à l'appui sur les boutons
   Tout se désactive si le téléphone demande de réduire les animations.
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  root.classList.add('fx');
  if (reduce) root.classList.add('fx-reduce');

  /* ── 1. Tilt 3D de la galerie ── */
  const TILT_MAX = 10; // degrés
  function tiltTarget(e) {
    return e.target.closest && e.target.closest('.gallery-item');
  }
  function setTilt(el, e) {
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty('--rx', ((0.5 - y) * TILT_MAX * 2).toFixed(2) + 'deg');
    el.style.setProperty('--ry', ((x - 0.5) * TILT_MAX * 2).toFixed(2) + 'deg');
    el.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
    el.classList.add('is-tilting');
  }
  function resetTilt(el) {
    if (!el) return;
    el.classList.remove('is-tilting');
    el.style.removeProperty('--rx');
    el.style.removeProperty('--ry');
  }
  if (!reduce) {
    let current = null;
    let frame = 0;
    document.addEventListener('pointermove', (e) => {
      const el = tiltTarget(e);
      if (current && current !== el) resetTilt(current);
      current = el;
      if (!el) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTilt(el, e));
    }, { passive: true });
    document.addEventListener('pointerdown', (e) => { const el = tiltTarget(e); if (el) { current = el; setTilt(el, e); } }, { passive: true });
    ['pointerup', 'pointercancel'].forEach((type) => document.addEventListener(type, () => {
      // Au doigt : la carte revient à plat dès qu'on lève le doigt ou que la page défile
      if (current && window.matchMedia('(hover: none)').matches) { resetTilt(current); current = null; }
    }, { passive: true }));
    document.addEventListener('pointerout', (e) => {
      const el = tiltTarget(e);
      if (el && !el.contains(e.relatedTarget)) { resetTilt(el); if (current === el) current = null; }
    }, { passive: true });
  }

  /* ── 2. Scroll reveal ── */
  // Pas les cartes qu'on touche vite (prestations, créneaux) : seule leur section apparaît en douceur.
  const REVEAL = '.main .panel > .card, .plan-card, .gallery-item';
  let io = null;
  if (!reduce && 'IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        io.unobserve(en.target);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
  }
  function scanReveal(scope) {
    if (!io) return;
    (scope || document).querySelectorAll(REVEAL).forEach((el, i) => {
      if (el.classList.contains('reveal') || el.dataset.revealSkip) return;
      // Déjà à l'écran (chargement ou section redessinée) : pas d'animation, pas de clignotement
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92 && r.bottom > 0) { el.dataset.revealSkip = '1'; return; }
      // Les éléments d'une même rangée arrivent en léger décalé
      el.style.setProperty('--reveal-delay', ((i % 4) * 70) + 'ms');
      el.classList.add('reveal');
      io.observe(el);
    });
  }
  // Les sections redessinées (galerie, prestations, formules) sont prises en compte au fil de l'eau
  function watchNew() {
    if (!io || !('MutationObserver' in window)) return;
    let pending = false;
    new MutationObserver(() => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; scanReveal(); });
    }).observe(document.querySelector('.main') || document.body, { childList: true, subtree: true });
  }

  /* Hero sans cadre : il remonte derrière la barre du haut, dont on mesure la hauteur (au repos, en haut de page) */
  function measureTopbar() {
    const bar = document.querySelector('.topbar');
    if (!bar || document.body.classList.contains('is-scrolled')) return;
    document.documentElement.style.setProperty('--tb-h', bar.offsetHeight + 'px');
  }
  measureTopbar();
  window.addEventListener('resize', measureTopbar, { passive: true });
  window.addEventListener('load', measureTopbar);

  /* ── 3. Barre du haut : rétractée + verre dépoli dès qu'on défile ── */
  /* ── 4. Bouton « retour en haut » ── */
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY || document.documentElement.scrollTop;
      document.body.classList.toggle('is-scrolled', y > 16);
      const btn = document.getElementById('toTopBtn');
      if (btn) {
        const show = y > Math.max(600, window.innerHeight * 0.9);
        btn.classList.toggle('show', show);
        btn.tabIndex = show ? 0 : -1;
        btn.setAttribute('aria-hidden', show ? 'false' : 'true');
      }
    });
  }

  /* ── 5. Vague à l'appui ── */
  const RIPPLE = '.btn, .slot, .demo-chip, .resched-day, .bottom-nav-btn, .lang-toggle, .icon-btn';
  function ripple(e) {
    if (reduce) return;
    const el = e.target.closest && e.target.closest(RIPPLE);
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const wave = document.createElement('span');
    wave.className = 'ripple';
    wave.style.width = wave.style.height = size + 'px';
    wave.style.left = (e.clientX - r.left - size / 2) + 'px';
    wave.style.top = (e.clientY - r.top - size / 2) + 'px';
    el.classList.add('has-ripple');
    el.appendChild(wave);
    wave.addEventListener('animationend', () => wave.remove(), { once: true });
    setTimeout(() => wave.remove(), 900); // sécurité
  }

  function init() {
    scanReveal();
    watchNew();
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    document.addEventListener('pointerdown', ripple, { passive: true });
    const btn = document.getElementById('toTopBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
        // Le focus revient en haut de page pour le clavier et les lecteurs d'écran
        const target = document.querySelector('.topbar a, .topbar button');
        if (target) target.focus({ preventScroll: true });
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
