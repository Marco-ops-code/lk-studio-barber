/* Comptes clients « Войти через Telegram » (facultatif).
   1. Le site demande un code de connexion (valable 10 min) et ouvre t.me/<bot>?start=login_<code>.
   2. Le client appuie sur « Démarrer » puis « Partager mon numéro » dans le robot : Telegram transmet
      son numéro vérifié (seulement le sien : contact.user_id doit être l'expéditeur).
   3. Le site voit la connexion terminée et reçoit l'identifiant privé du compte (uid), le même sur
      tous ses appareils : réservations, bonus et abonnements le suivent.
   Les codes en attente restent en mémoire (un redémarrage les annule : il suffit de recommencer). */
const crypto = require('crypto');

const LOGIN_TTL_MS = 10 * 60 * 1000;
const pending = new Map(); // code -> { userId, lang, base, createdAt, status, tgId?, uid? }
const byTg = new Map();    // identifiant Telegram -> code en cours

function sweep() {
  const now = Date.now();
  for (const [code, p] of pending) {
    if (now - p.createdAt > LOGIN_TTL_MS + 5 * 60 * 1000) {
      pending.delete(code);
      if (p.tgId && byTg.get(p.tgId) === code) byTg.delete(p.tgId);
    }
  }
}

function startLogin({ userId, lang, base }) {
  sweep();
  if (pending.size > 5000) return null; // garde-fou mémoire
  const code = crypto.randomBytes(15).toString('base64url');
  pending.set(code, { userId, lang, base, createdAt: Date.now(), status: 'pending' });
  return code;
}

function getLogin(code) {
  const p = pending.get(code);
  if (!p) return null;
  if (p.status === 'pending' && Date.now() - p.createdAt > LOGIN_TTL_MS) p.status = 'expired';
  return p;
}

function bindTelegram(code, tgId) {
  const p = getLogin(code);
  if (!p || p.status !== 'pending') return null;
  if (p.tgId && p.tgId !== tgId) return null; // lien déjà ouvert par un autre compte Telegram
  p.tgId = tgId;
  byTg.set(tgId, code);
  return p;
}

function pendingForTelegram(tgId) {
  const code = byTg.get(tgId);
  const p = code && getLogin(code);
  return p && p.status === 'pending' && p.tgId === tgId ? { code, p } : null;
}

function finish(code, uid) {
  const p = pending.get(code);
  if (!p) return;
  p.status = 'done';
  p.uid = uid;
  if (byTg.get(p.tgId) === code) byTg.delete(p.tgId);
}

function consume(code) { pending.delete(code); }

/* Crée ou met à jour le compte du client Telegram, et rattache au compte ce qui a été réservé depuis cet appareil. */
function upsertAccount(store, { tgId, username, firstName, lastName, phone, deviceId }) {
  if (!Array.isArray(store.accounts)) store.accounts = [];
  const now = new Date().toISOString();
  let acc = store.accounts.find((a) => a.tgId === tgId);
  const created = !acc;
  if (!acc) {
    const free = deviceId && deviceId.length >= 8 && !store.accounts.some((a) => a.uid === deviceId);
    acc = {
      id: 'acc_' + crypto.randomBytes(5).toString('hex'),
      uid: free ? deviceId : 'u_' + crypto.randomBytes(16).toString('hex'),
      tgId,
      createdAt: now,
    };
    store.accounts.push(acc);
  }
  delete acc.blocked; // il vient d'écrire au robot : il ne l'a plus bloqué
  Object.assign(acc, {
    username: String(username || '').slice(0, 64),
    name: [firstName, lastName].filter(Boolean).join(' ').trim().slice(0, 80),
    phone,
    lastLoginAt: now,
  });
  // Appareil sans compte : ses réservations et abonnements passent sur le compte
  if (deviceId && deviceId !== acc.uid && !store.accounts.some((a) => a.uid === deviceId)) {
    for (const b of store.bookings) if (b.userId === deviceId) b.userId = acc.uid;
    for (const s of store.subscriptions || []) {
      if ((s.userIds || []).includes(deviceId)) s.userIds = [...new Set(s.userIds.map((x) => (x === deviceId ? acc.uid : x)))];
    }
  }
  return { acc, created };
}

function publicAccount(acc) {
  return { uid: acc.uid, name: acc.name || '', phone: acc.phone || '', username: acc.username || '' };
}

/* Statistiques clients (tous les clients, inscrits ou non), regroupés par téléphone. */
function stats(store, today) {
  const DAY = 86400000;
  const days = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / DAY);
  const byPhone = new Map();
  for (const b of store.bookings) {
    if (b.status === 'cancelled' || !b.phone || String(b.phone).startsWith('supprimé-')) continue;
    const c = byPhone.get(b.phone) || { first: b.date, lastVisit: null, visits: 0, upcoming: 0 };
    if (b.date < c.first) c.first = b.date;
    if (b.date <= today) {
      if (!b.noShow) { c.visits += 1; if (!c.lastVisit || b.date > c.lastVisit) c.lastVisit = b.date; }
    } else c.upcoming += 1;
    byPhone.set(b.phone, c);
  }
  const accounts = Array.isArray(store.accounts) ? store.accounts : [];
  const month = today.slice(0, 7);
  const all = [...byPhone.values()];
  const registeredPhones = new Set(accounts.map((a) => a.phone));
  const clients = byPhone.size;
  const registeredClients = [...byPhone.keys()].filter((p) => registeredPhones.has(p)).length;

  const months = [];
  const [y, m] = month.split('-').map(Number);
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const key = d.toISOString().slice(0, 7);
    months.push({
      month: key,
      newClients: all.filter((c) => c.first.startsWith(key)).length,
      signups: accounts.filter((a) => String(a.createdAt || '').startsWith(key)).length,
    });
  }

  const since30 = Date.now() - 30 * DAY;
  const reminded = accounts.filter((a) => a.remindedAt && Date.parse(a.remindedAt) >= since30);
  const bookedAfter = reminded.filter((a) => store.bookings.some((b) => b.status !== 'cancelled'
    && (b.phone === a.phone || b.userId === a.uid) && String(b.createdAt || '') > a.remindedAt)).length;

  return {
    summary: {
      reminders30: reminded.length,
      remindersBooked: bookedAfter,
      clients,
      registered: accounts.length,
      registeredShare: clients ? Math.round((registeredClients / clients) * 100) : 0,
      newThisMonth: all.filter((c) => c.first.startsWith(month)).length,
      signupsThisMonth: accounts.filter((a) => String(a.createdAt || '').startsWith(month)).length,
      loyal: all.filter((c) => c.visits >= 3).length,
      active: all.filter((c) => c.upcoming > 0 || (c.lastVisit && days(c.lastVisit, today) <= 60)).length,
      lost: all.filter((c) => !c.upcoming && c.lastVisit && days(c.lastVisit, today) > 90).length,
    },
    months,
    accounts: accounts
      .map((a) => {
        const c = byPhone.get(a.phone);
        return {
          id: a.id, name: a.name || '', username: a.username || '', phone: a.phone,
          createdAt: a.createdAt, lastLoginAt: a.lastLoginAt || null,
          visits: c ? c.visits : 0, lastVisit: c ? c.lastVisit : null, upcoming: c ? c.upcoming : 0,
          remindedAt: a.remindedAt || null, remindersOff: Boolean(a.remindersOff), blocked: Boolean(a.blocked),
        };
      })
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
  };
}

module.exports = {
  LOGIN_TTL_MS, startLogin, getLogin, bindTelegram, pendingForTelegram, finish, consume,
  upsertAccount, publicAccount, stats,
};
