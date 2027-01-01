require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const payments = require('./lib/payments');
const notifications = require('./lib/notifications');
const schedule = require('./lib/schedule');
const { salonDateISO, salonTimeHM, minutesUntil, normalizePhone } = require('./lib/locale');
const offersLib = require('./lib/offers');
const subsLib = require('./lib/subscriptions');
const telegram = require('./lib/telegram');
const accountsLib = require('./lib/accounts');
const comeback = require('./lib/comeback');
const alerts = require('./lib/alerts');
const legal = require('./lib/legal');
const { notFoundPage, NOT_FOUND_LANGS } = require('./lib/notfound');
const { seedDataFile, dataFile } = require('./lib/paths');

const PORT = process.env.PORT || 3000;
// Aucun mot de passe par défaut : l'espace admin reste fermé tant que ADMIN_PASSWORD n'est pas défini.
const ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
const WEAK_PASSWORDS = new Set(['admin123', 'admin', 'password', '123456']);
const ADMIN_ENABLED = ADMIN_PASSWORD.length >= 8 && !WEAK_PASSWORDS.has(ADMIN_PASSWORD.toLowerCase());
const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // session admin : 12 h
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000; // blocage 15 min après 5 échecs
const DATA_FILE = seedDataFile('store.json');

// Mode de paiement de l'acompte :
//  - 'stripe'    : clés Stripe présentes (paiement carte en ligne)
//  - 'simulated' : PAYMENT_SIMULATION=true (tests uniquement, aucune somme encaissée)
//  - 'manual'    : par défaut — virement SBP, l'admin confirme à réception
function paymentMode() {
  if (payments.isStripeEnabled()) return 'stripe';
  if (process.env.PAYMENT_SIMULATION === 'true') return 'simulated';
  return 'manual';
}

const app = express();
app.set('trust proxy', 1); // IP réelle derrière l'hébergeur (Render…)
app.disable('x-powered-by');
app.use(cors());
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const adminTokens = new Map(); // token -> date d'expiration
const loginAttempts = new Map(); // ip -> { fails, lockedUntil }

function isValidAdminToken(token) {
  if (!token) return false;
  const exp = adminTokens.get(token);
  if (!exp) return false;
  if (exp < Date.now()) {
    adminTokens.delete(token);
    return false;
  }
  return true;
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/* Le client prouve qu'une réservation est la sienne avec son identifiant privé (userId). */
function ownsBooking(booking, userId) {
  return Boolean(booking && userId && booking.userId && safeEqual(booking.userId, userId));
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function readStore() {
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  const data = JSON.parse(raw);
  if (!data.blockedSlots) data.blockedSlots = [];
  if (!data.closures) data.closures = [];
  if (!data.subscriptions) data.subscriptions = [];
  // Première fois : formule LK Club proposée + créneaux prioritaires du soir (18:00–21:00, ouverts à tous 24 h avant)
  if (!Array.isArray(data.settings.plans)) data.settings.plans = subsLib.defaultPlans(data.settings.services || []);
  // Ancienne formule par défaut jamais modifiée (2 coupes / 30 j / 1 600 ₽) → nouvelle LK Club (3 coupes / 60 j / 2 400 ₽)
  data.settings.plans.forEach((p) => {
    if (p.id === 'plan-lk-club' && p.visits === 2 && p.days === 30 && p.price === 1600) Object.assign(p, { visits: 3, days: 60, price: 2400 });
  });
  if (!data.settings.priority) data.settings.priority = { slots: ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00'], releaseHours: 24 };
  // Délai pour payer l'acompte SBP : passe une seule fois à 10 min ; ensuite, le choix fait dans l'admin est respecté
  if (!data.settings.depositHold10) { data.settings.depositHoldMin = 10; data.settings.depositHold10 = true; }
  // Horaires : format « HH:MM » (demi-heures possibles), repris des anciennes heures entières si besoin
  if (!data.settings.openingTime) data.settings.openingTime = schedule.toHM((Number(data.settings.openingHour ?? 9)) * 60);
  if (!data.settings.closingTime) data.settings.closingTime = schedule.toHM((Number(data.settings.closingHour ?? 19)) * 60);
  if (!data.clientNotes) data.clientNotes = {};
  if (!Array.isArray(data.accounts)) data.accounts = [];
  if (!data.settings.services) data.settings.services = [];
  // Valeurs d'exemple livrées avec le site : jamais affichées (pages légales, contacts).
  // Le téléphone d'exemple est remplacé par le numéro SBP, l'adresse d'exemple est vidée.
  if (/^\+7 900 000-00-00$/.test(String(data.settings.salonPhone || '').trim())) data.settings.salonPhone = data.settings.sbpPhone || '';
  if (/укажите в настройках/i.test(String(data.settings.salonAddress || ''))) data.settings.salonAddress = '';
  if (data.settings.workDays === undefined) {
    data.settings.workDays = data.settings.patternInterval === 1 ? 7 : 2;
    data.settings.offDays = data.settings.patternInterval === 1 ? 0 : 2;
  }
  return data;
}

/* Codes d'invitation « Приведи друга » : un code court par client, pour ne pas devoir donner son numéro.
   Gardés hors de settings (jamais envoyés au public). */
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function refCodeFor(store, phone) {
  if (!store.refCodes) store.refCodes = {};
  if (store.refCodes[phone]) return { code: store.refCodes[phone], created: false };
  const used = new Set(Object.values(store.refCodes));
  let code;
  do { code = 'LK-' + Array.from(crypto.randomBytes(5), (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join(''); } while (used.has(code));
  store.refCodes[phone] = code;
  return { code, created: true };
}
/* Champ « ami qui vous a invité » : numéro de téléphone OU code LK-XXXXX. Renvoie le téléphone du parrain, '' si vide, null si invalide. */
function resolveReferrer(store, raw) {
  const v = String(raw || '').trim();
  if (!v) return '';
  const m = v.toUpperCase().replace(/\s+/g, '').match(/^LK-?([A-Z2-9]{5})$/);
  if (m) {
    const code = 'LK-' + m[1];
    const hit = Object.entries(store.refCodes || {}).find(([, c]) => c === code);
    return hit ? hit[0] : 'code-inconnu';
  }
  return normalizePhone(v) || null;
}

// Écriture sûre : fichier temporaire écrit en entier et forcé sur le disque, puis remplacement
// atomique. Une coupure (panne, redémarrage) ne peut plus laisser un fichier à moitié écrit.
function writeStore(data) {
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeSync(fd, JSON.stringify(data, null, 2), null, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, DATA_FILE);
}

function purgeExpiredPending(store) {
  const now = Date.now();
  const before = store.bookings.length;
  const expired = [];
  store.bookings = store.bookings.filter((b) => {
    if (b.status !== 'pending' || !b.pendingUntil) return true;
    if (b.clientPaidAt) return true; // le client dit avoir payé : seul l'admin décide
    const keep = new Date(b.pendingUntil).getTime() >= now;
    if (!keep) expired.push(b);
    return keep;
  });
  if (store.bookings.length !== before) writeStore(store);
  expired.forEach((b) => alerts.expired(b, store.settings)); // alerte « créneau libéré »
  return store;
}

/* Fermetures en cours ou à venir, pour le site public : jamais le motif (peut être médical), seulement le message choisi. */
function publicClosures(store) {
  return (store.closures || []).filter((c) => c.to >= salonDateISO()).map((c) => ({ from: c.from, to: c.to, message: c.message || '' }));
}

function isPriorityLocked(store, date, time) {
  const pr = subsLib.normalizePriority(store.settings.priority);
  if (!pr.slots.includes(time)) return false;
  if (!subsLib.getPlans(store.settings).some((p) => p.active && p.priority)) return false; // aucune formule prioritaire : créneaux ouverts
  return minutesUntil(date, time) > pr.releaseHours * 60;
}

function isDayBlocked(store, date) {
  return store.blockedSlots.some((b) => b.date === date && !b.time);
}

function isSlotBlocked(store, date, time) {
  if (isDayBlocked(store, date)) return true;
  return store.blockedSlots.some((b) => b.date === date && b.time === time);
}

function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (!isValidAdminToken(token)) {
    return res.status(401).json({ error: 'Non autorisé' });
  }
  next();
}

function confirmBookingById(bookingId, paymentMeta = {}) {
  const store = readStore();
  const booking = store.bookings.find((b) => b.id === bookingId);
  if (!booking) return null;
  if (booking.status === 'confirmed') return booking;

  booking.status = 'confirmed';
  delete booking.pendingUntil;
  booking.confirmedAt = new Date().toISOString();
  Object.assign(booking, paymentMeta);
  if (!booking.paymentMethod) booking.paymentMethod = paymentMeta.paymentMethod || 'simulated';

  writeStore(store);

  if (store.settings.notificationsEnabled !== false) {
    notifications.notifyBooking('confirmation', booking, store.settings);
  }

  return booking;
}

/* Stripe webhook — raw body */
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const result = await payments.handleWebhook(
    req.body,
    req.headers['stripe-signature'],
    (id, meta) => Promise.resolve(confirmBookingById(id, meta))
  );
  if (!result.ok) return res.status(400).json(result);
  res.json({ received: true });
});

// Corps JSON : 100 ko partout, sauf l'envoi de photos (galerie) limité à 4 Mo.
const jsonSmall = express.json();
const jsonPhoto = express.json({ limit: '4mb' });
app.use((req, res, next) => (req.path === '/api/admin/gallery' ? jsonPhoto : jsonSmall)(req, res, next));
// Polices : fichiers qui ne changent jamais -> gardés 1 an en cache par le navigateur
/* Page d'accueil : les balises d'aperçu (Telegram, WhatsApp, VK) exigent l'adresse complète du site.
   PUBLIC_URL (ex. https://lk-studio.ru) en priorité ; sinon l'adresse demandée, nettoyée. */
const INDEX_FILE = path.join(__dirname, 'public', 'index.html');
let indexTemplate = null;
function siteUrl(req) {
  const env = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(env)) return env;
  const host = String(req.headers.host || '').toLowerCase();
  if (!/^[a-z0-9.-]+(:\d+)?$/.test(host)) return '';
  // Derrière nginx (https), le protocole d'origine arrive dans X-Forwarded-Proto (trust proxy activé)
  const fwd = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const https = fwd === 'https' || (!fwd && req.socket && req.socket.encrypted);
  return `${https ? 'https' : 'http'}://${host}`;
}
// Fiche « salon de coiffure » lisible par Yandex et Google (schema.org), tirée des réglages
function salonJsonLd(base) {
  const st = readStore().settings || {};
  const services = (st.services || []).filter((x) => x && x.name && Number(x.price) > 0);
  const prices = services.map((x) => Number(x.price));
  const so = st.socials || {};
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'HairSalon',
    name: 'LK Studio BarberShop',
    url: `${base}/`,
    image: `${base}/assets/og-image.jpg`,
    logo: `${base}/assets/app-icon-512.png`,
    telephone: st.salonPhone || undefined,
    address: st.salonAddress ? {
      '@type': 'PostalAddress',
      streetAddress: String(st.salonAddress).replace(/^\s*Волгоград,?\s*/i, ''),
      addressLocality: 'Волгоград',
      addressCountry: 'RU',
    } : undefined,
    priceRange: prices.length ? `${Math.min(...prices)}–${Math.max(...prices)} ₽` : undefined,
    currenciesAccepted: 'RUB',
    sameAs: [so.telegram, so.vk, so.whatsapp].filter(Boolean),
    makesOffer: services.map((x) => ({
      '@type': 'Offer',
      price: Number(x.price),
      priceCurrency: 'RUB',
      itemOffered: { '@type': 'Service', name: x.name },
    })),
  };
  // « < » échappé : le contenu ne peut pas fermer la balise <script> (sécurité)
  return `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
}
function sendIndex(req, res) {
  if (!indexTemplate || process.env.NODE_ENV !== 'production') indexTemplate = fs.readFileSync(INDEX_FILE, 'utf8');
  const base = siteUrl(req);
  let ld = '';
  try { ld = salonJsonLd(base); } catch { /* la page reste servie même si la fiche échoue */ }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(indexTemplate.replace(/__SITE_URL__/g, base).replace('<!--LD_JSON-->', ld));
}
// Pour les moteurs de recherche : quoi explorer, et la liste des pages
app.get('/robots.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteUrl(req)}/sitemap.xml\n`);
});
app.get('/sitemap.xml', (req, res) => {
  const base = siteUrl(req);
  const pages = [['/', '1.0'], ['/privacy', '0.3'], ['/soglasie', '0.3']];
  const body = pages.map(([p, pr]) => `  <url><loc>${base}${p}</loc><priority>${pr}</priority></url>`).join('\n');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

app.get('/', sendIndex);
app.get('/index.html', sendIndex);
app.use('/fonts', express.static(path.join(__dirname, 'public', 'fonts'), { maxAge: '365d', immutable: true }));
// Appli installable : bon type pour le manifeste, et le service worker toujours revérifié (mises à jour immédiates)
app.use((req, res, next) => {
  if (req.path === '/manifest.webmanifest') {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return res.end(fs.readFileSync(path.join(__dirname, 'public', 'manifest.webmanifest')));
  }
  if (req.path === '/sw.js') res.setHeader('Cache-Control', 'no-cache');
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

/* Photos de la galerie : stockées dans storage/gallery (hors git), servies sans exposer le reste du dossier. */
const GALLERY_DIR = path.dirname(dataFile('gallery/.keep'));
if (!fs.existsSync(GALLERY_DIR)) fs.mkdirSync(GALLERY_DIR, { recursive: true });
app.get('/gallery/:file', (req, res) => {
  const file = String(req.params.file || '');
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(file)) return res.status(404).end();
  const full = path.join(GALLERY_DIR, file);
  if (!fs.existsSync(full)) return res.status(404).end();
  const type = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[file.split('.').pop()];
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'public, max-age=604800');
  fs.createReadStream(full).pipe(res);
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    time: new Date().toISOString(),
    stripe: payments.isStripeEnabled(),
    notifications: Boolean(process.env.SMTP_HOST) ? 'smtp' : 'simulated',
    telegram: telegram.isEnabled(),
  });
});

