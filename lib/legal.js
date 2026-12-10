/* Documents 152-ФЗ, générés à partir des réglages du salon :
   - /soglasie : consentement au traitement des données (document SÉPARÉ, exigé depuis le 01.09.2025)
   - /privacy  : politique de traitement des données personnelles
   ⚠ Modèles à faire valider par un juriste. La version russe fait foi ; la version française est informative. */

const CONSENT_VERSION = '2026-12-07';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

/* Une valeur d'exemple (« +7 900 000-00-00 », « укажите в настройках ») ne doit jamais
   apparaître dans un document légal. */
function real(v) {
  const s = String(v || '').trim();
  if (!s || /укажите в настройках|à renseigner/i.test(s) || /^\+7 900 000-00-00$/.test(s)) return '';
  return s;
}

function operator(settings) {
  const phone = real(settings.salonPhone) || real(settings.sbpPhone);
  const email = real(settings.operatorEmail);
  return {
    name: (settings.operatorName || settings.sbpRecipient || 'LK Studio BarberShop').trim(),
    status: (settings.operatorStatus || '').trim(),
    inn: (settings.operatorInn || '').trim(),
    contact: real(settings.privacyContact) || [phone, email].filter(Boolean).join(', '),
    address: real(settings.salonAddress),
  };
}

function page(title, body, lang, altHref, altLabel) {
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)} — LK Studio BarberShop</title>
<meta name="robots" content="noindex" />
<style>
  body{margin:0;background:#0f0f0f;color:#e8e6e1;font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  main{max-width:760px;margin:0 auto;padding:28px 20px 60px}
  h1{color:#d4af37;font-size:1.5rem;line-height:1.3} h2{color:#d4af37;font-size:1.05rem;margin-top:28px}
  a{color:#d4af37} .muted{opacity:.7;font-size:.85rem} ul{padding-left:20px} li{margin:4px 0}
  .top{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:8px}
</style></head><body><main>
<div class="top"><a href="/">← LK Studio</a><a href="${altHref}">${altLabel}</a></div>
${body}
</main></body></html>`;
}

function opLine(op, lang) {
  const parts = [op.name];
  if (op.status) parts.push(op.status);
  if (op.inn) parts.push((lang === 'fr' ? 'INN ' : 'ИНН ') + op.inn);
  return esc(parts.join(', '));
}

/* ---------- Consentement ---------- */
function consentPage(settings, lang = 'ru') {
  const op = operator(settings);
  if (lang === 'fr') {
    return page('Consentement au traitement des données personnelles', `
<h1>Consentement au traitement des données personnelles</h1>
<p class="muted">Traduction informative — seule la version russe fait foi. Version du ${CONSENT_VERSION}.</p>
<p>En cochant la case lors de la réservation, j'agis librement, de ma propre volonté et dans mon intérêt, et je donne à <b>${opLine(op, 'fr')}</b> (l'« Opérateur »)${op.address ? ', adresse : ' + esc(op.address) : ''}, contact : ${esc(op.contact)}, mon consentement au traitement de mes données personnelles aux conditions suivantes.</p>
<h2>1. Données concernées</h2><p>Prénom, numéro de téléphone, adresse email (si indiquée), date et heure du rendez-vous, prestations choisies, historique des visites, des acomptes et des réductions, numéro de téléphone de l'ami qui m'a recommandé (si indiqué).</p>
<h2>2. Finalités</h2><p>Prise de rendez-vous au salon LK Studio BarberShop ; confirmation du rendez-vous et de l'acompte ; rappels et notifications ; application des réductions, de la carte de fidélité et du parrainage ; contact au sujet du rendez-vous.</p>
<h2>3. Opérations</h2><p>Collecte, enregistrement, classement, conservation, mise à jour, consultation, utilisation, blocage, suppression et destruction, avec ou sans moyens automatisés.</p>
<h2>4. Durée</h2><p>Jusqu'à la réalisation des finalités, et au plus 3 ans après mon dernier rendez-vous, ou jusqu'au retrait du consentement.</p>
<h2>5. Retrait</h2><p>Je peux retirer ce consentement à tout moment en contactant l'Opérateur : ${esc(op.contact)}. Les données sont alors détruites dans un délai de 30 jours au plus.</p>
<p>J'ai pris connaissance de la <a href="/privacy?lang=fr">politique de traitement des données personnelles</a>.</p>`, 'fr', '/soglasie', 'Русская версия');
  }
  return page('Согласие на обработку персональных данных', `
<h1>Согласие на обработку персональных данных</h1>
<p class="muted">Редакция от ${CONSENT_VERSION}.</p>
<p>Отмечая соответствующее поле при записи, я, действуя свободно, своей волей и в своём интересе, даю <b>${opLine(op, 'ru')}</b> (далее — Оператор)${op.address ? ', адрес: ' + esc(op.address) : ''}, контакт: ${esc(op.contact)}, согласие на обработку моих персональных данных на следующих условиях.</p>
<h2>1. Перечень персональных данных</h2><p>Имя, номер телефона, адрес электронной почты (если указан), дата и время записи, выбранные услуги, история посещений, предоплат и скидок, номер телефона пригласившего меня друга (если указан).</p>
<h2>2. Цели обработки</h2><p>Запись на услуги барбершопа LK Studio BarberShop; подтверждение записи и предоплаты; напоминания и уведомления о записи; применение скидок, программы лояльности и приглашений друзей; связь со мной по вопросам записи.</p>
<h2>3. Действия с данными</h2><p>Сбор, запись, систематизация, накопление, хранение, уточнение (обновление, изменение), извлечение, использование, блокирование, удаление, уничтожение — с использованием средств автоматизации и без них.</p>
<h2>4. Срок действия</h2><p>До достижения целей обработки, но не более 3 лет с даты моей последней записи, либо до отзыва согласия.</p>
<h2>5. Отзыв согласия</h2><p>Согласие может быть отозвано в любой момент путём обращения к Оператору: ${esc(op.contact)}. В этом случае персональные данные уничтожаются в срок, не превышающий 30 дней.</p>
<p>С <a href="/privacy">Политикой обработки персональных данных</a> ознакомлен(а).</p>`, 'ru', '/soglasie?lang=fr', 'Version française');
}

