/* Page 404 : adresse inconnue → vraie réponse « introuvable » (code 404, noindex),
   aux couleurs du salon, avec un chemin clair vers l'accueil et la réservation.
   Langue : ?lang=, sinon le choix enregistré sur le site (lk_lang), sinon russe. */
const { normalizePhone } = require('./locale');

const TEXT = {
  ru: {
    title: 'Страница не найдена',
    lead: 'Такой страницы нет: возможно, ссылка устарела или в адресе опечатка.',
    home: 'На главную',
    book: 'Записаться',
    call: 'Позвонить',
  },
  en: {
    title: 'Page not found',
    lead: 'This page doesn’t exist: the link may be outdated or the address mistyped.',
    home: 'Home page',
    book: 'Book now',
    call: 'Call us',
  },
  fr: {
    title: 'Page introuvable',
    lead: 'Cette page n’existe pas : le lien est peut-être ancien ou l’adresse mal saisie.',
    home: 'Accueil',
    book: 'Réserver',
    call: 'Appeler',
  },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function notFoundPage(settings = {}, lang = 'ru') {
  const L = TEXT[lang] ? lang : 'ru';
  const tx = TEXT[L];
  const phone = String(settings.salonPhone || '').trim();
  const tel = /x{3}|0{3}-0{2}-0{2}/i.test(phone) ? '' : normalizePhone(phone);
  return `<!doctype html>
<html lang="${L}"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>404 — ${esc(tx.title)} · LK Studio</title>
<meta name="robots" content="noindex" />
<meta name="theme-color" content="#0f0f0f" />
<link rel="icon" href="/assets/favicon-dark-64.png?v=4" type="image/png" sizes="96x96" />
<link rel="icon" href="/favicon.ico?v=4" sizes="32x32" />
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png?v=4" />
<script>
  (function () {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      var l = ${JSON.stringify(L)} === 'ru' && !q ? localStorage.getItem('lk_lang') : null;
      if (l && l !== 'ru' && ${JSON.stringify(Object.keys(TEXT))}.indexOf(l) > -1) { location.replace(location.pathname + '?lang=' + l); return; }
      var th = localStorage.getItem('lk_theme');
      if (th === 'light' || th === 'dark') document.documentElement.setAttribute('data-theme', th);
    } catch (e) {}
  })();
</script>
<style>
  @font-face{font-family:Manrope;src:url("/fonts/manrope.woff") format("woff");font-weight:400 800;font-display:swap}
  @font-face{font-family:Cormorant;src:url("/fonts/cormorant.woff") format("woff");font-weight:500 700;font-display:swap}
  :root{--bg:#0f0f0f;--text:#e8e6e1;--muted:rgba(232,230,225,.68);--gold:#d4af37;--line:rgba(255,255,255,.12);--glass:rgba(255,255,255,.05)}
  [data-theme="light"]{--bg:#f6f3ec;--text:#1c1a17;--muted:rgba(28,26,23,.66);--gold:#8a6a12;--line:rgba(0,0,0,.12);--glass:rgba(255,255,255,.7)}
  *{box-sizing:border-box}
  html,body{height:100%}
  body{margin:0;background:radial-gradient(120% 80% at 50% 0%,rgba(212,175,55,.12),transparent 60%),var(--bg);color:var(--text);
    font:16px/1.55 Manrope,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;justify-content:center;
    padding:24px max(20px,env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left))}
  main{width:100%;max-width:440px;text-align:center;padding:36px 24px 28px;border:1px solid var(--line);border-radius:24px;background:var(--glass);
    backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
  .mark{width:64px;height:64px;object-fit:contain;display:block;margin:0 auto 10px}
  .mark-light{display:none} [data-theme="light"] .mark-dark{display:none} [data-theme="light"] .mark-light{display:block}
  .code{font-family:Cormorant,Georgia,serif;font-weight:600;font-size:4.5rem;line-height:1;color:var(--gold);letter-spacing:.02em;margin:6px 0 4px}
  h1{font-family:Cormorant,Georgia,serif;font-weight:600;font-size:1.7rem;line-height:1.2;margin:0 0 10px}
  p{margin:0 auto 26px;color:var(--muted);max-width:34ch;text-wrap:balance}
  .actions{display:flex;flex-direction:column;gap:10px}
  .btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:0 24px;border-radius:14px;font-weight:700;
    font-size:1rem;text-decoration:none;border:1px solid var(--line);color:var(--text);background:transparent}
  .btn-primary{border:0;color:#1a1408;background:linear-gradient(135deg,#f0d77a,#d4af37 55%,#b8902a)}
  .btn:focus-visible{outline:3px solid var(--gold);outline-offset:3px}
  .btn svg{width:18px;height:18px}
  .btn{white-space:nowrap}
  .row{display:flex;gap:10px} .row .btn{flex:1 1 0;min-width:0;padding:0 14px}
  @media (max-width:360px){.row{flex-direction:column}}
  @media (min-width:481px){main{padding:44px 40px 36px}}
  @media (max-height:640px){body{padding-top:16px;padding-bottom:16px} main{padding:24px 20px 20px} .mark{width:48px;height:48px;margin-bottom:4px} .code{font-size:3.4rem} h1{font-size:1.45rem} p{margin-bottom:18px}}
</style></head><body>
<main>
  <img class="mark mark-dark" src="/assets/mark-gold.png" alt="LK Studio" width="64" height="64" />
  <img class="mark mark-light" src="/assets/mark-tricolor-v2.png" alt="" width="64" height="57" />
  <div class="code" aria-hidden="true">404</div>
  <h1>${esc(tx.title)}</h1>
  <p>${esc(tx.lead)}</p>
  <div class="actions">
    <a class="btn btn-primary" href="/?book=1${L !== 'ru' ? '&amp;lang=' + L : ''}">${esc(tx.book)}</a>
    <div class="row">
      <a class="btn" href="/">${esc(tx.home)}</a>
      ${tel ? `<a class="btn" href="tel:${esc(tel)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>${esc(tx.call)}</a>` : ''}
    </div>
  </div>
</main>
</body></html>`;
}

module.exports = { notFoundPage, NOT_FOUND_LANGS: Object.keys(TEXT) };