app.get('/api/settings', (_req, res) => {
  const store = readStore();
  res.json({
    ...store.settings,
    stripeEnabled: payments.isStripeEnabled(),
    stripePublishableKey: payments.getPublishableKey(),
    paymentMode: paymentMode(),
    offers: offersLib.getOffers(store.settings),
    plans: subsLib.getPlans(store.settings),
    priority: subsLib.normalizePriority(store.settings.priority),
    scheduleLabel: schedule.cycleLabel(store.settings),
    closures: publicClosures(store),
    tgLogin: Boolean(telegram.isEnabled() && telegram.botUsername()),
  });
});

/* Aperçu du prix et de la réduction avant de réserver.
   La progression fidélité n'est montrée que si ce téléphone a déjà réservé depuis cet appareil. */
app.post('/api/offers/preview', (req, res) => {
  const body = req.body || {};
  const phone = normalizePhone(clean(body.phone, 30));
  const serviceId = clean(body.serviceId, 40);
  const userId = clean(body.userId, 100);
  const refRaw = clean(body.referrerPhone, 30);
  if (!phone || !serviceId) return res.status(400).json({ error: 'Champs requis manquants' });

  const store = purgeExpiredPending(readStore());
  const referrerPhone = resolveReferrer(store, refRaw);
  if (refRaw && !referrerPhone) return res.status(400).json({ error: 'Numéro du parrain invalide', field: 'referrer' });
  const offer = offersLib.computeOffer(store, { phone, serviceId, referrerPhone, today: salonDateISO() });
  if (!offer) return res.status(400).json({ error: 'Prestation inconnue' });

  const knownDevice = store.bookings.some((b) => b.phone === phone && ownsBooking(b, userId));
  const date = DATE_RE.test(clean(body.date, 10)) ? clean(body.date, 10) : salonDateISO();
  const sub = userId ? subsLib.findUsable(store, { phone, userId, serviceId, date, today: salonDateISO() }) : null;
  if (sub) {
    const v = subsLib.view(sub, store.bookings, salonDateISO());
    return res.json({
      price: offer.price, discount: null, total: 0, deposit: 0, credit: offer.credit, creditUsed: 0, payAtSalon: 0,
      referral: null, progress: knownDevice ? offer.progress : null,
      subscription: { planName: v.planName, remaining: v.remaining, visits: v.visits, endsAt: v.endsAt },
    });
  }
  res.json({
    price: offer.price,
    discount: offer.discount ? { type: offer.discount.type, percent: offer.discount.percent || null, amount: offer.discount.amount } : null,
    total: offer.total,
    deposit: offer.deposit,
    credit: offer.credit,
    creditUsed: offer.creditUsed,
    payAtSalon: offer.payAtSalon,
    referral: offer.referral,
    progress: knownDevice ? offer.progress : null,
  });
});

app.get('/api/blocked-slots', (_req, res) => {
  // La raison d'un blocage reste privée (admin seulement)
  res.json(readStore().blockedSlots.map(({ id, date, time }) => ({ id, date, time })));
});

app.get('/api/admin/blocked-slots', requireAdmin, (_req, res) => {
  res.json(readStore().blockedSlots);
});

app.get('/api/bookings', (req, res) => {
  const bookings = purgeExpiredPending(readStore()).bookings;
  const token = req.headers['x-admin-token'];

  if (token) {
    if (!isValidAdminToken(token)) return res.status(401).json({ error: 'Session admin expirée' });
    return res.json(bookings); // admin : liste complète
  }

  // Public : uniquement l'occupation des créneaux, sans nom / téléphone / email.
  // Le client voit en plus le détail de SES réservations (via son identifiant privé).
  const userId = clean(req.query.userId, 100);
  res.json(
    bookings
      .filter((b) => b.status !== 'cancelled' || ownsBooking(b, userId))
      .map((b) => (ownsBooking(b, userId)
        ? {
          id: b.id, userId: b.userId, date: b.date, time: b.time, status: b.status,
          serviceId: b.serviceId || null, serviceName: b.serviceName || null, phone: b.phone,
          pendingUntil: b.pendingUntil || null, clientPaidAt: b.clientPaidAt || null,
          price: b.price ?? null, discount: b.discount ? { type: b.discount.type, amount: b.discount.amount, percent: b.discount.percent || null } : null, total: b.total ?? null,
          creditUsed: b.creditUsed || 0, depositCredit: b.depositCredit || 0,
          subscription: b.subscriptionId ? (b.subscriptionName || true) : null,
          rescheduledCount: (b.rescheduled || []).length,
        }
        : { date: b.date, time: b.time, status: b.status }))
  );
});

