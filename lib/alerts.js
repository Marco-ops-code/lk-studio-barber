/* Alertes pour le salon : Telegram + e-mail.
   L'e-mail sert de secours quand Telegram est bloqué ou en panne (fréquent en Russie),
   ou double chaque alerte si ALERTES_EMAIL=toujours. Une erreur d'alerte ne bloque jamais une réservation. */
const telegram = require('./telegram');
const { sendEmail } = require('./notifications');

const DISCOUNTS = {
  first_visit: 'réduction 1re visite', loyalty: 'réduction fidélité',
  referral: 'réduction parrainage', referrer_reward: 'bonus parrainage',
};
const rub = (n) => (Number(n) || 0).toLocaleString('ru-RU').replace(/\s/g, ' ') + ' ₽';
const frDate = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
});
const hm = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });

function mode() {
  const m = String(process.env.ALERTES_EMAIL || 'secours').trim().toLowerCase();
  return ['secours', 'toujours', 'non'].includes(m) ? m : 'secours';
}
function adminEmail(settings) {
  return String(process.env.ADMIN_EMAIL || (settings && settings.operatorEmail) || '').trim();
}
function siteUrl() {
  return String(process.env.PUBLIC_URL || 'http://localhost:' + (process.env.PORT || 3000)).replace(/\/$/, '');
}

function lines(b) {
  return [
    `Client : ${b.name || 'Client'} — ${b.phone}`,
    `Date : ${frDate(b.date)} à ${b.time}`,
    b.serviceName ? `Prestation : ${b.serviceName}` : '',
    b.subscriptionId ? `Payé par abonnement « ${b.subscriptionName || ''} »` : b.total != null ? `Prix : ${rub(b.total)}${b.discount ? ` (${DISCOUNTS[b.discount.type] || 'réduction'} −${rub(b.discount.amount)})` : ''}` : '',
    b.creditUsed ? `Avoir utilisé : −${rub(b.creditUsed)}` : '',
  ].filter(Boolean).join('\n');
}

/* Envoie l'alerte Telegram, puis l'e-mail selon le mode. */
async function dispatch(tgPromise, settings, subject, body) {
  let tg = { ok: false, skipped: true };
  try { tg = (await tgPromise) || tg; } catch (err) { tg = { ok: false, error: err.message }; }
  const m = mode();
  const to = adminEmail(settings);
  if (m === 'non' || !to) return { telegram: tg, email: { skipped: true } };
  if (m === 'secours' && tg.ok) return { telegram: tg, email: { skipped: true } };
  const why = tg.ok ? '' : tg.skipped ? '' : `\n\n(Envoyé par e-mail car Telegram est injoignable : ${tg.error || 'erreur inconnue'})`;
  const email = await sendEmail(to, `LK Studio — ${subject}`, `${body}\n\nOuvrir l'espace admin : ${siteUrl()}${why}`);
  if (!email.ok) console.warn('[alertes e-mail] envoi impossible :', email.error);
  return { telegram: tg, email };
}

function newBooking(b, settings) {
  const until = b.pendingUntil ? `\nPaiement attendu avant ${hm(b.pendingUntil)} (sinon le créneau est libéré).` : '';
  return dispatch(telegram.notifyNewBooking(b, settings), settings,
    `Nouvelle réservation ${b.date.split('-').reverse().slice(0, 2).join('.')} à ${b.time}`,
    `Nouvelle réservation\n\n${lines(b)}\n\nAcompte attendu : ${rub(settings.depositAmount)} par SBP.${until}\nConfirmez-le dans l'espace admin dès que le virement est arrivé.`);
}

function clientPaid(b, settings) {
  return dispatch(telegram.notifyClientPaid(b, settings), settings,
    `Virement signalé — ${b.name || b.phone}`,
    `Le client indique avoir envoyé l'acompte.\nVérifiez votre compte (${rub(settings.depositAmount)}), puis confirmez dans l'espace admin.\n\n${lines(b)}`);
}