/* ---------- Politique ---------- */
function privacyPage(settings, lang = 'ru') {
  const op = operator(settings);
  const addr = op.address ? esc(op.address) : '';
  if (lang === 'fr') {
    return page('Politique de traitement des données personnelles', `
<h1>Politique de traitement des données personnelles</h1>
<p class="muted">Traduction informative — seule la version russe fait foi. Version du ${CONSENT_VERSION}.</p>
<h2>1. Opérateur</h2><p>${opLine(op, 'fr')}${addr ? ', ' + addr : ''}. Contact pour toute question sur vos données : ${esc(op.contact)}.</p>
<h2>2. Données traitées</h2><p>Prénom, téléphone, email (facultatif), rendez-vous et prestations, historique des visites, acomptes, réductions et avoirs, numéro de l'ami qui vous a recommandé (facultatif).</p>
<h2>3. Finalités</h2><p>Gestion des rendez-vous et des acomptes, rappels, réductions et fidélité, contact au sujet du rendez-vous. Pas de publicité sans consentement séparé.</p>
<h2>4. Base légale</h2><p>Votre consentement (art. 6 §1 al. 1 et art. 9 de la loi fédérale n° 152-FZ) et l'exécution de la prestation demandée (art. 6 §1 al. 5).</p>
<h2>5. Conservation et sécurité</h2><p>Les données sont enregistrées dans une base située en Fédération de Russie, accessible uniquement à l'Opérateur et protégée par mot de passe. Pour être prévenu des réservations, l'Opérateur utilise la messagerie Telegram. Durée : au plus 3 ans après le dernier rendez-vous ou jusqu'au retrait du consentement.</p>
<h2>6. Destinataires</h2><p>Les données ne sont ni vendues ni cédées. Elles peuvent passer par les prestataires d'envoi d'email/SMS et de messagerie, uniquement pour les notifications.</p>
<h2>7. Vos droits</h2><p>Accès, rectification, blocage, suppression et retrait du consentement, sur simple demande à ${esc(op.contact)}. Réponse sous 10 jours ouvrés ; suppression sous 30 jours au plus. Vous pouvez aussi saisir Roskomnadzor.</p>
<h2>8. Stockage dans le navigateur</h2><p>Le site enregistre dans votre navigateur un identifiant technique de réservation, la langue et le thème. Pas de cookies publicitaires ni de statistiques de tiers.</p>`, 'fr', '/privacy', 'Русская версия');
  }
  return page('Политика обработки персональных данных', `
<h1>Политика обработки персональных данных</h1>
<p class="muted">Редакция от ${CONSENT_VERSION}.</p>
<h2>1. Оператор</h2><p>${opLine(op, 'ru')}${addr ? ', ' + addr : ''}. Контакт по вопросам персональных данных: ${esc(op.contact)}.</p>
<h2>2. Какие данные обрабатываются</h2><p>Имя, номер телефона, адрес электронной почты (по желанию), сведения о записи и услугах, история посещений, предоплат, скидок и сохранённых предоплат, номер телефона пригласившего друга (по желанию).</p>
<h2>3. Цели обработки</h2><p>Запись на услуги и учёт предоплат, напоминания о записи, скидки и программа лояльности, связь с клиентом по вопросам записи. Рекламные рассылки без отдельного согласия не проводятся.</p>
<h2>4. Правовые основания</h2><p>Согласие субъекта персональных данных (п. 1 ч. 1 ст. 6, ст. 9 Федерального закона № 152-ФЗ «О персональных данных») и исполнение договора оказания услуг (п. 5 ч. 1 ст. 6).</p>
<h2>5. Хранение и защита</h2><p>Персональные данные записываются и хранятся в базе данных, расположенной на территории Российской Федерации, доступ к которой имеет только Оператор (защищён паролем). Для оперативных уведомлений о записях Оператор использует мессенджер Telegram. Срок хранения — не более 3 лет с даты последней записи или до отзыва согласия.</p>
<h2>6. Передача третьим лицам</h2><p>Данные не продаются и не передаются третьим лицам, за исключением сервисов отправки уведомлений (email, SMS, мессенджер) — только для уведомлений о записи.</p>
<h2>7. Права субъекта</h2><p>Вы вправе получить сведения об обработке, потребовать уточнения, блокирования или уничтожения данных и отозвать согласие, обратившись к Оператору: ${esc(op.contact)}. Ответ — в течение 10 рабочих дней, уничтожение — в срок не более 30 дней. Вы также вправе обратиться в Роскомнадзор.</p>
<h2>8. Данные в браузере</h2><p>Сайт сохраняет в вашем браузере технический идентификатор записи, выбранный язык и тему оформления. Рекламные cookie и сторонняя аналитика не используются.</p>`, 'ru', '/privacy?lang=fr', 'Version française');
}

module.exports = { CONSENT_VERSION, consentPage, privacyPage };