app.get('/api/stats', requireAdmin, (_req, res) => {
  const store = purgeExpiredPending(readStore());
  const today = salonDateISO();
  const bookings = store.bookings;
  res.json({
    today: bookings.filter((b) => b.date === today && b.status === 'confirmed').length,
    pending: bookings.filter((b) => b.status === 'pending').length,
    confirmed: bookings.filter((b) => b.status === 'confirmed').length,
    total: bookings.length,
    upcoming: bookings
      .filter((b) => b.status === 'confirmed' && b.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
      .slice(0, 10),
  });
});

app.get('/api/stats/advanced', requireAdmin, (_req, res) => {
  const store = purgeExpiredPending(readStore());
  const bookings = store.bookings;
  const deposit = store.settings.depositAmount || 0;
  const monthStart = salonDateISO().slice(0, 8) + '01';

  const confirmed = bookings.filter((b) => b.status === 'confirmed');
  const confirmedMonth = confirmed.filter((b) => b.date >= monthStart);
  const cancelled = bookings.filter((b) => b.status === 'cancelled');

  const weekDays = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']; // admin en français
  const byWeekday = weekDays.map((label, i) => ({
    label,
    count: confirmed.filter((b) => new Date(b.date + 'T12:00:00').getDay() === i).length,
  }));

  const hourMap = {};
  confirmed.forEach((b) => {
    const h = b.time.slice(0, 2);
    hourMap[h] = (hourMap[h] || 0) + 1;
  });
  const hourDistribution = Object.entries(hourMap)
    .map(([hour, count]) => ({ hour: hour + ':00', count }))
    .sort((a, b) => a.hour.localeCompare(b.hour));
  const peak = hourDistribution.reduce((best, cur) => (cur.count > (best?.count || 0) ? cur : best), null);

  const phonesSeen = new Set();
  let newClientsMonth = 0;
  confirmedMonth.forEach((b) => {
    const prior = confirmed.some((x) => x.phone === b.phone && x.date < monthStart);
    if (!prior && !phonesSeen.has(b.phone)) {
      phonesSeen.add(b.phone);
      newClientsMonth++;
    }
  });

  const stripeRevenue = confirmedMonth
    .filter((b) => b.paymentMethod === 'stripe')
    .reduce((sum, b) => sum + (b.paidAmount || deposit), 0);

  res.json({
    revenueMonth: confirmedMonth.length * deposit,
    stripeRevenue,
    cancelled: cancelled.length,
    weekDays: byWeekday,
    hourPeak: peak?.hour || '—',
    hourDistribution,
    newClientsMonth,
    occupancyRate: confirmed.length
      ? Math.round((confirmed.length / (confirmed.length + cancelled.length)) * 100)
      : 100,
  });
});

app.get('/api/admin/clients', requireAdmin, (_req, res) => {
  const store = readStore();
  const map = new Map();

  for (const b of store.bookings) {
    if (b.status === 'cancelled') continue;
    const key = b.phone;
    if (!map.has(key)) {
      map.set(key, {
        phone: key,
        name: b.name || '',
        email: b.email || '',
        visits: 0,
        lastVisit: null,
        notes: store.clientNotes[key] || '',
        history: [],
      });
    }
    const c = map.get(key);
    c.visits++;
    if (b.name && !c.name) c.name = b.name;
    if (b.email && !c.email) c.email = b.email;
    if (b.consentAt && (!c.consentAt || b.consentAt > c.consentAt)) c.consentAt = b.consentAt;
    c.history.push({
      id: b.id,
      date: b.date,
      time: b.time,
      status: b.status,
      serviceId: b.serviceId || null,
      serviceName: b.serviceName || null,
      paymentMethod: b.paymentMethod || null,
      subscription: b.subscriptionName || null,
      discount: b.discount?.type || null,
      noShow: Boolean(b.noShow),
    });
    if (!c.lastVisit || b.date > c.lastVisit) c.lastVisit = b.date;
  }

  const today = salonDateISO();
  for (const sub of store.subscriptions) {
    if (sub.cancelledAt || String(sub.phone).startsWith('supprimé-') || map.has(sub.phone)) continue;
    map.set(sub.phone, { phone: sub.phone, name: sub.name || '', email: '', visits: 0, lastVisit: null, notes: store.clientNotes[sub.phone] || '', history: [] });
  }
  const accByPhone = new Map(store.accounts.map((a) => [a.phone, a]));
  const clients = [...map.values()]
    .map((c) => ({
      ...c,
      account: accByPhone.has(c.phone) ? { username: accByPhone.get(c.phone).username || '', since: accByPhone.get(c.phone).createdAt } : null,
      history: c.history.sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)),
      fidelity: offersLib.loyaltyStatus(store, c.phone, today),
      subscriptions: store.subscriptions
        .filter((sub) => sub.phone === c.phone)
        .map((sub) => subsLib.view(sub, store.bookings, today, { admin: true }))
        .filter((v) => v.status !== 'cancelled' && v.status !== 'unpaid')
        .sort((a, b) => (b.endsAt || b.createdAt).localeCompare(a.endsAt || a.createdAt)),
    }))
    .sort((a, b) => (b.lastVisit || '').localeCompare(a.lastVisit || ''));

  res.json(clients);
});

app.put('/api/admin/clients/:phone/notes', requireAdmin, (req, res) => {
  const store = readStore();
  const phone = decodeURIComponent(req.params.phone);
  store.clientNotes[phone] = req.body.notes || '';
  writeStore(store);
  res.json({ ok: true, notes: store.clientNotes[phone] });
});

