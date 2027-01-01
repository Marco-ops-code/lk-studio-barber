/* Rappel « Пора освежить стрижку » : quelques semaines après la dernière visite, le robot écrit
   aux clients inscrits via Telegram, avec un bouton vers la réservation.
   - un seul rappel par visite (acc.remindedFor = date de la visite) ;
   - jamais si un rendez-vous est déjà prévu, ni après /stop, ni si le client a bloqué le robot ;
   - envoyé seulement en journée (heure du salon). */
const DAY = 86400000;
const days = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / DAY);

const DEFAULT_DAYS = 25;
const SEND_FROM = '11:00';
const SEND_UNTIL = '20:00';

function delayDays(settings) {
  const v = settings?.comebackDays;
  if (v === undefined || v === null || v === '') return DEFAULT_DAYS;
  const n = parseInt(v, 10);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, 120) : DEFAULT_DAYS;
}

function dueReminders(store, today, delay) {
  if (!delay) return [];
  const out = [];
  for (const acc of store.accounts || []) {
    if (!acc.tgId || acc.remindersOff || acc.blocked) continue;
    const mine = store.bookings.filter((b) => b.status !== 'cancelled' && (b.phone === acc.phone || b.userId === acc.uid));
    if (mine.some((b) => b.date >= today)) continue; // déjà un rendez-vous (aujourd'hui ou plus tard)
    const past = mine.filter((b) => b.date < today && b.status === 'confirmed' && !b.noShow);
    if (!past.length) continue;
    const last = past.reduce((m, b) => (b.date > m.date ? b : m));
    if (acc.remindedFor === last.date) continue;
    if (days(last.date, today) < delay) continue;
    out.push({ acc, lastDate: last.date, serviceName: last.serviceName || '' });
  }
  return out;
}

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ddmm = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

const TEXT = {
  ru: {
    msg: (n, d) => `💈 ${n ? esc(n) + ', п' : 'П'}ора освежить стрижку!\nВаш последний визит в <b>LK Studio</b> был ${ddmm(d)}. Выберите удобное время — запись онлайн за минуту.\n\n<i>Отключить напоминания: /stop</i>`,
    btn: '✂️ Записаться',
  },
  en: {
    msg: (n, d) => `💈 ${n ? esc(n) + ', t' : 'T'}ime for a fresh cut!\nYour last visit to <b>LK Studio</b> was on ${ddmm(d)}. Pick a time that suits you — booking takes a minute.\n\n<i>Turn off reminders: /stop</i>`,
    btn: '✂️ Book now',
  },
  fr: {
    msg: (n, d) => `💈 ${n ? esc(n) + ', c' : 'C'}'est le moment de rafraîchir votre coupe !\nVotre dernière visite chez <b>LK Studio</b> date du ${ddmm(d)}. Choisissez votre créneau, la réservation prend une minute.\n\n<i>Désactiver les rappels : /stop</i>`,
    btn: '✂️ Réserver',
  },
};

function message(acc, lastDate, base) {
  const tr = TEXT[acc.lang] || TEXT.ru;
  const first = String(acc.name || '').split(' ')[0];
  const url = /^https:\/\//.test(base || '') ? `${base.replace(/\/+$/, '')}/?utm_source=telegram&utm_medium=reminder` : '';
  return {
    text: tr.msg(first, lastDate),
    reply_markup: url ? { inline_keyboard: [[{ text: tr.btn, url }]] } : undefined,
  };
}

function inSendWindow(hm) { return hm >= SEND_FROM && hm < SEND_UNTIL; }

module.exports = { DEFAULT_DAYS, delayDays, dueReminders, message, inSendWindow };
