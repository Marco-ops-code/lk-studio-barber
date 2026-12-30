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
    ogrnip: settings.operatorStatus === 'ИП' ? (settings.operatorOgrnip || '').trim() : '',
    contact: real(settings.privacyContact) || [phone, email].filter(Boolean).join(', '),
    address: real(settings.salonAddress),
  };
}

const LANG_LINKS = { ru: ['', 'Русская версия'], en: ['?lang=en', 'English'], fr: ['?lang=fr', 'Version française'] };

function page(title, body, lang, path) {
  const others = Object.keys(LANG_LINKS).filter((l) => l !== lang)
    .map((l) => `<a href="${path}${LANG_LINKS[l][0]}" lang="${l}">${LANG_LINKS[l][1]}</a>`).join(' · ');
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)} — LK Studio BarberShop</title>
<link rel="icon" href="/assets/favicon-dark-64.png?v=4" type="image/png" sizes="96x96" />
<link rel="icon" href="/favicon.ico?v=4" sizes="32x32" />
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png?v=4" />
<meta name="robots" content="noindex" />
<style>
  body{margin:0;background:#0f0f0f;color:#e8e6e1;font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  main{max-width:760px;margin:0 auto;padding:28px 20px 60px}
  h1{color:#d4af37;font-size:1.5rem;line-height:1.3} h2{color:#d4af37;font-size:1.05rem;margin-top:28px}
  a{color:#d4af37} .muted{opacity:.7;font-size:.85rem} ul{padding-left:20px} li{margin:4px 0}
  .top{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:8px}
</style></head><body><main>
<div class="top"><a href="/">← LK Studio</a><span>${others}</span></div>
${body}
</main></body></html>`;
}

function opLine(op, lang) {
  const parts = [op.name];
  if (op.status) parts.push(op.status);
  if (op.inn) parts.push((lang === 'ru' ? 'ИНН ' : 'INN ') + op.inn);
  if (op.ogrnip) parts.push((lang === 'ru' ? 'ОГРНИП ' : 'OGRNIP ') + op.ogrnip);
  return esc(parts.join(', '));
}

/* ---------- Consentement ---------- */
function consentPage(settings, lang = 'ru') {
  const op = operator(settings);
  if (lang === 'en') {
    return page('Consent to the processing of personal data', `
<h1>Consent to the processing of personal data</h1>
<p class="muted">Translation for information only — the Russian version prevails. Version of ${CONSENT_VERSION}.</p>
<p>By ticking the box when booking, I act freely, of my own will and in my own interest, and give <b>${opLine(op, 'en')}</b> (the “Operator”)${op.address ? ', address: ' + esc(op.address) : ''}, contact: ${esc(op.contact)}, my consent to the processing of my personal data on the following terms.</p>
<h2>1. Data concerned</h2><p>First name, phone number, email address (if given), date and time of the appointment, chosen services, history of visits, deposits and discounts, phone number of the friend who referred me (if given) and, when I log in with Telegram, my Telegram ID, name and username.</p>
<h2>2. Purposes</h2><p>Booking appointments at LK Studio BarberShop; confirming the appointment and the deposit; reminders and notifications; applying discounts, the loyalty programme and referrals; contacting me about the appointment.</p>
<h2>3. Operations</h2><p>Collection, recording, organisation, storage, updating, retrieval, use, blocking, erasure and destruction, with or without automated means.</p>
<h2>4. Duration</h2><p>Until the purposes are achieved, and no longer than 3 years after my last appointment, or until consent is withdrawn.</p>
<h2>5. Withdrawal</h2><p>I may withdraw this consent at any time by contacting the Operator: ${esc(op.contact)}. The data is then destroyed within 30 days at most.</p>
<p>I have read the <a href="/privacy?lang=en">personal data processing policy</a>.</p>`, 'en', '/soglasie');
  }
  if (lang === 'fr') {
    return page('Consentement au traitement des données personnelles', `
<h1>Consentement au traitement des données personnelles</h1>
<p class="muted">Traduction informative — seule la version russe fait foi. Version du ${CONSENT_VERSION}.</p>
<p>En cochant la case lors de la réservation, j'agis librement, de ma propre volonté et dans mon intérêt, et je donne à <b>${opLine(op, 'fr')}</b> (l'« Opérateur »)${op.address ? ', adresse : ' + esc(op.address) : ''}, contact : ${esc(op.contact)}, mon consentement au traitement de mes données personnelles aux conditions suivantes.</p>
<h2>1. Données concernées</h2><p>Prénom, numéro de téléphone, adresse email (si indiquée), date et heure du rendez-vous, prestations choisies, historique des visites, des acomptes et des réductions, numéro de téléphone de l'ami qui m'a recommandé (si indiqué) et, en cas de connexion avec Telegram, mon identifiant, mon nom et mon pseudo Telegram.</p>
<h2>2. Finalités</h2><p>Prise de rendez-vous au salon LK Studio BarberShop ; confirmation du rendez-vous et de l'acompte ; rappels et notifications ; application des réductions, de la carte de fidélité et du parrainage ; contact au sujet du rendez-vous.</p>
<h2>3. Opérations</h2><p>Collecte, enregistrement, classement, conservation, mise à jour, consultation, utilisation, blocage, suppression et destruction, avec ou sans moyens automatisés.</p>
<h2>4. Durée</h2><p>Jusqu'à la réalisation des finalités, et au plus 3 ans après mon dernier rendez-vous, ou jusqu'au retrait du consentement.</p>
<h2>5. Retrait</h2><p>Je peux retirer ce consentement à tout moment en contactant l'Opérateur : ${esc(op.contact)}. Les données sont alors détruites dans un délai de 30 jours au plus.</p>
<p>J'ai pris connaissance de la <a href="/privacy?lang=fr">politique de traitement des données personnelles</a>.</p>`, 'fr', '/soglasie');
  }
  return page('Согласие на обработку персональных данных', `
<h1>Согласие на обработку персональных данных</h1>
<p class="muted">Редакция от ${CONSENT_VERSION}.</p>
<p>Отмечая соответствующее поле при записи, я, действуя свободно, своей волей и в своём интересе, даю <b>${opLine(op, 'ru')}</b> (далее — Оператор)${op.address ? ', адрес: ' + esc(op.address) : ''}, контакт: ${esc(op.contact)}, согласие на обработку моих персональных данных на следующих условиях.</p>
<h2>1. Перечень персональных данных</h2><p>Имя, номер телефона, адрес электронной почты (если указан), дата и время записи, выбранные услуги, история посещений, предоплат и скидок, номер телефона пригласившего меня друга (если указан), а при входе через Telegram — идентификатор, имя и имя пользователя (username) в Telegram.</p>
<h2>2. Цели обработки</h2><p>Запись на услуги барбершопа LK Studio BarberShop; подтверждение записи и предоплаты; напоминания и уведомления о записи; применение скидок, программы лояльности и приглашений друзей; связь со мной по вопросам записи.</p>
<h2>3. Действия с данными</h2><p>Сбор, запись, систематизация, накопление, хранение, уточнение (обновление, изменение), извлечение, использование, блокирование, удаление, уничтожение — с использованием средств автоматизации и без них.</p>
<h2>4. Срок действия</h2><p>До достижения целей обработки, но не более 3 лет с даты моей последней записи, либо до отзыва согласия.</p>
<h2>5. Отзыв согласия</h2><p>Согласие может быть отозвано в любой момент путём обращения к Оператору: ${esc(op.contact)}. В этом случае персональные данные уничтожаются в срок, не превышающий 30 дней.</p>
<p>С <a href="/privacy">Политикой обработки персональных данных</a> ознакомлен(а).</p>`, 'ru', '/soglasie');
}