app.get('/api/admin/export/agenda', requireAdmin, (_req, res) => {
  const store = readStore();
  const rows = store.bookings
    .filter((b) => b.status !== 'cancelled')
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const header = 'Date,Heure,Client,Téléphone,Prestation,Statut,Paiement,Consentement\n';
  const cell = (v) => {
    const t = String(v ?? '');
    // anti-injection de formules Excel (les numéros +7… restent intacts)
    const safe = /^[=+\-@]/.test(t) && !/^\+\d+$/.test(t) ? "'" + t : t;
    return /[",\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  const body = rows.map((b) =>
    [b.date, b.time, b.name || '', b.phone, b.serviceName || '', b.status, b.paymentMethod || '', b.consentAt ? b.consentAt.slice(0, 10) : '']
      .map(cell).join(',')
  ).join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="agenda-lk-studio.csv"');
  res.send('\uFEFF' + header + body);
});

app.get('/api/admin/notifications', requireAdmin, (_req, res) => {
  res.json(notifications.readLog().slice(-50).reverse());
});

app.post('/api/admin/notifications/test', requireAdmin, async (_req, res) => {
  const store = readStore();
  const fake = {
    name: 'Test',
    phone: normalizePhone(store.settings.salonPhone) || '+79000000000',
    date: salonDateISO(),
    time: '10:00',
    serviceName: 'Coupe',
  };
  const result = await notifications.notifyBooking('confirmation', fake, store.settings);
  result.telegram = telegram.isEnabled() ? await telegram.sendTest() : { ok: false, skipped: true };
  res.json({ ok: true, result });
});

app.post('/api/create-booking-intent', async (req, res) => {
  const body = req.body || {};
  const date = clean(body.date, 10);
  const time = clean(body.time, 5);
  const userId = clean(body.userId, 100);
  const phone = normalizePhone(clean(body.phone, 30));
  const name = clean(body.name, 80);
  const email = clean(body.email, 120);
  const serviceId = clean(body.serviceId, 40);
  const consent = body.consent === true; // case « согласие на обработку ПДн » (152-ФЗ, ст. 9)
  const refRaw = clean(body.referrerPhone, 30);
  let referrerPhone = null; // résolu plus bas (numéro ou code LK-XXXXX), une fois le stockage lu

  if (!DATE_RE.test(date) || !TIME_RE.test(time) || userId.length < 8 || !phone || !serviceId) {
    return res.status(400).json({ error: 'Champs requis manquants ou invalides' });
  }
  if (!consent) {
    return res.status(400).json({ error: 'Consentement requis', field: 'consent' });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Email invalide' });
  }
  if (date < salonDateISO() || (date === salonDateISO() && time <= salonTimeHM())) {
    return res.status(400).json({ error: 'Date passée' });
  }

  const store = purgeExpiredPending(readStore());

  if (isSlotBlocked(store, date, time)) {
    return res.status(409).json({ error: 'Créneau indisponible' });
  }
  // Le serveur applique lui-même les règles du salon (pas seulement le navigateur)
  if (schedule.closureOn(date, store.closures)) {
    return res.status(409).json({ error: 'Salon fermé ce jour-là', code: 'closed' });
  }
  if (!schedule.isOpenDay(date, store.settings) || !schedule.isValidSlotTime(time, store.settings)) {
    return res.status(409).json({ error: 'Hors des horaires du salon', code: 'closed' });
  }

  referrerPhone = resolveReferrer(store, refRaw);
  if (refRaw && !referrerPhone) return res.status(400).json({ error: 'Numéro du parrain invalide', field: 'referrer' });
  // Prix et réduction toujours calculés par le serveur (jamais repris du navigateur).
  const offer = offersLib.computeOffer(store, { phone, serviceId, referrerPhone, today: salonDateISO() });
  if (!offer) return res.status(400).json({ error: 'Prestation inconnue' });

  // Créneau prioritaire encore réservé aux abonnés
  if (isPriorityLocked(store, date, time) && !subsLib.hasPriority(store, { phone, userId, date, today: salonDateISO() })) {
    return res.status(409).json({ error: 'Créneau réservé aux abonnés', code: 'priority' });
  }

  const conflict = store.bookings.find(
    (b) => b.date === date && b.time === time && b.status !== 'cancelled'
  );
  if (conflict) {
    return res.status(409).json({ error: 'Créneau déjà pris' });
  }

  const bookingId = uuidv4();

  // Abonnement actif (depuis cet appareil) : réservation confirmée tout de suite, sans acompte.
  const sub = subsLib.findUsable(store, { phone, userId, serviceId: offer.serviceId, date, today: salonDateISO() });
  if (sub) {
    const booking = {
      id: bookingId, date, time, userId, phone, name, email,
      serviceId: offer.serviceId, serviceName: offer.serviceName, price: offer.price,
      discount: null, total: 0, creditUsed: 0, subscriptionId: sub.id, subscriptionName: sub.planName,
      consentAt: new Date().toISOString(), consentVersion: legal.CONSENT_VERSION,
      status: 'confirmed', paymentMethod: 'subscription', paidAmount: 0,
      createdAt: new Date().toISOString(), confirmedAt: new Date().toISOString(),
    };
    store.bookings.push(booking);
    writeStore(store);
    if (store.settings.notificationsEnabled !== false) notifications.notifyBooking('confirmation', booking, store.settings);
    alerts.subscriptionBooking(booking, subsLib.view(sub, store.bookings, salonDateISO()), store.settings);
    const v = subsLib.view(sub, store.bookings, salonDateISO());
    return res.json({ bookingId, paymentMode: 'subscription', booking, subscription: { planName: v.planName, remaining: v.remaining, endsAt: v.endsAt } });
  }

  const mode = paymentMode();
  // Virement SBP : délai court pour ne pas bloquer le créneau d'un autre client (réglable dans l'admin, 10 min par défaut).
  const holdSec = mode === 'manual'
    ? Math.min(60, Math.max(5, Number(store.settings.depositHoldMin) || 10)) * 60
    : store.settings.pendingTimeoutSec;
  const pendingUntil = new Date(Date.now() + holdSec * 1000).toISOString();

  const booking = {
    id: bookingId,
    date,
    time,
    userId,
    phone,
    name,
    email,
    serviceId: offer.serviceId,
    serviceName: offer.serviceName,
    price: offer.price,
    discount: offer.discount,
    total: offer.total,
    creditUsed: offer.creditUsed,
    consentAt: new Date().toISOString(),
    consentVersion: legal.CONSENT_VERSION,
    status: 'pending',
    createdAt: new Date().toISOString(),
    pendingUntil,
  };

  store.bookings.push(booking);
  writeStore(store);

  const depositAmount = store.settings.depositAmount;

  if (payments.isStripeEnabled()) {
    try {
      const session = await payments.createCheckoutSession(booking, depositAmount);
      booking.stripeSessionId = session.id;
      writeStore(store);
      return res.json({
        bookingId,
        depositAmount,
        stripeMode: true,
        checkoutUrl: session.url,
        publishableKey: payments.getPublishableKey(),
      });
    } catch (err) {
      store.bookings = store.bookings.filter((b) => b.id !== bookingId);
      writeStore(store);
      return res.status(500).json({ error: 'Erreur Stripe: ' + err.message });
    }
  }

  if (mode === 'manual') {
    if (store.settings.notificationsEnabled !== false) {
      notifications.notifyBooking('awaiting', booking, store.settings);
    }
    alerts.newBooking(booking, store.settings);
    return res.json({
      bookingId,
      depositAmount,
      stripeMode: false,
      paymentMode: 'manual',
      pendingUntil,
      pricing: {
        price: offer.price, discount: offer.discount, total: offer.total,
        creditUsed: offer.creditUsed, payAtSalon: offer.payAtSalon,
      },
      sbp: {
        phone: store.settings.sbpPhone || '',
        bank: store.settings.sbpBank || '',
        recipient: store.settings.sbpRecipient || '',
      },
    });
  }

  res.json({ bookingId, depositAmount, stripeMode: false, paymentMode: mode });
});

/* Le client signale qu'il a fait le virement SBP : la réservation ne peut plus expirer,
   l'admin vérifie la réception puis confirme (ou annule). */
app.post('/api/booking/mark-paid', (req, res) => {
  const { bookingId, userId } = req.body || {};
  const store = readStore();
  const booking = store.bookings.find((b) => b.id === bookingId);
  if (!booking || !ownsBooking(booking, userId)) {
    return res.status(404).json({ error: 'Réservation introuvable' });
  }
  if (booking.status !== 'pending') return res.json({ ok: true, status: booking.status });
  if (!booking.clientPaidAt) {
    booking.clientPaidAt = new Date().toISOString();
    writeStore(store);
    notifications.appendLog({
      channel: 'admin',
      to: 'salon',
      subject: 'Acompte signalé par le client',
      body: `${booking.name || 'Client'} (${booking.phone}) dit avoir envoyé l'acompte pour le ${booking.date} à ${booking.time}. À vérifier puis confirmer dans l'agenda.`,
      status: 'info',
    });
    alerts.clientPaid(booking, store.settings);
  }
  res.json({ ok: true, status: booking.status, clientPaidAt: booking.clientPaidAt });
});

app.post('/api/confirm-booking', (req, res) => {
  // Confirmation "simulée" : uniquement en mode test (PAYMENT_SIMULATION=true).
  if (paymentMode() !== 'simulated') {
    return res.status(403).json({ error: 'Confirmation réservée au salon après réception de l\'acompte' });
  }
  const { bookingId, userId } = req.body || {};
  if (!bookingId) return res.status(400).json({ error: 'bookingId requis' });
  const existing = readStore().bookings.find((b) => b.id === bookingId);
  if (!existing || !ownsBooking(existing, userId)) {
    return res.status(404).json({ error: 'Réservation introuvable' });
  }

  const booking = confirmBookingById(bookingId, { paymentMethod: 'simulated', paidAmount: readStore().settings.depositAmount });
  if (!booking) return res.status(404).json({ error: 'Réservation introuvable' });
  res.json({ ok: true, booking });
});

app.get('/api/payment/verify', async (req, res) => {
  const { session_id } = req.query;
  if (!session_id) return res.status(400).json({ error: 'session_id requis' });

  try {
    const session = await payments.getSession(session_id);
    if (!session || session.payment_status !== 'paid') {
      return res.status(400).json({ error: 'Paiement non finalisé' });
    }
    const booking = confirmBookingById(session.metadata.bookingId, {
      stripeSessionId: session.id,
      stripePaymentIntentId: session.payment_intent,
      paidAmount: (session.amount_total || 0) / 100,
      paymentMethod: 'stripe',
    });
    res.json({ ok: true, booking });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/cancel-pending', (req, res) => {
  const { bookingId, userId } = req.body || {};
  const store = readStore();
  // Ne supprime qu'une réservation EN ATTENTE appartenant à ce client.
  store.bookings = store.bookings.filter(
    (b) => !(b.id === bookingId && b.status === 'pending' && ownsBooking(b, userId))
  );
  writeStore(store);
  res.json({ ok: true });
});

/* Reporter sa réservation (au moins `cancelCutoffMin` avant) : même prestation, même acompte / même abonnement,
   nouvelle date et heure vérifiées comme une nouvelle réservation. 2 reports au plus par réservation. */
const MAX_RESCHEDULES = 2;
app.post('/api/bookings/:id/reschedule', (req, res) => {
  const body = req.body || {};
  const userId = clean(body.userId, 100);
  const date = clean(body.date, 10);
  const time = clean(body.time, 5);
  const store = purgeExpiredPending(readStore());
  const booking = store.bookings.find((b) => b.id === req.params.id);
  if (!booking || !ownsBooking(booking, userId) || !['confirmed', 'pending'].includes(booking.status)) {
    return res.status(404).json({ error: 'Réservation introuvable' });
  }
  const cutoff = Number(store.settings.cancelCutoffMin ?? 60);
  if (minutesUntil(booking.date, booking.time) < cutoff) return res.status(409).json({ error: 'Trop tard pour reporter', code: 'too_late' });
  if ((booking.rescheduled || []).length >= MAX_RESCHEDULES) return res.status(409).json({ error: 'Nombre de reports atteint', code: 'max' });
  if (!DATE_RE.test(date) || !/^\d{2}:\d{2}$/.test(time)) return res.status(400).json({ error: 'Date ou heure invalide' });
  if (date === booking.date && time === booking.time) return res.status(400).json({ error: 'Même créneau', code: 'same' });
  if (minutesUntil(date, time) < 15) return res.status(409).json({ error: 'Créneau passé', code: 'past' });
  if (schedule.closureOn(date, store.closures) || !schedule.isOpenDay(date, store.settings) || !schedule.isValidSlotTime(time, store.settings)) {
    return res.status(409).json({ error: 'Salon fermé à ce moment', code: 'closed' });
  }
  if (isDayBlocked(store, date) || isSlotBlocked(store, date, time)) return res.status(409).json({ error: 'Créneau indisponible', code: 'taken' });
  if (store.bookings.some((b) => b.id !== booking.id && b.date === date && b.time === time && b.status !== 'cancelled')) {
    return res.status(409).json({ error: 'Créneau déjà pris', code: 'taken' });
  }
  if (isPriorityLocked(store, date, time) && !subsLib.hasPriority(store, { phone: booking.phone, userId, date, today: salonDateISO() })) {
    return res.status(409).json({ error: 'Créneau réservé aux abonnés', code: 'priority' });
  }
  if (booking.subscriptionId) {
    const sub = store.subscriptions.find((x) => x.id === booking.subscriptionId);
    if (sub && !(sub.startsAt <= date && date <= sub.endsAt)) return res.status(409).json({ error: 'Hors de la validité de l\'abonnement', code: 'sub_range', endsAt: sub.endsAt });
  }
  const from = { date: booking.date, time: booking.time, at: new Date().toISOString() };
  booking.rescheduled = [...(booking.rescheduled || []), from];
  booking.date = date;
  booking.time = time;
  writeStore(store);
  alerts.rescheduled(booking, from, store.settings);
  res.json({ booking: { id: booking.id, date, time, status: booking.status }, reschedulesLeft: MAX_RESCHEDULES - booking.rescheduled.length });
});

app.post('/api/cancel-booking', async (req, res) => {
  const { bookingId, userId } = req.body || {};
  const store = readStore();
  const booking = store.bookings.find((b) => b.id === bookingId);
  // Même réponse si elle n'existe pas ou n'appartient pas au client : on ne révèle rien.
  if (!booking || !ownsBooking(booking, userId)) {
    return res.status(404).json({ error: 'Réservation introuvable' });
  }
  if (booking.status === 'cancelled') return res.json({ ok: true, refunded: false });

  // Règle du salon : pas de remboursement.
  // Annulée au moins `cancelCutoffMin` (60 min) avant -> l'acompte payé devient un avoir pour la prochaine fois.
  // Plus tard -> acompte (et avoir éventuellement utilisé) perdus.
  const cutoff = Number(store.settings.cancelCutoffMin ?? 60);
  const inTime = minutesUntil(booking.date, booking.time) >= cutoff;
  const paid = booking.status === 'confirmed';
  booking.status = 'cancelled';
  booking.cancelledAt = new Date().toISOString();
  booking.cancelledBy = 'client';
  booking.cancelledInTime = inTime;
  booking.depositCredit = paid && inTime ? (Number(booking.paidAmount) || Number(store.settings.depositAmount) || 0) : 0;
  booking.creditForfeited = !inTime && Boolean(booking.creditUsed);
  booking.depositLost = paid && !inTime ? (Number(booking.paidAmount) || Number(store.settings.depositAmount) || 0) : 0;
  if (booking.subscriptionId) {
    // Abonnement : pas d'acompte. À temps → visite rendue ; trop tard → visite perdue.
    booking.depositCredit = 0;
    booking.depositLost = 0;
    booking.subscriptionForfeited = !inTime;
  }
  writeStore(store);

  if (store.settings.notificationsEnabled !== false) {
    notifications.notifyBooking('cancellation', booking, store.settings);
  }
  alerts.cancelled(booking, store.settings);

  res.json({
    ok: true,
    refunded: false,
    inTime,
    creditKept: booking.depositCredit + (inTime ? Number(booking.creditUsed) || 0 : 0),
    depositLost: booking.depositLost,
    subscription: booking.subscriptionId ? { visitReturned: inTime } : null,
  });
});

app.post('/api/admin/login', (req, res) => {
  if (!ADMIN_ENABLED) {
    return res.status(503).json({
      error: 'Espace admin désactivé : définissez ADMIN_PASSWORD (8 caractères minimum) dans .env',
    });
  }

  const ip = req.ip || 'unknown';
  const entry = loginAttempts.get(ip) || { fails: 0, lockedUntil: 0 };
  if (entry.lockedUntil > Date.now()) {
    const min = Math.ceil((entry.lockedUntil - Date.now()) / 60000);
    return res.status(429).json({ error: `Trop de tentatives. Réessayez dans ${min} min.` });
  }

  const { password } = req.body || {};
  if (typeof password !== 'string' || !safeEqual(password, ADMIN_PASSWORD)) {
    entry.fails += 1;
    if (entry.fails >= LOGIN_MAX_FAILS) {
      entry.fails = 0;
      entry.lockedUntil = Date.now() + LOGIN_LOCK_MS;
    }
    loginAttempts.set(ip, entry);
    return res.status(401).json({ error: 'Mot de passe incorrect' });
  }

  loginAttempts.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  adminTokens.set(token, Date.now() + ADMIN_TOKEN_TTL_MS);
  res.json({ token, expiresInSec: ADMIN_TOKEN_TTL_MS / 1000 });
});

app.post('/api/admin/logout', (req, res) => {
  adminTokens.delete(req.headers['x-admin-token']);
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const allowed = [
    'workDays', 'offDays', 'cycleAnchor', 'patternInterval',
    'openingHour', 'closingHour', 'openingTime', 'closingTime', 'slotIntervalMin',
    'pendingTimeoutSec', 'depositAmount', 'adminComment', 'salonPhone',
    'salonAddress', 'services', 'notificationsEnabled',
    'sbpPhone', 'sbpBank', 'sbpRecipient', 'depositHoldMin', 'cancelCutoffMin',
    'operatorName', 'operatorStatus', 'operatorInn', 'privacyContact', 'operatorEmail', 'operatorOgrnip',
    'comebackDays',
  ];
  // Rappel Telegram « Пора освежить стрижку » : 0 = désactivé, sinon 14 à 120 jours après la dernière visite
  if (req.body.comebackDays !== undefined) {
    const n = parseInt(req.body.comebackDays, 10);
    req.body.comebackDays = n === 0 ? 0 : Math.min(120, Math.max(14, Number.isInteger(n) ? n : comeback.DEFAULT_DAYS));
  }
  // Vendeur (pied de page, ЗоЗПП ст. 9) : ИНН 12 chiffres pour un particulier, ОГРНИП 15 chiffres
  if (req.body.operatorInn !== undefined) {
    const inn = String(req.body.operatorInn || '').replace(/\s/g, '');
    if (inn && !/^(\d{10}|\d{12})$/.test(inn)) return res.status(400).json({ error: 'ИНН invalide : 12 chiffres pour un particulier (самозанятый ou ИП).' });
    req.body.operatorInn = inn;
  }
  if (req.body.operatorOgrnip !== undefined) {
    const og = String(req.body.operatorOgrnip || '').replace(/\s/g, '');
    if (og && !/^\d{15}$/.test(og)) return res.status(400).json({ error: 'ОГРНИП invalide : 15 chiffres.' });
    req.body.operatorOgrnip = og;
  }
  if (req.body.operatorStatus !== undefined) {
    req.body.operatorStatus = ['', 'самозанятый', 'ИП'].includes(req.body.operatorStatus) ? req.body.operatorStatus : '';
  }
  if (req.body.operatorName !== undefined) req.body.operatorName = String(req.body.operatorName || '').trim().slice(0, 120);
  if (req.body.operatorEmail !== undefined) {
    const email = String(req.body.operatorEmail || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) {
      return res.status(400).json({ error: 'Adresse e-mail invalide (exemple : nom@gmail.com).' });
    }
    req.body.operatorEmail = email;
  }
  // Horaires : « HH:MM », ouverture avant fermeture
  if (req.body.openingTime !== undefined || req.body.closingTime !== undefined) {
    const o = schedule.toMin(req.body.openingTime);
    const c = schedule.toMin(req.body.closingTime);
    if (o === null || c === null || c - o < 60) {
      return res.status(400).json({ error: 'Horaires invalides : la fermeture doit être au moins 1 h après l\'ouverture.' });
    }
    req.body.openingHour = Math.floor(o / 60); // compatibilité
    req.body.closingHour = Math.ceil(c / 60);
  }
  // Cycle de travail (ex. 2/2) : il faut une date de départ fixe, sinon les jours ouverts glisseraient chaque jour
  if (req.body.workDays !== undefined || req.body.offDays !== undefined || req.body.cycleAnchor !== undefined) {
    const w = Number(req.body.workDays ?? 2), o = Number(req.body.offDays ?? 0);
    if (!Number.isInteger(w) || !Number.isInteger(o) || w < 1 || w > 7 || o < 0 || o > 7) {
      return res.status(400).json({ error: 'Planning invalide.' });
    }
    if (req.body.cycleAnchor !== undefined && req.body.cycleAnchor !== '' && !DATE_RE.test(String(req.body.cycleAnchor))) {
      return res.status(400).json({ error: 'Date du premier jour travaillé invalide.' });
    }
    if (o > 0 && !req.body.cycleAnchor) {
      return res.status(400).json({ error: 'Indiquez le premier jour travaillé du cycle (par ex. le prochain jour où vous travaillez).', field: 'cycleAnchor' });
    }
  }
  const store = readStore();
  const before = { ...store.settings };
  for (const key of allowed) {
    if (req.body[key] !== undefined) store.settings[key] = req.body[key];
  }
  if (req.body.cycleAnchor !== undefined) store.settings.cycleAnchorAuto = false;
  if (req.body.depositHoldMin !== undefined) {
    store.settings.depositHoldMin = Math.min(60, Math.max(5, parseInt(req.body.depositHoldMin, 10) || 10));
  }
  // Vitrine : textes limités, liens uniquement en https (pas de javascript: ou autre)
  const httpsOnly = (v) => (typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v.trim()) ? v.trim().slice(0, 300) : '');
  if (req.body.barberName !== undefined) store.settings.barberName = clean(req.body.barberName, 80);
  if (req.body.aboutText !== undefined) store.settings.aboutText = clean(req.body.aboutText, 800);
  if (req.body.aboutTextFr !== undefined) store.settings.aboutTextFr = clean(req.body.aboutTextFr, 800);
  if (req.body.aboutTextEn !== undefined) store.settings.aboutTextEn = clean(req.body.aboutTextEn, 800);
  if (req.body.mapUrl !== undefined) store.settings.mapUrl = httpsOnly(req.body.mapUrl);
  if (req.body.socials && typeof req.body.socials === 'object') {
    const so = req.body.socials;
    store.settings.socials = {
      telegram: httpsOnly(so.telegram), vk: httpsOnly(so.vk), whatsapp: httpsOnly(so.whatsapp),
    };
  }
  if (req.body.priority && typeof req.body.priority === 'object') {
    store.settings.priority = subsLib.normalizePriority(req.body.priority);
  }
  if (Array.isArray(req.body.plans)) {
    store.settings.plans = subsLib.normalizePlans(req.body.plans, store.settings.services || []);
  }
  if (req.body.offers && typeof req.body.offers === 'object') {
    const o = req.body.offers;
    const num = (v, min, max, def) => Math.min(max, Math.max(min, Number.isFinite(Number(v)) ? Math.round(Number(v)) : def));
    const cur = offersLib.getOffers(store.settings);
    store.settings.offers = {
      firstVisit: { enabled: Boolean(o.firstVisit?.enabled), amount: num(o.firstVisit?.amount, 0, 5000, cur.firstVisit.amount) },
      loyalty: { enabled: Boolean(o.loyalty?.enabled), every: num(o.loyalty?.every, 1, 50, cur.loyalty.every), percent: num(o.loyalty?.percent, 0, 100, cur.loyalty.percent) },
      referral: { enabled: Boolean(o.referral?.enabled), percent: num(o.referral?.percent, 0, 100, cur.referral.percent) },
    };
  }
  writeStore(store);
  const today = salonDateISO();
  const scheduleConflicts = ['workDays', 'offDays', 'cycleAnchor'].some((k) => before[k] !== store.settings[k])
    ? store.bookings
      .filter((b) => ['confirmed', 'pending'].includes(b.status) && b.date >= today && !schedule.isOpenDay(b.date, store.settings))
      .map((b) => ({ id: b.id, date: b.date, time: b.time, name: b.name || '', phone: b.phone }))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    : [];
  res.json({
    ...store.settings,
    scheduleConflicts,
    stripeEnabled: payments.isStripeEnabled(),
    stripePublishableKey: payments.getPublishableKey(),
    paymentMode: paymentMode(),
    offers: offersLib.getOffers(store.settings),
    plans: subsLib.getPlans(store.settings),
    priority: subsLib.normalizePriority(store.settings.priority),
    scheduleLabel: schedule.cycleLabel(store.settings),
    closures: publicClosures(store),
  });
});

/* Admin : acompte reçu -> réservation confirmée (le client reçoit la confirmation). */
app.post('/api/admin/bookings/:id/confirm', requireAdmin, (req, res) => {
  const store = readStore();
  const existing = store.bookings.find((b) => b.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'Réservation introuvable' });
  if (existing.status === 'cancelled') return res.status(409).json({ error: 'Réservation déjà annulée' });
  const booking = confirmBookingById(req.params.id, {
    paymentMethod: 'sbp_manual',
    paidAmount: store.settings.depositAmount || 0,
  });
  res.json({ ok: true, booking });
});

