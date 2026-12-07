/* Réglages "Russie" : fuseau horaire du salon et format des numéros. */

// Fuseau du salon (le serveur, lui, tourne souvent en UTC chez l'hébergeur).
const SALON_TZ = process.env.SALON_TZ || 'Europe/Moscow';

/* Date du jour au salon, au format AAAA-MM-JJ (ex. 2026-12-07). */
function salonDateISO(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 24 * 3600 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SALON_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

/* Heure actuelle au salon, format HH:MM (ex. 14:05). */
function salonTimeHM() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: SALON_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date());
}

/* Minutes entre maintenant (heure du salon) et un rendez-vous AAAA-MM-JJ + HH:MM. Négatif = déjà passé. */
function minutesUntil(date, time) {
  const toMin = (d, t) => {
    const [y, m, dd] = d.split('-').map(Number);
    const [h, mi] = t.split(':').map(Number);
    return Date.UTC(y, m - 1, dd, h, mi) / 60000;
  };
  return toMin(date, time) - toMin(salonDateISO(), salonTimeHM());
}

/* 8 900 123-45-67 / 9001234567 / +7 (900) … -> +79001234567.
   Numéro étranger accepté s'il commence par + (8 à 15 chiffres). Sinon null. */
function normalizePhone(raw) {
  const s = String(raw || '').trim();
  const digits = s.replace(/\D/g, '');
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return '+7' + digits.slice(1);
  if (digits.length === 10 && digits[0] === '9') return '+7' + digits;
  if (s.startsWith('+') && digits.length >= 8 && digits.length <= 15) return '+' + digits;
  return null;
}

/* 1300 -> "1 300 ₽" */
function rub(n) {
  return (Number(n) || 0).toLocaleString('ru-RU', { maximumFractionDigits: 0 }).replace(/ /g, ' ') + ' ₽';
}

module.exports = { SALON_TZ, salonDateISO, salonTimeHM, minutesUntil, normalizePhone, rub };
