const fs = require('fs');
const { seedDataFile } = require('./paths');
const { salonDateISO } = require('./locale');

const LOG_FILE = seedDataFile('notifications.json');

function readLog() {
  try {
    return JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function writeLog(entries) {
  fs.writeFileSync(LOG_FILE, JSON.stringify(entries.slice(-200), null, 2), 'utf8');
}

function appendLog(entry) {
  const log = readLog();
  log.push({ ...entry, id: Date.now().toString(36), at: new Date().toISOString() });
  writeLog(log);
  return entry;
}

/* Messages envoyés aux clients : en russe (clientèle du salon). */
function formatBookingMessage(type, booking, settings) {
  const salon = 'LK Studio BarberShop';
  const date = new Date(booking.date + 'T12:00:00Z').toLocaleDateString('ru-RU', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
  });
  const short = booking.date.split('-').reverse().slice(0, 2).join('.'); // 07.12
  const hello = `Здравствуйте${booking.name ? ', ' + booking.name : ''}!`;
  const contacts = [settings.salonAddress, settings.salonPhone].filter(Boolean).join('\n');
  const fmt = (n) => (Number(n) || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ') + ' ₽';
  const discountNames = {
    first_visit: 'скидка первого визита', loyalty: 'скидка за лояльность',
    referral: 'скидка по приглашению друга', referrer_reward: 'бонус за приглашённого друга',
  };
  const priceLine = booking.total != null
    ? `\n💳 Стоимость: ${fmt(booking.total)}${booking.discount ? ` (${discountNames[booking.discount.type] || 'скидка'} −${fmt(booking.discount.amount)})` : ''}`
    : '';

  if (type === 'confirmation') {
    return {
      subject: `Запись подтверждена — ${salon}`,
      body: `${hello}\n\nВы записаны:\n📅 ${date}, ${booking.time}${booking.serviceName ? '\n✂️ ' + booking.serviceName : ''}${priceLine}\n\n${contacts}\n\nДо встречи!\n— ${salon}`,
      sms: `LK Studio: вы записаны на ${short} в ${booking.time}.`,
    };
  }

  if (type === 'awaiting') {
    const amount = (Number(settings.depositAmount) || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
    const sbp = [
      settings.sbpPhone ? `Номер для СБП: ${settings.sbpPhone}` : '',
      settings.sbpBank ? `Банк: ${settings.sbpBank}` : '',
      settings.sbpRecipient ? `Получатель: ${settings.sbpRecipient}` : '',
    ].filter(Boolean).join('\n');
    return {
      subject: `Ожидаем предоплату — ${salon}`,
      body: `${hello}\n\nВремя забронировано: ${date}, ${booking.time}${booking.serviceName ? '\n✂️ ' + booking.serviceName : ''}${priceLine}\n\nЧтобы подтвердить запись, переведите предоплату ${amount} ₽ по СБП:\n${sbp}\n\nМы подтвердим запись после получения перевода.\n— ${salon}`,
      sms: `LK Studio: ${short} в ${booking.time} забронировано. Предоплата ${amount} ₽ по СБП${settings.sbpPhone ? ' на ' + settings.sbpPhone : ''}.`,
    };
  }

  if (type === 'reminder') {
    return {
      subject: `Напоминание о записи завтра — ${salon}`,
      body: `${hello}\n\nНапоминаем: ваша запись завтра, ${date}, в ${booking.time}.\n\n${contacts}\n\nДо завтра!\n— ${salon}`,
      sms: `LK Studio: напоминаем о записи завтра в ${booking.time}.`,
    };
  }

  if (type === 'cancellation') {
    const kept = (Number(booking.depositCredit) || 0) + (booking.cancelledInTime ? Number(booking.creditUsed) || 0 : 0);
    const moneyLine = kept > 0
      ? `\n\n💰 ${fmt(kept)} сохранены на вашем счёте и будут засчитаны при следующей записи (новую предоплату нужно будет внести).`
      : (booking.depositLost ? `\n\nОтмена менее чем за час до записи: предоплата ${fmt(booking.depositLost)} не возвращается.` : '');
    const byText = booking.cancelledBy === 'salon' ? 'отменена салоном. Приносим извинения!' : 'отменена.';
    return {
      subject: `Запись отменена — ${salon}`,
      body: `Здравствуйте!\n\nВаша запись на ${date}, ${booking.time}, ${byText}${moneyLine}\n\n— ${salon}`,
      sms: `LK Studio: запись на ${short} в ${booking.time} отменена.${kept > 0 ? ` ${fmt(kept)} сохранены для следующей записи.` : ''}`,
    };
  }

  return { subject: salon, body: '', sms: '' };
}

/* Une seule connexion SMTP réutilisée. Yandex : smtp.yandex.ru, port 465, SMTP_SECURE=true. */
let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  const nodemailer = require('nodemailer');
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 15000,
  });
  return transporter;
}