/* ── Fermetures exceptionnelles (maladie, travaux, congés…) ── */
const CLOSURE_REASONS = ['maladie', 'travaux', 'conges', 'autre'];
app.get('/api/admin/closures', requireAdmin, (_req, res) => {
  const store = readStore();
  res.json(store.closures.filter((c) => c.to >= salonDateISO()).sort((a, b) => a.from.localeCompare(b.from)));
});
app.post('/api/admin/closures', requireAdmin, (req, res) => {
  const b = req.body || {};
  const from = clean(b.from, 10);
  const to = clean(b.to, 10) || from;
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return res.status(400).json({ error: 'Dates invalides.' });
  if (to < from) return res.status(400).json({ error: 'La date de fin est avant la date de début.' });
  if (to < salonDateISO()) return res.status(400).json({ error: 'Cette période est déjà passée.' });
  const store = readStore();
  const entry = {
    id: uuidv4(), from, to,
    reason: CLOSURE_REASONS.includes(b.reason) ? b.reason : 'autre',
    message: clean(b.message, 200),
    createdAt: new Date().toISOString(),
  };
  store.closures.push(entry);
  writeStore(store);
  // Rendez-vous déjà pris pendant la fermeture : à prévenir (rien n'est annulé automatiquement)
  const affected = store.bookings
    .filter((x) => x.status !== 'cancelled' && x.date >= from && x.date <= to)
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))
    .map(({ id, date, time, name, phone, status }) => ({ id, date, time, name, phone, status }));
  res.json({ closure: entry, affected });
});
app.delete('/api/admin/closures/:id', requireAdmin, (req, res) => {
  const store = readStore();
  const before = store.closures.length;
  store.closures = store.closures.filter((c) => c.id !== req.params.id);
  if (store.closures.length === before) return res.status(404).json({ error: 'Fermeture introuvable.' });
  writeStore(store);
  res.json({ ok: true });
});

app.post('/api/admin/blocked-slots', requireAdmin, (req, res) => {
  const { date, time, reason } = req.body || {};
  if (!date) return res.status(400).json({ error: 'Date requise' });

  const store = readStore();
  const entry = {
    id: uuidv4(),
    date,
    time: time || null,
    reason: reason || '',
    createdAt: new Date().toISOString(),
  };
  store.blockedSlots.push(entry);
  writeStore(store);
  res.json(entry);
});

app.delete('/api/admin/blocked-slots/:id', requireAdmin, (req, res) => {
  const store = readStore();
  store.blockedSlots = store.blockedSlots.filter((b) => b.id !== req.params.id);
  writeStore(store);
  res.json({ ok: true });
});

