/* LK Studio BarberShop — Frontend v3 (Phases 2 & 3)
   Côté client : russe par défaut, français en option (voir i18n.js). Espace admin : français. */

const { t, money, normalizePhone, serviceText, esc } = window.LKi18n;

function resolveApiBase() {
  const { protocol, hostname, port } = window.location;
  if (protocol === 'file:') return 'http://127.0.0.1:3000';
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port && port !== '3000') {
    return 'http://127.0.0.1:3000';
  }
  return '';
}

const API = resolveApiBase();
const APP_URL = 'http://localhost:3000';
const STORAGE = { user: 'lk_user', adminToken: 'lk_admin_token', theme: 'lk_theme' };

let settings = {};
let bookings = [];
let blockedSlots = [];
let clients = [];
let currentDate = new Date();
let selectedDate = null;
let selectedTime = null;
let selectedService = null;
let selectedClient = null;
let bookingStep = 1;
let currentUser = loadUser();
let adminToken = localStorage.getItem(STORAGE.adminToken);
let activePanel = 'reserve';

const $ = (id) => document.getElementById(id);

function loadUser() {
  const saved = localStorage.getItem(STORAGE.user);
  if (saved) return JSON.parse(saved);
  // Identifiant privé du client : sert de preuve pour annuler SA réservation.
  const rand = window.crypto?.randomUUID
    ? window.crypto.randomUUID().replace(/-/g, '')
    : Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  const user = { id: 'u_' + rand, isAdmin: false };
  localStorage.setItem(STORAGE.user, JSON.stringify(user));
  return user;
}

function clearAdminSession() {
  adminToken = null;
  localStorage.removeItem(STORAGE.adminToken);
  currentUser.isAdmin = false;
  localStorage.setItem(STORAGE.user, JSON.stringify(currentUser));
  if (typeof updateNavLock === 'function') updateNavLock();
  if (typeof updateStatusBadges === 'function') updateStatusBadges();
}

function adminHeaders() {
  return adminToken ? { 'x-admin-token': adminToken } : {};
}

async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      headers: { 'Content-Type': 'application/json', ...adminHeaders(), ...opts.headers },
      ...opts,
    });
  } catch {
    throw { network: true, message: 'Serveur injoignable' };
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json')
    ? await res.json().catch(() => null)
    : null;
  // Session admin expirée (ou serveur redémarré) : on repasse en mode client et on réessaie une fois.
  if (res.status === 401 && adminToken && !opts._retried) {
    clearAdminSession();
    toast(t('sessionExpired'), 'info');
    return api(path, { ...opts, _retried: true });
  }
  if (!res.ok) throw { status: res.status, data };
  if (data === null && path.startsWith('/api/')) {
    throw { network: true, message: 'Réponse invalide du serveur — redémarrez-le avec npm start' };
  }
  return data;
}

/* ── Envoi de la carte de fidélité au salon : image PNG dessinée + partage du téléphone ── */
function loadImg(src) {
  return new Promise((resolve) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => resolve(null); im.src = src; });
}
async function drawLoyaltyCard(me) {
  const L = me.loyalty; const H = me.holder || {};
  const W = 1012, Hh = 638, c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const x = c.getContext('2d');
  const round = (px, py, w, h, r) => { x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r); x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath(); };
  let g = x.createLinearGradient(0, 0, W, Hh); g.addColorStop(0, '#1d1811'); g.addColorStop(.55, '#0b0a08'); g.addColorStop(1, '#17120a');
  round(0, 0, W, Hh, 44); x.fillStyle = g; x.fill(); x.save(); x.clip();
  x.strokeStyle = 'rgba(212,175,55,.07)'; x.lineWidth = 2;
  for (let r = 40; r < 1400; r += 16) { x.beginPath(); x.arc(W * 1.15, -Hh * .2, r, 0, Math.PI * 2); x.stroke(); }
  x.restore();
  round(2, 2, W - 4, Hh - 4, 42); x.strokeStyle = 'rgba(212,175,55,.6)'; x.lineWidth = 3; x.stroke();
  const gold = x.createLinearGradient(0, 40, 0, 120); gold.addColorStop(0, '#fff1bf'); gold.addColorStop(.7, '#d4af37'); gold.addColorStop(1, '#a8821f');
  const logo = await loadImg('/assets/logo-full-gold.webp');
  if (logo) {
    // filigrane : grand logo pâle à droite, puis petit logo net en haut à gauche
    x.save(); x.globalAlpha = 0.07; const wh = Hh * 1.05, ww = wh * logo.width / logo.height;
    x.drawImage(logo, W - ww * 0.82, (Hh - wh) / 2, ww, wh); x.restore();
    x.drawImage(logo, 44, 30, 100, 100 * logo.height / logo.width);
  }
  x.fillStyle = gold; x.font = '700 40px system-ui, sans-serif'; x.textBaseline = 'alphabetic';
  x.fillText('LK STUDIO', 160, 88); x.fillStyle = 'rgba(243,228,176,.65)'; x.font = '500 20px system-ui, sans-serif'; x.fillText('B A R B E R S H O P', 162, 118);
  x.textAlign = 'right'; x.fillStyle = 'rgba(243,228,176,.8)'; x.font = '600 22px system-ui, sans-serif'; x.fillText(t('loyaltyTitle').toUpperCase(), W - 52, 84); x.textAlign = 'left';
  // puce dorée
  const cg = x.createLinearGradient(52, 170, 142, 238); cg.addColorStop(0, '#f6e3a1'); cg.addColorStop(.5, '#c9a13a'); cg.addColorStop(1, '#8f6d1c');
  round(52, 170, 92, 68, 12); x.fillStyle = cg; x.fill();
  x.strokeStyle = 'rgba(60,40,5,.5)'; x.lineWidth = 2; round(70, 184, 56, 40, 6); x.stroke();
  x.beginPath(); x.moveTo(98, 184); x.lineTo(98, 224); x.stroke();
  // tampons
  const n = L.every, size = n > 6 ? 54 : 78, gap = n > 6 ? 12 : 20, y0 = 330;
  for (let i = 0; i < n; i++) {
    const cx = 52 + size / 2 + i * (size + gap), on = i < L.stamps;
    x.beginPath(); x.arc(cx, y0, size / 2, 0, Math.PI * 2);
    if (on) { const sg = x.createRadialGradient(cx - size * .15, y0 - size * .2, 2, cx, y0, size / 2); sg.addColorStop(0, '#fff0b5'); sg.addColorStop(.55, '#d4af37'); sg.addColorStop(1, '#9c7a1e'); x.fillStyle = sg; x.fill();
      x.fillStyle = '#1a1408'; x.font = `700 ${size * .42}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('✂', cx, y0 + 2); }
    else { x.setLineDash([7, 6]); x.strokeStyle = 'rgba(212,175,55,.55)'; x.lineWidth = 3; x.stroke(); x.setLineDash([]);
      x.fillStyle = 'rgba(243,228,176,.45)'; x.font = `600 ${size * .3}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(i + 1), cx, y0 + 1); }
  }
  const ready = L.rewardsAvailable > 0, sx = W - 52 - 70;
  x.beginPath(); x.arc(sx, y0, 70, 0, Math.PI * 2);
  if (ready) { const sg = x.createRadialGradient(sx - 15, y0 - 20, 4, sx, y0, 70); sg.addColorStop(0, '#fff3c4'); sg.addColorStop(.5, '#e0bb48'); sg.addColorStop(1, '#a88320'); x.shadowColor = 'rgba(240,215,122,.7)'; x.shadowBlur = 30; x.fillStyle = sg; x.fill(); x.shadowBlur = 0; }
  else { x.strokeStyle = 'rgba(212,175,55,.6)'; x.lineWidth = 3; x.stroke(); }
  x.fillStyle = ready ? '#1a1408' : '#d4af37'; x.font = '800 34px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(`−${L.percent}%`, sx, y0 + 2);
  // titulaire
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  x.fillStyle = 'rgba(243,228,176,.55)'; x.font = '600 18px system-ui, sans-serif'; x.fillText(t('cardHolder').toUpperCase(), 52, 520);
  x.fillStyle = '#f3e4b0'; x.font = '600 36px system-ui, sans-serif'; x.fillText((H.name || t('cardMember')).toUpperCase(), 52, 568);
  x.textAlign = 'right';
  x.fillStyle = 'rgba(243,228,176,.55)'; x.font = '600 18px system-ui, sans-serif';
  x.fillText(`${t('cardProgress', L.stamps, L.every)}  ·  № ${H.cardNo || '0000'}`, W - 52, 520);
  x.fillStyle = '#f3e4b0'; x.font = '600 36px ui-monospace, Menlo, monospace'; x.fillText(H.phoneMasked || '', W - 52, 568);
  x.fillStyle = 'rgba(243,228,176,.4)'; x.font = '500 16px system-ui, sans-serif';
  x.fillText(new Date().toLocaleDateString(typeof lkLocale === 'function' ? lkLocale() : 'ru-RU'), W - 52, 606);
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}
async function sendLoyaltyCard(me, btn) {
  const L = me.loyalty; const H = me.holder || {};
  const text = t('cardShareText', H.name || '', H.phoneMasked || '', L.stamps, L.every, H.cardNo || '');
  btn.disabled = true;
  try {
    const blob = await drawLoyaltyCard(me);
    const file = blob && new File([blob], `LK-Studio-card-${H.cardNo || 'client'}.png`, { type: 'image/png' });
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text, title: 'LK Studio' });
      return;
    }
    // Ordinateur ou navigateur sans partage d'image : on enregistre l'image et on ouvre la messagerie du salon
    if (blob) {
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
      document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
    const so = settings.socials || {};
    const target = realSetting(so.whatsapp) ? withText(so.whatsapp, text) : realSetting(so.telegram) ? so.telegram : '';
    if (target) window.open(target, '_blank', 'noopener');
    toast(t('cardSaved'), 'success');
  } catch (e) {
    if (e?.name !== 'AbortError') { console.error('[carte]', e); toast(t('cardSendError'), 'error'); }
  } finally { btn.disabled = false; }
}
/* « Приведи друга » : envoie le lien d'invitation (code prérempli) par le menu de partage du téléphone */
async function sendInvite(me, btn) {
  const code = me.holder?.refCode; if (!code) return;
  const url = `${location.origin}/?ref=${encodeURIComponent(code)}&book=1`;
  const text = t('friendShareText', me.referral?.percent ?? 15, code);
  try {
    if (navigator.share) { await navigator.share({ title: 'LK Studio', text, url }); return; }
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast(t('friendCopied'), 'success');
  } catch (e) {
    if (e?.name === 'AbortError') return;
    try { await navigator.clipboard.writeText(`${text} ${url}`); toast(t('friendCopied'), 'success'); }
    catch { window.prompt(t('friendCopyManual'), `${text} ${url}`); }
  }
}
function withText(waUrl, text) {
  try { const u = new URL(waUrl); u.searchParams.set('text', text); return u.toString(); } catch { return waUrl; }
}

function toast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  $('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function confirmAction(message) {
  return window.confirm(message);
}

/* ── Theme ── */
function initTheme() {
  const saved = localStorage.getItem(STORAGE.theme) || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  updateThemeMeta(saved);
  updateThemeLabel(saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(STORAGE.theme, next);
  updateThemeMeta(next);
  updateThemeLabel(next);
}

function updateThemeMeta(theme) {
  const fav = document.getElementById('favicon');
  if (fav) fav.href = theme === 'light' ? '/assets/favicon-light-64.png?v=4' : '/assets/favicon-dark-64.png?v=4';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0a0a0a' : '#f4f4f5';
}

function updateThemeLabel(theme) {
  const label = document.querySelector('.theme-label');
  if (label) label.textContent = theme === 'dark' ? t('themeLight') : t('themeDark');
}

/* ── Navigation ── */
function openSidebar() {
  $('sidebar').classList.add('open');
  $('sidebarBackdrop').hidden = false; // l'attribut hidden l'emportait : le voile ne s'affichait jamais
  $('sidebarBackdrop').classList.add('visible');
}

function closeSidebar() {
  $('sidebar').classList.remove('open');
  $('sidebarBackdrop').hidden = true;
  $('sidebarBackdrop').classList.remove('visible');
}

function syncNavButtons(name) {
  document.querySelectorAll('.nav-btn[data-panel], .bottom-nav-btn[data-panel]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.panel === name);
  });
}

/* Onglet « Галерея » : ouvre la page client et descend jusqu'aux photos */
function goToGallery() {
  if (activePanel !== 'reserve') showPanel('reserve'); else closeSidebar();
  syncNavButtons('');
  $('navGallery')?.classList.add('active');
  setTimeout(() => {
    const sec = $('gallerySection');
    if (!sec || sec.hidden) return;
    const top = sec.getBoundingClientRect().top + window.scrollY - 90;
    window.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, 60);
}
document.addEventListener('DOMContentLoaded', () => $('navGallery')?.addEventListener('click', goToGallery));
document.addEventListener('click', (e) => {
  if (e.target.closest?.('.nav-btn[data-panel]')) $('navGallery')?.classList.remove('active');
});

function showPanel(name) {
  activePanel = name;
  if (typeof updateStickyCta === 'function') setTimeout(updateStickyCta, 0);
  document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
  $('panel-' + name)?.classList.add('active');
  syncNavButtons(name);
  closeSidebar();

  const titles = {
    reserve: currentUser.isAdmin ? 'Site client' : t('pageReserve'),
    dashboard: 'Tableau de bord',
    agenda: 'Agenda',
    clients: 'Clients',
    settings: 'Paramètres',
  };
  $('pageTitle').textContent = titles[name] || 'LK Studio';

  if (name === 'dashboard') renderDashboard();
  if (name === 'agenda') renderAgenda();
  if (name === 'clients') renderClients();
  if (name === 'settings') renderSettings();
}

function updateNavLock() {
  document.querySelectorAll('[data-admin]').forEach((btn) => {
    btn.classList.toggle('locked', !currentUser.isAdmin);
  });
  // Barre du bas = navigation admin ; les clients ont le bouton « Записаться » à la place.
  document.body.classList.toggle('is-admin', Boolean(currentUser.isAdmin));
  updateStickyCta();
}

/* ── Action principale : réserver ── */
// Tant qu'aucune prestation n'est choisie, on commence par les prestations ; ensuite, le calendrier.
function goToBooking() {
  if (activePanel !== 'reserve') showPanel('reserve');
  const target = selectedService ? $('stepsBar') : $('servicesSection');
  target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (!selectedService) {
    $('servicesSection')?.classList.remove('attention');
    void $('servicesSection')?.offsetWidth; // relance l'animation
    $('servicesSection')?.classList.add('attention');
  }
}

function renderFromPrice() {
  const prices = (settings.services || []).map((s) => Number(s.price)).filter((n) => n > 0);
  const text = prices.length ? t('fromPrice', money(Math.min(...prices))) : '';
  if ($('heroFrom')) $('heroFrom').textContent = text;
  if ($('stickyFrom')) $('stickyFrom').textContent = text ? '· ' + text : '';
}

// Le bouton du bas n'apparaît que si le bouton de l'accueil et la zone de réservation sont hors de l'écran.
const ctaVisibility = { hero: true, booking: false };
function updateStickyCta() {
  const bar = $('stickyCta');
  if (!bar) return;
  const show = !currentUser.isAdmin && activePanel === 'reserve' && !ctaVisibility.hero && !ctaVisibility.booking;
  bar.classList.toggle('show', show);
  document.body.classList.toggle('cta-up', show);
}

function watchCtaVisibility() {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.target.id === 'heroBookBtn') ctaVisibility.hero = e.isIntersecting;
      else ctaVisibility.booking = e.isIntersecting;
    });
    updateStickyCta();
  }, { threshold: 0.15 });
  ['heroBookBtn', 'bookingArea'].forEach((id) => $(id) && io.observe($(id)));
}

/* Page demandée avant la connexion admin (ex. clic sur « Agenda » verrouillé) : on y va après. */
let panelAfterLogin = null;

function handleNavClick(btn) {
  if (btn.classList.contains('locked')) { panelAfterLogin = btn.dataset.panel; openLoginModal(); return; }
  showPanel(btn.dataset.panel);
}

/* ── Data ── */
/* Bandeau de coupure : un seul message (plus de bulle en double), adapté à la cause,
   avec nouvel essai automatique et rechargement dès que la connexion revient. */
let reconnectTimer = null;
function isLocalDev() {
  return window.location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(window.location.hostname);
}
function showConnectionError(msg, kind = 'server') {
  const banner = $('connectionBanner');
  if (!banner) { toast(msg, 'error'); return; }
  banner.hidden = false;
  banner.dataset.kind = kind;
  banner.querySelector('.banner-text').textContent = msg;
  const hint = banner.querySelector('.banner-hint');
  if (hint) {
    // Aide technique seulement sur l'ordinateur du salon (site lancé en local), jamais pour un client
    hint.textContent = isLocalDev() && kind === 'server'
      ? (window.location.protocol === 'file:' ? 'Fichier HTML ouvert directement. ' : '')
        + `Serveur arrêté ? Lancez npm start, puis ouvrez ${APP_URL}.`
      : t('autoRetry');
  }
  // Nouvel essai automatique toutes les 20 s tant que la page est ouverte
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => loadAll(), 20000);
}

function hideConnectionBanner() {
  const banner = $('connectionBanner');
  clearTimeout(reconnectTimer);
  if (banner && !banner.hidden) {
    banner.hidden = true;
    toast(t('backOnline'), 'success'); // la connexion vient de revenir
  }
}

async function loadAll() {
  try {
    const [sRes, bRes, blRes, meRes] = await Promise.allSettled([
      api('/api/settings'),
      api('/api/bookings?userId=' + encodeURIComponent(currentUser.id)),
      api('/api/blocked-slots'),
      api('/api/me?userId=' + encodeURIComponent(currentUser.id)),
    ]);

    if (sRes.status === 'rejected') throw sRes.reason;

    settings = sRes.value;
    bookings = bRes.status === 'fulfilled' ? bRes.value : [];
    blockedSlots = blRes.status === 'fulfilled' && Array.isArray(blRes.value) ? blRes.value : [];
    me = meRes.status === 'fulfilled' ? meRes.value : null;

    hideConnectionBanner();
    updateDepositDisplay();
    updateSalonInfo();
    updateScheduleHints();
    updatePaymentModeHint();
    renderServices();
    renderOffers();
    renderPlans();
    renderMySpace();
    schedulePromo();
    renderPolicy();
    renderShowcase();
    renderFromPrice();
    renderHero();
    renderSellerLine();
    renderAccountUI();
    updateStatusBadges();
    if (activePanel === 'reserve') renderCalendar();
    checkCancelButton();
  } catch (err) {
    // Téléphone sans internet (cas le plus fréquent) ≠ serveur du salon indisponible
    if (navigator.onLine === false) showConnectionError(t('noInternet'), 'offline');
    else showConnectionError(t('serverDown'), 'server');
  }
}

function isDayBlocked(iso) {
  return blockedSlots.some((b) => b.date === iso && !b.time);
}

function isSlotBlocked(iso, time) {
  if (isDayBlocked(iso)) return true;
  return blockedSlots.some((b) => b.date === iso && b.time === time);
}

/* ── Compte client « Войти через Telegram » (facultatif) ──
   Connecté, l'appareil utilise l'identifiant privé du compte : mêmes réservations et bonus partout. */
const ACCOUNT_KEY = 'lk_account';
let account = (() => {
  try {
    const a = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
    return a && a.uid && a.uid === currentUser.id ? a : null;
  } catch { return null; }
})();
let tgLogin = null; // { code, timer, until }

function saveAccount(a) {
  account = a;
  try { if (a) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a)); else localStorage.removeItem(ACCOUNT_KEY); } catch { /* navigation privée */ }
}

function prettyPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '7') return `+7 ${d.slice(1, 4)} ${d.slice(4, 7)}-${d.slice(7, 9)}-${d.slice(9)}`;
  return p || '';
}

function prefillFromAccount(force = false) {
  if (!account) return;
  const n = $('nameInput'); const ph = $('phoneInput');
  if (n && (force || !n.value.trim()) && account.name) n.value = account.name;
  if (ph && (force || !ph.value.trim()) && account.phone) { ph.value = prettyPhone(account.phone); clearFieldError('phoneInput'); }
}

function renderAccountUI() {
  const card = $('accountCard');
  const can = Boolean(settings.tgLogin);
  const fill = $('tgFillBtn');
  if (fill) {
    fill.hidden = !can || Boolean(account) || currentUser.isAdmin;
    fill.innerHTML = `${brandIcon('telegram', 18)}<span>${esc(t('tgFill'))}</span>`;
  }
  if (!card) return;
  if (currentUser.isAdmin || (!can && !account)) { card.hidden = true; return; }
  card.hidden = false;
  if (account) {
    const initial = esc((account.name || '•').trim().charAt(0).toUpperCase());
    card.innerHTML = `
      <div class="account-row">
        <span class="account-avatar" aria-hidden="true">${initial}</span>
        <div class="account-id">
          <div class="account-name">${esc(account.name || t('tgAccount'))}</div>
          <div class="small account-phone">${esc(prettyPhone(account.phone))}${account.username ? ' · @' + esc(account.username) : ''}</div>
        </div>
      </div>
      <button type="button" class="link-btn account-logout" id="tgLogoutBtn">${esc(t('tgLogout'))}</button>`;
    $('tgLogoutBtn').addEventListener('click', tgLogout);
  } else {
    card.innerHTML = `
      <button type="button" class="btn btn-tg btn-block" id="tgLoginBtn">${brandIcon('telegram', 18)}<span>${esc(t('tgLogin'))}</span></button>
      <p class="small account-hint">${esc(t('tgLoginHint'))}</p>`;
    $('tgLoginBtn').addEventListener('click', () => { closeSidebar(); openTgLogin(); });
  }
}

function tgSetWait(key, isError = false) {
  const w = $('tgWait');
  if (!w) return;
  w.textContent = key ? t(key) : '';
  w.classList.toggle('is-error', isError);
}

function stopTgPolling() {
  if (tgLogin?.timer) clearInterval(tgLogin.timer);
  tgLogin = null;
}

async function openTgLogin() {
  const modal = $('tgModal');
  const link = $('tgOpenLink');
  if (!modal || !link) return;
  stopTgPolling();
  $('tgIcon').innerHTML = brandIcon('telegram', 34);
  link.innerHTML = `${brandIcon('telegram', 18)}<span>${esc(t('tgOpen'))}</span>`;
  link.setAttribute('aria-disabled', 'true');
  link.removeAttribute('href');
  tgSetWait('tgPreparing');
  modal.hidden = false;
  try {
    const r = await api('/api/auth/tg/start', { method: 'POST', body: JSON.stringify({ userId: currentUser.id, lang: window.LKi18n?.getLang?.() || 'ru' }) });
    link.href = r.url;
    link.removeAttribute('aria-disabled');
    tgSetWait('tgWaiting');
    tgLogin = { code: r.code, until: Date.now() + (r.expiresInSec || 600) * 1000 };
    tgLogin.timer = setInterval(checkTgLogin, 2500);
    link.focus();
  } catch {
    tgSetWait('tgUnavailable', true);
  }
}

