/** Logique planning : N jours ouvrés + M jours off (cycle répété) */

/* Date de départ du cycle (1er jour travaillé). Toujours fixée (au démarrage du serveur au besoin) :
   sans elle, « aujourd'hui » servirait de départ et les jours ouverts glisseraient chaque jour. */
function getCycleAnchor(settings) {
  if (settings.cycleAnchor) return new Date(settings.cycleAnchor + 'T12:00:00');
  return new Date('2026-01-01T12:00:00'); // repli fixe (jamais utilisé une fois le serveur démarré)
}

function isOpenDay(isoDate, settings) {
  const work = Math.max(1, settings.workDays ?? 2);
  const off = Math.max(0, settings.offDays ?? 2);
  const cycle = work + off;
  if (cycle <= work) return true;

  const anchor = getCycleAnchor(settings);
  anchor.setHours(0, 0, 0, 0);
  const d = new Date(isoDate + 'T12:00:00');
  const diffDays = Math.floor((d - anchor) / (24 * 3600 * 1000));
  const pos = ((diffDays % cycle) + cycle) % cycle;
  return pos < work;
}

function cycleLabel(settings) {
  const w = settings.workDays ?? 2;
  const o = settings.offDays ?? 2;
  if (o === 0) return 'Ouvert tous les jours';
  return `${w} jour${w > 1 ? 's' : ''} ouvré${w > 1 ? 's' : ''} / ${o} jour${o > 1 ? 's' : ''} off`;
}

/* Horaires à la demi-heure : « 09:30 » / « 21:30 ». Anciennes données (openingHour: 9) toujours comprises. */
const HM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
function toMin(hm) { const m = HM_RE.exec(String(hm || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
function toHM(min) { return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); }
function openMin(s) { return toMin(s.openingTime) ?? (Number(s.openingHour ?? 9) * 60); }
function closeMin(s) { return toMin(s.closingTime) ?? (Number(s.closingHour ?? 19) * 60); }
function step(s) { return Math.max(10, Number(s.slotIntervalMin) || 30); }

/* Le créneau existe-t-il dans la grille du salon (heures d'ouverture + pas des créneaux) ? */
function isValidSlotTime(time, s) {
  const t = toMin(time);
  if (t === null) return false;
  const o = openMin(s);
  return t >= o && t < closeMin(s) && (t - o) % step(s) === 0;
}

/* Fermeture exceptionnelle (maladie, travaux, congés…) couvrant ce jour ? */
function closureOn(isoDate, closures) {
  return (closures || []).find((c) => c.from <= isoDate && isoDate <= c.to) || null;
}

module.exports = { isOpenDay, cycleLabel, getCycleAnchor, toMin, toHM, openMin, closeMin, step, isValidSlotTime, closureOn };