/* « Pas venu » : le rendez-vous reste confirmé (acompte gardé par le salon, pas d'avoir),
   mais il ne compte ni pour la carte de fidélité ni pour le bonus du parrain. Réversible (« Il est venu »). */
app.post('/api/admin/bookings/:id/no-show', requireAdmin, (req, res) => {
  const store = readStore();
  const booking = store.bookings.find((b) => b.id === req.params.id);
  if (!booking) return res.status(404).json({ error: 'Réservation introuvable' });
  if (booking.status !== 'confirmed') return res.status(409).json({ error: 'Seul un rendez-vous confirmé peut être marqué absent' });
  const started = booking.date < salonDateISO() || (booking.date === salonDateISO() && booking.time <= salonTimeHM());
  if (!started) return res.status(409).json({ error: 'Le rendez-vous n\'a pas encore commencé', code: 'not_started' });
  const noShow = req.body?.noShow !== false;
  if (noShow) { booking.noShow = true; booking.noShowAt = new Date().toISOString(); }
  else { delete booking.noShow; delete booking.noShowAt; }
  writeStore(store);
  res.json({ ok: true, noShow: Boolean(booking.noShow) });
});

app.delete('/api/admin/bookings/:id', requireAdmin, async (req, res) => {
  const store = readStore();
  const booking = store.bookings.find((b) => b.id === req.params.id);
  if (!booking) return res.status(404).json({ error: 'Réservation introuvable' });

  if (booking.status === 'cancelled') return res.json({ ok: true });

  // Annulation par le salon : le client ne perd rien, son acompte devient un avoir.
  const paid = booking.status === 'confirmed';
  booking.status = 'cancelled';
  booking.cancelledAt = new Date().toISOString();
  booking.cancelledBy = 'salon';
  booking.cancelledInTime = true;
  booking.depositCredit = paid && !booking.subscriptionId ? (Number(booking.paidAmount) || Number(store.settings.depositAmount) || 0) : 0;
  booking.creditForfeited = false;
  booking.subscriptionForfeited = false; // annulée par le salon : la visite est rendue
  writeStore(store);
  notifications.notifyBooking('cancellation', booking, store.settings);
  res.json({ ok: true, creditKept: booking.depositCredit + (Number(booking.creditUsed) || 0) });
});

/* ---------- Abonnements (« Абонемент ») et carte de fidélité ---------- */
const subLinkAttempts = new Map(); // ip -> { n, until } : limite les essais de code
function subLinkBlocked(ip) {
  const e = subLinkAttempts.get(ip);
  return e && e.until > Date.now() && e.n >= 8;
}
function subLinkFail(ip) {
  const e = subLinkAttempts.get(ip);
  if (!e || e.until < Date.now()) subLinkAttempts.set(ip, { n: 1, until: Date.now() + 15 * 60e3 });
  else e.n++;
}

/* ── Comptes clients : « Войти через Telegram » (facultatif) ── */
const tgLoginHits = new Map(); // ip -> { n, until }
function tgLoginLimited(ip) {
  const now = Date.now();
  const e = tgLoginHits.get(ip);
  if (!e || e.until < now) { tgLoginHits.set(ip, { n: 1, until: now + 10 * 60e3 }); return false; }
  e.n += 1;
  return e.n > 12;
}
let lastSiteUrl = '';

app.post('/api/auth/tg/start', (req, res) => {
  const bot = telegram.botUsername();
  if (!telegram.isEnabled() || !bot) return res.status(503).json({ error: 'Connexion Telegram indisponible' });
  const body = req.body || {};
  const userId = clean(body.userId, 100);
  if (userId.length < 8) return res.status(400).json({ error: 'Identifiant manquant' });
  if (tgLoginLimited(req.ip)) return res.status(429).json({ error: 'Trop d\'essais. Réessayez dans 10 minutes.' });
  const base = siteUrl(req);
  if (base) lastSiteUrl = base;
  const lang = ['ru', 'en', 'fr'].includes(body.lang) ? body.lang : 'ru';
  const code = accountsLib.startLogin({ userId, lang, base });
  if (!code) return res.status(503).json({ error: 'Réessayez dans un instant' });
  res.json({ code, url: `https://t.me/${bot}?start=login_${code}`, expiresInSec: accountsLib.LOGIN_TTL_MS / 1000 });
});

app.get('/api/auth/tg/status', (req, res) => {
  const code = clean(req.query.code, 60);
  const userId = clean(req.query.userId, 100);
  const p = code && accountsLib.getLogin(code);
  if (!p) return res.json({ status: 'expired' });
  if (!userId || !safeEqual(p.userId, userId)) return res.status(404).json({ error: 'Introuvable' });
  if (p.status !== 'done') return res.json({ status: p.status, opened: Boolean(p.tgId) });
  const acc = readStore().accounts.find((a) => a.uid === p.uid);
  accountsLib.consume(code);
  if (!acc) return res.json({ status: 'expired' });
  res.json({ status: 'done', account: accountsLib.publicAccount(acc) });
});

// Profil du compte connecté sur cet appareil (prénom et téléphone préremplis)
app.post('/api/auth/me', (req, res) => {
  const uid = clean((req.body || {}).uid, 100);
  const acc = uid.length >= 8 && readStore().accounts.find((a) => safeEqual(a.uid, uid));
  if (!acc) return res.status(404).json({ error: 'Compte introuvable' });
  res.json({ account: accountsLib.publicAccount(acc) });
});

app.get('/api/admin/accounts', requireAdmin, (_req, res) => {
  const store = purgeExpiredPending(readStore());
  res.json({ ...accountsLib.stats(store, salonDateISO()), enabled: Boolean(telegram.isEnabled() && telegram.botUsername()), bot: telegram.botUsername() });
});