function cancelled(b, settings) {
  let money = '';
  if (b.depositCredit) money = `\nAnnulée à temps : ${rub(b.depositCredit)} gardés en avoir pour sa prochaine réservation.`;
  else if (b.depositLost) money = `\nAnnulée moins d'1 h avant : acompte de ${rub(b.depositLost)} perdu (pas de remboursement).`;
  else if (b.clientPaidAt && b.cancelledInTime) money = '\nIl avait signalé un virement non encore confirmé : vérifiez votre compte et, si l\'acompte est arrivé, enregistrez l\'avoir dans l\'espace admin.';
  return dispatch(telegram.notifyCancelled(b), settings,
    `Réservation annulée ${b.date.split('-').reverse().slice(0, 2).join('.')} à ${b.time}`,
    `Réservation annulée par le client\n\n${lines(b)}${money}`);
}

function expired(b, settings) {
  return dispatch(telegram.notifyExpired(b), settings,
    `Créneau libéré ${b.date.split('-').reverse().slice(0, 2).join('.')} à ${b.time}`,
    `Créneau libéré : l'acompte n'est pas arrivé à temps.\n\n${lines(b)}`);
}

function describe(settings) {
  const to = adminEmail(settings);
  if (mode() === 'non') return 'désactivées';
  if (!to) return 'aucune adresse (ADMIN_EMAIL ou e-mail de contact dans les Paramètres)';
  const how = process.env.SMTP_HOST ? process.env.SMTP_HOST : 'simulation, SMTP non configuré';
  return `${mode() === 'secours' ? 'en secours de Telegram' : 'à chaque alerte'} → ${to} (${how})`;
}

/* ── Abonnements ── */
const subLine = (x) => `Client : ${x.name || 'Client'} — ${x.phone}\nFormule : ${x.planName} (${x.visits} visites / ${x.days} jours) — ${rub(x.price)}\nCode : ${x.code}`;

function subscriptionOrder(x, settings) {
  const text = `Nouvel abonnement commandé\n\n${subLine(x)}\n\nVirement SBP attendu (${rub(x.price)}). Activez-le dans Admin › Clients dès réception.`;
  return dispatch(telegram.send(text), settings, `Abonnement commandé — ${x.name || x.phone}`, text);
}
function subscriptionClientPaid(x, settings) {
  const text = `Virement d'abonnement signalé\n\n${subLine(x)}\n\nVérifiez votre compte (${rub(x.price)}), puis « Paiement reçu » dans Admin › Clients.`;
  return dispatch(telegram.send(text), settings, `Virement abonnement — ${x.name || x.phone}`, text);
}
function subscriptionBooking(b, view, settings) {
  const text = `Réservation par abonnement (confirmée)\n\n${lines(b)}\nAbonnement « ${view.planName} » : il reste ${view.remaining} visite(s) sur ${view.visits}, jusqu'au ${view.endsAt.split('-').reverse().join('.')}.`;
  return dispatch(telegram.send(text), settings, `Réservation abonnement ${b.date.split('-').reverse().slice(0, 2).join('.')} à ${b.time}`, text);
}

function rescheduled(b, from, settings) {
  const fmt = (d) => d.split('-').reverse().join('.');
  const text = `Réservation reportée par le client\n\nAvant : ${fmt(from.date)} à ${from.time}\nMaintenant : ${fmt(b.date)} à ${b.time}\n\n${lines(b)}`;
  return dispatch(telegram.send(text), settings, `Report : ${fmt(b.date).slice(0, 5)} à ${b.time} (${b.name || b.phone})`, text);
}
function subscriptionExtended(x, settings) {
  const text = `Abonnement prolongé de 14 jours par le client\n\n${subLine(x)}\nNouvelle fin : ${x.endsAt.split('-').reverse().join('.')}`;
  return dispatch(telegram.send(text), settings, `Abonnement prolongé — ${x.name || x.phone}`, text);
}

module.exports = { newBooking, clientPaid, cancelled, expired, describe, mode, adminEmail, subscriptionOrder, subscriptionClientPaid, subscriptionBooking, rescheduled, subscriptionExtended };
