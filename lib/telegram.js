/* Alertes Telegram pour le salon (en français, destinées au gérant).
   - message à chaque réservation, virement signalé, annulation, créneau libéré
   - bouton « ✅ Confirmer l'acompte » directement dans Telegram
   Configuration (.env) : TELEGRAM_BOT_TOKEN et TELEGRAM_CHAT_ID.
   Sans ces deux valeurs, rien n'est envoyé et le site fonctionne normalement. */

// Beaucoup de VPS n'ont pas d'IPv6 sortant : on essaie l'IPv4 d'abord, sinon les appels peuvent échouer (« fetch failed »).
require('dns').setDefaultResultOrder('ipv4first');

const API_BASE = process.env.TELEGRAM_API_BASE || 'https://api.telegram.org'; // modifiable pour les tests

function token() { return (process.env.TELEGRAM_BOT_TOKEN || '').trim(); }
// Tolère un copier-coller imparfait (« 123456789 (Marc) », guillemets, espaces) : on garde le nombre.
function chatId() {
  const m = String(process.env.TELEGRAM_CHAT_ID || '').match(/-?\d{5,}/);
  return m ? m[0] : '';
}
function isEnabled() { return Boolean(token() && chatId()); }

async function call(method, payload) {
  const res = await fetch(`${API_BASE}/bot${token()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(data.description || `Telegram HTTP ${res.status}`);
  return data.result;
}

/* « fetch failed » ne dit rien : on traduit la vraie cause réseau en explication claire. */
function explain(err) {
  const c = err && err.cause ? err.cause : {};
  const code = c.code || (c.errors && c.errors[0] && c.errors[0].code) || '';
  const detail = code || c.message || err.message;
  if (/ENOTFOUND|EAI_AGAIN/.test(code)) {
    return `adresse api.telegram.org introuvable (${detail}) : pas d'internet, ou Telegram bloqué par le fournisseur d'accès.`;
  }
  if (/CERT|SELF_SIGNED|UNABLE_TO_GET_ISSUER/.test(code)) {
    return `certificat refusé (${detail}) : un antivirus (Kaspersky, Dr.Web…) inspecte les connexions HTTPS. Désactivez « analyse des connexions sécurisées » pour Node.js.`;
  }
  if (/ECONNRESET|ETIMEDOUT|ECONNREFUSED|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET|EHOSTUNREACH|ENETUNREACH/.test(code)) {
    return `connexion à api.telegram.org bloquée (${detail}). En Russie, Telegram est bloqué par la plupart des fournisseurs : il faut un VPN actif pour tout l'ordinateur (pas seulement le navigateur).`;
  }
  return err.message === 'fetch failed' ? `réseau indisponible (${detail})` : err.message;
}

const esc = (v) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const rub = (n) => (Number(n) || 0).toLocaleString('ru-RU').replace(/ /g, ' ') + ' ₽';

function frDate(iso) {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
  });
}

const DISCOUNTS = {
  first_visit: '1re visite', loyalty: 'fidélité', referral: 'parrainé', referrer_reward: 'bonus parrain',
};

function bookingLines(b) {
  const price = b.total != null
    ? `💳 ${rub(b.total)}${b.discount ? ` (${DISCOUNTS[b.discount.type] || 'réduction'} −${rub(b.discount.amount)})` : ''}`
    : '';
  return [
    `👤 <b>${esc(b.name || 'Client')}</b> — <a href="tel:${esc(b.phone)}">${esc(b.phone)}</a>`,
    `📅 ${esc(frDate(b.date))} à <b>${esc(b.time)}</b>`,
    b.serviceName ? `✂️ ${esc(b.serviceName)}` : '',
    price,
    b.creditUsed ? `🎟 Avoir utilisé : −${rub(b.creditUsed)} (reste au salon réduit d'autant)` : '',
  ].filter(Boolean).join('\n');
}

function hm(iso) {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: process.env.SALON_TZ || 'Europe/Moscow', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}

const confirmButton = (b) => ({
  inline_keyboard: [[{ text: '✅ Confirmer l\'acompte', callback_data: `confirm:${b.id}` }]],
});

/* Envoi « au mieux » : une erreur Telegram ne bloque jamais une réservation. */
async function send(text, extra = {}) {
  if (!isEnabled()) return { ok: false, skipped: true };
  try {
    await call('sendMessage', {
      chat_id: chatId(), text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra,
    });
    return { ok: true };
  } catch (err) {
    console.warn('[telegram] envoi impossible :', explain(err));
    return { ok: false, error: explain(err) };
  }
}

function notifyNewBooking(b, settings) {
  const deadline = b.pendingUntil ? `\n⏳ Paiement attendu avant <b>${hm(b.pendingUntil)}</b>` : '';
  return send(
    `🆕 <b>Nouvelle réservation</b>\n${bookingLines(b)}\n💰 Acompte attendu : ${rub(settings.depositAmount)} par SBP${deadline}`
      + '\nℹ️ Le bouton de confirmation arrivera quand le client signalera son virement.'
  );
}

function notifyClientPaid(b, settings) {
  return send(
    `💰 <b>Virement signalé par le client</b>\nVérifiez votre compte (${rub(settings.depositAmount)}), puis confirmez.\n\n${bookingLines(b)}`,
    { reply_markup: confirmButton(b) }
  );
}