async function checkTgLogin() {
  const cur = tgLogin;
  if (!cur || cur.busy) return;
  if (Date.now() > cur.until) { stopTgPolling(); tgSetWait('tgExpired', true); $('tgOpenLink').setAttribute('aria-disabled', 'true'); return; }
  cur.busy = true;
  try {
    const r = await api(`/api/auth/tg/status?code=${encodeURIComponent(cur.code)}&userId=${encodeURIComponent(currentUser.id)}`);
    if (tgLogin !== cur) return;
    if (r.status === 'done' && r.account) {
      stopTgPolling();
      finishTgLogin(r.account);
    } else if (r.status === 'expired') {
      stopTgPolling();
      tgSetWait('tgExpired', true);
    } else if (r.opened) tgSetWait('tgOpened');
  } catch { /* réseau : nouvel essai au prochain tour */ } finally { cur.busy = false; }
}

function finishTgLogin(acc) {
  currentUser.id = acc.uid;
  localStorage.setItem(STORAGE.user, JSON.stringify(currentUser));
  saveAccount(acc);
  closeTgModal();
  prefillFromAccount(true);
  renderAccountUI();
  toast(t('tgWelcome', (acc.name || '').split(' ')[0]), 'success');
  loadAll();
}

function closeTgModal() {
  stopTgPolling();
  if ($('tgModal')) $('tgModal').hidden = true;
}

function tgLogout() {
  if (!confirm(t('tgLogoutConfirm'))) return;
  const rand = window.crypto?.randomUUID
    ? window.crypto.randomUUID().replace(/-/g, '')
    : Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  currentUser.id = 'u_' + rand;
  localStorage.setItem(STORAGE.user, JSON.stringify(currentUser));
  saveAccount(null);
  if ($('nameInput')) $('nameInput').value = '';
  if ($('phoneInput')) $('phoneInput').value = '';
  closeSidebar();
  renderAccountUI();
  toast(t('tgLoggedOut'), 'info');
  loadAll();
}

// Au chargement : profil à jour (prénom, téléphone) ; compte supprimé par le salon → déconnecté
async function refreshAccount() {
  if (!account) return;
  try {
    const r = await api('/api/auth/me', { method: 'POST', body: JSON.stringify({ uid: account.uid }) });
    saveAccount(r.account);
  } catch (e) {
    if (e?.status === 404) saveAccount(null);
  }
  renderAccountUI();
  prefillFromAccount();
}

function updateDepositDisplay() {
  const dep = settings.depositAmount ?? 0;
  if ($('sumDeposit')) $('sumDeposit').textContent = money(dep);
}

/* Petites icônes au trait (pas d'émoji : rendu identique sur tous les téléphones). */
const ICONS = {
  clock: '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  pin: '<path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  map: '<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4zM9 4v14M15 6v14"/>',
  scissors: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5 20 17M8 16.5 20 7"/>',
  gift: '<rect x="3.5" y="8" width="17" height="5" rx="1"/><path d="M5 13v7h14v-7M12 8v12M12 8c-1.5-3-5-3.5-5-1.2C7 8 9.5 8 12 8zm0 0c1.5-3 5-3.5 5-1.2C17 8 14.5 8 12 8z"/>',
  award: '<circle cx="12" cy="9" r="5.5"/><path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.6c2.6.2 4.5 2.2 4.5 5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  ticket: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4z"/><path d="M14 6v12" stroke-dasharray="2 2"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
  wallet: '<rect x="3.5" y="6" width="17" height="13" rx="2"/><path d="M3.5 10h17M16 14.5h1.5"/>',
};
/* Logos des services (Font Awesome Free 7.3.1, icônes sous licence CC BY 4.0 — https://fontawesome.com/license/free,
   © Fonticons, Inc.). Les marques appartiennent à leurs propriétaires ; utilisées seulement pour les liens de contact. */
