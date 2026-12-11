/* npm run email — vérifie la configuration SMTP et envoie un e-mail de test au salon.
   Chaque erreur est traduite en explication claire (mot de passe, serveur, port…). */
require('dotenv').config();
const fs = require('fs');
const path = require('path');

const need = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'];
const missing = need.filter((k) => !String(process.env[k] || '').trim());
let to = String(process.env.ADMIN_EMAIL || '').trim();
if (!to) {
  // Sinon : l'e-mail de contact saisi dans les Paramètres
  try {
    const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'storage');
    to = JSON.parse(fs.readFileSync(path.join(dir, 'store.json'), 'utf8')).settings.operatorEmail || '';
  } catch { /* pas encore de données */ }
}

console.log('\n  Test des alertes e-mail — LK Studio\n');
if (missing.length) {
  console.log(`  ✗ Il manque dans .env : ${missing.join(', ')}`);
  console.log('    Pour Yandex : SMTP_HOST=smtp.yandex.ru  SMTP_PORT=465  SMTP_SECURE=true');
  console.log('    SMTP_USER=votre login Yandex   SMTP_PASS=mot de passe d\'application (pas celui du compte)\n');
  process.exit(1);
}
if (!to) {
  console.log('  ✗ Aucune adresse où envoyer les alertes : ajoutez ADMIN_EMAIL=... dans .env\n');
  process.exit(1);
}

const { getTransporter, fromAddress } = require('../lib/notifications');
const t = getTransporter();
const from = fromAddress();
console.log(`  Serveur : ${process.env.SMTP_HOST}:${process.env.SMTP_PORT || 587}`);
console.log(`  De      : ${from}`);
console.log(`  Vers    : ${to}\n`);

function explain(err) {
  const code = err.code || '';
  const rc = err.responseCode || 0;
  if (code === 'EAUTH' || rc === 535 || rc === 534) {
    return 'identifiant ou mot de passe refusé. Utilisez un MOT DE PASSE D\'APPLICATION Yandex (Yandex ID → Пароли приложений → Почта), '
      + 'et activez « Почтовые программы » dans les paramètres de Yandex Mail. Si ça ne passe toujours pas, essayez SMTP_USER sans « @yandex.ru ».';
  }
  if (rc === 553 || rc === 554 || /sender|from/i.test(err.response || '')) {
    return 'adresse d\'expéditeur refusée : SMTP_FROM doit être exactement votre adresse Yandex.';
  }
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(code)) return `serveur « ${process.env.SMTP_HOST} » introuvable : vérifiez SMTP_HOST et la connexion internet.`;
  if (['ETIMEDOUT', 'ECONNECTION', 'ECONNREFUSED', 'ESOCKET'].includes(code)) {
    return 'connexion impossible : pour Yandex, SMTP_PORT=465 avec SMTP_SECURE=true (ou 587 avec SMTP_SECURE=false). Un antivirus ou le réseau peut aussi bloquer le port.';
  }
  return err.message;
}

(async () => {
  try {
    await t.verify();
    console.log('  ✓ Connexion et mot de passe acceptés');
    await t.sendMail({
      from, to,
      subject: 'LK Studio — les alertes e-mail fonctionnent',
      text: 'Ceci est un test. Vous recevrez ici les nouvelles réservations, les virements signalés et les annulations '
        + '(en secours quand Telegram est injoignable, ou à chaque fois si ALERTES_EMAIL=toujours).',
    });
    console.log(`  ✓ E-mail de test envoyé à ${to} — regardez aussi le dossier « Спам ».\n`);
  } catch (err) {
    console.log(`  ✗ ${explain(err)}\n`);
    process.exit(1);
  }
})();