/* Adresse d'expéditeur : SMTP_FROM, sinon l'identifiant (complété en @yandex.ru pour Yandex). */
function fromAddress() {
  if (process.env.SMTP_FROM) return process.env.SMTP_FROM;
  const user = String(process.env.SMTP_USER || '');
  if (!user.includes('@') && /yandex/i.test(process.env.SMTP_HOST || '')) return `${user}@yandex.ru`;
  return user;
}

async function sendEmail(to, subject, body) {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;

  if (!host || !user) {
    appendLog({ channel: 'email', to, subject, body, status: 'simulated' });
    return { ok: true, simulated: true };
  }

  try {
    await getTransporter().sendMail({
      from: fromAddress(),
      to,
      subject,
      text: body,
    });
    appendLog({ channel: 'email', to, subject, status: 'sent' });
    return { ok: true, simulated: false };
  } catch (err) {
    appendLog({ channel: 'email', to, subject, status: 'error', error: err.message });
    return { ok: false, error: err.message };
  }
}

async function sendSms(phone, message) {
  if (process.env.TWILIO_SID && process.env.TWILIO_TOKEN && process.env.TWILIO_FROM) {
    try {
      const auth = Buffer.from(`${process.env.TWILIO_SID}:${process.env.TWILIO_TOKEN}`).toString('base64');
      const params = new URLSearchParams({ To: phone, From: process.env.TWILIO_FROM, Body: message });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_SID}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params,
      });
      if (!res.ok) throw new Error(await res.text());
      appendLog({ channel: 'sms', to: phone, body: message, status: 'sent' });
      return { ok: true };
    } catch (err) {
      appendLog({ channel: 'sms', to: phone, status: 'error', error: err.message });
    }
  }

  appendLog({ channel: 'sms', to: phone, body: message, status: 'simulated' });
  return { ok: true, simulated: true };
}

async function notifyBooking(type, booking, settings) {
  const email = booking.email || null;
  const msg = formatBookingMessage(type, booking, settings);
  const results = {};

  if (email) {
    results.email = await sendEmail(email, msg.subject, msg.body);
  } else {
    appendLog({ channel: 'email', to: booking.phone, subject: msg.subject, body: msg.body, status: 'simulated', note: 'Pas d\'email — contenu enregistré' });
    results.email = { ok: true, simulated: true, logged: true };
  }

  if (booking.phone) {
    results.sms = await sendSms(booking.phone, msg.sms);
  }

  return results;
}

function getTomorrowISO() {
  return salonDateISO(1); // "demain" à l'heure du salon (fuseau SALON_TZ)
}

function runReminderCheck(readStore, writeStore) {
  const store = readStore();
  const tomorrow = getTomorrowISO();
  let changed = false;

  for (const b of store.bookings) {
    if (b.status !== 'confirmed' || b.date !== tomorrow || b.remindedAt) continue;
    notifyBooking('reminder', b, store.settings);
    b.remindedAt = new Date().toISOString();
    changed = true;
  }

  if (changed) writeStore(store);
}

function startReminderScheduler(readStore, writeStore) {
  runReminderCheck(readStore, writeStore);
  setInterval(() => runReminderCheck(readStore, writeStore), 60 * 60 * 1000);
}

module.exports = {
  sendEmail,
  getTransporter,
  fromAddress,
  appendLog,
  readLog,
  notifyBooking,
  startReminderScheduler,
};