const BRAND_ICONS = {
  whatsapp: ['0 0 448 512', 'M380.9 97.1c-41.9-42-97.7-65.1-157-65.1-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480 117.7 449.1c32.4 17.7 68.9 27 106.1 27l.1 0c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3 18.6-68.1-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1s56.2 81.2 56.1 130.5c0 101.8-84.9 184.6-186.6 184.6zM325.1 300.5c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8s-14.3 18-17.6 21.8c-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7 .9-6.9-.5-9.7s-12.5-30.1-17.1-41.2c-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2s-9.7 1.4-14.8 6.9c-5.1 5.6-19.4 19-19.4 46.3s19.9 53.7 22.6 57.4c2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4s4.6-24.1 3.2-26.4c-1.3-2.5-5-3.9-10.5-6.6z'],
  telegram: ['0 0 512 512', 'M256 8a248 248 0 1 0 0 496 248 248 0 1 0 0-496zM371 176.7c-3.7 39.2-19.9 134.4-28.1 178.3-3.5 18.6-10.3 24.8-16.9 25.4-14.4 1.3-25.3-9.5-39.3-18.7-21.8-14.3-34.2-23.2-55.3-37.2-24.5-16.1-8.6-25 5.3-39.5 3.7-3.8 67.1-61.5 68.3-66.7 .2-.7 .3-3.1-1.2-4.4s-3.6-.8-5.1-.5c-2.2 .5-37.1 23.5-104.6 69.1-9.9 6.8-18.9 10.1-26.9 9.9-8.9-.2-25.9-5-38.6-9.1-15.5-5-27.9-7.7-26.8-16.3 .6-4.5 6.7-9 18.4-13.7 72.3-31.5 120.5-52.3 144.6-62.3 68.9-28.6 83.2-33.6 92.5-33.8 2.1 0 6.6 .5 9.6 2.9 2 1.7 3.2 4.1 3.5 6.7 .5 3.2 .6 6.5 .4 9.8z'],
  vk: ['0 0 448 512', 'M31.5 63.5C0 95 0 145.7 0 247L0 265C0 366.3 0 417 31.5 448.5S113.7 480 215 480l17.9 0c101.4 0 152.1 0 183.5-31.5S448 366.3 448 265l0-17.9c0-101.4 0-152.1-31.5-183.5S334.3 32 233 32L215 32C113.7 32 63 32 31.5 63.5zM75.6 168.3l51.1 0c1.7 85.5 39.4 121.7 69.3 129.2l0-129.2 48.2 0 0 73.7c29.5-3.2 60.5-36.8 70.9-73.7l48.2 0c-3.9 19.2-11.8 37.3-23.1 53.3s-25.7 29.5-42.5 39.6c18.7 9.3 35.2 22.4 48.4 38.5s22.9 34.9 28.3 55l-53 0c-4.9-17.5-14.8-33.1-28.6-45s-30.7-19.4-48.7-21.6l0 66.6-5.8 0c-102.1 0-160.3-70-162.8-186.5z'],
};
function brandIcon(name, size = 20) {
  const [vb, d] = BRAND_ICONS[name];
  return `<svg class="ico ico-brand" viewBox="${vb}" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
}
function icon(name, size = 18) {
  return `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

/* Valeurs d'exemple livrées avec le site : jamais montrées aux clients. */
function realSetting(value) {
  const v = String(value || '').trim();
  if (!v || /укажите в настройках|à renseigner/i.test(v) || /^\+7 900 000-00-00$/.test(v)) return '';
  return v;
}

function updateSalonInfo() {
  const el = $('salonInfo');
  if (!el) return;
  const parts = [];
  const phone = realSetting(settings.salonPhone);
  const address = realSetting(settings.salonAddress);
  if (phone) {
    const tel = normalizePhone(phone);
    parts.push(icon('phone') + (tel ? `<a href="tel:${tel}">${esc(phone)}</a>` : esc(phone)));
  }
  if (address) parts.push(icon('pin') + `<span>${esc(address)}</span>`);
  el.innerHTML = parts.map((p) => `<span class="salon-info-item">${p}</span>`).join('');
  el.hidden = !parts.length;
}

/* Date LOCALE au format AAAA-MM-JJ.
   (toISOString() passait en UTC : à Moscou, minuit devenait la veille à 21 h → mauvais jour enregistré.) */
function startOfDayISO(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/* ── Horaires à la demi-heure (« 09:30 »–« 21:30 ») ── */
const hmToMin = (hm) => { const m = /^(\d{2}):(\d{2})$/.exec(hm || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const minToHm = (min) => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
function openMin() { return hmToMin(settings.openingTime) ?? (Number(settings.openingHour ?? 9) * 60); }
function closeMin() { return hmToMin(settings.closingTime) ?? (Number(settings.closingHour ?? 19) * 60); }
/* Heures de début possibles d'une journée : de l'ouverture jusqu'avant la fermeture, au pas des créneaux */
function slotTimes() {
  const step = Math.max(10, Number(settings.slotIntervalMin) || 30);
  const out = [];
  for (let t = openMin(); t < closeMin(); t += step) out.push(minToHm(t));
  return out;
}
function hoursLabel() { return `${minToHm(openMin())}–${minToHm(closeMin())}`; }

/* Fermeture exceptionnelle (maladie, travaux, congés…) couvrant ce jour ? */
function closureOn(isoDate) {
  return (settings.closures || []).find((c) => c.from <= isoDate && isoDate <= c.to) || null;
}

function isOpenDay(isoDate) {
  if (isDayBlocked(isoDate)) return false;
  if (closureOn(isoDate)) return false;
  const work = settings.workDays ?? 2;
  const off = settings.offDays ?? 2;
  const cycle = work + off;
  if (off === 0) return true;

  // Même règle que le serveur (lib/schedule.js) : date de départ fixe, jamais « aujourd'hui »
  const anchor = new Date((settings.cycleAnchor || '2026-01-01') + 'T12:00:00');
  anchor.setHours(0, 0, 0, 0);

  const d = new Date(isoDate + 'T12:00:00');
  const diffDays = Math.floor((d - anchor) / (24 * 3600 * 1000));
  const pos = ((diffDays % cycle) + cycle) % cycle;
  return pos < work;
}

function updateScheduleHints() {
  const label = t('scheduleLabel', settings.workDays ?? 2, settings.offDays ?? 2);
  const hint = $('scheduleHint');
  const calHint = $('calendarScheduleHint');
  if (hint) {
    const hours = hoursLabel();
    const today = startOfDayISO(new Date());
    hint.innerHTML = icon('clock') + `<span>${esc(isOpenDay(today) ? t('heroOpenToday', hours) : t('heroClosedToday', hours))}</span>`;
  }
  if (calHint) calHint.textContent = label;
  renderCalendarNext();
}

/* Espace admin : toujours en français. */
function formatDateAdmin(iso) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
}

function formatDateFR(iso) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(window.LKi18n.locale(), {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
}

/* ── Services ── */
function renderServices() {
  const grid = $('servicesGrid');
  if (!grid) return;
  grid.innerHTML = '';
  grid.classList.add('menu-list');
  const services = settings.services || [];
  if (!services.length) {
    grid.innerHTML = `<p class="small">${esc(t('servicesSoon'))}</p>`;
    return;
  }
  services.forEach((s) => {
    const isSel = selectedService?.id === s.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'service-card menu-row' + (isSel ? ' selected' : '');
    card.setAttribute('aria-pressed', String(isSel));
    // Ligne de « carte de barbier » : bouton rond en relief · nom ····· prix · description et durée
    card.innerHTML = `
      <span class="menu-knob" aria-hidden="true"><span class="menu-bead"></span></span>
      <span class="menu-main">
        <span class="menu-line">
          <span class="service-name">${esc(serviceText(s, 'name'))}</span>
          <span class="menu-leader" aria-hidden="true"></span>
          <span class="service-price">${money(s.price)}</span>
        </span>
        <span class="menu-sub">
          <span class="service-desc">${esc(serviceText(s, 'description'))}</span>
          <span class="service-duration">${icon('clock', 13)} ${Number(s.duration) || 0} ${t('minutes')}</span>
        </span>
      </span>
      ${isSel ? `<span class="sr-only">${t('selected')}</span>` : ''}`;
    card.addEventListener('click', () => chooseService(s));
    grid.appendChild(card);
  });
}

function updateSumService() {
  if ($('sumService')) {
    $('sumService').textContent = selectedService
      ? `${serviceText(selectedService, 'name')} (${money(selectedService.price)})`
      : '—';
  }
}

/* ── Wizard ── */
function setBookingStep(step) {
  bookingStep = step;
  [1, 2, 3, 4].forEach((n) => {
    const el = $('wizardStep' + n);
    if (el) el.hidden = n !== step;
  });

  // Étape « Услуга » (0) active tant qu'aucune prestation n'est choisie.
  const current = selectedService ? step : 0;
  document.querySelectorAll('.step-item').forEach((item) => {
    const s = parseInt(item.dataset.step, 10);
    item.classList.toggle('active', s === current);
    item.classList.toggle('done', s < current);
  });
  $('bookingArea')?.classList.toggle('needs-service', !selectedService);

  $('calendarCard').hidden = step > 2;
  $('bookingArea')?.classList.toggle('single', step > 2); // formulaire seul : centré
  $('wizardBack').hidden = step <= 1;
  $('wizardNext').hidden = step >= 4 || step === 1; // pas de « Продолжить » grisé tant qu'aucune date n'est choisie
  $('bookingArea')?.classList.toggle('at-step1', step === 1);

  if (step === 2) {
    $('wizardNext').disabled = !selectedTime;
    $('wizardNext').textContent = t('next');
  } else if (step === 3) {
    $('wizardNext').disabled = false;
    $('wizardNext').textContent = t('next');
  } else {
    $('wizardNext').disabled = true;
  }
}

/* ── Erreurs de formulaire : sous le champ, bordure rouge, lues par les lecteurs d'écran ── */
function fieldBox(id) {
  const input = $(id);
  return input?.type === 'checkbox' ? input?.closest('.consent-check') : input?.closest('.form-group');
}
function showFieldError(id, message, kind = 'error') {
  const input = $(id);
  const box = fieldBox(id);
  if (!input || !box) return;
  let msg = box.querySelector('.field-error');
  if (!msg) {
    msg = document.createElement('p');
    msg.className = 'field-error';
    msg.id = id + 'Error';
    box.appendChild(msg);
  }
  msg.textContent = message;
  msg.classList.toggle('is-info', kind === 'info');
  msg.setAttribute('role', kind === 'info' ? 'status' : 'alert');
  box.classList.toggle('is-error', kind !== 'info');
  if (kind !== 'info') input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', msg.id);
}
function clearFieldError(id) {
  const input = $(id);
  const box = fieldBox(id);
  if (!input || !box) return;
  box.querySelector('.field-error')?.remove();
  box.classList.remove('is-error');
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
}
function clearFieldErrors() {
  ['phoneInput', 'emailInput', 'referrerInput', 'consentInput'].forEach(clearFieldError);
}
function focusField(id) {
  const box = fieldBox(id);
  box?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => $(id)?.focus({ preventScroll: true }), 250);
}

async function wizardNext() {
  if (bookingStep === 2) {
    if (!selectedTime) return toast(t('pickSlotToast'), 'error');
    setBookingStep(3);
  } else if (bookingStep === 3) {
    if (!selectedService) {
      toast(t('pickService'), 'error');
      $('servicesGrid')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const raw = $('phoneInput').value.trim();
    const refRaw = $('referrerInput')?.value.trim() || '';
    const emailRaw = $('emailInput')?.value.trim() || '';
    // Toutes les erreurs d'un coup, chacune sous son champ ; le curseur va sur la première.
    clearFieldErrors();
    const errors = [];
    if (!raw) errors.push(['phoneInput', 'phoneToast']);
    else if (!normalizePhone(raw)) errors.push(['phoneInput', 'phoneInvalid']);
    if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailRaw)) errors.push(['emailInput', 'emailInvalid']);
    if (refRaw && !referrerValue(refRaw)) errors.push(['referrerInput', 'referrerInvalid']);
    if (!$('consentInput')?.checked) errors.push(['consentInput', 'consentRequired']);
    if (errors.length) {
      errors.forEach(([id, key]) => showFieldError(id, t(key)));
      focusField(errors[0][0]);
      return;
    }

    $('wizardNext').disabled = true;
    try {
      lastPreview = await api('/api/offers/preview', {
        method: 'POST',
        body: JSON.stringify({
          phone: normalizePhone(raw),
          serviceId: selectedService.id,
          referrerPhone: refRaw ? referrerValue(refRaw) : '',
          userId: currentUser.id,
          date: selectedDate ? startOfDayISO(selectedDate) : '',
        }),
      });
    } catch {
      lastPreview = null; // pas bloquant : le serveur recalcule de toute façon à la réservation
    } finally {
      $('wizardNext').disabled = false;
    }
    if (lastPreview?.referral && lastPreview.referral !== 'applied') {
      // Information (pas bloquante) : affichée sous le champ du parrain, visible au retour sur l'étape
      const msg = { unknown: 'referralUnknown', not_new: 'referralNotNew', self: 'referralSelf' }[lastPreview.referral];
      if (msg) { showFieldError('referrerInput', t(msg), 'info'); toast(t(msg), 'info'); }
    }

    updateSumService();
    $('sumDate').textContent = formatDateFR(startOfDayISO(selectedDate));
    $('sumTime').textContent = selectedTime;
    updateDepositDisplay();
    renderPricing();
    setBookingStep(4);
    $('payBtn').disabled = false;
  }
}

/* Étape 1 : prestation choisie -> le calendrier se déverrouille et on y va. */
function chooseService(s) {
  const first = !selectedService;
  selectedService = s;
  renderServices();
  updateSumService();
  // Prix déjà calculé pour une autre prestation : on revient aux coordonnées pour le recalculer.
  if (bookingStep === 4) { lastPreview = null; renderPricing(); setBookingStep(3); } else setBookingStep(bookingStep);
  if (first) {
    // On amène le calendrier à l'écran s'il n'y est pas bien visible.
    const r = $('bookingArea')?.getBoundingClientRect();
    if (r && (r.top < 0 || r.top > window.innerHeight * 0.55)) {
      setTimeout(() => $('bookingArea')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    }
  }
}

/* ── Offres & prix ── */
let lastPreview = null;

function discountLabel(d) {
  if (!d) return '';
  return t('discount_' + d.type) + (d.percent ? ` (−${d.percent}\u00a0%)` : '');
}

/* Récapitulatif étape 4 : prix, réduction, total, acompte, reste à payer au salon. */
function renderPricing() {
  const box = $('sumPricing');
  if (!box) return;
  const p = lastPreview;
  const progress = $('sumProgress');
  if (!p) {
    box.innerHTML = '';
    $('sumRestRow').hidden = true;
    $('sumCreditRow').hidden = true;
    if (progress) progress.hidden = true;
    return;
  }
  const depositRow = $('sumDeposit')?.closest('.recap-row');
  if (p.subscription) {
    box.innerHTML = `
      <div class="recap-row"><span>${t('price')}</span><strong>${money(p.price)}</strong></div>
      <div class="recap-row recap-discount"><span>${esc(t('subRow', p.subscription.planName))}</span><strong>−${money(p.price)}</strong></div>
      <div class="recap-row recap-total"><span>${t('total')}</span><strong>${money(0)}</strong></div>`;
    if (depositRow) depositRow.hidden = true;
    $('sumCreditRow').hidden = true;
    $('sumRestRow').hidden = true;
    if (progress) {
      progress.hidden = false;
      progress.textContent = t('subAfter', p.subscription.remaining - 1, shortDate(p.subscription.endsAt));
    }
    if ($('sumPolicy')) $('sumPolicy').textContent = t('subPolicy', t('cutoffLabel', cancelCutoff()));
    if ($('payBtn')) $('payBtn').textContent = t('payBySubBtn');
    return;
  }
  if (depositRow) depositRow.hidden = false;
  updatePaymentModeHint();
  renderPolicy();
  const rows = [`<div class="recap-row"><span>${t('price')}</span><strong>${money(p.price)}</strong></div>`];
  if (p.discount) {
    rows.push(`<div class="recap-row recap-discount"><span>${esc(discountLabel(p.discount))}</span><strong>−${money(p.discount.amount)}</strong></div>`);
  }
  rows.push(`<div class="recap-row recap-total"><span>${t('total')}</span><strong>${money(p.total)}</strong></div>`);
  box.innerHTML = rows.join('');
  const deposit = Math.min(p.deposit ?? settings.depositAmount ?? 0, p.total);
  const creditUsed = p.creditUsed || 0;
  $('sumCreditRow').hidden = !creditUsed;
  if (creditUsed) $('sumCredit').textContent = '−' + money(creditUsed);
  $('sumRest').textContent = money(p.payAtSalon ?? Math.max(0, p.total - deposit - creditUsed));
  $('sumRestRow').hidden = false;
  if ($('sumDeposit')) $('sumDeposit').textContent = money(p.deposit ?? settings.depositAmount ?? 0);
  document.querySelector('#wizardStep4 [data-i18n="depositToPay"]').textContent = t('depositIncluded');

  if (progress) {
    const pr = p.progress;
    const show = pr && settings.offers?.loyalty?.enabled && p.discount?.type !== 'loyalty';
    progress.hidden = !show;
    if (show) progress.textContent = t('progressText', Math.min(pr.paidVisits, pr.every), pr.every, settings.offers?.loyalty?.percent ?? 50);
  }
}

/* Règle d'annulation (pas de remboursement, avoir si annulé à temps). */
function cancelCutoff() {
  return Number(settings.cancelCutoffMin ?? 60);
}

function policyText() {
  return t('policyText', t('cutoffLabel', cancelCutoff()), money(settings.depositAmount || 0));
}

function renderPolicy() {
  if ($('sumPolicy')) $('sumPolicy').textContent = settings.paymentMode === 'manual' ? policyText() : '';
  if ($('depositPolicy')) $('depositPolicy').textContent = policyText();
}

/* ── Vitrine : galerie, barbier, contacts ── */
function renderShowcase() {
  const lang = window.LKi18n.getLang();

  // Galerie
  const gallery = settings.gallery || [];
  $('gallerySection').hidden = gallery.length === 0;
  if ($('navGallery')) $('navGallery').hidden = gallery.length === 0;
  $('galleryGrid').innerHTML = gallery.map((g) => `
    <button type="button" class="gallery-item" data-src="/gallery/${esc(g.file)}">
      <img src="/gallery/${esc(g.file)}" alt="${esc(g.alt || t('photoAlt'))}" loading="lazy" decoding="async" />
    </button>`).join('');
  $('galleryGrid').querySelectorAll('.gallery-item').forEach((btn) => {
    btn.addEventListener('click', () => openLightbox(btn.dataset.src));
  });

  // Barbier
  const about = (lang === 'fr' && settings.aboutTextFr) || (lang === 'en' && settings.aboutTextEn) || settings.aboutText;
  $('aboutSection').hidden = !(about || settings.barberName);
  $('aboutContent').innerHTML = `
    ${settings.barberName ? `<div class="about-name">${icon('scissors')}${esc(settings.barberName)}</div>` : ''}
    ${about ? `<p class="about-text">${esc(about)}</p>` : ''}`;

  // Contacts
  const rows = [];
  const address = realSetting(settings.salonAddress);
  if (address) rows.push(`<div class="contact-row"><span>${icon('pin')}${t('addressLabel')}</span><strong>${esc(address).replace(/,\s+(\d)/g, ',\u00A0$1')}</strong></div>`);
  const phone = realSetting(settings.salonPhone);
  const tel = normalizePhone(phone);
  if (phone) {
    rows.push(`<div class="contact-row"><span>${icon('phone')}${t('phone')}</span><strong>${tel ? `<a href="tel:${tel}">${esc(phone)}</a>` : esc(phone)}</strong></div>`);
  }
  const hours = hoursLabel();
  // Heures sur la 1re ligne, rythme de travail en dessous (plus de bloc de 3 lignes coupé n'importe où)
  rows.push(`<div class="contact-row contact-row-hours"><span>${icon('clock')}${t('hoursLabel')}</span><strong><span class="contact-hours">${hours}</span><span class="contact-sub">${esc(t('scheduleLabel', settings.workDays ?? 2, settings.offDays ?? 2))}</span></strong></div>`);

  const buttons = [];
  const mapUrl = settings.mapUrl || (address ? 'https://yandex.ru/maps/?text=' + encodeURIComponent('LK Studio ' + address) : '');
  // Chaque canal dans sa couleur, pour être reconnu d'un coup d'œil.
  if (tel) buttons.push(`<a class="btn btn-sm btn-brand brand-call" href="tel:${tel}">${icon('phone')}${t('callUs')}</a>`);
  const so = settings.socials || {};
  if (so.whatsapp) buttons.push(`<a class="btn btn-sm btn-brand brand-wa" href="${esc(so.whatsapp)}" target="_blank" rel="noopener">${brandIcon('whatsapp')}WhatsApp</a>`);
  if (so.telegram) buttons.push(`<a class="btn btn-sm btn-brand brand-tg" href="${esc(so.telegram)}" target="_blank" rel="noopener">${brandIcon('telegram')}Telegram</a>`);
  if (so.vk) buttons.push(`<a class="btn btn-sm btn-brand brand-vk" href="${esc(so.vk)}" target="_blank" rel="noopener">${brandIcon('vk')}ВКонтакте</a>`);
  if (mapUrl) buttons.push(`<a class="btn btn-sm btn-brand brand-map" href="${esc(mapUrl)}" target="_blank" rel="noopener">${icon('map')}${t('openMap')}</a>`);

  $('contactContent').innerHTML = rows.join('') + (buttons.length ? `<div class="contact-actions">${buttons.join('')}</div>` : '');
}

function openLightbox(src) {
  $('lightboxImg').src = src;
  $('lightbox').hidden = false;
}

function closeLightbox() {
  $('lightbox').hidden = true;
  $('lightboxImg').src = '';
}

/* Admin : photos réduites dans le navigateur (max 1600 px, JPEG) avant l'envoi -> chargement rapide pour les clients. */
function resizeImage(file, max = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

function renderGalleryAdmin() {
  const box = $('galleryAdmin');
  if (!box) return;
  const gallery = settings.gallery || [];
  box.innerHTML = gallery.length
    ? gallery.map((g) => `
      <div class="gallery-admin-item">
        <img src="/gallery/${esc(g.file)}" alt="" loading="lazy" />
        <button type="button" class="gallery-del" data-id="${esc(g.id)}" aria-label="Supprimer">×</button>
      </div>`).join('')
    : '<p class="small">Aucune photo pour l\'instant.</p>';
  box.querySelectorAll('.gallery-del').forEach((btn) => btn.addEventListener('click', async () => {
    if (!confirmAction('Supprimer cette photo de la galerie ?')) return;
    try {
      const r = await api('/api/admin/gallery/' + encodeURIComponent(btn.dataset.id), { method: 'DELETE' });
      settings.gallery = r.gallery;
      renderGalleryAdmin();
      renderShowcase();
    } catch { toast('Erreur de suppression.', 'error'); }
  }));
}

async function uploadGallery(files) {
  let added = 0;
  for (const file of files) {
    try {
      const dataUrl = await resizeImage(file);
      const r = await api('/api/admin/gallery', { method: 'POST', body: JSON.stringify({ dataUrl }) });
      settings.gallery = r.gallery;
      added++;
      renderGalleryAdmin();
    } catch (e) {
      toast(e?.data?.error || `Photo refusée : ${file.name}`, 'error');
    }
  }
  if (added) {
    toast(`${added} photo(s) ajoutée(s).`, 'success');
    renderShowcase();
  }
  $('galleryInput').value = '';
}

/* Bloc « Наши предложения » : uniquement les offres activées par l'admin. */
function renderOffers() {
  const section = $('offersSection');
  const grid = $('offersGrid');
  if (!section || !grid) return;
  const o = settings.offers || {};
  const cards = [];
  // Bons détachables : valeur gravée à gauche, règle à droite, séparées par une ligne perforée
  if (o.firstVisit?.enabled) {
    cards.push({ value: `−${money(o.firstVisit.amount)}`, label: t('couponFirst'), title: t('offerFirstTitle'), text: t('couponFirstText') });
  }
  if (o.loyalty?.enabled) {
    cards.push({ value: `−${o.loyalty.percent}\u00a0%`, label: t('couponLoyalty', o.loyalty.every), title: t('couponLoyaltyTitle', o.loyalty.every), text: t('offerLoyaltyText', o.loyalty.every) });
  }
  if (o.referral?.enabled) {
    cards.push({ value: `−${o.referral.percent}\u00a0%`, label: t('couponReferral'), title: t('couponReferralTitle'), text: t('offerReferralText') });
  }
  section.hidden = cards.length === 0;
  if ($('referrerGroup')) $('referrerGroup').hidden = !o.referral?.enabled;
  grid.innerHTML = cards.map((c) => `
    <div class="offer-card coupon">
      <div class="coupon-stub" aria-hidden="true">
        <span class="coupon-value">${esc(c.value)}</span>
        <span class="coupon-label">${esc(c.label)}</span>
      </div>
      <div class="coupon-body">
        <div class="offer-title">${esc(c.title)}</div>
        <div class="offer-text small">${esc(c.text)}</div>
      </div>
    </div>`).join('');
}



/* ── Report d'une réservation (« Перенести ») ──
   Au moins `cancelCutoff` avant, 2 fois au plus. Même prestation, même acompte / abonnement. */
const MAX_RESCHEDULES = 2;
let resched = null; // { booking, date, time, endsAt }

function minutesUntilSlot(date, time) {
  return (new Date(`${date}T${time}:00`) - new Date()) / 60000;
}
function canReschedule(b) {
  return minutesUntilSlot(b.date, b.time) >= cancelCutoff() && (b.rescheduledCount || 0) < MAX_RESCHEDULES;
}
function freeTimesOn(iso, exceptId) {
  const now = new Date();
  const isToday = iso === startOfDayISO(now);
  const nowHM = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  return slotTimes().filter((time) => {
    if (isToday && time <= nowHM) return false;
    if (minutesUntilSlot(iso, time) < 15) return false;
    if (isSlotBlocked(iso, time) || priorityLocked(iso, time)) return false;
    return !bookings.some((x) => x.id !== exceptId && x.date === iso && x.time === time && x.status !== 'cancelled');
  });
}
function reschedDays(b, endsAt) {
  const out = [];
  const d = new Date();
  for (let i = 0; i < 45 && out.length < 21; i++, d.setDate(d.getDate() + 1)) {
    const iso = startOfDayISO(d);
    if (endsAt && iso > endsAt) break;
    if (!isOpenDay(iso)) continue;
    if (freeTimesOn(iso, b.id).length) out.push(iso);
  }
  return out;
}
function openReschedule(b) {
  const sub = b.subscription ? (me?.subscriptions || []).find((x) => x.status === 'active') : null;
  resched = { booking: b, date: null, time: null, endsAt: sub?.endsAt || null };
  renderReschedule();
  $('reschedModal').hidden = false;
}
function closeReschedule() {
  $('reschedModal').hidden = true;
  resched = null;
}
function renderReschedule() {
  const r = resched;
  if (!r) return;
  const b = r.booking;
  const days = reschedDays(b, r.endsAt);
  if (!r.date || !days.includes(r.date)) r.date = days[0] || null;
  const dayLabel = (iso) => { const x = new Date(iso + 'T12:00:00').toLocaleDateString(window.LKi18n.locale(), { weekday: 'short', day: 'numeric', month: 'short' }); return x.charAt(0).toUpperCase() + x.slice(1); };
  const times = r.date ? freeTimesOn(r.date, b.id) : [];
  if (r.time && !times.includes(r.time)) r.time = null;
  const left = MAX_RESCHEDULES - (b.rescheduledCount || 0);
  $('reschedSub').textContent = t('reschedSub', formatDateFR(b.date), b.time);
  $('reschedBody').innerHTML = `
    <div class="resched-label">${esc(t('reschedPickDay'))}${r.endsAt ? ` <span class="small">· ${esc(t('reschedUntil', shortDate(r.endsAt)))}</span>` : ''}</div>
    ${days.length ? `<div class="resched-days" role="radiogroup" aria-label="${esc(t('reschedPickDay'))}">
      ${days.map((iso) => `<button type="button" role="radio" aria-checked="${iso === r.date}" class="resched-day ${iso === r.date ? 'on' : ''}" data-d="${iso}">${esc(dayLabel(iso))}</button>`).join('')}
    </div>` : `<p class="small">${esc(t('reschedNoDays'))}</p>`}
    ${r.date ? `<div class="resched-label">${esc(t('reschedPickTime'))}</div>
    <div class="slots resched-times">${times.map((tm) => `<button type="button" class="slot ${tm === r.time ? 'selected' : ''}" data-t="${tm}" ${tm === r.time ? 'aria-pressed="true"' : ''}>${tm}</button>`).join('')}</div>` : ''}
    <p class="small muted-note">${esc(t('reschedRule', t('cutoffLabel', cancelCutoff()), left))}</p>
    <button type="button" class="btn btn-primary btn-block" id="reschedGo" ${r.date && r.time ? '' : 'disabled'}>${esc(r.date && r.time ? t('reschedConfirm', dayLabel(r.date), r.time) : t('reschedChoose'))}</button>`;
  $('reschedBody').querySelectorAll('.resched-day').forEach((el) => el.addEventListener('click', () => {
    r.date = el.dataset.d; r.time = null; renderReschedule();
    $('reschedBody').querySelector(`.resched-day[data-d="${r.date}"]`)?.focus();
  }));
  $('reschedBody').querySelectorAll('.resched-times .slot').forEach((el) => el.addEventListener('click', () => {
    r.time = el.dataset.t; renderReschedule();
    $('reschedBody').querySelector(`.resched-times .slot[data-t="${r.time}"]`)?.focus();
  }));
  $('reschedGo')?.addEventListener('click', submitReschedule);
  $('reschedBody').querySelector('.resched-day.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
async function submitReschedule() {
  const r = resched;
  $('reschedGo').disabled = true;
  try {
    await api('/api/bookings/' + encodeURIComponent(r.booking.id) + '/reschedule', {
      method: 'POST', body: JSON.stringify({ userId: currentUser.id, date: r.date, time: r.time }),
    });
    toast(t('reschedDone', formatDateFR(r.date), r.time), 'success');
    closeReschedule();
    await loadAll();
  } catch (e) {
    const code = e?.data?.code;
    const msg = code === 'too_late' ? t('reschedTooLate', t('cutoffLabel', cancelCutoff()))
      : code === 'max' ? t('reschedMax')
      : code === 'sub_range' ? t('reschedSubRange', shortDate(e.data.endsAt))
      : code === 'taken' || code === 'priority' ? t('slotTaken')
      : e?.network ? t('serverDown') : t('bookingError');
    toast(msg, 'error');
    await loadAll();
    if (resched) { r.time = null; renderReschedule(); }
  }
}

/* ── Prolonger son abonnement de 14 jours (une fois) ── */
async function extendSub(x) {
  const newEnd = new Date(x.endsAt + 'T12:00:00');
  newEnd.setDate(newEnd.getDate() + (x.extendDays || 14));
  if (!confirm(t('extendConfirm', x.extendDays || 14, shortDate(startOfDayISO(newEnd))))) return;
  try {
    const r = await api('/api/subscriptions/extend', { method: 'POST', body: JSON.stringify({ id: x.id, userId: currentUser.id }) });
    toast(t('extendDone', shortDate(r.subscription.endsAt)), 'success');
    await loadAll();
  } catch {
    toast(t('bookingError'), 'error');
  }
}

/* ── Créneaux prioritaires (abonnés) ── */
function isPrioritySlot(time) {
  return (settings.priority?.slots || []).includes(time) && activePlans().some((p) => p.priority);
}
function priorityLocked(iso, time) {
  if (!isPrioritySlot(time) || me?.priority) return false;
  const minutes = (new Date(`${iso}T${time}:00`) - new Date()) / 60000;
  return minutes > (settings.priority?.releaseHours ?? 24) * 60;
}
function priorityPlanName() {
  return (activePlans().find((p) => p.priority) || {}).name || 'LK Club';
}

/* ── Fenêtre « LK Club » : donne envie de s'abonner ──
   Une fois par semaine au plus, après 8 s ou à mi-page, jamais pour un abonné ni pour l'admin. */
const PROMO_KEY = 'lk_promo_seen';
let promoTimer = null;
function promoPlan() {
  return activePlans().find((p) => p.promo) || null;
}
function promoAllowed() {
  if (currentUser.isAdmin || !promoPlan()) return false;
  try { if (localStorage.getItem(STORAGE.adminToken)) return false; } catch { /* ignore */ } // appareil du salon
  if ((me?.subscriptions || []).some((x) => x.status === 'active' || x.status === 'pending')) return false;
  let seen = 0;
  try { seen = Number(localStorage.getItem(PROMO_KEY)) || 0; } catch { /* stockage indisponible */ }
  return Date.now() - seen > 7 * 24 * 3600e3;
}
/* Ne jamais interrompre : réservation commencée, saisie en cours, ou une autre fenêtre ouverte. */
function promoGoodMoment() {
  if (selectedService || selectedDate || bookingStep > 1) return false;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return false;
  return !anyModalOpen();
}
function anyModalOpen() {
  return [...document.querySelectorAll('.modal-overlay')].some((m) => !m.hidden);
}
function schedulePromo() {
  if (promoTimer || !promoAllowed()) return;
  const show = () => {
    window.removeEventListener('scroll', onScroll);
    clearTimeout(promoTimer);
    if (!promoAllowed()) return;
    if (promoGoodMoment()) { openPromo(false); return; }
    // Mauvais moment : on réessaie plus tard, sans jamais couper une réservation
    promoTimer = setTimeout(show, 20000);
  };
  const onScroll = () => {
    if (window.scrollY > (document.documentElement.scrollHeight - window.innerHeight) * 0.4) show();
  };
  promoTimer = setTimeout(show, 8000);
  window.addEventListener('scroll', onScroll, { passive: true });
}
function openPromo(fromClick) {
  const p = promoPlan() || activePlans().find((x) => x.priority);
  if (!p) return;
  if (!fromClick) { try { localStorage.setItem(PROMO_KEY, String(Date.now())); } catch { /* ignore */ } }
  const regular = planRegularPrice(p);
  const save = regular - p.price;
  const svc = (settings.services || []).find((x) => p.serviceIds.includes(x.id));
  const perks = [];
  if (save > 0) perks.push([icon('wallet', 18), t('promoPerkSave', money(save))]);
  if (p.priority) perks.push([icon('ticket', 18), t('promoPerkPriority')]);
  perks.push([icon('check', 18), t('promoPerkNoDeposit')]);
  $('promoBody').innerHTML = `
    <div class="promo-card plan-card">
      <div class="promo-kicker">${esc(t('promoKicker'))}</div>
      <div class="plan-name promo-name">${esc(p.name)}</div>
      <div class="promo-offer">${esc(t('promoLine', p.visits, svc ? serviceText(svc, 'name') : t('plansAll'), p.days))}</div>
      <div class="promo-price"><span class="plan-price">${money(p.price)}</span>${save > 0 ? `<s class="promo-old">${money(regular)}</s>` : ''}</div>
      <ul class="promo-perks">${perks.map(([ic, txt]) => `<li>${ic}<span>${esc(txt)}</span></li>`).join('')}</ul>
      <button type="button" class="btn btn-primary btn-block" id="promoCta">${esc(t('promoCta'))}</button>
    </div>
    <p class="small promo-rules">${esc(t('plansRules', t('cutoffLabel', cancelCutoff())))}</p>`;
  $('promoCta').addEventListener('click', () => {
    closePromo();
    openSubModal({ view: 'demo', plan: p, weeks: 3 });
  });
  $('promoModal').hidden = false;
  setTimeout(() => document.querySelector('#promoModal .promo-modal')?.focus(), 60);
}
function closePromo() {
  $('promoModal').hidden = true;
  try { localStorage.setItem(PROMO_KEY, String(Date.now())); } catch { /* ignore */ }
}

/* ── Abonnements et « Мои бонусы » ── */
let me = null;            // /api/me : carte de fidélité, bonus, avoir, abonnements de cet appareil
let subModalState = null; // { view: 'order'|'pay'|'link', plan, sub, sbp }

function shortDate(iso) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(window.LKi18n.locale(), { day: 'numeric', month: 'long' });
}

function activePlans() {
  return (settings.plans || []).filter((p) => p.active);
}

/* Prix normal des visites incluses (la prestation la moins chère, pour ne jamais exagérer l'économie). */
function planRegularPrice(plan) {
  const svcs = (settings.services || []).filter((s) => !plan.serviceIds.length || plan.serviceIds.includes(s.id));
  if (!svcs.length) return 0;
  return Math.min(...svcs.map((s) => Number(s.price) || 0)) * plan.visits;
}

function renderPlans() {
  const section = $('plansSection');
  if (!section) return;
  const plans = activePlans();
  const hasSub = (me?.subscriptions || []).length > 0;
  section.hidden = plans.length === 0 && !hasSub;
  $('plansGrid').innerHTML = plans.map((p) => {
    const save = planRegularPrice(p) - p.price;
    const names = p.serviceIds.length
      ? p.serviceIds.map((id) => (settings.services || []).find((s) => s.id === id)).filter(Boolean).map((s) => serviceText(s, 'name')).join(', ')
      : t('plansAll');
    return `
      <div class="plan-card">
        <div class="plan-head">
          <div class="plan-name">${esc(p.name)}</div>
          ${save > 0 ? `<span class="plan-save">${esc(t('plansSave', money(save)))}</span>` : ''}
        </div>
        <div class="plan-price">${money(p.price)}</div>
        <div class="plan-meta small">${icon('calendar', 14)} ${esc(t('plansVisits', p.visits, p.days))}</div>
        <div class="plan-meta small">${icon('scissors', 14)} ${esc(names)}</div>
        ${p.priority ? `<div class="plan-meta small plan-perk">${icon('ticket', 14)} ${esc(t('plansPriority'))}</div>` : ''}
        <div class="plan-meta small plan-per">${esc(t('plansPerVisit', money(Math.round(p.price / p.visits))))}</div>
        <button type="button" class="btn btn-primary btn-block js-plan" data-id="${esc(p.id)}">${t('plansBuy')}</button>
      </div>`;
  }).join('');
  $('plansGrid').querySelectorAll('.js-plan').forEach((btn) => {
    btn.addEventListener('click', () => openSubModal({ view: 'demo', plan: activePlans().find((x) => x.id === btn.dataset.id), weeks: 3 }));
  });
}

/* Carte « Мои бонусы » : abonnement(s), carte à tampons, bonus parrainage, avoir. */
function renderMySpace() {
  const card = $('mySpaceCard');
  if (!card) return;
  if (!me?.known) { card.hidden = true; return; }
  const parts = [];

  (me.subscriptions || []).forEach((x) => {
    let status;
    if (x.status === 'active') {
      status = `<div class="sub-progress" aria-hidden="true"><span style="width:${Math.round((x.remaining / x.visits) * 100)}%"></span></div>
      <div class="small">${esc(t('subRemaining', x.remaining, x.visits, shortDate(x.endsAt)))}</div>`;
    } else if (x.status === 'pending') {
      status = `<div class="small ${x.clientPaidAt ? 'sub-wait' : 'sub-todo'}">${esc(x.clientPaidAt ? t('subPaidWaiting') : t('subPendingPay', money(x.price)))}</div>`;
    } else {
      status = `<div class="small sub-off">${esc(x.status === 'used' ? t('subUsedUp') : t('subExpired'))}</div>`;
    }
    const showCode = x.status === 'pending' || x.status === 'active';
    parts.push(`
      <div class="bonus-block sub-block ${x.status === 'active' ? 'is-active' : ''}">
        <div class="bonus-title">${icon('ticket', 18)} ${esc(t('subActive', x.planName))}</div>
        ${status}
        ${showCode ? `<div class="sub-code small">${t('subCodeLabel')} : <strong>${esc(x.code)}</strong></div>` : ''}
        ${x.status === 'pending' && !x.clientPaidAt ? `<button type="button" class="btn btn-primary btn-sm js-sub-pay" data-id="${esc(x.id)}">${t('showDetails')}</button>` : ''}
        ${x.status === 'active' && !x.extendedAt ? `<button type="button" class="btn btn-secondary btn-sm js-sub-extend" data-id="${esc(x.id)}">${esc(t('extendBtn', x.extendDays || 14))}</button>` : ''}
        ${x.extendedAt ? `<div class="small muted-note">${esc(t('extendedNote'))}</div>` : ''}
      </div>`);
  });

  const cards = []; // cartes (fidélité, ami, balance) : rangées en grille
  const L = me.loyalty;
  if (L?.enabled) {
    const ready = L.rewardsAvailable > 0;
    const H = me.holder || {};
    const tilt = [-6, 4, -3, 7, -5, 3, -7, 5, -4, 6];
    const stamps = Array.from({ length: L.every }, (_, i) => {
      const on = i < L.stamps;
      return `<span class="lkc-stamp ${on ? 'on' : ''}" style="--r:${on ? tilt[i % tilt.length] : 0}deg">${on ? icon('scissors', 15) : `<b>${i + 1}</b>`}</span>`;
    }).join('');
    const since = H.since ? `${H.since.slice(5, 7)}/${H.since.slice(2, 4)}` : '';
    cards.push(`
      <div class="lkc-wrap">
        <button type="button" class="lkc ${ready ? 'is-ready' : ''}" aria-pressed="false" aria-label="${esc(t('loyaltyTitle'))} — ${L.stamps}/${L.every}. ${esc(t('cardFlip'))}">
          <span class="lkc-inner">
            <span class="lkc-face lkc-front"><span class="lkc-wm" aria-hidden="true"></span>
              <span class="lkc-shine" aria-hidden="true"></span>
              <span class="lkc-top">
                <span class="lkc-brand"><img src="/assets/logo-full-gold.webp" alt="" width="52" height="43" /><span><strong>LK STUDIO</strong><small>BARBERSHOP</small></span></span>
                <span class="lkc-kind">${esc(t('loyaltyTitle'))}</span>
              </span>
              <span class="lkc-chip" aria-hidden="true"></span>
              <span class="lkc-stamps ${L.every > 6 ? 'many' : ''}" aria-hidden="true">${stamps}<span class="lkc-seal ${ready ? 'on' : ''}"><span>−${L.percent}%</span></span></span>
              <span class="lkc-bottom">
                <span><small>${esc(t('cardHolder'))}</small><strong>${esc((H.name || t('cardMember')).toUpperCase())}</strong></span>
                <span class="lkc-no"><small>${since ? esc(t('cardSince')) + ' ' + since : '&nbsp;'}</small><strong>${esc(H.phoneMasked || '•• •• ••')}</strong></span>
              </span>
            </span>
            <span class="lkc-face lkc-back" aria-hidden="true"><span class="lkc-wm" aria-hidden="true"></span>
              <span class="lkc-stripe"></span>
              <span class="lkc-rules">
                <strong>${esc(t('cardRule', L.every, L.percent))}</strong>
                <span>${esc(t('cardAuto'))}</span>
                <span>${esc(t('cardTotal', L.totalVisits || 0))} · ${esc(t('cardRewards', L.rewardsUsed || 0))}</span>
              </span>
              <span class="lkc-back-foot"><img src="/assets/logo-full-gold.webp" alt="" width="36" height="30" /> № ${esc(H.cardNo || '0000')}-${String(L.every).padStart(2, '0')}</span>
            </span>
          </span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm lkc-send js-card-send">${icon('share', 16)} ${esc(t('cardSend'))}</button>
        <div class="small lkc-status ${ready ? 'bonus-ready' : ''}">${esc(ready ? t('loyaltyReady', L.percent) : t('loyaltyLeft', L.every - L.stamps, L.percent))}</div>
        ${(me.subscriptions || []).length ? `<div class="small muted-note">${t('loyaltySubNote')}</div>` : ''}
      </div>`);
  }

  const R = me.referral;
  const H = me.holder || {};
  if (R?.enabled) {
    const ready = R.available > 0;
    cards.push(`
      <div class="lkc-wrap">
        <div class="lkc lkc-flat lkc-friend ${ready ? 'is-ready' : ''}" role="group" aria-label="${esc(t('friendTitle'))}">
          <span class="lkc-face"><span class="lkc-wm" aria-hidden="true"></span>
            <span class="lkc-top">
              <span class="lkc-brand"><img src="/assets/logo-full-gold.webp" alt="" width="52" height="43" /><span><strong>LK STUDIO</strong><small>BARBERSHOP</small></span></span>
              <span class="lkc-kind">${esc(t('friendTitle'))}</span>
            </span>
            <span class="lkc-friend-mid">
              <span class="lkc-big">−${R.percent}%</span>
              <span class="lkc-friend-txt">${esc(ready ? t('referralReady', R.percent, R.available) : t('friendBoth', R.percent))}</span>
            </span>
            <span class="lkc-bottom">
              <span><small>${esc(t('friendCode'))}</small><strong class="lkc-code">${esc(H.refCode || '—')}</strong></span>
              <span class="lkc-no"><small>${esc(t('friendInvited'))}</small><strong>${R.earned || 0}</strong></span>
            </span>
          </span>
        </div>
        ${H.refCode ? `<button type="button" class="btn btn-secondary btn-sm lkc-send js-invite">${icon('share', 16)} ${esc(t('friendSend'))}</button>` : ''}
        <div class="small lkc-status">${esc(t('friendHow', R.percent))}</div>
      </div>`);
  }

  if (me.credit > 0) {
    cards.push(`
      <div class="lkc-wrap">
        <div class="lkc lkc-flat lkc-credit" role="group" aria-label="${esc(t('creditTitle'))}">
          <span class="lkc-face"><span class="lkc-wm" aria-hidden="true"></span>
            <span class="lkc-top">
              <span class="lkc-brand"><img src="/assets/logo-full-gold.webp" alt="" width="52" height="43" /><span><strong>LK STUDIO</strong><small>BARBERSHOP</small></span></span>
              <span class="lkc-kind">${esc(t('creditTitle'))}</span>
            </span>
            <span class="lkc-credit-mid"><small>${esc(t('creditBalance'))}</small><span class="lkc-big">${esc(money(me.credit))}</span></span>
            <span class="lkc-bottom">
              <span><small>${esc(t('cardHolder'))}</small><strong>${esc((H.name || t('cardMember')).toUpperCase())}</strong></span>
              <span class="lkc-no"><small>&nbsp;</small><strong>${esc(H.phoneMasked || '')}</strong></span>
            </span>
          </span>
        </div>
        <div class="small lkc-status">${esc(t('creditLine', money(me.credit)))}</div>
      </div>`);
  }

  if (cards.length) parts.push(`<div class="lkc-grid ${cards.length > 1 ? 'is-multi' : ''}">${cards.join('')}</div>`);
  if (cards.length > 1) parts.push(`<div class="lkc-dots" aria-hidden="true">${cards.map((_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('')}</div>`);

  card.hidden = parts.length === 0;
  $('mySpaceBody').innerHTML = parts.join('');
  // Téléphone : points qui suivent la carte visible dans la rangée
  const grid = $('mySpaceBody').querySelector('.lkc-grid.is-multi');
  const dots = $('mySpaceBody').querySelectorAll('.lkc-dots span');
  if (grid && dots.length) grid.addEventListener('scroll', () => {
    const items = grid.querySelectorAll('.lkc-wrap'); const gl = grid.getBoundingClientRect().left;
    let best = 0, bestD = Infinity;
    items.forEach((el, i) => { const d = Math.abs(el.getBoundingClientRect().left - gl - 16); if (d < bestD) { bestD = d; best = i; } });
    dots.forEach((d, i) => d.classList.toggle('on', i === best));
  }, { passive: true });
  $('mySpaceBody').querySelectorAll('.js-invite').forEach((btn) => btn.addEventListener('click', () => sendInvite(me, btn)));
  $('mySpaceBody').querySelectorAll('.js-card-send').forEach((btn) => btn.addEventListener('click', () => sendLoyaltyCard(me, btn)));
  // Carte de fidélité : retournement au toucher, léger relief qui suit le doigt / la souris
  $('mySpaceBody').querySelectorAll('.lkc').forEach((card) => {
    card.addEventListener('click', () => {
      const flipped = card.classList.toggle('is-flipped');
      card.setAttribute('aria-pressed', String(flipped));
    });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.setProperty('--rx', `${(-y * 8).toFixed(2)}deg`);
      card.style.setProperty('--ry', `${(x * 10).toFixed(2)}deg`);
      card.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`);
    });
    card.addEventListener('pointerleave', () => { card.style.removeProperty('--rx'); card.style.removeProperty('--ry'); card.style.removeProperty('--mx'); });
  });
  $('mySpaceBody').querySelectorAll('.js-sub-extend').forEach((btn) => {
    btn.addEventListener('click', () => extendSub(me.subscriptions.find((x) => x.id === btn.dataset.id)));
  });
  $('mySpaceBody').querySelectorAll('.js-sub-pay').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sub = me.subscriptions.find((x) => x.id === btn.dataset.id);
      openSubModal({ view: 'pay', sub, sbp: { phone: settings.sbpPhone, bank: settings.sbpBank, recipient: settings.sbpRecipient } });
    });
  });
}

/* Téléphone déjà connu sur cet appareil (dernière réservation), pour préremplir. */
function knownPhone() {
  const own = bookings.filter((b) => b.userId === currentUser.id && b.phone).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
  return own?.phone || $('phoneInput')?.value || '';
}

/* Démonstration : combien de coupes en `days` jours au rythme choisi, et ce que l'abonnement change.
   Honnête : si le client n'aurait pas le temps d'utiliser ses coupes, on le lui dit. */
function planScenario(plan, weeks) {
  const unit = plan.visits ? Math.round(planRegularPrice(plan) / plan.visits) : 0;
  const visitsDays = [];
  for (let d = 0; d < plan.days; d += weeks * 7) visitsDays.push(d);
  const n = visitsDays.length;
  const covered = Math.min(n, plan.visits);
  const extra = n - covered;
  const lost = plan.visits - covered;
  const normal = n * unit;
  const total = plan.price + extra * unit;
  return { unit, visitsDays, n, covered, extra, lost, normal, total, saving: normal - total };
}

function openSubModal(state) {
  subModalState = state;
  renderSubModal();
  $('subModal').hidden = false;
}
function closeSubModal() {
  $('subModal').hidden = true;
  subModalState = null;
}

function renderSubModal() {
  const st = subModalState;
  if (!st) return;
  const body = $('subBody');
  if (st.view === 'demo') {
    const p = st.plan;
    const sc = planScenario(p, st.weeks);
    $('subTitle').textContent = t('demoTitle', p.name);
    $('subSub').textContent = '';
    $('subSub').hidden = true;
    const dots = sc.visitsDays.map((day, k) => {
      const kind = k < sc.covered ? 'in' : 'extra';
      return `<span class="tl-dot ${kind}" style="left:${(day / (p.days - 1)) * 100}%;--i:${k}" title="${esc(t('demoDay', day + 1))}">${icon('scissors', 12)}</span>`;
    }).join('') + Array.from({ length: sc.lost }, (_, k) => `<span class="tl-dot lost" style="left:${100 - (sc.lost - k) * 7}%;--i:${sc.visitsDays.length + k}"></span>`).join('');
    const verdict = sc.lost > 0
      ? `<div class="demo-verdict is-no">${esc(t('demoNotForYou', sc.covered, p.visits))}</div>`
      : `<div class="demo-verdict is-yes">${esc(t('demoYouSave', money(sc.saving)))}</div>`;
    body.innerHTML = `
      <div class="demo">
        <ol class="demo-steps">
          <li><span class="demo-n">1</span><span>${esc(t('demoStep1', money(p.price)))}</span></li>
          <li><span class="demo-n">2</span><span>${esc(t('demoStep2'))}</span></li>
          <li><span class="demo-n">3</span><span>${esc(t('demoStep3', p.visits, p.days))}</span></li>
        </ol>
        <div class="demo-q">${esc(t('demoQ'))}</div>
        <div class="demo-chips" role="radiogroup" aria-label="${esc(t('demoQ'))}">
          ${[2, 3, 4, 5].map((w) => `<button type="button" role="radio" aria-checked="${w === st.weeks}" class="demo-chip ${w === st.weeks ? 'on' : ''}" data-w="${w}">${esc(t('demoEvery', w))}</button>`).join('')}
        </div>
        <div class="demo-timeline" aria-hidden="true">
          <div class="tl-track"></div>${dots}
          <span class="tl-label start">${esc(t('demoDay', 1))}</span><span class="tl-label end">${esc(t('demoDay', p.days))}</span>
        </div>
        <div class="demo-legend small"><span class="lg in"></span>${esc(t('demoLegendIn'))} ${sc.extra ? `<span class="lg extra"></span>${esc(t('demoLegendExtra'))}` : ''} ${sc.lost ? `<span class="lg lost"></span>${esc(t('demoLegendLost'))}` : ''}</div>
        <div class="recap recap-full demo-compare">
          <div class="recap-row"><span>${esc(t('demoCuts', p.days))}</span><strong>${sc.n}</strong></div>
          <div class="recap-row"><span>${esc(t('demoWithout'))}</span><strong>${money(sc.normal)}</strong></div>
          <div class="recap-row recap-highlight"><span>${esc(t('demoWith'))}</span><strong>${money(sc.total)}</strong></div>
          ${sc.extra ? `<p class="small demo-extra">${esc(t('demoExtraNote', sc.extra, money(sc.unit)))}</p>` : ''}
        </div>
        ${verdict}
        <p class="small sub-rules">${esc(t('plansRules', t('cutoffLabel', cancelCutoff())))}</p>
        <button type="button" class="btn ${sc.lost ? 'btn-secondary' : 'btn-primary'} btn-block" id="demoGo">${esc(sc.lost ? t('demoGoAnyway') : t('demoGo'))}</button>
      </div>`;
    body.querySelectorAll('.demo-chip').forEach((b) => b.addEventListener('click', () => {
      subModalState.weeks = Number(b.dataset.w);
      renderSubModal();
      body.querySelector(`.demo-chip[data-w="${b.dataset.w}"]`)?.focus();
    }));
    $('demoGo').addEventListener('click', () => { subModalState = { view: 'order', plan: p }; renderSubModal(); });
    return;
  }
  if (st.view === 'order') {
    const p = st.plan;
    $('subTitle').textContent = t('subOrderTitle');
    $('subSub').textContent = '';
    $('subSub').hidden = true;
    body.innerHTML = `
      <div class="recap recap-full">
        <div class="recap-row"><span>${esc(p.name)}</span><strong>${esc(t('plansVisits', p.visits, p.days))}</strong></div>
        <div class="recap-row recap-highlight"><span>${t('subAmount')}</span><strong>${money(p.price)}</strong></div>
      </div>
      <div class="form-group"><label for="subName">${t('name')}</label><input id="subName" type="text" autocomplete="name" maxlength="80" value="${esc($('nameInput')?.value || '')}" /></div>
      <div class="form-group"><label for="subPhone">${t('phone')} *</label><input id="subPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" value="${esc(knownPhone())}" placeholder="+7 900 123-45-67" /></div>
      <p class="small sub-rules">${esc(t('plansRules', t('cutoffLabel', cancelCutoff())))}</p>
      <label class="consent-check" for="subConsent"><input id="subConsent" type="checkbox" /><span>${t('consentLabel')}</span></label>
      <button type="button" class="btn btn-primary btn-block" id="subOrderBtn">${esc(t('subOrderBtn', money(p.price)))}</button>`;
    $('subOrderBtn').addEventListener('click', submitSubOrder);
  } else if (st.view === 'pay') {
    const x = st.sub;
    const sbpPhone = (st.sbp?.phone || '').trim();
    $('subTitle').textContent = t('subPayTitle');
    $('subSub').textContent = t('subPaySub');
    $('subSub').hidden = false;
    body.innerHTML = `
      <div class="recap recap-full">
        <div class="recap-row"><span>${esc(x.planName)}</span><strong>${esc(t('plansVisits', x.visits, x.days))}</strong></div>
        <div class="recap-row recap-highlight"><span>${t('subAmount')}</span><strong>${money(x.price)}</strong></div>
        ${sbpPhone ? `<div class="recap-row sbp-row"><span>${t('sbpPhone')}</span><strong><span class="sbp-number">${esc(sbpPhone)}</span>
          <button type="button" class="btn btn-ghost btn-sm sbp-copy" data-copy="${esc(normalizePhone(sbpPhone) || sbpPhone)}">${t('copy')}</button></strong></div>` : ''}
        ${st.sbp?.bank ? `<div class="recap-row"><span>${t('bank')}</span><strong>${esc(st.sbp.bank)}</strong></div>` : ''}
        ${st.sbp?.recipient ? `<div class="recap-row"><span>${t('recipient')}</span><strong>${esc(st.sbp.recipient)}</strong></div>` : ''}
        <div class="recap-row"><span>${t('subCodeLabel')}</span><strong class="sub-code-value">${esc(x.code)}</strong></div>
      </div>
      <p class="small deposit-deadline ${x.clientPaidAt ? 'is-paid' : ''}">${esc(x.clientPaidAt ? t('subPaidWaiting') : t('subPayWithin'))}</p>
      <p class="small muted-note">${esc(t('subCodeHint'))}</p>
      ${x.clientPaidAt ? '' : `<button type="button" class="btn btn-primary btn-block" id="subPaidBtn">${t('subIPaid')}</button>`}`;
    body.querySelector('.sbp-copy')?.addEventListener('click', (e) => copyText(e.currentTarget.dataset.copy));
    $('subPaidBtn')?.addEventListener('click', submitSubPaid);
  } else if (st.view === 'link') {
    $('subTitle').textContent = t('subLinkTitle');
    $('subSub').textContent = t('subLinkSub');
    $('subSub').hidden = false;
    body.innerHTML = `
      <div class="form-group"><label for="linkPhone">${t('phone')}</label><input id="linkPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="30" value="${esc(knownPhone())}" placeholder="+7 900 123-45-67" /></div>
      <div class="form-group"><label for="linkCode">${t('subCodeInput')}</label><input id="linkCode" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="LK-7Q4M2X" /></div>
      <button type="button" class="btn btn-primary btn-block" id="subLinkBtn">${t('subLinkBtn')}</button>`;
    $('subLinkBtn').addEventListener('click', submitSubLink);
  }
}

async function submitSubOrder() {
  const st = subModalState;
  clearFieldErrors();
  const phone = normalizePhone($('subPhone').value);
  const errors = [];
  if (!phone) errors.push(['subPhone', $('subPhone').value.trim() ? 'phoneInvalid' : 'phoneToast']);
  if (!$('subConsent').checked) errors.push(['subConsent', 'consentRequired']);
  if (errors.length) {
    errors.forEach(([id, key]) => showFieldError(id, t(key)));
    focusField(errors[0][0]);
    return;
  }
  $('subOrderBtn').disabled = true;
  try {
    const r = await api('/api/subscriptions', {
      method: 'POST',
      body: JSON.stringify({ planId: st.plan.id, userId: currentUser.id, phone, name: $('subName').value.trim(), consent: true }),
    });
    toast(t('subOrdered'), 'success');
    subModalState = { view: 'pay', sub: r.subscription, sbp: r.sbp };
    renderSubModal();
    loadAll();
  } catch (e) {
    $('subOrderBtn').disabled = false;
    if (e?.data?.code === 'pending_exists') showFieldError('subPhone', t('subPendingExists'));
    else toast(e?.network ? t('serverDown') : t('bookingError'), 'error');
  }
}

async function submitSubPaid() {
  const st = subModalState;
  $('subPaidBtn').disabled = true;
  try {
    const r = await api('/api/subscriptions/mark-paid', { method: 'POST', body: JSON.stringify({ id: st.sub.id, userId: currentUser.id }) });
    subModalState.sub = r.subscription;
    renderSubModal();
    loadAll();
  } catch {
    $('subPaidBtn').disabled = false;
    toast(t('bookingError'), 'error');
  }
}

async function submitSubLink() {
  clearFieldErrors();
  const phone = normalizePhone($('linkPhone').value);
  const code = $('linkCode').value.trim();
  if (!phone) { showFieldError('linkPhone', t('phoneInvalid')); focusField('linkPhone'); return; }
  if (code.replace(/[^a-z0-9]/gi, '').length < 6) { showFieldError('linkCode', t('subBadCode')); focusField('linkCode'); return; }
  $('subLinkBtn').disabled = true;
  try {
    await api('/api/subscriptions/link', { method: 'POST', body: JSON.stringify({ phone, code, userId: currentUser.id }) });
    toast(t('subLinked'), 'success');
    closeSubModal();
    await loadAll();
    $('mySpaceCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    $('subLinkBtn').disabled = false;
    if (e?.status === 429) toast(t('subTooMany'), 'error');
    else { showFieldError('linkCode', t('subBadCode')); focusField('linkCode'); }
  }
}

function wizardBack() {
  if (bookingStep === 4) setBookingStep(3);
  else if (bookingStep === 3) setBookingStep(2);
  else if (bookingStep === 2) {
    selectedTime = null;
    setBookingStep(1);
  }
}

function resetBooking() {
  selectedDate = null;
  selectedTime = null;
  bookingStep = 1;
  $('nameInput').value = '';
  $('phoneInput').value = '';
  if ($('referrerInput')) $('referrerInput').value = '';
  if ($('consentInput')) $('consentInput').checked = false;
  prefillFromAccount();
  lastPreview = null;
  renderPricing();
  $('payBtn').disabled = true;
  setBookingStep(1);
  renderCalendar();
}

function updatePaymentModeHint() {
  const el = $('paymentModeHint');
  if (!el) return;
  if (settings.stripeEnabled) {
    el.textContent = t('payOnline');
    if ($('payBtn')) $('payBtn').textContent = t('payOnlineBtn');
  } else if (settings.paymentMode === 'manual') {
    el.textContent = t('payManual');
    if ($('payBtn')) $('payBtn').textContent = t('payManualBtn');
  } else {
    el.textContent = t('paySimulated');
    if ($('payBtn')) $('payBtn').textContent = t('paySimulatedBtn');
  }
}

/* Liens d'entrée : ?lang=en|fr|ru (langue) et ?book=1 (aller direct à la réservation, ex. depuis la page 404). */
/* Champ « ami qui vous a invité » : numéro de téléphone ou code d'invitation LK-XXXXX */
function referrerValue(raw) {
  const v = String(raw || '').trim();
  const m = v.toUpperCase().replace(/\s+/g, '').match(/^LK-?([A-Z2-9]{5})$/);
  if (m) return 'LK-' + m[1];
  return normalizePhone(v) || '';
}

function handleEntryLinks() {
  const params = new URLSearchParams(window.location.search);
  // Lien d'invitation ?ref=LK-XXXXX : le code est prérempli dans le formulaire de réservation
  const ref = referrerValue(params.get('ref'));
  if (params.has('ref')) {
    params.delete('ref');
    if (ref && ref.startsWith('LK-') && $('referrerInput')) $('referrerInput').value = ref;
    window.history.replaceState({}, '', window.location.pathname + (params.toString() ? '?' + params : '') + window.location.hash);
  }
  const lang = params.get('lang');
  let changed = false;
  if (lang && window.LKi18n.langs.includes(lang) && lang !== window.LKi18n.getLang()) window.LKi18n.setLang(lang);
  if (lang !== null) { params.delete('lang'); changed = true; }
  if (params.get('book') === '1') { params.delete('book'); changed = true; setTimeout(goToBooking, 300); }
  if (changed) {
    const q = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (q ? '?' + q : '') + window.location.hash);
  }
}

async function handlePaymentReturn() {
  const params = new URLSearchParams(window.location.search);
  const payment = params.get('payment');

  if (payment === 'success') {
    const sessionId = params.get('session_id');
    if (sessionId) {
      try {
        const { booking } = await api('/api/payment/verify?session_id=' + encodeURIComponent(sessionId));
        showConfirmationModal(booking, booking.paidAmount || settings.depositAmount);
        await loadAll();
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        toast(t('paymentReceived'), 'info');
      }
    }
  } else if (payment === 'cancelled') {
    toast(t('paymentCancelled'), 'info');
    window.history.replaceState({}, '', window.location.pathname);
  }
}

/* ── Calendar ── */
function renderCalendar() {
  const monthName = currentDate.toLocaleString(window.LKi18n.locale(), { month: 'long' });
  $('monthLabel').textContent = monthName.charAt(0).toUpperCase() + monthName.slice(1) + ' ' + currentDate.getFullYear();
  const body = $('calendarBody');
  body.innerHTML = '';

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  let firstWeekday = first.getDay();
  firstWeekday = firstWeekday === 0 ? 6 : firstWeekday - 1;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayISO = startOfDayISO(today);
  const taken = takenSlots();
  const locale = window.LKi18n.locale();
  let date = 1;
  // Pas de retour vers les mois passés
  if ($('prevMonth')) $('prevMonth').disabled = year < today.getFullYear() || (year === today.getFullYear() && month <= today.getMonth());

  for (let r = 0; r < 6; r++) {
    const tr = document.createElement('tr');
    for (let c = 0; c < 7; c++) {
      const td = document.createElement('td');
      if ((r === 0 && c < firstWeekday) || date > last.getDate()) {
        td.classList.add('disabled');
      } else {
        const d = new Date(year, month, date);
        const iso = startOfDayISO(d);
        const fullLabel = d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
        if (iso === todayISO) td.classList.add('today');
        // Seulement les rendez-vous du client lui-même (pas ceux des autres)
        const mine = bookings.some((b) => b.date === iso && b.userId === currentUser.id && b.status !== 'cancelled');
        if (mine) td.classList.add('has-booking');
        let state;
        if (d < today) state = 'past';
        else if (closureOn(iso)) state = 'closure';
        else if (!isOpenDay(iso)) state = 'closed';
        else if (!firstFreeTimeOn(iso, taken)) state = 'full';
        else state = 'open';
        if (state === 'open') {
          td.classList.add('open-day');
          const isSel = selectedDate && startOfDayISO(selectedDate) === iso;
          if (isSel) td.classList.add('selected');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cal-day';
          btn.textContent = date;
          btn.setAttribute('aria-label', `${fullLabel} — ${t('calFree')}`);
          if (isSel) btn.setAttribute('aria-pressed', 'true');
          td.appendChild(btn);
          td.addEventListener('click', () => selectDate(d));
        } else {
          td.classList.add('disabled', 'day-' + state);
          if (isDayBlocked(iso)) td.classList.add('blocked');
          td.innerHTML = `<span class="cal-num">${date}</span>`;
          const why = { full: t('calFull'), closed: t('calClosed'), closure: t('calClosure'), past: t('calPast') }[state];
          if (state !== 'past') td.title = why;
          td.setAttribute('aria-label', `${fullLabel} — ${why}`);
          if (state === 'closure') td.classList.add('day-closed');
        }
        date++;
      }
      tr.appendChild(td);
    }
    body.appendChild(tr);
    if (date > last.getDate()) break;
  }
}

/* Raccourci : « Ближайшее: сегодня, 13:30 » sélectionne directement ce jour et cette heure. */
function renderCalendarNext() {
  const btn = $('calNextBtn');
  if (!btn) return;
  const next = settings.services ? findNextFreeSlot() : null;
  if (!next) { btn.hidden = true; return; }
  btn.hidden = false;
  btn.innerHTML = icon('calendar', 16) + `<span>${esc(t('calNext'))} <strong>${esc(slotWhenLabel(next))}, ${esc(next.time)}</strong></span>`;
  btn.onclick = () => {
    const d = new Date(next.iso + 'T12:00:00'); d.setHours(0, 0, 0, 0);
    currentDate = new Date(d.getFullYear(), d.getMonth(), 1);
    selectDate(d);
    const slot = $('slotsContainer').querySelector(`.slot[data-time="${next.time}"]`);
    slot?.click();
  };
}

function selectDate(d) {
  selectedDate = d;
  selectedTime = null;
  const label = formatDateFR(startOfDayISO(d));
  $('selectedLabel').textContent = label;
  renderCalendar();
  renderSlotsForDate(d);
  setBookingStep(2);

  if (window.innerWidth <= 768) {
    $('bookingPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderSlotsForDate(d) {
  const container = $('slotsContainer');
  const empty = $('slotsEmpty');
  container.innerHTML = '';
  const iso = startOfDayISO(d);
  const now = new Date();
  const isToday = iso === startOfDayISO(now);
  const nowHM = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  let hasSlots = false;
  let hasPriorityLocked = false;
  let hasPriorityMine = false;

  for (const time of slotTimes()) {
      // Aujourd'hui : les heures déjà passées ne sont pas affichées (rien à barrer, liste plus courte)
      if (isToday && time <= nowHM) continue;
      // Vrai bouton : choix de l'heure possible au clavier et annoncé par les lecteurs d'écran
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'slot';
      el.dataset.time = time;
      el.textContent = time;
      hasSlots = true;

      if (isSlotBlocked(iso, time)) {
        el.classList.add('blocked-slot');
        el.title = t('unavailable');
        el.disabled = true;
      } else if (!bookings.some((x) => x.date === iso && x.time === time && x.status !== 'cancelled') && priorityLocked(iso, time)) {
        // Réservé aux abonnés (ouvert à tous quelques heures avant)
        el.classList.add('priority-locked');
        el.innerHTML = `${esc(time)}<span class="slot-note">${esc(t('prioritySlotNote'))}</span>`;
        el.setAttribute('aria-label', `${time} — ${t('prioritySlotNote')}`);
        el.title = t('priorityLockedTitle', priorityPlanName(), settings.priority.releaseHours);
        el.addEventListener('click', () => openPromo(true));
        hasPriorityLocked = true;
      } else {
        const b = bookings.find((x) => x.date === iso && x.time === time && x.status !== 'cancelled');
        if (!b && isPrioritySlot(time) && me?.priority) { el.classList.add('priority-mine'); hasPriorityMine = true; }
        if (b) {
          if (b.status === 'confirmed') {
            if (b.userId === currentUser.id) markMine(el, time, t('slotMine'));
            else { el.classList.add('booked'); el.title = t('booked'); el.disabled = true; }
          } else if (b.status === 'pending') {
            if (b.userId === currentUser.id) { markMine(el, time, t('slotMinePending')); el.classList.add('pending'); }
            else { el.classList.add('pending', 'pending-other'); el.title = t('paymentInProgress'); el.disabled = true; }
          }
        } else {
          el.addEventListener('click', () => {
            selectedTime = time;
            container.querySelectorAll('.slot').forEach((s) => { s.classList.remove('selected'); s.removeAttribute('aria-pressed'); });
            el.classList.add('selected');
            el.setAttribute('aria-pressed', 'true');
            $('wizardNext').disabled = false;
          });
        }
      }
      container.appendChild(el);
  }
  container.style.display = hasSlots ? 'grid' : 'none';
  const legend = $('priorityLegend');
  if (legend) {
    legend.hidden = !(hasPriorityLocked || hasPriorityMine);
    legend.innerHTML = hasPriorityMine
      ? `${icon('ticket', 14)}<span>${esc(t('priorityLegendMine'))}</span>`
      : `${icon('ticket', 14)}<span>${esc(t('priorityLegend', priorityPlanName(), settings.priority?.releaseHours ?? 24))} <button type="button" class="link-btn js-promo">${esc(t('priorityLegendCta'))}</button></span>`;
    legend.querySelector('.js-promo')?.addEventListener('click', () => openPromo(true));
  }
  if (empty) {
    empty.hidden = hasSlots;
    // Journée entamée sans heure restante : message clair au lieu de « choisissez une date »
    if (!hasSlots) empty.textContent = t('noSlotsLeft');
  }
}

/* Ma propre réservation dans la grille : verte, avec son statut écrit, non cliquable. */
function markMine(el, time, label) {
  el.classList.add('mine');
  el.disabled = true;
  el.innerHTML = `${esc(time)}<span class="slot-note">${esc(label)}</span>`;
  el.setAttribute('aria-label', `${time} — ${label}`);
}

/* ── Booking & confirmation ── */
async function handlePay() {
  if (!selectedDate || !selectedTime) return toast(t('pickDateSlotToast'), 'error');
  const phone = normalizePhone($('phoneInput').value);
  const name = $('nameInput').value.trim();
  const email = $('emailInput')?.value.trim() || '';
  if (!phone || !$('consentInput')?.checked) {
    // Garde-fou (déjà vérifié à l'étape « Данные ») : on y retourne, erreur sous le champ
    setBookingStep(3);
    if (!phone) showFieldError('phoneInput', t('phoneInvalid'));
    if (!$('consentInput')?.checked) showFieldError('consentInput', t('consentRequired'));
    focusField(!phone ? 'phoneInput' : 'consentInput');
    return;
  }

  $('payBtn').disabled = true;

  try {
    const data = await api('/api/create-booking-intent', {
      method: 'POST',
      body: JSON.stringify({
        date: startOfDayISO(selectedDate),
        time: selectedTime,
        userId: currentUser.id,
        phone,
        name,
        email,
        serviceId: selectedService?.id || null,
        referrerPhone: referrerValue($('referrerInput')?.value) || '',
        consent: Boolean($('consentInput')?.checked),
      }),
    });

    if (data.paymentMode === 'subscription') {
      await loadAll();
      showConfirmationModal(data.booking, null, data.subscription);
      return;
    }

    if (data.stripeMode && data.checkoutUrl) {
      window.location.href = data.checkoutUrl;
      return;
    }

    if (data.paymentMode === 'manual') {
      await loadAll();
      const mine = bookings.find((b) => b.id === data.bookingId);
      showDepositModal(mine || {
        id: data.bookingId,
        date: startOfDayISO(selectedDate),
        time: selectedTime,
        serviceId: selectedService?.id || null,
        serviceName: selectedService?.name || null,
        pendingUntil: data.pendingUntil,
      }, { resetOnClose: true });
      return;
    }

    const deposit = data.depositAmount ?? 0;
    if (!confirmAction(t('confirmDeposit', money(deposit)))) {
      await api('/api/cancel-pending', {
        method: 'POST',
        body: JSON.stringify({ bookingId: data.bookingId, userId: currentUser.id }),
      });
      $('payBtn').disabled = false;
      return;
    }

    const result = await api('/api/confirm-booking', {
      method: 'POST',
      body: JSON.stringify({ bookingId: data.bookingId, userId: currentUser.id }),
    });

    showConfirmationModal(result.booking || {
      date: startOfDayISO(selectedDate),
      time: selectedTime,
      name,
      phone,
      serviceName: selectedService?.name,
    }, deposit);

    await loadAll();
  } catch (e) {
    if (e?.data?.code === 'priority') { toast(t('priorityError'), 'error'); openPromo(true); }
    const msg = e?.data?.code === 'priority' ? null
      : e?.data?.code === 'closed' ? t('salonClosedDay')
      : e?.status === 409 ? t('slotTaken')
      : e?.data?.error === 'Date passée' ? t('pastDate')
        : e?.status === 400 ? t('invalidForm')
          : e?.network ? t('serverDown') : t('bookingError');
    if (msg) toast(msg, 'error');
    $('payBtn').disabled = false;
    await loadAll();
    if (selectedDate) renderSlotsForDate(selectedDate);
  }
}

function showConfirmationModal(booking, deposit, subscription = null) {
  const recap = $('confirmRecap');
  const svc = (settings.services || []).find((s) => s.id === booking.serviceId);
  const serviceLabel = svc ? serviceText(svc, 'name') : booking.serviceName;
  recap.innerHTML = `
    ${serviceLabel ? `<div class="recap-row"><span>${t('service')}</span><strong>${esc(serviceLabel)}</strong></div>` : ''}
    <div class="recap-row"><span>${t('date')}</span><strong>${esc(formatDateFR(booking.date))}</strong></div>
    <div class="recap-row"><span>${t('time')}</span><strong>${esc(booking.time)}</strong></div>
    <div class="recap-row"><span>${t('phone')}</span><strong>${esc(booking.phone)}</strong></div>
    ${subscription
    ? `<div class="recap-row recap-highlight"><span>${t('paidWith')}</span><strong>${esc(t('subRow', subscription.planName))}</strong></div>
       <div class="recap-row"><span>${t('subLeftLabel')}</span><strong>${subscription.remaining}</strong></div>`
    : `<div class="recap-row recap-highlight"><span>${t('depositPaid')}</span><strong>${money(deposit)}</strong></div>`}`;
  $('confirmModal').hidden = false;
}

function closeConfirmationModal() {
  $('confirmModal').hidden = true;
  resetBooking();
}

async function handleCancel(id) {
  const mine = bookings.find(
    (b) => b.userId === currentUser.id && (b.status === 'confirmed' || b.status === 'pending') && (!id || b.id === id)
  );
  if (!mine) return toast(t('noBookingToCancel'), 'info');

  // Message adapté : à temps -> l'argent est gardé ; trop tard -> acompte perdu ; non payé -> simple annulation.
  const minutesLeft = (new Date(`${mine.date}T${mine.time}:00`) - new Date()) / 60000;
  const inTime = minutesLeft >= cancelCutoff();
  const atStake = (mine.status === 'confirmed' ? Number(settings.depositAmount) || 0 : 0) + (Number(mine.creditUsed) || 0);
  let question = t('confirmCancel', formatDateFR(mine.date), mine.time);
  if (mine.subscription) {
    question = inTime ? t('cancelSubInTime') : t('cancelSubLate', t('cutoffLabel', cancelCutoff()));
  } else if (atStake > 0) {
    question = inTime ? t('cancelInTime', money(atStake)) : t('cancelLate', t('cutoffLabel', cancelCutoff()), money(atStake));
  }
  if (!confirmAction(question)) return false;

  try {
    const r = await api('/api/cancel-booking', {
      method: 'POST',
      body: JSON.stringify({ bookingId: mine.id, userId: currentUser.id }),
    });
    if (r.subscription?.visitReturned) toast(t('cancelledSubReturned'), 'success');
    else if (r.creditKept > 0) toast(t('cancelledCredit', money(r.creditKept)), 'success');
    else if (r.depositLost > 0) toast(t('cancelledLost'), 'info');
    else toast(t('cancelled'), 'success');
    await loadAll();
    return true;
  } catch (e) {
    toast(t('cancelError'), 'error');
  }
}

/* Rappel du rendez-vous : couleur selon l'urgence.
   urgent (rouge, pulse) : acompte à envoyer, ou rendez-vous dans 2 h au plus
   soon (jaune) : dans 24 h au plus · later (vert) : plus tard */
const URGENCY_RANK = { later: 1, soon: 2, urgent: 3 };
function bookingStart(b) { return new Date(`${b.date}T${b.time}:00`); }
function urgencyOf(b) {
  if (b.status === 'pending' && !b.clientPaidAt) return 'urgent';
  const min = (bookingStart(b) - Date.now()) / 60000;
  if (min <= 120) return 'urgent';
  if (min <= 1440) return 'soon';
  return 'later';
}
function relTimeLabel(b) {
  const lang = window.LKi18n?.getLang?.() || 'ru';
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const min = Math.round((bookingStart(b) - Date.now()) / 60000);
  if (min < 60) return rtf.format(Math.max(1, min), 'minute');
  if (min < 12 * 60) return rtf.format(Math.round(min / 60), 'hour');
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((day(bookingStart(b)) - day(new Date())) / 864e5);
  return days === 0 ? rtf.format(Math.round(min / 60), 'hour') : rtf.format(days, 'day');
}
/* Date courte pour le tableau du menu : « вт, 29 декабря » */
function shortDateLabel(iso) {
  const lang = window.LKi18n?.getLang?.() || 'ru';
  const locale = { ru: 'ru-RU', en: 'en-GB', fr: 'fr-FR' }[lang] || 'ru-RU';
  return new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'long' });
}
/* Point sur le bouton ☰ : il y a un rendez-vous, et sa couleur dit s'il approche. */
function updateMenuDot(mine) {
  const dot = $('menuDot');
  if (!dot) return;
  const list = mine || (currentUser?.isAdmin ? [] : myUpcomingBookings());
  if (!list.length) {
    dot.hidden = true;
    $('menuToggle')?.setAttribute('aria-label', 'Menu');
    return;
  }
  const level = list.map(urgencyOf).sort((a, c) => URGENCY_RANK[c] - URGENCY_RANK[a])[0];
  dot.className = `menu-dot ${level}`;
  dot.hidden = false;
  $('menuToggle')?.setAttribute('aria-label', t('menuWithBooking'));
}

/* Réservations à venir du client (sur cet appareil). */
function myUpcomingBookings() {
  const now = new Date();
  return bookings
    .filter((b) => b.userId === currentUser.id && (b.status === 'confirmed' || b.status === 'pending'))
    .filter((b) => new Date(`${b.date}T${b.time}:00`) > now)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/* Carte « Моя запись » : statut, prix restant, coordonnées SBP et annulation — seulement si le client a une réservation. */
function checkCancelButton() {
  const card = $('myBookingCard');
  if (!card) return;
  const mine = currentUser?.isAdmin ? [] : myUpcomingBookings();
  card.hidden = mine.length === 0;
  $('sidebar')?.classList.toggle('has-booking', mine.length > 0);
  updateMenuDot(mine);
  if (!mine.length) return;
  $('myBookingTitle').textContent = mine.length > 1 ? t('myBookings') : t('myBooking');
  const deposit = Number(settings.depositAmount) || 0;

  $('myBookingList').innerHTML = mine.map((b) => {
    const svc = (settings.services || []).find((x) => x.id === b.serviceId);
    const name = svc ? serviceText(svc, 'name') : (b.serviceName || '');
    let status;
    if (b.status === 'confirmed') status = `<span class="mb-status ok">${t('statusConfirmed')}</span>`;
    else if (b.clientPaidAt) status = `<span class="mb-status wait">${t('statusPaidReported')}</span>`;
    else status = `<span class="mb-status todo">${t('statusPending')}</span>`;
    const rest = b.subscription ? null : b.total != null ? Math.max(0, b.total - deposit - (Number(b.creditUsed) || 0)) : null;
    const showDetails = b.status === 'pending' && settings.paymentMode === 'manual';
    const row = (label, value) => `<tr><th scope="row">${label}</th><td>${value}</td></tr>`;
    return `
      <div class="mb-item" data-id="${esc(b.id)}">
        <div class="mb-head"><span class="mb-rel ${urgencyOf(b)}">${esc(relTimeLabel(b))}</span></div>
        <table class="mb-table"><tbody>
          ${row(t('date'), esc(shortDateLabel(b.date)))}
          ${row(t('time'), `<strong>${esc(b.time)}</strong>`)}
          ${name ? row(t('service'), esc(name)) : ''}
          ${row(t('mbStatus'), status)}
          ${b.status === 'pending' && !b.clientPaidAt && b.pendingUntil ? row(t('mbPayBy'), `<strong class="mb-deadline">${esc(timeHM(b.pendingUntil))}</strong>`) : ''}
          ${rest != null ? row(t('mbAtSalon'), esc(money(rest))) : ''}
          ${b.subscription ? row(t('mbAtSalon'), `${icon('ticket', 14)} ${t('bySubscription')}`) : ''}
        </tbody></table>
        <div class="mb-actions">
          ${showDetails ? `<button type="button" class="btn btn-primary btn-sm js-details">${t('showDetails')}</button>` : ''}
          ${canReschedule(b) ? `<button type="button" class="btn btn-secondary btn-sm js-resched">${t('reschedule')}</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm js-cancel">${t('cancelShort')}</button>
        </div>
      </div>`;
  }).join('');

  $('myBookingList').querySelectorAll('.mb-item').forEach((el) => {
    const b = mine.find((x) => x.id === el.dataset.id);
    el.querySelector('.js-details')?.addEventListener('click', () => { closeSidebar(); showDepositModal(b); });
    el.querySelector('.js-cancel')?.addEventListener('click', () => handleCancel(b.id));
    el.querySelector('.js-resched')?.addEventListener('click', () => { closeSidebar(); openReschedule(b); });
  });
}

/* ── Acompte par virement SBP ── */
let depositBooking = null;
let depositResetOnClose = false;

function timeHM(isoDateTime) {
  const d = new Date(isoDateTime);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function renderDepositModal() {
  const b = depositBooking;
  if (!b) return;
  const svc = (settings.services || []).find((s) => s.id === b.serviceId);
  const serviceLabel = svc ? serviceText(svc, 'name') : b.serviceName;
  const sbpPhone = (settings.sbpPhone || '').trim();
  const tel = normalizePhone(sbpPhone);

  const rows = [];
  if (serviceLabel) rows.push(`<div class="recap-row"><span>${t('service')}</span><strong>${esc(serviceLabel)}</strong></div>`);
  rows.push(`<div class="recap-row"><span>${t('date')}</span><strong>${esc(formatDateFR(b.date))}</strong></div>`);
  rows.push(`<div class="recap-row"><span>${t('time')}</span><strong>${esc(b.time)}</strong></div>`);
  if (b.total != null) {
    if (b.discount) rows.push(`<div class="recap-row recap-discount"><span>${esc(discountLabel(b.discount))}</span><strong>−${money(b.discount.amount)}</strong></div>`);
    rows.push(`<div class="recap-row"><span>${t('total')}</span><strong>${money(b.total)}</strong></div>`);
  }
  if (b.creditUsed) {
    rows.push(`<div class="recap-row recap-discount"><span>${t('creditRow')}</span><strong>−${money(b.creditUsed)}</strong></div>`);
  }
  rows.push(`<div class="recap-row recap-highlight"><span>${t('amount')}</span><strong>${money(settings.depositAmount || 0)}</strong></div>`);
  if (sbpPhone) {
    rows.push(`<div class="recap-row sbp-row"><span>${t('sbpPhone')}</span>
      <strong><span class="sbp-number">${esc(sbpPhone)}</span>
      <button type="button" class="btn btn-ghost btn-sm sbp-copy" data-copy="${esc(tel || sbpPhone)}">${t('copy')}</button></strong></div>`);
    if (settings.sbpBank) rows.push(`<div class="recap-row"><span>${t('bank')}</span><strong>${esc(settings.sbpBank)}</strong></div>`);
    if (settings.sbpRecipient) rows.push(`<div class="recap-row"><span>${t('recipient')}</span><strong>${esc(settings.sbpRecipient)}</strong></div>`);
  } else {
    const salonTel = normalizePhone(settings.salonPhone);
    rows.push(`<p class="small sbp-missing">${t('sbpMissing')} ${salonTel
      ? `<a href="tel:${salonTel}">${esc(settings.salonPhone)}</a>` : esc(settings.salonPhone || '')}</p>`);
  }
  $('depositRecap').innerHTML = rows.join('');
  $('depositRecap').querySelector('.sbp-copy')?.addEventListener('click', (e) => copyText(e.currentTarget.dataset.copy));

  const paid = Boolean(b.clientPaidAt);
  $('depositDeadline').textContent = paid ? t('paidWaiting') : (b.pendingUntil ? t('payBefore', timeHM(b.pendingUntil)) : '');
  $('depositDeadline').classList.toggle('is-paid', paid);
  $('depositPaidBtn').hidden = paid;
  // Le client peut renoncer tant que le salon n'a pas confirmé (sans payer ou après avoir signalé le virement).
  if ($('depositCancelBtn')) $('depositCancelBtn').hidden = !b.id || (b.status && b.status !== 'pending');
}

function showDepositModal(booking, { resetOnClose = false } = {}) {
  depositBooking = booking;
  depositResetOnClose = resetOnClose;
  renderDepositModal();
  $('depositModal').hidden = false;
}

function closeDepositModal() {
  $('depositModal').hidden = true;
  if (depositResetOnClose) resetBooking();
  depositResetOnClose = false;
  checkCancelButton();
  // Première réservation sur cet appareil : on montre où la retrouver.
  try {
    if (!$('myBookingCard').hidden && !localStorage.getItem('lk_menu_hint')) {
      localStorage.setItem('lk_menu_hint', '1');
      toast(t('bookingInMenu'), 'info');
    }
  } catch { /* stockage indisponible */ }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove();
  }
  toast(t('copied'), 'success');
}

async function handleMarkPaid() {
  if (!depositBooking) return;
  $('depositPaidBtn').disabled = true;
  try {
    const res = await api('/api/booking/mark-paid', {
      method: 'POST',
      body: JSON.stringify({ bookingId: depositBooking.id, userId: currentUser.id }),
    });
    depositBooking.clientPaidAt = res.clientPaidAt || new Date().toISOString();
    toast(t('paidThanks'), 'success');
    await loadAll();
    renderDepositModal();
  } catch {
    toast(t('bookingError'), 'error');
  } finally {
    $('depositPaidBtn').disabled = false;
  }
}

/* ── Dashboard ── */
async function renderDashboard() {
  if (!currentUser.isAdmin) return;
  loadAdminSubs();
  try {
    const [stats, advanced] = await Promise.all([
      api('/api/stats'),
      api('/api/stats/advanced'),
    ]);

    $('statToday').textContent = stats.today;
    $('statPending').textContent = stats.pending;
    $('statConfirmed').textContent = stats.confirmed;
    $('statRevenue').textContent = money(advanced.revenueMonth);

    const list = $('upcomingList');
    list.innerHTML = '';
    if (!stats.upcoming.length) {
      list.innerHTML = '<p class="small">Aucun rendez-vous à venir.</p>';
    } else {
      stats.upcoming.forEach((b, i) => {
        const div = document.createElement('div');
        div.className = 'upcoming-item';
        div.style.animationDelay = i * 0.05 + 's';
        div.innerHTML = `
          <div>
            <strong>${formatDateAdmin(b.date)}</strong>
            <div class="small">${esc(b.time)} — ${esc(b.name || 'Client')} · ${esc(b.phone)}${b.serviceName ? ' · ' + esc(b.serviceName) : ''}</div>
          </div>
          <span class="status-pill confirmed">Confirmé</span>`;
        list.appendChild(div);
      });
    }

    renderToConfirm();
    renderSetupAlert();
    renderAdvancedStats(advanced);
  } catch {
    $('upcomingList').innerHTML = '<p class="small">Connectez-vous en admin.</p>';
  }
}

function renderAdvancedStats(data) {
  const el = $('advancedStats');
  if (!el) return;
  const maxBar = Math.max(...data.weekDays.map((d) => d.count), 1);

  el.innerHTML = `
    <div class="stat-row"><span>Revenus Stripe</span><strong>${money(data.stripeRevenue || 0)}</strong></div>
    <div class="stat-row"><span>Nouveaux clients ce mois</span><strong>${data.newClientsMonth}</strong></div>
    <div class="stat-row"><span>Annulations</span><strong>${data.cancelled}</strong></div>
    <div class="stat-row"><span>Taux de remplissage</span><strong>${data.occupancyRate}%</strong></div>
    <div class="stat-row"><span>Heure de pointe</span><strong>${data.hourPeak}</strong></div>
    <div style="margin-top:8px">
      <p class="small" style="margin-bottom:8px">RDV par jour de la semaine</p>
      <div class="bar-chart">
        ${data.weekDays.map((d) => `
          <div class="bar-row">
            <span class="bar-label">${d.label}</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((d.count / maxBar) * 100)}%"></div></div>
            <span class="bar-count">${d.count}</span>
          </div>`).join('')}
      </div>
    </div>`;
}

/* ── Agenda ── */
/* Agenda : filtres (à venir / à confirmer / passées), regroupé par jour, dates lisibles. */
let agendaFilter = 'upcoming';

function agendaDayLabel(iso) {
  const today = startOfDayISO(new Date());
  const t1 = new Date(); t1.setDate(t1.getDate() + 1);
  const y1 = new Date(); y1.setDate(y1.getDate() - 1);
  const d = new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  if (iso === today) return `Aujourd'hui · ${d}`;
  if (iso === startOfDayISO(t1)) return `Demain · ${d}`;
  if (iso === startOfDayISO(y1)) return `Hier · ${d}`;
  return d.charAt(0).toUpperCase() + d.slice(1);
}

function isPastBooking(b) {
  const now = new Date();
  const today = startOfDayISO(now);
  const hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  return b.date < today || (b.date === today && b.time < hm);
}

function renderAgenda() {
  if (!currentUser.isAdmin) return;
  const active = bookings.filter((b) => b.status !== 'cancelled');
  const groups = {
    upcoming: active.filter((b) => !isPastBooking(b)),
    pending: active.filter((b) => b.status === 'pending'),
    past: active.filter((b) => isPastBooking(b)),
  };
  document.querySelectorAll('.agenda-filter').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.filter === agendaFilter));
    btn.querySelector('.n').textContent = groups[btn.dataset.filter].length;
    btn.classList.toggle('has-alert', btn.dataset.filter === 'pending' && groups.pending.length > 0);
  });
  // À venir et à confirmer : le plus proche d'abord ; passées : la plus récente d'abord
  const list = [...groups[agendaFilter]].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  if (agendaFilter === 'past') list.reverse();
  $('agendaCount').textContent = active.length;

  const box = $('agendaList');
  box.innerHTML = '';
  if (!list.length) {
    const empty = { upcoming: 'Aucun rendez-vous à venir.', pending: 'Aucun acompte à confirmer.', past: 'Aucun rendez-vous passé.' };
    box.innerHTML = `<p class="agenda-empty">${empty[agendaFilter]}</p>`;
    return;
  }
  const adminDiscount = { first_visit: '1re visite', loyalty: 'fidélité', referral: 'parrainé', referrer_reward: 'bonus parrain' };
  let currentDay = null;
  let dayBox = null;
  list.forEach((b) => {
    if (b.date !== currentDay) {
      currentDay = b.date;
      const count = list.filter((x) => x.date === b.date).length;
      const h = document.createElement('h3');
      h.className = 'agenda-day';
      h.innerHTML = `<span>${esc(agendaDayLabel(b.date))}</span><span class="agenda-day-n">${count} RDV</span>`;
      box.appendChild(h);
      dayBox = document.createElement('div');
      dayBox.className = 'agenda-day-list';
      box.appendChild(dayBox);
    }
    const past = isPastBooking(b);
    const statusLabel = b.noShow ? 'Absent' : b.status === 'confirmed' ? (past ? 'Venu' : 'Confirmé') : (b.clientPaidAt ? 'Virement signalé' : 'Attente acompte');
    const pillClass = b.noShow ? 'noshow' : b.status === 'pending' && b.clientPaidAt ? 'pending paid-reported' : b.status;
    const disc = adminDiscount[b.discount?.type];
    const price = b.subscriptionId ? `Abonnement « ${b.subscriptionName || ''} »` : b.total != null ? `${money(b.total)}${disc ? ` · ${disc} −${money(b.discount.amount)}` : ''}` : '';
    const details = [b.serviceName ? esc(b.serviceName) : '', price ? esc(price) : '', b.creditUsed ? `avoir −${esc(money(b.creditUsed))}` : '']
      .filter(Boolean).join(' · ');
    const tel = normalizePhone(b.phone) || '';
    // Rendez-vous commencé/passé et confirmé : on peut le marquer « Pas venu » (ou annuler cette marque)
    const pastActions = past && b.status === 'confirmed' ? `
      <div class="agenda-actions">
        ${b.noShow ? '<button class="btn btn-ghost btn-sm js-came" type="button">Il est venu</button>'
          : '<button class="btn btn-ghost btn-sm js-noshow" type="button">Pas venu</button>'}
      </div>` : '';
    const actions = past ? pastActions : `
      <div class="agenda-actions">
        ${b.status === 'pending' ? '<button class="btn btn-primary btn-sm js-confirm" type="button">Acompte reçu</button>' : ''}
        <button class="btn btn-ghost btn-sm js-cancel" type="button">Annuler</button>
      </div>`;
    const item = document.createElement('article');
    item.className = 'agenda-item' + (past ? ' is-past' : '') + (pastActions ? ' has-actions' : '') + (b.noShow ? ' is-noshow' : '');
    item.innerHTML = `
      <div class="agenda-time">${esc(b.time)}</div>
      <div class="agenda-main">
        <div class="agenda-who"><strong>${esc(b.name || 'Client')}</strong>
          <a href="tel:${esc(tel)}" class="agenda-tel">${esc(b.phone)}</a></div>
        ${details ? `<div class="agenda-details">${details}</div>` : ''}
      </div>
      <span class="status-pill ${pillClass}">${statusLabel}</span>
      ${actions}`;
    item.querySelector('.js-cancel')?.addEventListener('click', () => adminCancelBooking(b.id));
    item.querySelector('.js-confirm')?.addEventListener('click', () => adminConfirmDeposit(b));
    item.querySelector('.js-noshow')?.addEventListener('click', () => adminMarkNoShow(b, true));
    item.querySelector('.js-came')?.addEventListener('click', () => adminMarkNoShow(b, false));
    dayBox.appendChild(item);
  });
}

/* ОГРНИП : seulement utile pour un ИП */
function toggleOgrnip() {
  const g = $('ogrnipGroup');
  if (g) g.hidden = $('setOperatorStatus')?.value !== 'ИП';
}

/* Pied de page : qui rend le service (ЗоЗПП ст. 9) — n'affiche que ce qui est renseigné. */
function renderSellerLine() {
  const el = $('sellerLine');
  if (!el) return;
  const name = String(settings.operatorName || '').trim();
  if (!name) { el.hidden = true; return; }
  const status = settings.operatorStatus === 'ИП' ? 'ИП ' : '';
  const parts = [
    `${t('sellerLabel')} ${status}${name}${settings.operatorStatus === 'самозанятый' ? ' (' + t('selfEmployed') + ')' : ''}`,
    settings.operatorInn ? `${t('innLabel')} ${settings.operatorInn}` : '',
    settings.operatorStatus === 'ИП' && settings.operatorOgrnip ? `ОГРНИП ${settings.operatorOgrnip}` : '',
    realSetting(settings.salonAddress),
  ].filter(Boolean);
  el.textContent = parts.join(' · ');
  el.hidden = false;
}

/* Tableau de bord : ce qui manque pour des pages légales et des contacts complets. */
function renderSetupAlert() {
  const box = $('setupAlert');
  if (!box) return;
  const missing = [];
  if (!realSetting(settings.salonAddress)) missing.push('Adresse du salon (avec la ville)');
  if (!realSetting(settings.salonPhone) && !settings.sbpPhone) missing.push('Téléphone du salon');
  if (!settings.operatorEmail) missing.push('E-mail de contact');
  if (!settings.operatorName) missing.push('Nom complet de l\'opérateur (en russe)');
  if (!settings.operatorStatus || !settings.operatorInn) missing.push('Statut (ИП / самозанятый) et ИНН');
  if (settings.operatorStatus === 'ИП' && !settings.operatorOgrnip) missing.push('ОГРНИП (obligatoire pour un ИП)');
  box.hidden = !missing.length;
  $('setupAlertList').innerHTML = missing.map((m) => `<li>${esc(m)}</li>`).join('');
}

/* Tableau de bord : réservations en attente d'acompte, les plus proches d'abord, avec le bouton de confirmation. */
function renderToConfirm() {
  const card = $('toConfirmCard');
  if (!card) return;
  const pending = bookings
    .filter((b) => b.status === 'pending')
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  card.hidden = !pending.length && !adminSubs.some((x) => x.status === 'pending');
  $('toConfirmCount').textContent = pending.length;
  const list = $('toConfirmList');
  list.innerHTML = '';
  pending.forEach((b) => {
    const div = document.createElement('div');
    div.className = 'upcoming-item to-confirm-item';
    const signaled = b.clientPaidAt ? '<span class="status-pill pending">Virement signalé</span>' : '';
    div.innerHTML = `
      <div>
        <strong>${formatDateAdmin(b.date)} · ${esc(b.time)}</strong> ${signaled}
        <div class="small">${esc(b.name || 'Client')} · <a href="tel:${esc(normalizePhone(b.phone) || '')}">${esc(b.phone)}</a>${b.serviceName ? ' · ' + esc(b.serviceName) : ''}</div>
      </div>
      <button class="btn btn-primary btn-sm js-confirm" type="button">Acompte reçu</button>`;
    div.querySelector('.js-confirm').addEventListener('click', () => adminConfirmDeposit(b));
    list.appendChild(div);
  });
  renderToConfirmSubs();
}

async function adminConfirmDeposit(b) {
  const amount = money(settings.depositAmount || 0);
  if (!confirmAction(`Acompte de ${amount} bien reçu de ${b.name || 'ce client'} (${b.phone}) ?\nLa réservation du ${b.date} à ${b.time} sera confirmée et le client prévenu.`)) return;
  try {
    await api('/api/admin/bookings/' + encodeURIComponent(b.id) + '/confirm', { method: 'POST' });
    toast('Réservation confirmée.', 'success');
    await loadAll();
    if (activePanel === 'dashboard') renderDashboard(); else renderAgenda();
  } catch (e) {
    toast(e.data?.error || 'Erreur de confirmation.', 'error');
  }
}

/* « Pas venu » : pas de tampon fidélité, pas de bonus parrain, acompte gardé par le salon (pas d'avoir). */
async function adminMarkNoShow(b, noShow) {
  const msg = noShow
    ? `${b.name || 'Ce client'} n'est pas venu le ${b.date} à ${b.time} ?\nLa visite ne comptera pas sur sa carte de fidélité et l'acompte reste au salon.`
    : `${b.name || 'Ce client'} est finalement venu ?\nLa visite comptera de nouveau sur sa carte de fidélité.`;
  if (!confirmAction(msg)) return;
  try {
    await api('/api/admin/bookings/' + encodeURIComponent(b.id) + '/no-show', { method: 'POST', body: JSON.stringify({ noShow }) });
    toast(noShow ? 'Marqué absent.' : 'Visite rétablie.', 'success');
    await loadAll();
    if (activePanel === 'dashboard') renderDashboard(); else renderAgenda();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

async function adminCancelBooking(id) {
  if (!confirmAction('Annuler cette réservation (annulation par le salon) ?\nSi l\'acompte a été payé, le client le garde en avoir pour sa prochaine réservation.')) return;
  try {
    const r = await api('/api/admin/bookings/' + id, { method: 'DELETE' });
    toast(r?.creditKept ? `Réservation annulée — ${money(r.creditKept)} gardés en avoir pour le client.` : 'Réservation annulée.', 'success');
    await loadAll();
    renderAgenda();
    renderDashboard();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

/* ── Clients ── */
async function renderClients() {
  if (!currentUser.isAdmin) return;
  loadAdminSubs();
  renderAccountsAdmin();
  try {
    clients = await api('/api/admin/clients');
    $('clientsCount').textContent = clients.length;
    filterClients($('clientSearch')?.value || '');
  } catch {
    $('clientsList').innerHTML = '<p class="small">Erreur chargement clients.</p>';
  }
}

/* Clients & inscrits : combien de clients, qui revient, qui est perdu, inscriptions Telegram */
async function renderAccountsAdmin() {
  const box = $('accStats');
  if (!box) return;
  let r;
  try { r = await api('/api/admin/accounts'); } catch { box.innerHTML = '<p class="small">Erreur chargement des statistiques.</p>'; return; }
  const S = r.summary;
  $('accountsCount').textContent = S.registered;
  $('accountsState').innerHTML = r.enabled
    ? `Connexion « Войти через Telegram » active${r.bot ? ' (robot @' + esc(r.bot) + ')' : ''}. Facultative pour réserver.`
    : 'Connexion Telegram inactive : le robot Telegram n\u2019est pas configuré ou injoignable.';
  const tile = (v, label, sub = '') => `<div class="acc-tile"><div class="acc-val">${v}</div><div class="acc-label">${label}</div>${sub ? `<div class="acc-sub">${sub}</div>` : ''}</div>`;
  box.innerHTML = [
    tile(S.clients, 'Clients au total', 'au moins 1 réservation'),
    tile(S.registered, 'Inscrits Telegram', `${S.registeredShare}\u00A0% des clients`),
    tile(S.newThisMonth, 'Nouveaux ce mois', `${S.signupsThisMonth} inscription${S.signupsThisMonth > 1 ? 's' : ''}`),
    tile(S.loyal, 'Fidèles', '3 visites ou plus'),
    tile(S.active, 'Actifs', 'visite < 60 j ou RDV à venir'),
    tile(S.lost, 'Perdus', 'plus de 90 j sans visite'),
    tile(S.reminders30, 'Rappels Telegram', `30 derniers jours · ${S.remindersBooked} ont réservé`),
    tile(Number(settings.comebackDays ?? 25) ? `${settings.comebackDays ?? 25}\u00A0j` : 'Off', 'Délai du rappel', 'réglable dans Paramètres'),
  ].join('');
  const max = Math.max(1, ...r.months.map((m) => Math.max(m.newClients, m.signups)));
  const label = (key) => new Date(key + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
  $('accMonths').innerHTML = `<div class="acc-legend small"><span class="dot dot-new"></span>Nouveaux clients <span class="dot dot-sign"></span>Inscriptions</div>` +
    r.months.map((m) => `
      <div class="acc-month">
        <span class="acc-mlabel">${esc(label(m.month))}</span>
        <span class="acc-bars">
          <span class="acc-bar bar-new" style="width:${(m.newClients / max) * 100}%"></span>
          <span class="acc-bar bar-sign" style="width:${(m.signups / max) * 100}%"></span>
        </span>
        <span class="acc-mval">${m.newClients}\u00A0/\u00A0${m.signups}</span>
      </div>`).join('');
  const list = $('accountsList');
  if (!r.accounts.length) { list.innerHTML = '<p class="small">Aucun inscrit pour l\u2019instant.</p>'; return; }
  list.innerHTML = '';
  r.accounts.forEach((a) => {
    const row = document.createElement('div');
    row.className = 'client-row';
    row.innerHTML = `
      <div class="client-row-main">
        <div class="client-row-name">${esc(a.name || 'Client')}${a.username ? ` <span class="small">@${esc(a.username)}</span>` : ''}</div>
        <div class="client-row-meta"><span class="client-row-phone">${esc(a.phone)}</span><span>Inscrit le\u00A0${esc(clientDate(a.createdAt))}</span>${a.lastVisit ? `<span>Dernière visite\u00A0: ${esc(clientDate(a.lastVisit))}</span>` : ''}${a.remindedAt ? `<span>Rappel\u00A0: ${esc(clientDate(a.remindedAt))}</span>` : ''}${a.remindersOff ? '<span>🔕 rappels coupés</span>' : ''}${a.blocked ? '<span>robot bloqué</span>' : ''}</div>
      </div>
      <span class="client-visits">${a.visits}\u00A0visite${a.visits > 1 ? 's' : ''}</span>`;
    row.addEventListener('click', () => {
      const c = clients.find((x) => x.phone === a.phone);
      if (c) { showClientDetail(c); $('clientDetailCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); } else toast('Ce client n\u2019a pas encore réservé.', 'info');
    });
    list.appendChild(row);
  });
}

/* « 2026-12-09 » → « 9 déc. » (année affichée seulement si ce n'est pas l'année en cours) */
function clientDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '—';
  const d = new Date(iso.slice(0, 10) + 'T12:00:00');
  const opts = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('fr-FR', opts);
}

function clientBadges(c) {
  const b = [];
  if (c.account) b.push(`<span class="cbadge cbadge-tg">${brandIcon('telegram', 12)} Inscrit${c.account.username ? ' · @' + esc(c.account.username) : ''}</span>`);
  const sub = (c.subscriptions || []).find((x) => x.status === 'active');
  if (sub) b.push(`<span class="cbadge cbadge-sub">${icon('ticket', 12)} Abonné · ${sub.remaining}/${sub.visits}</span>`);
  else if ((c.subscriptions || []).some((x) => x.status === 'pending')) b.push(`<span class="cbadge cbadge-wait">${icon('ticket', 12)} Abonnement à payer</span>`);
  const L = c.fidelity?.loyalty;
  if (L?.enabled && L.rewardsAvailable) b.push(`<span class="cbadge cbadge-gift">${icon('gift', 12)} −${L.percent} % dispo</span>`);
  else if (L?.enabled && L.stamps) b.push(`<span class="cbadge">${icon('award', 12)} ${L.stamps}/${L.every}</span>`);
  if (c.fidelity?.referral?.available) b.push(`<span class="cbadge cbadge-gift">${icon('users', 12)} bonus parrain</span>`);
  if (c.fidelity?.noShows) b.push(`<span class="cbadge cbadge-warn">${c.fidelity.noShows} absence${c.fidelity.noShows > 1 ? 's' : ''}</span>`);
  return b.length ? `<div class="client-badges">${b.join('')}</div>` : '';
}

function filterClients(query) {
  const list = $('clientsList');
  const q = query.toLowerCase().trim();
  const filtered = q
    ? clients.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
    : clients;

  list.innerHTML = '';
  if (!filtered.length) {
    list.innerHTML = '<p class="small">Aucun client trouvé.</p>';
    return;
  }

  filtered.forEach((c) => {
    const row = document.createElement('div');
    row.className = 'client-row';
    row.innerHTML = `
      <div class="client-row-main">
        <div class="client-row-name" title="${esc(c.name || 'Client')}">${esc(c.name || 'Client')}</div>
        <div class="client-row-meta"><span class="client-row-phone">${esc(c.phone)}</span><span>Dernière visite\u00A0: ${esc(clientDate(c.lastVisit))}</span></div>
        ${clientBadges(c)}
      </div>
      <span class="client-visits">${c.visits}\u00A0visite${c.visits > 1 ? 's' : ''}</span>`;
    row.addEventListener('click', () => showClientDetail(c));
    list.appendChild(row);
  });
}

function showClientDetail(client) {
  selectedClient = client;
  $('clientDetailCard').hidden = false;
  $('clientDetailName').textContent = client.name || 'Client';
  $('clientDetailPhone').textContent = client.phone + ' · ' + client.visits + ' visite(s)' + (client.email ? ' · ' + client.email : '')
    + ' · ' + (client.consentAt ? 'consentement le ' + new Date(client.consentAt).toLocaleDateString('fr-FR') : 'pas de consentement enregistré');
  if ($('clientNotes')) $('clientNotes').value = client.notes || '';
  renderClientFidelity(client);

  const hist = $('clientHistory');
  hist.innerHTML = client.history.map((h) => `
    <div class="history-item">
      <span>${formatDateAdmin(h.date)} à ${esc(h.time)}${h.serviceName ? ' — ' + esc(h.serviceName) : ''}${h.subscription ? ' · abonnement' : h.discount ? ' · ' + esc(adminDiscount[h.discount] || 'réduction') : ''}</span>
      <span class="status-pill ${h.status}">${h.status === 'confirmed' ? 'Confirmé' : 'En attente'}</span>
    </div>`).join('');

  $('clientDetailCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ── Admin : formules d'abonnement (Paramètres) ── */
function newPlanId() {
  return 'plan-' + Array.from(window.crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function renderPlansEditor(plans) {
  const box = $('plansEditor');
  if (!box) return;
  const services = settings.services || [];
  box.innerHTML = plans.length ? '' : '<p class="small">Aucune formule. Les clients ne voient pas la rubrique « Абонементы » tant qu\'aucune formule active n\'existe.</p>';
  plans.forEach((p) => {
    const div = document.createElement('div');
    div.className = 'plan-edit';
    div.dataset.id = p.id || newPlanId();
    div.innerHTML = `
      <div class="plan-edit-head">
        <input class="pe-name" type="text" maxlength="60" value="${esc(p.name || '')}" placeholder="Nom (en russe), ex. Стандарт" aria-label="Nom de la formule" />
        <label class="toggle-switch"><input class="pe-active" type="checkbox" ${p.active !== false ? 'checked' : ''} /> <span>Visible</span></label>
      </div>
      <div class="plan-edit-flags">
        <label class="toggle-switch"><input class="pe-priority" type="checkbox" ${p.priority ? 'checked' : ''} /> <span>Réservation prioritaire</span></label>
        <label class="toggle-switch"><input class="pe-promo" type="checkbox" ${p.promo ? 'checked' : ''} /> <span>Mettre en avant (fenêtre)</span></label>
      </div>
      <div class="plan-edit-grid">
        <label>Visites<input class="pe-visits" type="number" min="1" max="30" value="${p.visits ?? 4}" /></label>
        <label>Durée (jours)<input class="pe-days" type="number" min="7" max="365" value="${p.days ?? 30}" /></label>
        <label>Prix (₽)<input class="pe-price" type="number" min="0" step="100" value="${p.price ?? 0}" /></label>
      </div>
      <div class="small pe-label">Prestations incluses <span class="optional">(aucune cochée = toutes)</span></div>
      <div class="plan-edit-services">
        ${services.map((s) => `<label class="pe-svc"><input type="checkbox" value="${esc(s.id)}" ${(p.serviceIds || []).includes(s.id) ? 'checked' : ''} /> ${esc(s.name)} <span class="small">${money(s.price)}</span></label>`).join('')}
      </div>
      <div class="plan-edit-foot">
        <span class="small pe-preview"></span>
        <button type="button" class="btn btn-ghost btn-sm pe-remove">Supprimer</button>
      </div>`;
    const preview = () => {
      const plan = collectPlan(div);
      const regular = planRegularPrice(plan);
      const per = plan.visits ? Math.round(plan.price / plan.visits) : 0;
      div.querySelector('.pe-preview').textContent = `≈ ${money(per)} la visite` + (regular > plan.price ? ` · économie client ${money(regular - plan.price)}` : regular && plan.price >= regular ? ' · ⚠ pas moins cher que le prix normal' : '');
    };
    div.addEventListener('input', preview);
    div.addEventListener('change', preview);
    div.querySelector('.pe-remove').addEventListener('click', () => {
      if (confirmAction(`Supprimer la formule « ${collectPlan(div).name || 'sans nom'} » ?\nLes abonnements déjà vendus restent valables. Pensez à enregistrer.`)) div.remove();
    });
    box.appendChild(div);
    preview();
  });
}

function collectPlan(div) {
  return {
    id: div.dataset.id,
    name: div.querySelector('.pe-name').value.trim(),
    visits: Number(div.querySelector('.pe-visits').value) || 1,
    days: Number(div.querySelector('.pe-days').value) || 30,
    price: Number(div.querySelector('.pe-price').value) || 0,
    serviceIds: [...div.querySelectorAll('.pe-svc input:checked')].map((i) => i.value),
    active: div.querySelector('.pe-active').checked,
    priority: div.querySelector('.pe-priority').checked,
    promo: div.querySelector('.pe-promo').checked,
  };
}

/* Créneaux prioritaires : grille des heures du salon à cocher + délai d'ouverture à tous. */
function renderPriorityEditor() {
  const box = $('priorityEditor');
  if (!box) return;
  const pr = settings.priority || { slots: [], releaseHours: 24 };
  box.innerHTML = slotTimes().map((tm) => `<label class="prio-chip"><input type="checkbox" value="${tm}" ${pr.slots.includes(tm) ? 'checked' : ''} /><span>${tm}</span></label>`).join('');
  $('priorityRelease').value = String(pr.releaseHours ?? 24);
}
function collectPriority() {
  return {
    slots: [...document.querySelectorAll('#priorityEditor input:checked')].map((i) => i.value),
    releaseHours: Number($('priorityRelease')?.value ?? 24),
  };
}

function collectPlans() {
  return [...document.querySelectorAll('#plansEditor .plan-edit')].map(collectPlan);
}

function addPlanRow() {
  const plans = collectPlans();
  const s1 = (settings.services || [])[0];
  plans.push({ id: newPlanId(), name: '', visits: 4, days: 30, price: s1 ? Math.round((s1.price * 4 * 0.85) / 100) * 100 : 3000, serviceIds: s1 ? [s1.id] : [], active: true });
  renderPlansEditor(plans);
  document.querySelector('#plansEditor .plan-edit:last-child .pe-name')?.focus();
}

/* ── Admin : abonnements vendus (Clients + « À confirmer ») ── */
let adminSubs = [];
const SUB_STATUS = { pending: 'À payer', active: 'Actif', used: 'Terminé', expired: 'Expiré', unpaid: 'Non payé', cancelled: 'Annulé' };

async function loadAdminSubs() {
  if (!currentUser.isAdmin) return;
  try { adminSubs = await api('/api/admin/subscriptions'); } catch { adminSubs = []; }
  renderSubsAdmin();
  renderToConfirmSubs();
}

function subLine(x) {
  const tel = normalizePhone(x.phone) || '';
  return `<div class="sub-who"><strong>${esc(x.name || 'Client')}</strong> · <a href="tel:${esc(tel)}">${esc(x.phone)}</a></div>
    <div class="small">« ${esc(x.planName)} » · ${x.visits} visites / ${x.days} j · ${money(x.price)} · code <span class="mono">${esc(x.code)}</span></div>`;
}

function renderSubsAdmin() {
  const card = $('subsAdminCard');
  if (!card) return;
  const plans = settings.plans || [];
  card.hidden = !plans.length && !adminSubs.length;
  const pending = adminSubs.filter((x) => x.status === 'pending');
  const active = adminSubs.filter((x) => x.status === 'active').sort((a, b) => a.endsAt.localeCompare(b.endsAt));
  $('subsAdminCount').textContent = active.length;
  $('subsPending').innerHTML = pending.length ? `<h4 class="subs-h">À confirmer (${pending.length})</h4>` : '';
  pending.forEach((x) => {
    const div = document.createElement('div');
    div.className = 'sub-admin-item is-pending';
    div.innerHTML = `
      <div>${subLine(x)}
        <div class="small">${x.clientPaidAt ? '<span class="status-pill pending">Virement signalé</span>' : `Commandé le ${new Date(x.createdAt).toLocaleDateString('fr-FR')} · à payer avant ${new Date(x.payBy).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}</div>
      </div>
      <div class="sub-admin-actions">
        <button type="button" class="btn btn-primary btn-sm js-act">Paiement reçu</button>
        <button type="button" class="btn btn-ghost btn-sm js-cancel">Annuler</button>
      </div>`;
    div.querySelector('.js-act').addEventListener('click', () => adminActivateSub(x));
    div.querySelector('.js-cancel').addEventListener('click', () => adminCancelSub(x));
    $('subsPending').appendChild(div);
  });
  $('subsActive').innerHTML = `<h4 class="subs-h">En cours (${active.length})</h4>` + (active.length ? '' : '<p class="small">Aucun abonnement en cours.</p>');
  active.forEach((x) => {
    const div = document.createElement('div');
    div.className = 'sub-admin-item';
    const pct = Math.round((x.remaining / x.visits) * 100);
    div.innerHTML = `
      <div>${subLine(x)}
        <div class="sub-progress" aria-hidden="true"><span style="width:${pct}%"></span></div>
        <div class="small">Reste <strong>${x.remaining}/${x.visits}</strong> · jusqu'au ${formatDateAdmin(x.endsAt)}${x.extendedAt ? ' · <span class="cbadge">prolongé +14 j</span>' : ''}${x.linkedDevices ? '' : ' · <span class="sub-warn">pas encore relié au téléphone du client (donnez-lui le code)</span>'}</div>
      </div>
      <div class="sub-admin-actions"><button type="button" class="btn btn-ghost btn-sm js-cancel">Résilier</button></div>`;
    div.querySelector('.js-cancel').addEventListener('click', () => adminCancelSub(x));
    $('subsActive').appendChild(div);
  });
  const sel = $('saleSubPlan');
  if (sel) {
    const cur = sel.value;
    sel.innerHTML = plans.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} — ${p.visits} visites · ${money(p.price)}${p.active ? '' : ' (masquée)'}</option>`).join('');
    if (cur) sel.value = cur;
    $('saleSubBox').hidden = !plans.length;
  }
}

/* Abonnements à confirmer aussi sur le Tableau de bord, avec les acomptes. */
function renderToConfirmSubs() {
  const list = $('toConfirmList');
  const card = $('toConfirmCard');
  if (!list || !card) return;
  list.querySelectorAll('.to-confirm-sub').forEach((el) => el.remove());
  const pending = adminSubs.filter((x) => x.status === 'pending');
  pending.forEach((x) => {
    const div = document.createElement('div');
    div.className = 'upcoming-item to-confirm-item to-confirm-sub';
    div.innerHTML = `
      <div>
        <strong>Abonnement « ${esc(x.planName)} » · ${money(x.price)}</strong> ${x.clientPaidAt ? '<span class="status-pill pending">Virement signalé</span>' : ''}
        <div class="small">${esc(x.name || 'Client')} · <a href="tel:${esc(normalizePhone(x.phone) || '')}">${esc(x.phone)}</a></div>
      </div>
      <button class="btn btn-primary btn-sm" type="button">Paiement reçu</button>`;
    div.querySelector('button').addEventListener('click', () => adminActivateSub(x));
    list.appendChild(div);
  });
  const total = list.querySelectorAll('.to-confirm-item').length;
  card.hidden = total === 0;
  $('toConfirmCount').textContent = total;
}

async function adminActivateSub(x) {
  if (!confirmAction(`Paiement de ${money(x.price)} bien reçu de ${x.name || 'ce client'} (${x.phone}) ?\nL'abonnement « ${x.planName} » sera actif ${x.days} jours à partir d'aujourd'hui.`)) return;
  try {
    await api('/api/admin/subscriptions/' + encodeURIComponent(x.id) + '/activate', { method: 'POST' });
    toast('Abonnement activé.', 'success');
    await loadAdminSubs();
    if (activePanel === 'clients') renderClients();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

async function adminCancelSub(x) {
  const unit = Number(x.unitPrice) || 0;
  const refund = x.paidAt ? Math.max(0, x.price - x.used * unit) : 0;
  const msg = x.status === 'active'
    ? `Résilier l'abonnement « ${x.planName} » de ${x.name || x.phone} ?\n\nÀ rembourser au client : ${money(refund)}\n(${money(x.price)} payés − ${x.used} coupe(s) × ${money(unit)} au prix normal)\n\nLe remboursement se fait de votre côté (virement SBP).`
    : `Annuler la commande d'abonnement de ${x.name || x.phone} ?`;
  if (!confirmAction(msg)) return;
  try {
    const r = await api('/api/admin/subscriptions/' + encodeURIComponent(x.id) + '/cancel', { method: 'POST' });
    toast(r.refund ? `Abonnement résilié. À rembourser : ${money(r.refund)}.` : 'Abonnement annulé.', 'success');
    await loadAdminSubs();
    if (activePanel === 'clients') renderClients();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

async function adminSellSub() {
  const phone = normalizePhone($('saleSubPhone').value);
  clearFieldErrors();
  if (!phone) { showFieldError('saleSubPhone', 'Numéro de téléphone invalide.'); focusField('saleSubPhone'); return; }
  const plan = (settings.plans || []).find((p) => p.id === $('saleSubPlan').value);
  if (!plan) return;
  if (!confirmAction(`Créer l'abonnement « ${plan.name} » (${money(plan.price)}, payé au salon) pour ${phone} ?\nIl sera actif tout de suite.`)) return;
  try {
    const x = await api('/api/admin/subscriptions', { method: 'POST', body: JSON.stringify({ planId: plan.id, phone, name: $('saleSubName').value.trim() }) });
    $('saleSubPhone').value = '';
    $('saleSubName').value = '';
    toast(`Abonnement créé. Code à donner au client : ${x.code}`, 'success');
    alert(`Abonnement créé ✔\n\nCode à donner au client : ${x.code}\n\nSur le site, il touche « У меня уже есть абонемент » et saisit son numéro + ce code.`);
    await loadAdminSubs();
    renderClients();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

/* Fiche client : carte de fidélité, parrainage, avoir, abonnements. */
function renderClientFidelity(client) {
  const box = $('clientFidelity');
  if (!box) return;
  const f = client.fidelity;
  if (!f) { box.innerHTML = ''; return; }
  const L = f.loyalty;
  const stamps = Array.from({ length: L.every }, (_, i) => `<span class="stamp ${i < L.stamps ? 'on' : ''}">${i < L.stamps ? icon('check', 13) : ''}</span>`).join('');
  const parts = [];
  if (L.enabled) {
    parts.push(`
      <div class="bonus-block">
        <div class="bonus-title">${icon('award', 18)} Fidélité</div>
        <div class="stamps">${stamps}<span class="stamp reward ${L.rewardsAvailable ? 'on' : ''}">−${L.percent}%</span></div>
        <div class="small">${L.rewardsAvailable ? `<strong class="bonus-ready">−${L.percent} % disponible</strong> (appliqué automatiquement à sa prochaine réservation)` : `Encore ${L.every - L.stamps} visite(s) avant −${L.percent} %`}
          · ${L.totalVisits} visite(s) comptée(s) · ${L.rewardsUsed} réduction(s) utilisée(s)${f.noShows ? ` · <strong class="noshow-note">${f.noShows} absence(s) non comptée(s)</strong>` : ''}</div>
      </div>`);
  }
  if (f.referral.enabled && (f.referral.earned || f.referral.used)) {
    parts.push(`<div class="bonus-block"><div class="bonus-title">${icon('users', 18)} Parrainage</div>
      <div class="small">${f.referral.earned} ami(s) parrainé(s) · ${f.referral.available} bonus −${f.referral.percent} % disponible(s) · ${f.referral.used} utilisé(s)</div></div>`);
  }
  if (f.credit > 0) parts.push(`<div class="bonus-block"><div class="bonus-title">${icon('wallet', 18)} Avoir : ${money(f.credit)}</div></div>`);
  (client.subscriptions || []).forEach((x) => {
    parts.push(`<div class="bonus-block sub-block ${x.status === 'active' ? 'is-active' : ''}">
      <div class="bonus-title">${icon('ticket', 18)} Abonnement « ${esc(x.planName)} » <span class="status-pill ${x.status === 'active' ? 'confirmed' : 'pending'}">${SUB_STATUS[x.status] || x.status}</span></div>
      <div class="small">${x.status === 'active' || x.status === 'used' || x.status === 'expired' ? `Reste ${x.remaining}/${x.visits}${x.endsAt ? ` · jusqu'au ${formatDateAdmin(x.endsAt)}` : ''}` : `${money(x.price)} à payer`} · code <span class="mono">${esc(x.code)}</span></div>
    </div>`);
  });
  box.innerHTML = parts.join('');
}

/* Retrait du consentement (152-ФЗ) : efface nom, téléphone, email et notes du client. */
async function eraseClient() {
  if (!selectedClient || !currentUser.isAdmin) return;
  const msg = `Supprimer définitivement les données de ${selectedClient.name || 'ce client'} (${selectedClient.phone}) ?\n\n`
    + 'Nom, téléphone, email et notes seront effacés de toutes ses réservations. Ses avoirs et sa fidélité seront perdus. Action irréversible.';
  if (!confirmAction(msg)) return;
  try {
    const r = await api('/api/admin/clients/' + encodeURIComponent(selectedClient.phone), { method: 'DELETE' });
    toast(`Données supprimées (${r.count} réservation(s)).`, 'success');
    $('clientDetailCard').hidden = true;
    selectedClient = null;
    await loadAll();
    renderClients();
  } catch {
    toast('Erreur lors de la suppression.', 'error');
  }
}

async function saveClientNotes() {
  if (!selectedClient || !currentUser.isAdmin) return;
  try {
    await api('/api/admin/clients/' + encodeURIComponent(selectedClient.phone) + '/notes', {
      method: 'PUT',
      body: JSON.stringify({ notes: $('clientNotes').value }),
    });
    toast('Notes enregistrées.', 'success');
    await renderClients();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

async function exportAgenda() {
  if (!currentUser.isAdmin) return;
  try {
    const res = await fetch(API + '/api/admin/export/agenda', { headers: adminHeaders() });
    if (!res.ok) throw new Error('Export échoué');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'agenda-lk-studio.csv';
    a.click();
    toast('Agenda exporté.', 'success');
  } catch {
    toast('Erreur export CSV.', 'error');
  }
}

/* ── Settings & blocks ── */
function renderSettings() {
  if (!currentUser.isAdmin) return;
  $('setWorkCycle').value = `${settings.workDays ?? 2}-${settings.offDays ?? 2}`;
  $('setCycleAnchor').value = settings.cycleAnchor || '';
  renderCyclePreview();
  $('setOpen').value = minToHm(openMin());
  renderPlansEditor(settings.plans || []);
  renderPriorityEditor();
  $('setClose').value = minToHm(closeMin());
  loadClosures();
  $('setSlot').value = settings.slotIntervalMin ?? 30;
  $('setDeposit').value = settings.depositAmount ?? 0;
  $('adminComment').value = settings.adminComment || '';
  $('setSalonPhone').value = settings.salonPhone || '';
  $('setSalonAddress').value = settings.salonAddress || '';
  $('setSbpPhone').value = settings.sbpPhone || '';
  $('setSbpBank').value = settings.sbpBank || '';
  $('setSbpRecipient').value = settings.sbpRecipient || '';
  { const v = String(settings.depositHoldMin ?? 10); $('setDepositHold').value = [...$('setDepositHold').options].some((o) => o.value === v) ? v : '10'; }
  $('setCancelCutoff').value = settings.cancelCutoffMin ?? 60;
  { const v = String(settings.comebackDays ?? 25); const sel = $('setComebackDays'); if (![...sel.options].some((o) => o.value === v)) sel.add(new Option(`${v} jours après la visite`, v)); sel.value = v; }
  $('setBarberName').value = settings.barberName || '';
  $('setMapUrl').value = settings.mapUrl || '';
  $('setAboutText').value = settings.aboutText || '';
  $('setAboutTextFr').value = settings.aboutTextFr || '';
  $('setAboutTextEn').value = settings.aboutTextEn || '';
  $('setSocialTelegram').value = settings.socials?.telegram || '';
  $('setSocialVk').value = settings.socials?.vk || '';
  $('setSocialWhatsapp').value = settings.socials?.whatsapp || '';
  renderGalleryAdmin();
  $('setOperatorName').value = settings.operatorName || '';
  $('setOperatorStatus').value = ['самозанятый', 'ИП'].includes(settings.operatorStatus) ? settings.operatorStatus : '';
  $('setOperatorOgrnip').value = settings.operatorOgrnip || '';
  toggleOgrnip();
  $('setOperatorInn').value = settings.operatorInn || '';
  $('setPrivacyContact').value = settings.privacyContact || '';
  $('setOperatorEmail').value = settings.operatorEmail || '';
  const of = settings.offers || {};
  $('offFirstOn').checked = Boolean(of.firstVisit?.enabled);
  $('offFirstAmount').value = of.firstVisit?.amount ?? 100;
  $('offLoyaltyOn').checked = Boolean(of.loyalty?.enabled);
  $('offLoyaltyEvery').value = of.loyalty?.every ?? 5;
  $('offLoyaltyPercent').value = of.loyalty?.percent ?? 50;
  $('offReferralOn').checked = Boolean(of.referral?.enabled);
  $('offReferralPercent').value = of.referral?.percent ?? 15;
  if ($('setNotifications')) $('setNotifications').checked = settings.notificationsEnabled !== false;
  updateScheduleHints();
  renderBlockedList();
  renderNotificationsLog();
  api('/api/health').then((h) => {
    const el = $('telegramStatus');
    if (!el) return;
    el.textContent = h.telegram
      ? '📲 Alertes Telegram : actives (réservations, virements signalés, annulations, créneaux libérés).'
      : '📲 Alertes Telegram : non configurées — ajoutez TELEGRAM_BOT_TOKEN et TELEGRAM_CHAT_ID dans .env.';
    el.classList.toggle('is-on', Boolean(h.telegram));
  }).catch(() => {});
}

async function renderNotificationsLog() {
  const el = $('notificationsLog');
  if (!el || !currentUser.isAdmin) return;
  try {
    const log = await api('/api/admin/notifications');
    if (!log.length) {
      el.innerHTML = '<p class="small">Aucune notification envoyée.</p>';
      return;
    }
    el.innerHTML = log.map((n) => `
      <div class="notif-item status-${n.status || 'sent'}">
        <strong>${n.channel?.toUpperCase()}</strong> → ${n.to || '—'}
        <div>${n.subject || n.body || n.note || ''}</div>
        <div class="notif-meta">${n.at} · ${n.status}</div>
      </div>`).join('');
  } catch {
    el.innerHTML = '<p class="small">Journal indisponible.</p>';
  }
}

async function testNotification() {
  try {
    const { result } = await api('/api/admin/notifications/test', { method: 'POST' });
    if (result?.telegram?.ok) toast('Test envoyé — regardez Telegram.', 'success');
    else if (result?.telegram?.error) toast('Telegram : ' + result.telegram.error, 'error');
    else toast('Notification test enregistrée (voir journal).', 'success');
    renderNotificationsLog();
  } catch {
    toast('Erreur envoi test.', 'error');
  }
}

/* ── Fermetures exceptionnelles (admin) ── */
const CLOSURE_LABELS = { maladie: 'Maladie', travaux: 'Travaux / rénovation', conges: 'Congés', autre: 'Autre' };
let adminClosures = [];
async function loadClosures() {
  if (!currentUser.isAdmin) return;
  try { adminClosures = await api('/api/admin/closures'); } catch { adminClosures = []; }
  renderClosuresList();
}
function renderClosuresList() {
  const list = $('closuresList');
  if (!list) return;
  if (!adminClosures.length) { list.innerHTML = '<p class="small">Aucune fermeture prévue : le salon suit ses horaires habituels.</p>'; return; }
  const fmt = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long' });
  list.innerHTML = '';
  adminClosures.forEach((c) => {
    const div = document.createElement('div');
    div.className = 'blocked-item';
    const today = startOfDayISO(new Date());
    const now = c.from <= today ? '<span class="status-pill pending">En cours</span> ' : '';
    div.innerHTML = `
      <div class="blocked-item-info">
        <strong>${now}${c.from === c.to ? esc(fmt(c.from)) : `Du ${esc(fmt(c.from))} au ${esc(fmt(c.to))}`}</strong>
        <div class="small">${esc(CLOSURE_LABELS[c.reason] || 'Autre')}${c.message ? ' · « ' + esc(c.message) + ' »' : ''}</div>
      </div>
      <button class="btn btn-secondary btn-sm" type="button">Rouvrir</button>`;
    div.querySelector('button').addEventListener('click', () => removeClosure(c.id));
    list.appendChild(div);
  });
}
async function addClosure(from, to, reason, message) {
  if (!from) { toast('Choisissez la date de début.', 'error'); return; }
  try {
    const res = await api('/api/admin/closures', { method: 'POST', body: JSON.stringify({ from, to: to || from, reason, message }) });
    toast('Salon fermé sur cette période.', 'success');
    ['closureFrom', 'closureTo', 'closureMessage'].forEach((id) => { $(id).value = ''; });
    showClosureAffected(res.affected || []);
    await loadAll();
    await loadClosures();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}
/* Rendez-vous déjà pris pendant la fermeture : liste à prévenir (rien n'est annulé automatiquement). */
function showClosureAffected(list) {
  const box = $('closureAffected');
  if (!box) return;
  if (!list.length) { box.hidden = true; return; }
  const fmt = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  box.innerHTML = `<strong>${list.length} rendez-vous ${list.length > 1 ? 'sont prévus' : 'est prévu'} pendant cette fermeture.</strong>
    <p class="small">Prévenez ${list.length > 1 ? 'ces clients' : 'ce client'}, puis annulez depuis l'Agenda (l'acompte est alors gardé en avoir).</p>
    <ul>${list.map((b) => `<li>${esc(fmt(b.date))} · ${esc(b.time)} — ${esc(b.name || 'Client')} <a href="tel:${esc(normalizePhone(b.phone) || '')}">${esc(b.phone)}</a></li>`).join('')}</ul>`;
  box.hidden = false;
}
async function removeClosure(id) {
  if (!confirm('Rouvrir le salon sur cette période ? Les clients pourront de nouveau réserver.')) return;
  try {
    await api('/api/admin/closures/' + id, { method: 'DELETE' });
    toast('Salon rouvert.', 'success');
    $('closureAffected').hidden = true;
    await loadAll();
    await loadClosures();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

function renderBlockedList() {
  const list = $('blockedList');
  if (!list) return;
  list.innerHTML = '';
  if (!blockedSlots.length) {
    list.innerHTML = '<p class="small">Aucun créneau bloqué.</p>';
    return;
  }
  blockedSlots.forEach((b) => {
    const div = document.createElement('div');
    div.className = 'blocked-item';
    div.innerHTML = `
      <div class="blocked-item-info">
        <strong>${esc(b.date)}${b.time ? ' · ' + esc(b.time) : ' (journée entière)'}</strong>
        ${b.reason ? `<div class="small">${esc(b.reason)}</div>` : ''}
      </div>
      <button class="btn btn-danger btn-sm" type="button">Supprimer</button>`;
    div.querySelector('button').addEventListener('click', () => removeBlock(b.id));
    list.appendChild(div);
  });
}

async function addBlock() {
  const date = $('blockDate').value;
  const time = $('blockTime').value || null;
  const reason = $('blockReason').value.trim();
  if (!date) return toast('Choisissez une date.', 'error');

  try {
    await api('/api/admin/blocked-slots', {
      method: 'POST',
      body: JSON.stringify({ date, time, reason }),
    });
    toast('Créneau bloqué.', 'success');
    $('blockDate').value = '';
    $('blockTime').value = '';
    $('blockReason').value = '';
    blockedSlots = await api(currentUser.isAdmin ? '/api/admin/blocked-slots' : '/api/blocked-slots');
    renderBlockedList();
    renderCalendar();
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

async function removeBlock(id) {
  try {
    await api('/api/admin/blocked-slots/' + id, { method: 'DELETE' });
    blockedSlots = await api(currentUser.isAdmin ? '/api/admin/blocked-slots' : '/api/blocked-slots');
    renderBlockedList();
    renderCalendar();
    toast('Blocage supprimé.', 'info');
  } catch (e) {
    toast(e.data?.error || 'Erreur.', 'error');
  }
}

/* Aperçu des 14 prochains jours selon le cycle choisi (avant d'enregistrer) */
function renderCyclePreview() {
  const box = $('cyclePreview');
  if (!box) return;
  const [work, off] = ($('setWorkCycle').value || '2-2').split('-').map(Number);
  const anchorVal = $('setCycleAnchor').value;
  $('cycleAnchorGroup').hidden = off === 0;
  const warn = settings.cycleAnchorAuto && off > 0
    ? `<p class="cycle-warn">⚠️ Date de départ fixée automatiquement au ${esc(formatDateAdmin(settings.cycleAnchor))}. Vérifiez qu'elle correspond à votre vrai 1er jour travaillé, puis enregistrez.</p>` : '';
  if (off > 0 && !anchorVal) { box.innerHTML = warn + '<p class="cycle-warn">Choisissez le 1er jour travaillé pour voir le planning.</p>'; return; }
  const anchor = new Date((anchorVal || '2026-01-01') + 'T12:00:00');
  const cycle = work + off;
  const days = [];
  const d = new Date(); d.setHours(12, 0, 0, 0);
  for (let i = 0; i < 14; i++, d.setDate(d.getDate() + 1)) {
    const diff = Math.round((d - anchor) / 86400000);
    const open = off === 0 || (((diff % cycle) + cycle) % cycle) < work;
    const wd = d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
    days.push(`<span class="cday ${open ? 'open' : 'off'}" title="${open ? 'Travaillé' : 'Repos'}"><small>${esc(wd)}</small><b>${d.getDate()}</b></span>`);
  }
  box.innerHTML = `${warn}<div class="cycle-days">${days.join('')}</div>
    <p class="small cycle-legend"><span class="cday-dot open"></span> travaillé <span class="cday-dot off"></span> repos — 14 prochains jours</p>`;
}
document.addEventListener('DOMContentLoaded', () => {
  $('setWorkCycle')?.addEventListener('change', renderCyclePreview);
  $('setCycleAnchor')?.addEventListener('input', renderCyclePreview);
});

async function saveSettings() {
  try {
    const [workDays, offDays] = ($('setWorkCycle').value || '2-2').split('-').map(Number);
    if (offDays > 0 && !$('setCycleAnchor').value) {
      toast('Indiquez le 1er jour travaillé du cycle.', 'error');
      $('setCycleAnchor').focus();
      return;
    }
    settings = await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        workDays,
        offDays,
        cycleAnchor: offDays > 0 ? $('setCycleAnchor').value : (settings.cycleAnchor || ''),
        openingTime: $('setOpen').value,
        closingTime: $('setClose').value,
        slotIntervalMin: parseInt($('setSlot').value, 10),
        depositAmount: parseFloat($('setDeposit').value),
        adminComment: $('adminComment').value,
        salonPhone: $('setSalonPhone').value,
        salonAddress: $('setSalonAddress').value,
        sbpPhone: $('setSbpPhone').value.trim(),
        sbpBank: $('setSbpBank').value.trim(),
        sbpRecipient: $('setSbpRecipient').value.trim(),
        depositHoldMin: parseInt($('setDepositHold').value, 10) || 10,
        cancelCutoffMin: Math.max(0, parseInt($('setCancelCutoff').value, 10) || 0),
        comebackDays: parseInt($('setComebackDays').value, 10) || 0,
        barberName: $('setBarberName').value.trim(),
        mapUrl: $('setMapUrl').value.trim(),
        aboutText: $('setAboutText').value.trim(),
        aboutTextFr: $('setAboutTextFr').value.trim(),
        aboutTextEn: $('setAboutTextEn').value.trim(),
        socials: {
          telegram: $('setSocialTelegram').value.trim(),
          vk: $('setSocialVk').value.trim(),
          whatsapp: $('setSocialWhatsapp').value.trim(),
        },
        operatorName: $('setOperatorName').value.trim(),
        operatorStatus: $('setOperatorStatus').value.trim(),
        operatorOgrnip: $('setOperatorStatus').value === 'ИП' ? $('setOperatorOgrnip').value.trim() : '',
        operatorInn: $('setOperatorInn').value.trim(),
        privacyContact: $('setPrivacyContact').value.trim(),
        operatorEmail: $('setOperatorEmail').value.trim(),
        plans: collectPlans(),
        priority: collectPriority(),
        offers: {
          firstVisit: { enabled: $('offFirstOn').checked, amount: Number($('offFirstAmount').value) },
          loyalty: { enabled: $('offLoyaltyOn').checked, every: Number($('offLoyaltyEvery').value), percent: Number($('offLoyaltyPercent').value) },
          referral: { enabled: $('offReferralOn').checked, percent: Number($('offReferralPercent').value) },
        },
        notificationsEnabled: $('setNotifications')?.checked ?? true,
      }),
    });
    updateScheduleHints();
    renderHero();
    updateDepositDisplay();
    updateSalonInfo();
    renderOffers();
    renderPlans();
    renderMySpace();
    schedulePromo();
    renderShowcase();
    const ignored = ['setMapUrl', 'setSocialTelegram', 'setSocialVk', 'setSocialWhatsapp']
      .filter((id) => $(id).value.trim() && !/^https:\/\//.test($(id).value.trim()));
    if (ignored.length) toast('Certains liens ont été ignorés : ils doivent commencer par https://', 'error');
    toast('Paramètres enregistrés.', 'success');
    // Rendez-vous déjà pris qui tombent maintenant sur un jour de repos : à prévenir / déplacer
    const conflicts = settings.scheduleConflicts || [];
    delete settings.scheduleConflicts;
    if (conflicts.length) {
      const lines = conflicts.slice(0, 8).map((c) => `• ${formatDateAdmin(c.date)} ${c.time} — ${c.name || 'client'} ${c.phone}`).join('\n');
      alert(`Attention : ${conflicts.length} rendez-vous tombe(nt) maintenant sur un jour de repos :\n\n${lines}${conflicts.length > 8 ? '\n…' : ''}\n\nIls restent dans l'agenda : prévenez ces clients ou reportez-les.`);
    }
    renderSettings();
    renderCalendar();
  } catch (e) {
    toast(e.data?.error || 'Erreur enregistrement.', 'error');
  }
}

/* ── Admin auth ── */
function openLoginModal() {
  $('loginModal').hidden = false;
  $('adminPassword').value = '';
  setTimeout(() => $('adminPassword').focus(), 100);
}

function closeLoginModal() {
  $('loginModal').hidden = true;
}

async function handleAdminLogin() {
  const password = $('adminPassword').value;
  if (!password) return;
  try {
    const { token } = await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    adminToken = token;
    localStorage.setItem(STORAGE.adminToken, token);
    currentUser.isAdmin = true;
    localStorage.setItem(STORAGE.user, JSON.stringify(currentUser));
    closeLoginModal();
    updateNavLock();
    updateStatusBadges();
    await loadAll(); // recharge la liste complète (réservée à l'admin)
    // L'admin arrive sur son tableau de bord (ou la page qu'il avait demandée), pas sur la page client.
    showPanel(panelAfterLogin || 'dashboard');
    panelAfterLogin = null;
    toast('Bienvenue dans l\'espace admin.', 'success');
  } catch (e) {
    toast(e.data?.error || 'Mot de passe incorrect.', 'error');
  }
}

function handleAdminLogout() {
  if (adminToken) {
    fetch(API + '/api/admin/logout', { method: 'POST', headers: adminHeaders() }).catch(() => {});
  }
  clearAdminSession();
  showPanel('reserve');
  loadAll(); // repasse en vue client (sans données personnelles)
  toast('Déconnexion admin.', 'info');
}

function updateStatusBadges() {
  $('statusBadge').textContent = t('online');
  const ab = $('adminBadge');
  if (currentUser.isAdmin) {
    ab.textContent = 'Admin';
    ab.hidden = false;
    $('adminLoginBtn').textContent = 'Déconnexion';
  } else {
    ab.hidden = true;
    $('adminLoginBtn').textContent = t('adminLogin');
  }
}

function hideLoader() {
  const loader = $('appLoader');
  if (loader) {
    loader.classList.add('hidden');
    setTimeout(() => loader.remove(), 500);
  }
}

/* Sélecteur de langue RU / EN / FR : menu déroulant accessible (clic, clavier, Échap, clic à côté). */
function initLangMenu() {
  const btn = $('langToggle');
  const menu = $('langMenu');
  if (!btn || !menu) return;
  const items = () => [...menu.querySelectorAll('[data-lang]')];
  const close = (focusBtn) => {
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (focusBtn) btn.focus();
  };
  const open = () => {
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    (items().find((i) => i.dataset.lang === window.LKi18n.getLang()) || items()[0]).focus();
  };
  btn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden ? open() : close(); });
  items().forEach((item) => item.addEventListener('click', () => {
    window.LKi18n.setLang(item.dataset.lang);
    close(true);
  }));
  menu.addEventListener('keydown', (e) => {
    const list = items();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
    else if (e.key === 'Tab') close(false);
  });
  document.addEventListener('click', (e) => { if (!menu.hidden && !e.target.closest('.lang-switch')) close(false); });
}

/* ── Init ── */
/* Changement de langue : on réaffiche tout ce qui est construit en JavaScript. */
function refreshLanguage() {
  updateThemeLabel(document.documentElement.getAttribute('data-theme') || 'dark');
  updateStatusBadges();
  if (activePanel === 'reserve') $('pageTitle').textContent = currentUser.isAdmin ? 'Site client' : t('pageReserve');
  updateDepositDisplay();
  updateScheduleHints();
  updatePaymentModeHint();
  renderServices();
  renderOffers();
  renderPlans();
  renderMySpace();
  if (!$('subModal').hidden) renderSubModal();
  if (!$('reschedModal').hidden) renderReschedule();
  if (!$('promoModal').hidden) openPromo(true);
  renderPolicy();
  renderShowcase();
  renderSellerLine();
  renderFromPrice();
  updateSumService();
  renderPricing();
  renderCalendar();
  if (selectedDate) {
    $('selectedLabel').textContent = formatDateFR(startOfDayISO(selectedDate));
    $('sumDate').textContent = formatDateFR(startOfDayISO(selectedDate));
    renderSlotsForDate(selectedDate);
    if (selectedTime) {
      $('slotsContainer').querySelectorAll('.slot').forEach((el) => {
        if (el.dataset.time === selectedTime) el.classList.add('selected');
      });
    }
  }
  setBookingStep(bookingStep);
  checkCancelButton();
  if (!$('depositModal').hidden) renderDepositModal();
  renderHero();
}

/* Prochain créneau libre (mêmes règles que la grille des horaires), sur 60 jours au plus. */
/* Premier créneau libre d'un jour (null si le jour est complet ou fermé). Mêmes règles que la grille des horaires. */
function firstFreeTimeOn(iso, taken) {
  if (!isOpenDay(iso)) return null;
  const now = new Date();
  const isToday = iso === startOfDayISO(now);
  const nowHM = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  taken = taken || takenSlots();
  for (const time of slotTimes()) {
    if (isToday && time <= nowHM) continue;
    if (isSlotBlocked(iso, time) || taken.has(iso + ' ' + time) || priorityLocked(iso, time)) continue;
    return time;
  }
  return null;
}
function takenSlots() {
  return new Set(bookings.filter((b) => b.status !== 'cancelled').map((b) => b.date + ' ' + b.time));
}

function findNextFreeSlot() {
  const taken = takenSlots();
  const day = new Date(); day.setHours(12, 0, 0, 0);
  for (let i = 0; i < 60; i++, day.setDate(day.getDate() + 1)) {
    const iso = startOfDayISO(day);
    const time = firstFreeTimeOn(iso, taken);
    if (time) return { iso, time, offset: i };
  }
  return null;
}

/* « сегодня, 13:30 » / « завтра, 09:00 » / « пт, 11 дек., 09:00 » */
function slotWhenLabel(next) {
  if (next.offset === 0) return t('today');
  if (next.offset === 1) return t('tomorrow');
  return new Date(next.iso + 'T12:00:00').toLocaleDateString(window.LKi18n.locale(), { weekday: 'short', day: 'numeric', month: 'short' });
}

/* Accueil : fermeture en cours ou dans les 14 prochains jours (motif jamais affiché, seulement le message). */
function renderClosureNotice() {
  const el = $('closureNotice');
  if (!el) return;
  const today = startOfDayISO(new Date());
  const soon = new Date(); soon.setDate(soon.getDate() + 14);
  const c = (settings.closures || [])
    .filter((x) => x.to >= today && x.from <= startOfDayISO(soon))
    .sort((a, b) => a.from.localeCompare(b.from))[0];
  if (!c) { el.hidden = true; return; }
  const fmt = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString(window.LKi18n.locale(), { day: 'numeric', month: 'long' });
  const text = c.from <= today
    ? (c.to === today ? t('closureToday') : t('closureNow', fmt(c.to)))
    : (c.from === c.to ? t('closureOneDay', fmt(c.from)) : t('closureSoon', fmt(c.from), fmt(c.to)));
  el.innerHTML = icon('calendar') + `<span>${esc(text)}${c.message ? ' ' + esc(c.message) : ''}</span>`;
  el.hidden = false;
}

function renderHero() {
  renderClosureNotice();
  if ($('heroSub')) $('heroSub').textContent = welcomeMessage();
  const name = realSetting(settings.barberName);
  if ($('heroBarberName')) { $('heroBarberName').textContent = name || 'LK Studio'; }
  document.querySelector('.hx-portrait img')?.setAttribute('alt', name ? t('heroMasterAlt', name) : t('heroMaster'));
}

/* Message d'accueil : celui de l'admin, sinon le texte par défaut dans la langue choisie.
   L'ancien message par défaut (français) est remplacé par la traduction. */
function welcomeMessage() {
  const custom = (settings.adminComment || '').trim();
  const oldDefaults = ['Bienvenue — réservez votre créneau en quelques clics.', 'Добро пожаловать — запишитесь в пару кликов.'];
  if (!custom || oldDefaults.includes(custom)) return t('welcomeDefault');
  return custom;
}

/* ── Appli installable (PWA) ── */
let installPromptEvent = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function refreshInstallButton() {
  const btn = $('installAppBtn');
  if (!btn) return;
  btn.hidden = isStandalone() || currentUser.isAdmin || !(installPromptEvent || isIOS());
  if ($('installAppChip')) $('installAppChip').hidden = btn.hidden;
}
function initInstallApp() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPromptEvent = e; refreshInstallButton(); });
  window.addEventListener('appinstalled', () => { installPromptEvent = null; refreshInstallButton(); toast(t('installDone'), 'success'); });
  $('installAppChip')?.addEventListener('click', () => $('installAppBtn')?.click());
  $('installAppBtn')?.addEventListener('click', async () => {
    closeSidebar();
    if (installPromptEvent) {
      installPromptEvent.prompt();
      try { await installPromptEvent.userChoice; } catch { /* rien */ }
      installPromptEvent = null;
      refreshInstallButton();
    } else {
      $('installModal').hidden = false;
    }
  });
  $('installCloseBtn')?.addEventListener('click', () => { $('installModal').hidden = true; });
  $('installModal')?.addEventListener('click', (e) => { if (e.target.id === 'installModal') $('installModal').hidden = true; });
  refreshInstallButton();
}

async function init() {
  window.LKi18n.applyI18n();
  initInstallApp();
  if ($('openAppLink')) $('openAppLink').hidden = window.location.protocol !== 'file:';
  initTheme();
  setBookingStep(1);

  document.querySelectorAll('.nav-btn[data-panel], .bottom-nav-btn[data-panel]').forEach((btn) => {
    btn.addEventListener('click', () => handleNavClick(btn));
  });

  $('menuToggle')?.addEventListener('click', openSidebar);
  setInterval(() => {
    if ($('sidebar')?.classList.contains('open')) updateMenuDot();
    else checkCancelButton();
  }, 60000);
  $('sidebarBackdrop')?.addEventListener('click', closeSidebar);
  $('themeToggle')?.addEventListener('click', toggleTheme);
  $('prevMonth')?.addEventListener('click', () => { currentDate.setMonth(currentDate.getMonth() - 1); renderCalendar(); });
  $('nextMonth')?.addEventListener('click', () => { currentDate.setMonth(currentDate.getMonth() + 1); renderCalendar(); });
  $('wizardNext')?.addEventListener('click', wizardNext);
  $('wizardBack')?.addEventListener('click', wizardBack);
  $('payBtn')?.addEventListener('click', handlePay);
  $('confirmCloseBtn')?.addEventListener('click', closeConfirmationModal);
  $('adminLoginBtn')?.addEventListener('click', () => currentUser.isAdmin ? handleAdminLogout() : openLoginModal());
  // Connexion du personnel : depuis le menu latéral ou le pied de page (plus dans la barre du haut des clients)
  const openStaffLogin = () => { closeSidebar(); openLoginModal(); };
  $('staffLoginBtn')?.addEventListener('click', openStaffLogin);
  $('footerStaffLogin')?.addEventListener('click', openStaffLogin);
  $('loginSubmit')?.addEventListener('click', handleAdminLogin);
  $('loginCancel')?.addEventListener('click', closeLoginModal);
  $('saveSettings')?.addEventListener('click', saveSettings);
  $('addBlockBtn')?.addEventListener('click', addBlock);
  $('clientSearch')?.addEventListener('input', (e) => filterClients(e.target.value));
  $('closeClientDetail')?.addEventListener('click', () => { $('clientDetailCard').hidden = true; });
  $('saveClientNotes')?.addEventListener('click', saveClientNotes);
  $('eraseClientBtn')?.addEventListener('click', eraseClient);
  $('heroBookBtn')?.addEventListener('click', goToBooking);
  $('linkSubBtn')?.addEventListener('click', () => openSubModal({ view: 'link' }));
  $('addPlanBtn')?.addEventListener('click', addPlanRow);
  $('saleSubBtn')?.addEventListener('click', adminSellSub);
  $('subCloseBtn')?.addEventListener('click', closeSubModal);
  $('reschedCloseBtn')?.addEventListener('click', closeReschedule);
  $('reschedModal')?.addEventListener('click', (e) => { if (e.target.id === 'reschedModal') closeReschedule(); });
  $('promoLater')?.addEventListener('click', closePromo);
  $('promoClose')?.addEventListener('click', closePromo);
  $('promoModal')?.addEventListener('click', (e) => { if (e.target.id === 'promoModal') closePromo(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('promoModal').hidden) closePromo(); });
  $('subModal')?.addEventListener('click', (e) => { if (e.target.id === 'subModal') closeSubModal(); });
  $('stepServiceBtn')?.addEventListener('click', () => $('servicesSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $('serviceLockBtn')?.addEventListener('click', goToBooking);
  $('stickyBookBtn')?.addEventListener('click', goToBooking);
  watchCtaVisibility();
  $('galleryInput')?.addEventListener('change', (e) => uploadGallery([...e.target.files]));
  $('lightboxClose')?.addEventListener('click', closeLightbox);
  $('lightbox')?.addEventListener('click', (e) => { if (e.target.id === 'lightbox') closeLightbox(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('lightbox').hidden) closeLightbox();
    else if ($('sidebar').classList.contains('open')) { closeSidebar(); $('menuToggle')?.focus(); }
  });
  $('consentInput')?.addEventListener('change', (e) => e.target.closest('.consent-check')?.classList.remove('is-error'));
  $('exportAgenda')?.addEventListener('click', exportAgenda);
  document.querySelectorAll('.agenda-filter').forEach((btn) => btn.addEventListener('click', () => {
    agendaFilter = btn.dataset.filter;
    renderAgenda();
  }));
  $('setupAlertBtn')?.addEventListener('click', () => { showPanel('settings'); setTimeout(() => $('setOperatorName')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300); });
  $('testNotification')?.addEventListener('click', testNotification);
  $('refreshNotifications')?.addEventListener('click', renderNotificationsLog);
  $('retryConnection')?.addEventListener('click', async () => {
    const b = $('retryConnection');
    b.disabled = true;
    b.classList.add('is-loading');
    await loadAll();
    b.disabled = false;
    b.classList.remove('is-loading');
  });
  // Connexion perdue / retrouvée sur le téléphone
  window.addEventListener('offline', () => showConnectionError(t('noInternet'), 'offline'));
  window.addEventListener('online', () => loadAll());
  $('adminPassword')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleAdminLogin(); });
  $('depositPaidBtn')?.addEventListener('click', handleMarkPaid);
  $('depositCloseBtn')?.addEventListener('click', closeDepositModal);
  $('depositCancelBtn')?.addEventListener('click', async () => {
    if (depositBooking && await handleCancel(depositBooking.id)) closeDepositModal();
  });
  initLangMenu();
  $('tgFillBtn')?.addEventListener('click', openTgLogin);
  $('tgCloseBtn')?.addEventListener('click', closeTgModal);
  $('tgModal')?.addEventListener('click', (e) => { if (e.target.id === 'tgModal') closeTgModal(); });
  $('tgOpenLink')?.addEventListener('click', (e) => { if ($('tgOpenLink').getAttribute('aria-disabled') === 'true') { e.preventDefault(); if (!tgLogin) openTgLogin(); } });
  // Retour depuis Telegram : vérification immédiate, sans attendre le prochain tour
  document.addEventListener('visibilitychange', () => { if (!document.hidden && tgLogin) checkTgLogin(); });
  $('addClosureBtn')?.addEventListener('click', () => addClosure($('closureFrom').value, $('closureTo').value, $('closureReason').value, $('closureMessage').value.trim()));
  $('closeTodayBtn')?.addEventListener('click', () => {
    if (confirm('Fermer le salon aujourd\'hui ? Les clients ne pourront plus réserver pour aujourd\'hui.')) {
      const today = startOfDayISO(new Date());
      addClosure(today, today, $('closureReason').value, $('closureMessage').value.trim());
    }
  });
  $('closureFrom')?.addEventListener('change', () => { if (!$('closureTo').value || $('closureTo').value < $('closureFrom').value) $('closureTo').value = $('closureFrom').value; });
  // Une erreur disparaît dès que le client corrige le champ
  ['phoneInput', 'emailInput', 'referrerInput'].forEach((id) => $(id)?.addEventListener('input', () => clearFieldError(id)));
  $('consentInput')?.addEventListener('change', () => clearFieldError('consentInput'));
  $('setOperatorStatus')?.addEventListener('change', toggleOgrnip);
  document.addEventListener('lk:lang', refreshLanguage);

  updateNavLock();
  updateStatusBadges();
  showPanel('reserve');

  await loadAll();
  refreshAccount();
  // Session admin encore valide au rechargement : tableau de bord directement.
  if (currentUser.isAdmin && activePanel === 'reserve') showPanel('dashboard');
  await handlePaymentReturn();
  handleEntryLinks();
  hideLoader();

  setInterval(loadAll, 30000);
}

document.addEventListener('DOMContentLoaded', init);
