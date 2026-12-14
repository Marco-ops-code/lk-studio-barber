/* Offres LK Studio : 1re visite, fidélité, parrainage.
   Tout est recalculé à partir des réservations (pas de compteur séparé à tenir à jour) :
   une réservation annulée ou expirée rend automatiquement la réduction utilisée. */

const DEFAULT_OFFERS = {
  firstVisit: { enabled: true, amount: 100 },   // -100 ₽ pour un nouveau client
  loyalty: { enabled: true, every: 5, percent: 50 }, // après 5 visites, la suivante -50 %
  referral: { enabled: true, percent: 15 },     // ami parrainé -15 %, parrain -15 % sur sa prochaine visite
};

function getOffers(settings) {
  const o = settings.offers || {};
  return {
    firstVisit: { ...DEFAULT_OFFERS.firstVisit, ...(o.firstVisit || {}) },
    loyalty: { ...DEFAULT_OFFERS.loyalty, ...(o.loyalty || {}) },
    referral: { ...DEFAULT_OFFERS.referral, ...(o.referral || {}) },
  };
}

const { salonDateISO, salonTimeHM } = require('./locale');

const active = (b) => b.status !== 'cancelled';
const typeOf = (b) => b.discount?.type || null;

/* Calcule la meilleure réduction pour ce téléphone et cette prestation.
   excludeId : réservation à ignorer (recalcul d'une réservation existante). */
function computeOffer(store, { phone, serviceId, referrerPhone, today, excludeId }) {
  const settings = store.settings;
  const offers = getOffers(settings);
  const service = (settings.services || []).find((s) => s.id === serviceId);
  if (!service) return null;

  const price = Math.max(0, Math.round(Number(service.price) || 0));
  const all = store.bookings.filter((b) => b.id !== excludeId);
  const mine = all.filter((b) => b.phone === phone && active(b));

  // Visites payées = réservations confirmées passées ou du jour, hors coupe "fidélité" et hors abonnement.
  const paidVisits = countPaidVisits(mine, today, settings.services);
  const loyaltyUsed = mine.filter((b) => typeOf(b) === 'loyalty').length;
  const every = Math.max(1, Number(offers.loyalty.every) || 5);
  const isNew = mine.length === 0;

  const candidates = [];

  if (offers.firstVisit.enabled && isNew) {
    candidates.push({ type: 'first_visit', amount: Math.min(price, Math.round(Number(offers.firstVisit.amount) || 0)) });
  }

  if (offers.loyalty.enabled && Math.floor(paidVisits / every) > loyaltyUsed) {
    candidates.push({ type: 'loyalty', percent: offers.loyalty.percent, amount: Math.round(price * offers.loyalty.percent / 100) });
  }

  // Parrainage côté ami : nouveau client + parrain = client existant (au moins 1 visite confirmée).
  let referral = null;
  if (offers.referral.enabled && referrerPhone) {
    if (referrerPhone === phone) referral = 'self';
    else if (!isNew) referral = 'not_new';
    else {
      const referrerKnown = all.some((b) => b.phone === referrerPhone && b.status === 'confirmed' && !b.noShow);
      referral = referrerKnown ? 'applied' : 'unknown';
      if (referrerKnown) {
        candidates.push({ type: 'referral', percent: offers.referral.percent, amount: Math.round(price * offers.referral.percent / 100), referrerPhone });
      }
    }
  }

  // Parrainage côté parrain : 1 bonus par ami réellement venu (visite faite, pas absent), utilisable une fois.
  const earned = all.filter((b) => typeOf(b) === 'referral' && b.discount.referrerPhone === phone && visitDone(b, today, settings.services)).length;
  const usedRewards = mine.filter((b) => typeOf(b) === 'referrer_reward').length;
  const credits = Math.max(0, earned - usedRewards);
  if (offers.referral.enabled && credits > 0) {
    candidates.push({ type: 'referrer_reward', percent: offers.referral.percent, amount: Math.round(price * offers.referral.percent / 100) });
  }

  // Pas de cumul : la plus avantageuse pour le client.
  const best = candidates.filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount)[0] || null;
  const total = price - (best ? best.amount : 0);

  // Avoir : acomptes conservés après une annulation faite à temps (pas de remboursement).
  // Le nouvel acompte reste dû ; l'avoir réduit seulement le reste à payer au salon.
  const deposit = Math.max(0, Math.round(Number(settings.depositAmount) || 0));
  const credit = creditBalance(all, phone);
  const creditUsed = Math.min(credit, Math.max(0, total - deposit));
  const payAtSalon = Math.max(0, total - deposit - creditUsed);

  return {
    serviceId: service.id,
    serviceName: service.name,
    price,
    discount: best,
    total,
    deposit,
    credit,
    creditUsed,
    payAtSalon,
    referral,
    progress: { paidVisits: paidVisits - loyaltyUsed * every, every, credits },
  };
}