/* ---------- Politique ---------- */
function privacyPage(settings, lang = 'ru') {
  const op = operator(settings);
  const addr = op.address ? esc(op.address) : '';
  if (lang === 'en') {
    return page('Personal data processing policy', `
<h1>Personal data processing policy</h1>
<p class="muted">Translation for information only — the Russian version prevails. Version of ${CONSENT_VERSION}.</p>
<h2>1. Operator</h2><p>${opLine(op, 'en')}${addr ? ', ' + addr : ''}. Contact for any question about your data: ${esc(op.contact)}.</p>
<h2>2. Data processed</h2><p>First name, phone, email (optional), appointments and services, history of visits, deposits, discounts and credits, phone number of the friend who referred you (optional); when you log in with Telegram, your Telegram ID, name and username.</p>
<h2>3. Purposes</h2><p>Managing appointments and deposits, reminders, discounts and loyalty, contacting you about your appointment. No advertising without separate consent.</p>
<h2>4. Legal basis</h2><p>Your consent (art. 6 §1 cl. 1 and art. 9 of Federal Law No. 152-FZ) and performance of the service you requested (art. 6 §1 cl. 5).</p>
<h2>5. Storage and security</h2><p>The data is stored in a database located in the Russian Federation, accessible only to the Operator and protected by a password. To be notified of bookings, the Operator uses the Telegram messenger. Duration: no longer than 3 years after the last appointment or until consent is withdrawn.</p>
<h2>6. Recipients</h2><p>The data is neither sold nor transferred. It may pass through email/SMS and messaging providers, only for notifications.</p>
<h2>7. Your rights</h2><p>Access, correction, blocking, erasure and withdrawal of consent, on simple request to ${esc(op.contact)}. Reply within 10 working days; erasure within 30 days at most. You may also contact Roskomnadzor.</p>
<h2>8. Browser storage</h2><p>The site stores in your browser a technical booking identifier, the language and the theme. No advertising cookies or third-party analytics.</p>`, 'en', '/privacy');
  }
  if (lang === 'fr') {
    return page('Politique de traitement des données personnelles', `
<h1>Politique de traitement des données personnelles</h1>
<p class="muted">Traduction informative — seule la version russe fait foi. Version du ${CONSENT_VERSION}.</p>
<h2>1. Opérateur</h2><p>${opLine(op, 'fr')}${addr ? ', ' + addr : ''}. Contact pour toute question sur vos données : ${esc(op.contact)}.</p>
<h2>2. Données traitées</h2><p>Prénom, téléphone, email (facultatif), rendez-vous et prestations, historique des visites, acomptes, réductions et avoirs, numéro de l'ami qui vous a recommandé (facultatif) ; en cas de connexion avec Telegram, votre identifiant, nom et pseudo Telegram.</p>
<h2>3. Finalités</h2><p>Gestion des rendez-vous et des acomptes, rappels, réductions et fidélité, contact au sujet du rendez-vous. Pas de publicité sans consentement séparé.</p>
<h2>4. Base légale</h2><p>Votre consentement (art. 6 §1 al. 1 et art. 9 de la loi fédérale n° 152-FZ) et l'exécution de la prestation demandée (art. 6 §1 al. 5).</p>
<h2>5. Conservation et sécurité</h2><p>Les données sont enregistrées dans une base située en Fédération de Russie, accessible uniquement à l'Opérateur et protégée par mot de passe. Pour être prévenu des réservations, l'Opérateur utilise la messagerie Telegram. Durée : au plus 3 ans après le dernier rendez-vous ou jusqu'au retrait du consentement.</p>
<h2>6. Destinataires</h2><p>Les données ne sont ni vendues ni cédées. Elles peuvent passer par les prestataires d'envoi d'email/SMS et de messagerie, uniquement pour les notifications.</p>
<h2>7. Vos droits</h2><p>Accès, rectification, blocage, suppression et retrait du consentement, sur simple demande à ${esc(op.contact)}. Réponse sous 10 jours ouvrés ; suppression sous 30 jours au plus. Vous pouvez aussi saisir Roskomnadzor.</p>
<h2>8. Stockage dans le navigateur</h2><p>Le site enregistre dans votre navigateur un identifiant technique de réservation, la langue et le thème. Pas de cookies publicitaires ni de statistiques de tiers.</p>`, 'fr', '/privacy');
  }
  return page('Политика обработки персональных данных', `
<h1>Политика обработки персональных данных</h1>
<p class="muted">Редакция от ${CONSENT_VERSION}.</p>
<h2>1. Оператор</h2><p>${opLine(op, 'ru')}${addr ? ', ' + addr : ''}. Контакт по вопросам персональных данных: ${esc(op.contact)}.</p>
<h2>2. Какие данные обрабатываются</h2><p>Имя, номер телефона, адрес электронной почты (по желанию), сведения о записи и услугах, история посещений, предоплат, скидок и сохранённых предоплат, номер телефона пригласившего друга (по желанию); при входе через Telegram — идентификатор, имя и имя пользователя (username) в Telegram.</p>
<h2>3. Цели обработки</h2><p>Запись на услуги и учёт предоплат, напоминания о записи, скидки и программа лояльности, связь с клиентом по вопросам записи. Рекламные рассылки без отдельного согласия не проводятся.</p>
<h2>4. Правовые основания</h2><p>Согласие субъекта персональных данных (п. 1 ч. 1 ст. 6, ст. 9 Федерального закона № 152-ФЗ «О персональных данных») и исполнение договора оказания услуг (п. 5 ч. 1 ст. 6).</p>
<h2>5. Хранение и защита</h2><p>Персональные данные записываются и хранятся в базе данных, расположенной на территории Российской Федерации, доступ к которой имеет только Оператор (защищён паролем). Для оперативных уведомлений о записях Оператор использует мессенджер Telegram. Срок хранения — не более 3 лет с даты последней записи или до отзыва согласия.</p>
<h2>6. Передача третьим лицам</h2><p>Данные не продаются и не передаются третьим лицам, за исключением сервисов отправки уведомлений (email, SMS, мессенджер) — только для уведомлений о записи.</p>
<h2>7. Права субъекта</h2><p>Вы вправе получить сведения об обработке, потребовать уточнения, блокирования или уничтожения данных и отозвать согласие, обратившись к Оператору: ${esc(op.contact)}. Ответ — в течение 10 рабочих дней, уничтожение — в срок не более 30 дней. Вы также вправе обратиться в Роскомнадзор.</p>
<h2>8. Данные в браузере</h2><p>Сайт сохраняет в вашем браузере технический идентификатор записи, выбранный язык и тему оформления. Рекламные cookie и сторонняя аналитика не используются.</p>`, 'ru', '/privacy');
}

module.exports = { CONSENT_VERSION, consentPage, privacyPage };
