/* Abonnements clients (« Абонемент ») : N visites à prix fixe, valables X jours.
   - Le salon crée ses formules dans l'admin (settings.plans).
   - Le client achète en ligne (virement SBP, comme l'acompte) → l'admin confirme la réception → actif.
     Le salon peut aussi créer un abonnement directement (payé sur place).
   - Une réservation couverte par l'abonnement est confirmée tout de suite, sans acompte.
   - Visites utilisées recalculées à partir des réservations (comme les offres) :
     annulée à temps → visite rendue ; annulée moins d'1 h avant → visite perdue.
   - Sécurité : le téléphone n'est pas vérifié, donc l'abonnement ne s'utilise que depuis
     l'appareil qui l'a acheté, ou après saisie de son code personnel (ex. « LK-7Q4M »). */
const crypto = require('crypto');

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans 0/O, 1/I/L
const PAY_WINDOW_H = 24; // délai pour payer un abonnement commandé en ligne

function newCode() {
  let s = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return 'LK-' + s;
}

const clampInt = (v, min, max, def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

/* Formules nettoyées (les valeurs viennent de l'admin, mais on ne fait confiance à rien). */
function normalizePlans(raw, services = []) {
  const ids = new Set(services.map((s) => s.id));
  return (Array.isArray(raw) ? raw : []).slice(0, 12).map((p, i) => ({
    id: typeof p.id === 'string' && /^[a-z0-9-]{3,40}$/.test(p.id) ? p.id : 'plan-' + crypto.randomBytes(4).toString('hex'),
    name: String(p.name || '').trim().slice(0, 60) || `Абонемент ${i + 1}`,
    visits: clampInt(p.visits, 1, 30, 4),
    days: clampInt(p.days, 7, 365, 30),
    price: clampInt(p.price, 0, 1000000, 0),
    serviceIds: (Array.isArray(p.serviceIds) ? p.serviceIds : []).filter((id) => ids.has(id)),
    active: p.active !== false,
    priority: Boolean(p.priority), // accès aux créneaux prioritaires
    promo: Boolean(p.promo),       // mise en avant (fenêtre sur le site)
  }));
}

/* Formule proposée par défaut (une seule fois, tant que le salon n'a pas enregistré ses formules) :
   LK Club — 3 coupes homme en 60 jours, 2 400 ₽ au lieu de 2 700 ₽ (priorité désactivée pour l'instant, activable dans l'admin). */
function defaultPlans(services = []) {
  const cut = services.find((x) => /стрижк/i.test(x.name) && !/бород/i.test(x.name)) || services[0];
  return [{
    id: 'plan-lk-club', name: 'LK Club', visits: 3, days: 60, price: 2400,
    serviceIds: cut ? [cut.id] : [], active: true, priority: false, promo: true, // priorité désactivée pour le lancement
  }];
}

/* Créneaux prioritaires : réservés aux abonnés jusqu'à `releaseHours` avant l'heure, puis ouverts à tous. */
function normalizePriority(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const slots = (Array.isArray(r.slots) ? r.slots : []).filter((t) => /^\d{2}:\d{2}$/.test(t)).slice(0, 96);
  return { slots: [...new Set(slots)].sort(), releaseHours: clampInt(r.releaseHours, 0, 168, 24) };
}

function getPlans(settings) {
  return normalizePlans(settings.plans, settings.services || []);
}

const addDays = (iso, n) => {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/* Visites consommées : réservations actives + annulées trop tard. */
function usedVisits(sub, bookings) {
  return bookings.filter((b) => b.subscriptionId === sub.id && (b.status !== 'cancelled' || b.subscriptionForfeited)).length;
}

function statusOf(sub, bookings, today, now = Date.now()) {
  if (sub.cancelledAt) return 'cancelled';
  if (!sub.paidAt) return new Date(sub.payBy).getTime() < now && !sub.clientPaidAt ? 'unpaid' : 'pending';
  if (sub.endsAt < today) return 'expired';
  if (usedVisits(sub, bookings) >= sub.visits) return 'used';
  return 'active';
}

/* Vue complète (admin) ou réduite (client) d'un abonnement. */
function view(sub, bookings, today, { admin = false } = {}) {
  const used = usedVisits(sub, bookings);
  const out = {
    id: sub.id, code: sub.code, planName: sub.planName, visits: sub.visits, used,
    remaining: Math.max(0, sub.visits - used), price: sub.price, days: sub.days,
    serviceIds: sub.serviceIds || [], status: statusOf(sub, bookings, today),
    createdAt: sub.createdAt, payBy: sub.payBy || null, clientPaidAt: sub.clientPaidAt || null,
    paidAt: sub.paidAt || null, startsAt: sub.startsAt || null, endsAt: sub.endsAt || null,
    extendedAt: sub.extendedAt || null, extendDays: EXTEND_DAYS,
  };
  if (admin) Object.assign(out, { phone: sub.phone, name: sub.name, source: sub.source, cancelledAt: sub.cancelledAt || null, linkedDevices: (sub.userIds || []).length, unitPrice: Number(sub.unitPrice) || null, refundAmount: sub.refundAmount ?? null });
  return out;
}

/* Abonnement utilisable pour cette réservation (le plus proche de sa fin d'abord). */
function findUsable(store, { phone, userId, serviceId, date, today }) {
  return (store.subscriptions || [])
    .filter((s) => s.phone === phone && (s.userIds || []).includes(userId))
    .filter((s) => statusOf(s, store.bookings, today) === 'active')
    .filter((s) => s.startsAt <= date && date <= s.endsAt)
    .filter((s) => !(s.serviceIds || []).length || s.serviceIds.includes(serviceId))
    .sort((a, b) => a.endsAt.localeCompare(b.endsAt))[0] || null;
}

/* Le client (cet appareil + ce téléphone) a-t-il un abonnement actif donnant la priorité, valable ce jour-là ? */
function hasPriority(store, { phone, userId, date, today }) {
  const plans = getPlans(store.settings);
  return (store.subscriptions || []).some((x) => {
    if (x.phone !== phone || !(x.userIds || []).includes(userId)) return false;
    if (statusOf(x, store.bookings, today) !== 'active') return false;
    if (date && !(x.startsAt <= date && date <= x.endsAt)) return false;
    const pr = x.priority !== undefined ? x.priority : plans.find((p) => p.id === x.planId)?.priority;
    return Boolean(pr);
  });
}

/* Prix normal d'une coupe incluse (le moins cher des services inclus), figé à l'achat pour le remboursement. */
function unitPriceOf(plan, services = []) {
  const svcs = services.filter((x) => !plan.serviceIds.length || plan.serviceIds.includes(x.id));
  return svcs.length ? Math.min(...svcs.map((x) => Number(x.price) || 0)) : 0;
}

/* Remboursement à la résiliation : prix payé − coupes faites au prix normal (jamais négatif). */
function refundOf(sub, bookings, services = []) {
  if (!sub.paidAt) return 0;
  const unit = Number(sub.unitPrice) || unitPriceOf({ serviceIds: sub.serviceIds || [] }, services);
  return Math.max(0, Number(sub.price) - usedVisits(sub, bookings) * unit);
}

const EXTEND_DAYS = 14;
/* Prolongation une seule fois de 14 jours (voyage, maladie…), tant que l'abonnement est actif. */
function extend(sub, today, bookings) {
  if (sub.extendedAt) return { error: 'already' };
  if (statusOf(sub, bookings, today) !== 'active') return { error: 'inactive' };
  sub.endsAt = addDays(sub.endsAt, EXTEND_DAYS);
  sub.extendedAt = new Date().toISOString();
  return { ok: true };
}

function create(store, plan, { phone, name, userId, source }) {
  const sub = {
    id: crypto.randomUUID(), code: newCode(), planId: plan.id, planName: plan.name,
    visits: plan.visits, days: plan.days, price: plan.price, serviceIds: plan.serviceIds,
    priority: Boolean(plan.priority),
    unitPrice: unitPriceOf(plan, store.settings.services || []),
    phone, name: name || '', userIds: userId ? [userId] : [], source,
    createdAt: new Date().toISOString(),
    payBy: new Date(Date.now() + PAY_WINDOW_H * 3600e3).toISOString(),
  };
  // Code unique
  while ((store.subscriptions || []).some((s) => s.code === sub.code)) sub.code = newCode();
  return sub;
}

function activate(sub, today) {
  sub.paidAt = new Date().toISOString();
  sub.startsAt = today;
  sub.endsAt = addDays(today, sub.days - 1);
  return sub;
}

module.exports = { unitPriceOf, refundOf, extend, EXTEND_DAYS, defaultPlans, normalizePriority, hasPriority, getPlans, normalizePlans, statusOf, usedVisits, view, findUsable, create, activate, addDays, PAY_WINDOW_H };