function notifyCancelled(b) {
  let money = '';
  if (b.depositCredit) money = `\n🎟 Annulée à temps : ${rub(b.depositCredit)} gardés en avoir pour sa prochaine réservation.`;
  else if (b.depositLost) money = `\n💸 Annulée moins d'1 h avant : acompte de ${rub(b.depositLost)} perdu (pas de remboursement).`;
  else if (b.clientPaidAt && b.cancelledInTime) {
    money = '\n⚠️ Il avait signalé un virement que vous n\'aviez pas encore confirmé. Vérifiez votre compte : si les 300 ₽ sont arrivés, appuyez sur le bouton pour lui garder l\'avoir.';
    return send(`❌ <b>Réservation annulée par le client</b>\n${bookingLines(b)}${money}`, {
      reply_markup: { inline_keyboard: [[{ text: '🎟 Virement reçu : garder l\'avoir', callback_data: `credit:${b.id}` }]] },
    });
  }
  return send(`❌ <b>Réservation annulée par le client</b>\n${bookingLines(b)}${money}`);
}

function notifyExpired(b) {
  return send(`⌛ <b>Créneau libéré</b> — acompte non reçu à temps\n${bookingLines(b)}`);
}

function sendTest() {
  return send('✅ <b>LK Studio</b> — les alertes Telegram fonctionnent.');
}

/* Écoute des boutons Telegram (long polling : marche aussi sur un PC, sans adresse publique).
   Seuls les clics venant du chat configuré sont acceptés. */
let polling = false;
let botName = ''; // nom du robot (@...), pour le lien « Войти через Telegram »
function botUsername() { return botName; }
async function loadBotName() {
  try { botName = String((await call('getMe', {})).username || ''); } catch { /* nouvel essai au prochain tour */ }
}
async function startPolling(onConfirm, onCredit, onMessage) {
  if (!isEnabled() || polling) return;
  polling = true;
  let offset = 0;
  try { await call('deleteWebhook', {}); } catch { /* sans importance */ }
  await loadBotName();
  console.log('  Telegram : alertes actives');

  let failures = 0;
  let lastReason = '';
  while (polling) {
    try {
      const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['callback_query', 'message'] });
      if (!botName) await loadBotName();
      for (const u of updates) {
        offset = u.update_id + 1;
        // Messages des clients (connexion au site) : traités à part, une erreur n'arrête jamais la boucle
        if (u.message) {
          if (onMessage) await Promise.resolve().then(() => onMessage(u.message)).catch((e) => console.warn('[telegram] message client : ' + (e?.message || e)));
          continue;
        }
        const q = u.callback_query;
        if (!q) continue;
        const fromChat = String(q.message?.chat?.id ?? '');
        if (fromChat !== chatId()) {
          console.warn(`[telegram] clic refusé : conversation ${fromChat} ≠ TELEGRAM_CHAT_ID (${chatId() || 'vide'}). Corrigez .env puis relancez.`);
          await call('answerCallbackQuery', { callback_query_id: q.id, text: 'Non autorisé' }).catch(() => {});
          continue;
        }
        const [action, id] = String(q.data || '').split(':');
        if (!id || !['confirm', 'credit'].includes(action)) continue;

        if (action === 'credit') {
          const r = onCredit ? onCredit(id) : { ok: false };
          await call('answerCallbackQuery', { callback_query_id: q.id, text: r.ok ? 'Avoir enregistré ✅' : (r.reason || 'Impossible') }).catch(() => {});
          if (r.ok && q.message) {
            await call('editMessageText', {
              chat_id: q.message.chat.id, message_id: q.message.message_id, parse_mode: 'HTML', disable_web_page_preview: true,
              text: `🎟 <b>Avoir de ${rub(r.amount)} gardé</b> pour la prochaine réservation\n${bookingLines(r.booking)}`,
            }).catch(() => {});
          }
          continue;
        }

        const result = onConfirm(id); // { ok, booking?, reason? }
        const text = result.ok
          ? (result.already ? 'Déjà confirmée' : 'Réservation confirmée ✅')
          : (result.reason || 'Impossible de confirmer');
        await call('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
        if (result.ok && q.message) {
          await call('editMessageText', {
            chat_id: q.message.chat.id,
            message_id: q.message.message_id,
            text: `✅ <b>Acompte confirmé</b> — le client est prévenu\n${bookingLines(result.booking)}`,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }).catch(() => {});
        }
      }
      if (failures) { console.log('[telegram] connexion rétablie — alertes actives'); failures = 0; lastReason = ''; }
    } catch (err) {
      const reason = explain(err);
      // Une seule ligne par cause (plus de répétition toutes les 5 s), puis nouvel essai de plus en plus espacé
      if (reason !== lastReason) { console.warn('[telegram] ' + reason + ' Nouvel essai automatique.'); lastReason = reason; }
      failures += 1;
      const wait = Math.min(60000, 5000 * 2 ** Math.min(failures - 1, 4));
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

function stopPolling() { polling = false; }

module.exports = {
  isEnabled, send, sendTest, notifyNewBooking, notifyClientPaid, notifyCancelled, notifyExpired,
  startPolling, stopPolling, call, botUsername, chatId,
};
