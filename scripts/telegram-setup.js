/* Aide à la configuration Telegram : npm run telegram
   1. Sans TELEGRAM_CHAT_ID : affiche l'identifiant de votre conversation avec le bot.
   2. Avec TELEGRAM_CHAT_ID : envoie un message de test. */
require('dotenv').config();
const telegram = require('../lib/telegram');

(async () => {
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    console.log('❌ TELEGRAM_BOT_TOKEN manquant dans .env (jeton donné par @BotFather).');
    process.exit(1);
  }
  if (process.env.TELEGRAM_CHAT_ID) {
    const r = await telegram.sendTest();
    console.log(r.ok ? '✅ Message de test envoyé : regardez Telegram.' : `❌ Échec : ${r.error}`);
    return;
  }
  try {
    const updates = await telegram.call('getUpdates', {});
    const chats = new Map();
    updates.forEach((u) => {
      const c = u.message?.chat;
      if (c) chats.set(String(c.id), [c.first_name, c.last_name, c.username && '@' + c.username].filter(Boolean).join(' '));
    });
    if (!chats.size) {
      console.log('Aucun message reçu : ouvrez votre bot dans Telegram, envoyez « /start », puis relancez « npm run telegram ».');
      return;
    }
    chats.forEach((name, id) => {
      console.log(`\nConversation avec : ${name}`);
      console.log('Copiez UNIQUEMENT la ligne suivante dans .env :\n');
      console.log(`TELEGRAM_CHAT_ID=${id}`);
    });
  } catch (err) {
    console.log('❌ Erreur Telegram :', err.message, '— vérifiez le jeton.');
  }
})();