const escHtml = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BOT_TEXT = {
  ru: {
    welcome: (u) => `💈 <b>LK Studio BarberShop</b>\nЗапись онлайн: ${u}\n\nЧтобы войти на сайт, нажмите «Войти через Telegram» в меню ☰.`,
    expired: 'Ссылка для входа устарела. Вернитесь на сайт и нажмите «Войти через Telegram» ещё раз.',
    share: (u) => `👋 Здравствуйте! Чтобы войти на сайт <b>LK Studio BarberShop</b>, нажмите кнопку «📱 Поделиться номером» ниже.\n\nНажимая её, вы соглашаетесь на обработку персональных данных: ${u}/privacy`,
    shareBtn: '📱 Поделиться номером',
    notOwn: 'Пожалуйста, отправьте свой номер кнопкой «📱 Поделиться номером».',
    noLogin: 'Номер получен, но вход не начат. На сайте нажмите «Войти через Telegram».',
    badPhone: 'Не удалось прочитать номер. Попробуйте ещё раз с сайта.',
    done: (n) => `✅ Готово${n ? ', ' + n : ''}! Вы вошли на сайт. Вернитесь на страницу записи.`,
    back: '↩️ Вернуться на сайт',
  },
  en: {
    welcome: (u) => `💈 <b>LK Studio BarberShop</b>\nBook online: ${u}\n\nTo log in, tap “Log in with Telegram” in the ☰ menu on the site.`,
    expired: 'This login link has expired. Go back to the site and tap “Log in with Telegram” again.',
    share: (u) => `👋 Hello! To log in to <b>LK Studio BarberShop</b>, tap “📱 Share my number” below.\n\nBy tapping it you agree to the processing of your personal data: ${u}/privacy`,
    shareBtn: '📱 Share my number',
    notOwn: 'Please send your own number with the “📱 Share my number” button.',
    noLogin: 'Number received, but no login was started. On the site, tap “Log in with Telegram”.',
    badPhone: 'Could not read the number. Please try again from the site.',
    done: (n) => `✅ Done${n ? ', ' + n : ''}! You are logged in. Go back to the booking page.`,
    back: '↩️ Back to the site',
  },
  fr: {
    welcome: (u) => `💈 <b>LK Studio BarberShop</b>\nRéservation en ligne : ${u}\n\nPour vous connecter, touchez « Se connecter avec Telegram » dans le menu ☰ du site.`,
    expired: 'Ce lien de connexion a expiré. Revenez sur le site et touchez « Se connecter avec Telegram ».',
    share: (u) => `👋 Bonjour ! Pour vous connecter à <b>LK Studio BarberShop</b>, touchez « 📱 Partager mon numéro » ci-dessous.\n\nEn le touchant, vous acceptez le traitement de vos données personnelles : ${u}/privacy`,
    shareBtn: '📱 Partager mon numéro',
    notOwn: 'Envoyez votre propre numéro avec le bouton « 📱 Partager mon numéro ».',
    noLogin: 'Numéro reçu, mais aucune connexion n\'est en cours. Sur le site, touchez « Se connecter avec Telegram ».',
    badPhone: 'Numéro illisible. Réessayez depuis le site.',
    done: (n) => `✅ C'est fait${n ? ', ' + n : ''} ! Vous êtes connecté. Revenez sur la page de réservation.`,
    back: '↩️ Revenir sur le site',
  },
};
function botLang(code) {
  const l = String(code || '').slice(0, 2);
  return BOT_TEXT[l] ? l : 'ru';
}
const siteBase = (p) => (p && p.base) || String(process.env.PUBLIC_URL || '').replace(/\/+$/, '') || lastSiteUrl;
const backButton = (tr, base) => (/^https:\/\//.test(base || '') ? { inline_keyboard: [[{ text: tr.back, url: base + '/' }]] } : { remove_keyboard: true });

/* Messages reçus par le robot (conversations privées) : connexion des clients au site. */
async function onBotMessage(m) {
  if (!m || !m.from || m.chat?.type !== 'private' || m.from.is_bot) return;
  const tgId = String(m.from.id);
  const send = (text, reply_markup) => telegram.call('sendMessage', {
    chat_id: m.chat.id, text, parse_mode: 'HTML', disable_web_page_preview: true, ...(reply_markup ? { reply_markup } : {}),
  });
  const text = String(m.text || '').trim();
  const start = text.match(/^\/start(?:@\w+)?(?:\s+(\S+))?$/);

  // Rappels « Пора освежить стрижку » : /stop les coupe, /remind les remet
  const toggle = text.match(/^\/(stop|remind)(?:@\w+)?$/);
  if (toggle) {
    const store = readStore();
    const acc = store.accounts.find((a) => a.tgId === tgId);
    const l = acc?.lang || botLang(m.from.language_code);
    const off = toggle[1] === 'stop';
    if (acc) { acc.remindersOff = off; writeStore(store); }
    const T = {
      ru: [off ? '🔕 Напоминания отключены. Включить снова: /remind' : '🔔 Напоминания включены. Отключить: /stop', 'Вы ещё не вошли на сайт через Telegram — напоминаний нет.'],
      en: [off ? '🔕 Reminders turned off. Turn back on: /remind' : '🔔 Reminders turned on. Turn off: /stop', 'You have not logged in to the site with Telegram yet — no reminders.'],
      fr: [off ? '🔕 Rappels désactivés. Les réactiver : /remind' : '🔔 Rappels activés. Les désactiver : /stop', 'Vous ne vous êtes pas encore connecté au site avec Telegram : aucun rappel.'],
    }[BOT_TEXT[l] ? l : 'ru'];
    return send(acc ? T[0] : T[1]);
  }

  if (start) {
    const lm = String(start[1] || '').match(/^login_([A-Za-z0-9_-]{10,40})$/);
    if (!lm) {
      // Le gérant (conversation des alertes) n'a pas besoin du message d'accueil client
      if (String(m.chat.id) === telegram.chatId()) return;
      return send(BOT_TEXT[botLang(m.from.language_code)].welcome(siteBase(null) || 'lkstudiobarber.ru'));
    }
    const p = accountsLib.bindTelegram(lm[1], tgId);
    const tr = BOT_TEXT[p ? p.lang : botLang(m.from.language_code)];
    if (!p) return send(tr.expired, { remove_keyboard: true });
    return send(tr.share(siteBase(p)), { keyboard: [[{ text: tr.shareBtn, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true });
  }

  if (m.contact) {
    const hit = accountsLib.pendingForTelegram(tgId);
    const tr = BOT_TEXT[hit ? hit.p.lang : botLang(m.from.language_code)];
    if (String(m.contact.user_id || '') !== tgId) {
      return send(tr.notOwn, hit ? { keyboard: [[{ text: tr.shareBtn, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } : undefined);
    }
    if (!hit) return send(tr.noLogin, { remove_keyboard: true });
    const phone = normalizePhone(m.contact.phone_number);
    if (!phone) return send(tr.badPhone, { remove_keyboard: true });
    const store = readStore();
    const { acc, created } = accountsLib.upsertAccount(store, {
      tgId, username: m.from.username, firstName: m.from.first_name, lastName: m.from.last_name, phone, deviceId: hit.p.userId,
    });
    acc.lang = hit.p.lang || 'ru';
    if (/^https:\/\//.test(siteBase(hit.p) || '')) acc.base = siteBase(hit.p);
    writeStore(store);
    accountsLib.finish(hit.code, acc.uid);
    await send(tr.done(escHtml(m.from.first_name || '')), backButton(tr, siteBase(hit.p)));
    if (created) {
      telegram.send(`🆕 <b>Nouveau client inscrit</b>\n${escHtml(acc.name || 'Client')}${acc.username ? ' (@' + escHtml(acc.username) + ')' : ''}\n📞 ${escHtml(phone)}\n👥 Inscrits : ${store.accounts.length}`).catch(() => {});
    }
  }
}

/* Rappel « Пора освежить стрижку » aux inscrits Telegram (voir lib/comeback.js) */
let comebackBusy = false;
async function runComebackReminders() {
  if (comebackBusy || !telegram.isEnabled() || !comeback.inSendWindow(salonTimeHM())) return;
  comebackBusy = true;
  try {
    const snap = readStore();
    const due = comeback.dueReminders(snap, salonDateISO(), comeback.delayDays(snap.settings)).slice(0, 25);
    const changes = [];
    for (const d of due) {
      const msg = comeback.message(d.acc, d.lastDate, d.acc.base || siteBase(null));
      try {
        await telegram.call('sendMessage', {
          chat_id: d.acc.tgId, text: msg.text, parse_mode: 'HTML', disable_web_page_preview: true,
          ...(msg.reply_markup ? { reply_markup: msg.reply_markup } : {}),
        });
        changes.push({ id: d.acc.id, remindedFor: d.lastDate, remindedAt: new Date().toISOString() });
      } catch (e) {
        if (/blocked|deactivated|chat not found|forbidden/i.test(e.message)) changes.push({ id: d.acc.id, blocked: true });
        else console.warn('[rappel] ' + e.message);
      }
      await new Promise((r) => setTimeout(r, 400)); // rythme doux pour Telegram
    }
    if (!changes.length) return;
    // Relecture : ne jamais écraser une réservation faite pendant l'envoi
    const store = readStore();
    for (const c of changes) {
      const acc = store.accounts.find((a) => a.id === c.id);
      if (!acc) continue;
      if (c.blocked) acc.blocked = true;
      else { acc.remindedFor = c.remindedFor; acc.remindedAt = c.remindedAt; acc.remindersSent = (acc.remindersSent || 0) + 1; }
    }
    writeStore(store);
    const n = changes.filter((c) => !c.blocked).length;
    if (n) console.log(`[rappel] ${n} rappel(s) « Пора освежить стрижку » envoyé(s)`);
  } catch (e) {
    console.warn('[rappel] ' + (e?.message || e));
  } finally {
    comebackBusy = false;
  }
}

/* Le client commande un abonnement : en attente du virement SBP (24 h), l'admin confirme la réception. */
app.post('/api/subscriptions', (req, res) => {
  const body = req.body || {};
  const userId = clean(body.userId, 100);
  const phone = normalizePhone(clean(body.phone, 30));
  const name = clean(body.name, 80);
  const planId = clean(body.planId, 40);
  if (userId.length < 8 || !phone) return res.status(400).json({ error: 'Téléphone requis', field: 'phone' });
  if (body.consent !== true) return res.status(400).json({ error: 'Consentement requis', field: 'consent' });
  const store = readStore();
  const plan = subsLib.getPlans(store.settings).find((p) => p.id === planId && p.active);
  if (!plan) return res.status(404).json({ error: 'Formule indisponible' });
  const today = salonDateISO();
  // Une seule commande en attente par téléphone : on renvoie celle qui existe déjà
  const open = store.subscriptions.find((x) => x.phone === phone && subsLib.statusOf(x, store.bookings, today) === 'pending');
  if (open) {
    if (!(open.userIds || []).includes(userId)) return res.status(409).json({ error: 'Une commande est déjà en attente pour ce numéro.', code: 'pending_exists' });
    return res.json({ subscription: subsLib.view(open, store.bookings, today), sbp: sbpInfo(store) });
  }
  const sub = subsLib.create(store, plan, { phone, name, userId, source: 'site' });
  sub.consentAt = new Date().toISOString();
  sub.consentVersion = legal.CONSENT_VERSION;
  store.subscriptions.push(sub);
  writeStore(store);
  alerts.subscriptionOrder(sub, store.settings);
  res.json({ subscription: subsLib.view(sub, store.bookings, today), sbp: sbpInfo(store) });
});

function sbpInfo(store) {
  return { phone: store.settings.sbpPhone || '', bank: store.settings.sbpBank || '', recipient: store.settings.sbpRecipient || '' };
}

app.post('/api/subscriptions/mark-paid', (req, res) => {
  const { id, userId } = req.body || {};
  const store = readStore();
  const sub = store.subscriptions.find((x) => x.id === id);
  if (!sub || !userId || !(sub.userIds || []).includes(String(userId))) return res.status(404).json({ error: 'Abonnement introuvable' });
  if (!sub.paidAt && !sub.clientPaidAt && !sub.cancelledAt) {
    sub.clientPaidAt = new Date().toISOString();
    writeStore(store);
    alerts.subscriptionClientPaid(sub, store.settings);
  }
  res.json({ subscription: subsLib.view(sub, store.bookings, salonDateISO()) });
});

/* Prolonger son abonnement de 14 jours, une seule fois (depuis l'appareil relié). */
app.post('/api/subscriptions/extend', (req, res) => {
  const { id, userId } = req.body || {};
  const store = readStore();
  const sub = store.subscriptions.find((x) => x.id === id);
  if (!sub || !userId || !(sub.userIds || []).includes(String(userId))) return res.status(404).json({ error: 'Abonnement introuvable' });
  const r = subsLib.extend(sub, salonDateISO(), store.bookings);
  if (r.error) return res.status(409).json({ error: r.error === 'already' ? 'Déjà prolongé une fois' : 'Abonnement inactif', code: r.error });
  writeStore(store);
  alerts.subscriptionExtended(sub, store.settings);
  res.json({ subscription: subsLib.view(sub, store.bookings, salonDateISO()) });
});

/* Utiliser son abonnement sur un autre téléphone : numéro + code personnel. */
app.post('/api/subscriptions/link', (req, res) => {
  const ip = req.socket?.remoteAddress || 'ip';
  if (subLinkBlocked(ip)) return res.status(429).json({ error: 'Trop d\'essais. Réessayez dans 15 minutes.' });
  const body = req.body || {};
  const userId = clean(body.userId, 100);
  const phone = normalizePhone(clean(body.phone, 30));
  const code = clean(body.code, 20).toUpperCase().replace(/\s/g, '').replace(/^LK-?/, 'LK-');
  const store = readStore();
  const sub = userId.length >= 8 && phone && store.subscriptions.find((x) => x.code === code && x.phone === phone && !x.cancelledAt);
  if (!sub) { subLinkFail(ip); return res.status(404).json({ error: 'Code ou numéro incorrect', code: 'bad_code' }); }
  sub.userIds = [...new Set([...(sub.userIds || []), userId])].slice(-5);
  writeStore(store);
  res.json({ subscription: subsLib.view(sub, store.bookings, salonDateISO()) });
});

/* Espace du client (son appareil) : carte de fidélité, bonus, avoir, abonnements.
   Retrouvé uniquement par l'identifiant privé de l'appareil — jamais par un numéro saisi. */
app.get('/api/me', (req, res) => {
  const userId = clean(req.query.userId, 100);
  if (userId.length < 8) return res.json({ known: false });
  const store = purgeExpiredPending(readStore());
  const today = salonDateISO();
  const own = [
    ...store.bookings.filter((b) => ownsBooking(b, userId)).map((b) => ({ phone: b.phone, at: b.createdAt || '' })),
    ...store.subscriptions.filter((x) => (x.userIds || []).includes(userId)).map((x) => ({ phone: x.phone, at: x.createdAt || '' })),
  ].filter((x) => x.phone && !String(x.phone).startsWith('supprimé-')).sort((a, b) => b.at.localeCompare(a.at));
  // Compte Telegram : numéro vérifié par Telegram, bonus visibles même avant la première réservation sur ce compte
  const account = store.accounts.find((a) => a.uid === userId);
  if (!own.length && !account) return res.json({ known: false });
  const phone = account ? account.phone : own[0].phone;
  const subscriptions = store.subscriptions
    .filter((x) => x.phone === phone && (x.userIds || []).includes(userId))
    .map((x) => subsLib.view(x, store.bookings, today))
    .filter((v) => ['pending', 'active'].includes(v.status) || (v.endsAt && v.endsAt >= subsLib.addDays(today, -30)));
  // Titulaire de la carte : prénom (dernier saisi), numéro masqué, client depuis — jamais le numéro complet
  const mineBk = store.bookings.filter((b) => b.phone === phone).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  const lastName = [...mineBk].reverse().find((b) => b.name)?.name || account?.name || store.subscriptions.find((x) => x.phone === phone && x.name)?.name || '';
  const digits = String(phone).replace(/\D/g, '');
  const holder = {
    name: String(lastName).trim().split(/\s+/)[0].slice(0, 24),
    phoneMasked: digits.length >= 4 ? `•• ${digits.slice(-4, -2)} ${digits.slice(-2)}` : '',
    since: (mineBk[0]?.createdAt || own[own.length - 1]?.at || account?.createdAt || '').slice(0, 7), // AAAA-MM
    cardNo: digits.slice(-4).padStart(4, '0'),
  };
  const ref = refCodeFor(store, phone);
  if (ref.created) writeStore(store);
  holder.refCode = ref.code;
  res.json({ known: true, ...offersLib.loyaltyStatus(store, phone, today), holder, subscriptions, priority: subsLib.hasPriority(store, { phone, userId, today }) });
});

app.get('/api/admin/subscriptions', requireAdmin, (_req, res) => {
  const store = readStore();
  const today = salonDateISO();
  res.json(store.subscriptions
    .map((x) => subsLib.view(x, store.bookings, today, { admin: true }))
    .filter((v) => v.status !== 'unpaid' || v.createdAt >= subsLib.addDays(today, -7) + 'T')
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')));
});

/* Vente au salon (payé sur place) : actif tout de suite ; le client le relie à son téléphone avec le code. */
app.post('/api/admin/subscriptions', requireAdmin, (req, res) => {
  const body = req.body || {};
  const phone = normalizePhone(clean(body.phone, 30));
  if (!phone) return res.status(400).json({ error: 'Numéro de téléphone invalide.' });
  const store = readStore();
  const plan = subsLib.getPlans(store.settings).find((p) => p.id === clean(body.planId, 40));
  if (!plan) return res.status(404).json({ error: 'Formule introuvable.' });
  const sub = subsLib.create(store, plan, { phone, name: clean(body.name, 80), userId: '', source: 'salon' });
  subsLib.activate(sub, salonDateISO());
  store.subscriptions.push(sub);
  writeStore(store);
  res.json(subsLib.view(sub, store.bookings, salonDateISO(), { admin: true }));
});

app.post('/api/admin/subscriptions/:id/activate', requireAdmin, (req, res) => {
  const store = readStore();
  const sub = store.subscriptions.find((x) => x.id === req.params.id);
  if (!sub || sub.cancelledAt) return res.status(404).json({ error: 'Abonnement introuvable.' });
  if (!sub.paidAt) subsLib.activate(sub, salonDateISO());
  writeStore(store);
  res.json(subsLib.view(sub, store.bookings, salonDateISO(), { admin: true }));
});

app.post('/api/admin/subscriptions/:id/cancel', requireAdmin, (req, res) => {
  const store = readStore();
  const sub = store.subscriptions.find((x) => x.id === req.params.id);
  if (!sub) return res.status(404).json({ error: 'Abonnement introuvable.' });
  if (!sub.cancelledAt) {
    sub.refundAmount = subsLib.refundOf(sub, store.bookings, store.settings.services || []);
    sub.cancelledAt = new Date().toISOString();
  }
  writeStore(store);
  res.json({ ok: true, refund: sub.refundAmount || 0 });
});

/* ---------- Galerie « Наши работы » (admin) ---------- */
const GALLERY_MAX = 24;
function detectImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

app.post('/api/admin/gallery', requireAdmin, (req, res) => {
  const store = readStore();
  const gallery = store.settings.gallery || [];
  if (gallery.length >= GALLERY_MAX) return res.status(400).json({ error: `Maximum ${GALLERY_MAX} photos` });
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.dataUrl || ''));
  if (!m) return res.status(400).json({ error: 'Image invalide' });
  const buf = Buffer.from(m[2], 'base64');
  const ext = detectImage(buf); // on vérifie le vrai contenu, pas seulement le nom
  if (!ext) return res.status(400).json({ error: 'Format non reconnu (JPEG, PNG ou WebP)' });
  if (buf.length > 2.5 * 1024 * 1024) return res.status(400).json({ error: 'Photo trop lourde' });
  const file = `${uuidv4()}.${ext}`;
  fs.writeFileSync(path.join(GALLERY_DIR, file), buf);
  const item = { id: file.split('.')[0], file, alt: clean(req.body?.alt, 120) };
  store.settings.gallery = [...gallery, item];
  writeStore(store);
  res.json({ ok: true, item, gallery: store.settings.gallery });
});

app.delete('/api/admin/gallery/:id', requireAdmin, (req, res) => {
  const store = readStore();
  const gallery = store.settings.gallery || [];
  const item = gallery.find((g) => g.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Photo introuvable' });
  store.settings.gallery = gallery.filter((g) => g.id !== item.id);
  writeStore(store);
  try { fs.unlinkSync(path.join(GALLERY_DIR, item.file)); } catch { /* déjà supprimée */ }
  res.json({ ok: true, gallery: store.settings.gallery });
});

/* Documents 152-ФЗ (russe ; ?lang=en ou ?lang=fr pour les traductions informatives) */
app.get('/soglasie', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(legal.consentPage(readStore().settings, ['en', 'fr'].includes(req.query.lang) ? req.query.lang : 'ru'));
});
app.get('/privacy', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(legal.privacyPage(readStore().settings, ['en', 'fr'].includes(req.query.lang) ? req.query.lang : 'ru'));
});

/* Admin : retrait du consentement -> données du client effacées (anonymisées) dans toutes ses réservations. */
app.delete('/api/admin/clients/:phone', requireAdmin, (req, res) => {
  const phone = decodeURIComponent(req.params.phone);
  const store = readStore();
  const anon = 'supprimé-' + crypto.createHash('sha256').update(phone).digest('hex').slice(0, 8);
  let count = 0;
  for (const sub of store.subscriptions) {
    if (sub.phone === phone) { sub.phone = anon; sub.name = ''; sub.userIds = []; }
  }
  for (const b of store.bookings) {
    if (b.phone === phone) {
      b.phone = anon;
      b.name = '';
      b.email = '';
      b.userId = '';
      b.erasedAt = new Date().toISOString();
      count++;
    }
    if (b.discount?.referrerPhone === phone) b.discount.referrerPhone = anon;
  }
  delete store.clientNotes[phone];
  if (store.refCodes) delete store.refCodes[phone];
  store.accounts = store.accounts.filter((a) => a.phone !== phone);
  writeStore(store);
  notifications.appendLog({ channel: 'admin', to: 'salon', subject: 'Données client supprimées (152-ФЗ)', body: `${count} réservation(s) anonymisée(s).`, status: 'info' });
  res.json({ ok: true, count });
});

/* Adresse inconnue : vraie réponse 404 (plus la page d'accueil en 200, mauvaise pour Yandex/Google). */
app.use((req, res) => {
  const url = new URL(req.url, 'http://x');
  res.statusCode = 404;
  if (url.pathname.startsWith('/api/') || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'Route introuvable' }));
  }
  // Fichier manquant (image, script…) : réponse courte, pas de page HTML
  if (/\.[a-z0-9]{2,5}$/i.test(url.pathname)) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('Not found');
  }
  const q = url.searchParams.get('lang');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(notFoundPage(readStore().settings, NOT_FOUND_LANGS.includes(q) ? q : 'ru'));
});

/* Cycle sans date de départ (anciennes données) : on la fixe une fois à aujourd'hui pour que les jours ouverts
   ne glissent plus, et l'admin est invité à la vérifier (cycleAnchorAuto). */
(() => {
  const store = readStore();
  if ((Number(store.settings.offDays) || 0) > 0 && !store.settings.cycleAnchor) {
    store.settings.cycleAnchor = salonDateISO();
    store.settings.cycleAnchorAuto = true;
    writeStore(store);
    console.log(`[planning] Date de départ du cycle fixée au ${store.settings.cycleAnchor} — à vérifier dans Paramètres.`);
  }
})();

app.listen(PORT, () => {
  console.log(`LK Studio Barber — http://localhost:${PORT}`);
  console.log(`  Stripe: ${payments.isStripeEnabled() ? 'activé' : 'simulation'}`);
  console.log(`  Notifications: ${process.env.SMTP_HOST ? 'SMTP' : 'simulation (journal local)'}`);
  console.log(`  Alertes e-mail : ${alerts.describe(readStore().settings)}`);
  if (!ADMIN_ENABLED) {
    console.warn('  ⚠ Espace admin désactivé : définissez un ADMIN_PASSWORD solide (8+ caractères) dans .env');
  }
  notifications.startReminderScheduler(readStore, writeStore);
  setTimeout(runComebackReminders, 60e3);
  setInterval(runComebackReminders, 30 * 60e3);

  // Bouton « ✅ Confirmer l'acompte » dans Telegram
  telegram.startPolling((id) => {
    const store = readStore();
    const b = store.bookings.find((x) => x.id === id);
    if (!b) return { ok: false, reason: 'Réservation introuvable (expirée ?)' };
    if (b.status === 'cancelled') return { ok: false, reason: 'Réservation annulée' };
    if (b.status === 'confirmed') return { ok: true, already: true, booking: b };
    const booking = confirmBookingById(id, { paymentMethod: 'sbp_manual', paidAmount: store.settings.depositAmount || 0 });
    return { ok: true, booking };
  }, (id) => {
    // « Virement reçu : garder l'avoir » (annulation à temps d'une réservation payée mais pas encore confirmée)
    const store = readStore();
    const b = store.bookings.find((x) => x.id === id);
    if (!b || b.status !== 'cancelled') return { ok: false, reason: 'Réservation introuvable' };
    if (b.depositCredit) return { ok: true, amount: b.depositCredit, booking: b };
    if (!b.clientPaidAt || !b.cancelledInTime) return { ok: false, reason: 'Non éligible' };
    b.depositCredit = Number(store.settings.depositAmount) || 0;
    b.paymentMethod = 'sbp_manual';
    writeStore(store);
    return { ok: true, amount: b.depositCredit, booking: b };
  }, onBotMessage);
});