/* Une visite est « faite » quand le rendez-vous est confirmé, que le client n'a pas été marqué absent
   et que l'heure de fin est passée (heure du salon). Avant, rien ne compte : ni tampon, ni bonus parrain. */
function endHM(b, services) {
  const dur = Number((services || []).find((s) => s.id === b.serviceId)?.duration) || 30;
  const [h, m] = String(b.time || '00:00').split(':').map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + dur);
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}
function visitDone(b, today, services) {
  if (b.status !== 'confirmed' || b.noShow) return false;
  if (b.date !== today) return b.date < today;
  return today === salonDateISO() ? endHM(b, services) <= salonTimeHM() : true;
}

/* Visites qui comptent pour la carte de fidélité (pas les coupes déjà réduites : fidélité, abonnement). */
function countPaidVisits(mine, today, services) {
  return mine.filter((b) => visitDone(b, today, services) && typeOf(b) !== 'loyalty' && !b.subscriptionId).length;
}

/* Carte de fidélité d'un client (site client + admin), sans dépendre d'une prestation. */
function loyaltyStatus(store, phone, today) {
  const offers = getOffers(store.settings);
  const all = store.bookings;
  const mine = all.filter((b) => b.phone === phone && active(b));
  const every = Math.max(1, Number(offers.loyalty.every) || 5);
  const paid = countPaidVisits(mine, today, store.settings.services);
  const loyaltyUsed = mine.filter((b) => typeOf(b) === 'loyalty').length;
  const earnedRewards = Math.floor(paid / every);
  const rewardsAvailable = Math.max(0, earnedRewards - loyaltyUsed);
  const referralEarned = all.filter((b) => typeOf(b) === 'referral' && b.discount.referrerPhone === phone && visitDone(b, today, store.settings.services)).length;
  const referralUsed = mine.filter((b) => typeOf(b) === 'referrer_reward').length;
  return {
    loyalty: {
      enabled: Boolean(offers.loyalty.enabled), every, percent: offers.loyalty.percent,
      stamps: rewardsAvailable > 0 ? every : paid - earnedRewards * every, // tampons sur la carte en cours
      rewardsAvailable, rewardsUsed: loyaltyUsed, totalVisits: paid,
    },
    referral: { enabled: Boolean(offers.referral.enabled), percent: offers.referral.percent, earned: referralEarned, used: referralUsed, available: Math.max(0, referralEarned - referralUsed) },
    credit: creditBalance(all, phone),
    firstVisitAvailable: Boolean(offers.firstVisit.enabled) && mine.length === 0,
    noShows: mine.filter((b) => b.noShow).length,
  };
}

/* Solde d'avoir d'un client :
   + acomptes gardés (réservations annulées à temps, ou annulées par le salon)
   − avoir utilisé par les réservations actives ou annulées trop tard (avoir perdu avec elles). */
function creditBalance(bookings, phone) {
  let balance = 0;
  for (const b of bookings) {
    if (b.phone !== phone) continue;
    if (b.status === 'cancelled') balance += Number(b.depositCredit) || 0;
    if (b.status !== 'cancelled' || b.creditForfeited) balance -= Number(b.creditUsed) || 0;
  }
  return Math.max(0, balance);
}

module.exports = { DEFAULT_OFFERS, getOffers, computeOffer, creditBalance, loyaltyStatus, visitDone };
