/* LK Studio — langues côté client (russe par défaut, français en option).
   L'espace admin reste en français. */

/* Tout est isolé dans une fonction : seul window.LKi18n est exposé (évite les conflits de noms avec app.js). */
(() => {
'use strict';

const LK_DICT = {
  ru: {
    tagline: 'Точность. Стиль. Уверенность.',
    eyebrow: 'Точность · Стиль · Уверенность',
    welcomeDefault: 'Стрижка, борода или комплекс — запись онлайн за минуту.',
    heroTitle: 'Мужские стрижки и\u00a0борода в\u00a0Волгограде',
    heroNextSlot: 'Ближайшее свободное время:',
    heroOpenToday: (h) => `Сегодня открыто · ${h}`,
    heroClosedToday: (h) => `Сегодня выходной · часы работы ${h}`,
    today: 'сегодня',
    tomorrow: 'завтра',
    navReserve: 'Запись',
    pageReserve: 'Онлайн-запись',
    online: 'Онлайн',
    adminLogin: 'Вход для персонала',
    adminLogout: 'Выйти',
    themeLight: 'Светлая тема',
    themeDark: 'Тёмная тема',
    services: 'Наши услуги',
    servicesSoon: 'Услуги скоро появятся.',
    stepDate: 'Дата',
    stepSlot: 'Время',
    stepInfo: 'Данные',
    stepPay: 'Оплата',
    weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
    prevMonth: 'Предыдущий месяц',
    nextMonth: 'Следующий месяц',
    chooseSlot: 'Выберите время',
    chooseDateFirst: 'Выберите дату, чтобы увидеть свободное время.',
    yourInfo: 'Ваши данные',
    name: 'Имя',
    optional: '(необязательно)',
    phone: 'Телефон',
    email: 'Email',
    emailHint: '(для подтверждения)',
    namePh: 'Ваше имя',
    phonePh: '+7 900 123-45-67',
    emailPh: 'vy@mail.ru',
    confirmPay: 'Подтверждение и оплата',
    service: 'Услуга',
    date: 'Дата',
    time: 'Время',
    depositToPay: 'Предоплата',
    depositPaid: 'Предоплата внесена',
    pickDateHint: 'Выберите <strong>дату</strong> в календаре, чтобы начать.',
    back: 'Назад',
    next: 'Продолжить',
    cancelMine: 'Отменить мою запись',
    confirmedTitle: 'Вы записаны!',
    confirmedSub: 'До встречи в LK Studio',
    newBooking: 'Новая запись',
    scheduleLabel: (w, o) => (o === 0 ? 'Открыто каждый день' : `Работаем ${w} ${plural(w, 'день', 'дня', 'дней')}, затем ${o} ${plural(o, 'день', 'дня', 'дней')} отдыхаем`),
    calNext: 'Ближайшее время:',
    slotMine: 'ваша запись',
    slotMinePending: 'ждёт оплаты',
    noSlotsLeft: 'На этот день свободного времени больше нет — выберите другой день.',
    calFree: 'есть свободное время',
    calFull: 'мест нет',
    calClosed: 'выходной',
    calPast: 'прошедший день',
    calLegendFree: 'Есть время',
    calLegendFull: 'Мест нет',
    calLegendClosed: 'Выходной',
    calLegendMine: 'Ваша запись',
    openDays: 'Рабочие дни: ',
    unavailable: 'Недоступно',
    booked: 'Занято',
    paymentInProgress: 'Идёт оплата',
    payOnline: 'Безопасная оплата картой.',
    payOnlineBtn: 'Оплатить картой',
    paySimulated: 'Предоплата будет подтверждена мастером.',
    paySimulatedBtn: 'Подтвердить и внести предоплату',
    pickSlotToast: 'Выберите время.',
    phoneToast: 'Укажите номер телефона.',
    phoneInvalid: 'Проверьте номер: например +7 900 123-45-67.',
    pickDateSlotToast: 'Выберите дату и время.',
    confirmDeposit: (amount) => `Подтвердить предоплату ${amount}?`,
    bookingError: 'Не удалось записаться. Попробуйте ещё раз.',
    slotTaken: 'Это время уже занято — выберите другое.',
    invalidForm: 'Проверьте введённые данные.',
    pastDate: 'Эта дата уже прошла.',
    noBookingToCancel: 'Нет записи для отмены.',
    confirmCancel: (date, time) => `Отменить запись на ${date} в ${time}?`,
    cancelled: 'Запись отменена.',
    cancelError: 'Не удалось отменить запись.',
    paymentReceived: 'Оплата получена — обновите страницу, если запись не появилась.',
    paymentCancelled: 'Оплата отменена.',
    serverDown: 'Сервер недоступен. Попробуйте позже.',
    serverError: 'Нет связи с сервером.',
    retry: 'Повторить',
    sessionExpired: 'Сессия администратора истекла — войдите снова.',
    minutes: 'мин',
    payManual: 'После записи переведите предоплату по СБП — мастер подтвердит запись.',
    payManualBtn: 'Записаться',
    awaitTitle: 'Почти готово!',
    awaitSub: 'Время забронировано. Переведите предоплату по СБП, чтобы подтвердить запись.',
    amount: 'Предоплата к переводу',
    sbpPhone: 'Номер для СБП',
    bank: 'Банк',
    recipient: 'Получатель',
    payBefore: (time) => `Оплатите до ${time}, иначе время освободится.`,
    iPaid: 'Я перевёл(а) предоплату',
    close: 'Закрыть',
    copy: 'Копировать',
    copied: 'Номер скопирован',
    paidThanks: 'Спасибо! Мы подтвердим запись после проверки перевода.',
    paidWaiting: 'Перевод отмечен — ждём подтверждения мастера.',
    pendingNotice: 'Ваша запись ожидает предоплаты.',
    showDetails: 'Реквизиты',
    offersTitle: 'Наши предложения',
    offerFirstTitle: 'Первый визит',
    offerFirstText: (amount) => `−${amount} на первую запись.`,
    offerLoyaltyTitle: (every, percent) => `Каждая ${every + 1}-я стрижка −${percent}\u00a0%`,
    offerLoyaltyText: (every) => `После ${every} визитов следующая — со скидкой. Считается по номеру телефона.`,
    offerReferralTitle: (percent) => `Приведи друга — скидка ${percent}\u00a0% обоим`,
    offerReferralText: 'Друг указывает ваш номер при записи. Ваша скидка — на следующий визит, когда друг придёт.',
    offersNote: 'Скидки не суммируются — автоматически применяется самая выгодная.',
    referrer: 'Номер друга, который вас пригласил',
    referrerPh: '+7 900 000-00-00',
    pickService: 'Выберите услугу.',
    price: 'Стоимость',
    total: 'Итого',
    depositIncluded: 'Предоплата (входит в стоимость)',
    payAtSalon: 'Оплата в салоне',
    discount_first_visit: 'Скидка первого визита',
    discount_loyalty: 'Скидка за лояльность',
    discount_referral: 'Скидка по приглашению',
    discount_referrer_reward: 'Бонус за приглашённого друга',
    progressText: (n, every, percent = 50) => `Ваши визиты: ${n} из ${every} до скидки −${percent}\u00a0%`,
    referralUnknown: 'Номер друга не найден среди наших клиентов — скидка по приглашению не применена.',
    referralNotNew: 'Скидка по приглашению действует только на первый визит.',
    referralSelf: 'Укажите номер друга, а не свой.',
    referrerInvalid: 'Проверьте номер друга: например +7 900 123-45-67.',
    creditRow: 'Предоплата с отменённой записи',
    cutoffLabel: (m) => (m % 60 === 0 ? `${m / 60} ч` : `${m} мин`),
    policyText: (cut, amount) => `Отмена не позднее чем за ${cut} до записи — предоплата ${amount} не пропадёт и будет засчитана в следующую стрижку. Позже — предоплата не возвращается.`,
    cancelInTime: (amount) => `Отменить запись?\n\nДеньги не возвращаются, но ${amount} будут засчитаны при следующей записи (новую предоплату нужно будет внести).`,
    cancelLate: (cut, amount) => `До записи меньше ${cut}: предоплата ${amount} не вернётся.\n\nВсё равно отменить?`,
    cancelledCredit: (amount) => `Запись отменена. ${amount} сохранены для следующей записи.`,
    cancelledLost: 'Запись отменена. Предоплата не возвращается.',
    consentLabel: 'Я даю <a href="/soglasie" target="_blank" rel="noopener">согласие на обработку персональных данных</a> и ознакомлен(а) с <a href="/privacy" target="_blank" rel="noopener">политикой конфиденциальности</a>',
    consentRequired: 'Отметьте согласие на обработку персональных данных — без него запись невозможна.',
    bookNow: 'Записаться',
    myBooking: 'Моя запись',
    myBookings: 'Мои записи',
    statusConfirmed: 'Подтверждена',
    statusPending: 'Ожидает предоплаты',
    statusPaidReported: 'Перевод отмечен — ждём подтверждения',
    payUntil: (time) => `Оплатите до ${time}`,
    atSalonShort: (amount) => `В салоне: ${amount}`,
    cancelShort: 'Отменить',
    stepService: 'Услуга',
    servicesStep: 'Шаг 1 · Выберите услугу',
    chooseServiceFirst: 'Сначала выберите услугу — затем дату и время.',
    chooseServiceBtn: 'Выбрать услугу',
    selected: 'Выбрано',
    fromPrice: (price) => `от ${price}`,
    galleryTitle: 'Наши работы',
    aboutTitle: 'О мастере',
    contactTitle: 'Контакты',
    addressLabel: 'Адрес',
    hoursLabel: 'Часы работы',
    openMap: 'Открыть на Яндекс Картах',
    callUs: 'Позвонить',
    photoAlt: 'Работа LK Studio',
    legalFooter: '<a href="/privacy" target="_blank" rel="noopener">Политика конфиденциальности</a> · <a href="/soglasie" target="_blank" rel="noopener">Согласие на обработку данных</a>',
    sbpMissing: 'Реквизиты для перевода уточните по телефону салона:',
  },
  fr: {
    tagline: 'Précision. Style. Confiance.',
    eyebrow: 'Précision · Style · Confiance',
    welcomeDefault: 'Coupe, barbe ou les deux — réservez en ligne en une minute.',
    heroTitle: 'Coupes homme et\u00a0barbe à\u00a0Volgograd',
    heroNextSlot: 'Prochain créneau libre :',
    heroOpenToday: (h) => `Ouvert aujourd'hui · ${h}`,
    heroClosedToday: (h) => `Fermé aujourd'hui · horaires ${h}`,
    today: "aujourd'hui",
    tomorrow: 'demain',
    navReserve: 'Réserver',
    pageReserve: 'Réserver un créneau',
    online: 'En ligne',
    adminLogin: 'Connexion admin',
    adminLogout: 'Déconnexion',
    themeLight: 'Mode clair',
    themeDark: 'Mode sombre',
    services: 'Nos prestations',
    servicesSoon: 'Prestations à venir.',
    stepDate: 'Date',
    stepSlot: 'Créneau',
    stepInfo: 'Infos',
    stepPay: 'Paiement',
    weekdays: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    prevMonth: 'Mois précédent',
    nextMonth: 'Mois suivant',
    chooseSlot: 'Choisissez un créneau',
    chooseDateFirst: 'Choisissez une date pour voir les créneaux.',
    yourInfo: 'Vos coordonnées',
    name: 'Nom',
    optional: '(optionnel)',
    phone: 'Téléphone',
    email: 'Email',
    emailHint: '(pour confirmation)',
    namePh: 'Votre nom',
    phonePh: '+7 900 123-45-67',
    emailPh: 'vous@email.com',
    confirmPay: 'Confirmation & paiement',
    service: 'Prestation',
    date: 'Date',
    time: 'Heure',
    depositToPay: 'Acompte à payer',
    depositPaid: 'Acompte payé',
    pickDateHint: 'Sélectionnez une <strong>date</strong> dans le calendrier pour commencer.',
    back: 'Retour',
    next: 'Continuer',
    cancelMine: 'Annuler ma réservation',
    confirmedTitle: 'Réservation confirmée !',
    confirmedSub: 'À bientôt chez LK Studio',
    newBooking: 'Nouvelle réservation',
    scheduleLabel: (w, o) => (o === 0 ? 'Ouvert tous les jours' : `Ouvert ${w} jour${w > 1 ? 's' : ''}, puis ${o} jour${o > 1 ? 's' : ''} de repos`),
    calNext: 'Prochain créneau :',
    slotMine: 'votre RDV',
    slotMinePending: 'à payer',
    noSlotsLeft: 'Plus de créneau libre ce jour-là — choisissez un autre jour.',
    calFree: 'créneaux disponibles',
    calFull: 'complet',
    calClosed: 'fermé',
    calPast: 'jour passé',
    calLegendFree: 'Disponible',
    calLegendFull: 'Complet',
    calLegendClosed: 'Fermé',
    calLegendMine: 'Votre rendez-vous',
    openDays: 'Jours ouverts : ',
    unavailable: 'Indisponible',
    booked: 'Réservé',
    paymentInProgress: 'Paiement en cours',
    payOnline: 'Paiement sécurisé par carte.',
    payOnlineBtn: 'Payer par carte',
    paySimulated: 'L\'acompte sera confirmé par le salon.',
    paySimulatedBtn: 'Confirmer & payer l\'acompte',
    pickSlotToast: 'Choisissez un créneau.',
    phoneToast: 'Renseignez votre téléphone.',
    phoneInvalid: 'Vérifiez le numéro : par exemple +7 900 123-45-67.',
    pickDateSlotToast: 'Sélectionnez une date et un créneau.',
    confirmDeposit: (amount) => `Confirmer le paiement de l'acompte de ${amount} ?`,
    bookingError: 'Erreur lors de la réservation. Réessayez.',
    slotTaken: 'Ce créneau vient d\'être pris — choisissez-en un autre.',
    invalidForm: 'Vérifiez les informations saisies.',
    pastDate: 'Cette date est déjà passée.',
    noBookingToCancel: 'Aucune réservation à annuler.',
    confirmCancel: (date, time) => `Annuler la réservation du ${date} à ${time} ?`,
    cancelled: 'Réservation annulée.',
    cancelError: 'Erreur lors de l\'annulation.',
    paymentReceived: 'Paiement reçu — actualisez si la réservation n\'apparaît pas.',
    paymentCancelled: 'Paiement annulé.',
    serverDown: 'Serveur injoignable. Réessayez plus tard.',
    serverError: 'Connexion au serveur impossible.',
    retry: 'Réessayer',
    sessionExpired: 'Session admin expirée — reconnectez-vous.',
    minutes: 'min',
    payManual: 'Après la réservation, envoyez l\'acompte par virement SBP — le salon confirmera.',
    payManualBtn: 'Réserver',
    awaitTitle: 'Presque fini !',
    awaitSub: 'Le créneau est bloqué. Envoyez l\'acompte par SBP pour confirmer la réservation.',
    amount: 'Acompte à envoyer',
    sbpPhone: 'Numéro SBP',
    bank: 'Banque',
    recipient: 'Bénéficiaire',
    payBefore: (time) => `Payez avant ${time}, sinon le créneau sera libéré.`,
    iPaid: 'J\'ai envoyé l\'acompte',
    close: 'Fermer',
    copy: 'Copier',
    copied: 'Numéro copié',
    paidThanks: 'Merci ! Le salon confirmera après vérification du virement.',
    paidWaiting: 'Virement signalé — en attente de confirmation du salon.',
    pendingNotice: 'Votre réservation attend l\'acompte.',
    showDetails: 'Coordonnées',
    offersTitle: 'Nos offres',
    offerFirstTitle: 'Première visite',
    offerFirstText: (amount) => `−${amount} sur votre première réservation.`,
    offerLoyaltyTitle: (every, percent) => `Chaque ${every + 1}e coupe −${percent}\u00a0%`,
    offerLoyaltyText: (every) => `Après ${every} visites, la suivante est à prix réduit. Comptée par numéro de téléphone.`,
    offerReferralTitle: (percent) => `Parrainez un ami — ${percent}\u00a0% de remise chacun`,
    offerReferralText: 'Votre ami indique votre numéro en réservant. Votre réduction s\'applique à votre prochaine visite, une fois qu\'il est venu.',
    offersNote: 'Réductions non cumulables — la plus avantageuse s\'applique automatiquement.',
    referrer: 'Numéro de l\'ami qui vous a recommandé',
    referrerPh: '+7 900 000-00-00',
    pickService: 'Choisissez une prestation.',
    price: 'Prix',
    total: 'Total',
    depositIncluded: 'Acompte (inclus dans le prix)',
    payAtSalon: 'À payer au salon',
    discount_first_visit: 'Réduction première visite',
    discount_loyalty: 'Réduction fidélité',
    discount_referral: 'Réduction parrainage',
    discount_referrer_reward: 'Bonus parrainage',
    progressText: (n, every, percent = 50) => `Vos visites : ${n} sur ${every} avant la réduction −${percent}\u00a0%`,
    referralUnknown: 'Numéro de l\'ami introuvable parmi nos clients — réduction parrainage non appliquée.',
    referralNotNew: 'La réduction parrainage ne vaut que pour une première visite.',
    referralSelf: 'Indiquez le numéro de votre ami, pas le vôtre.',
    referrerInvalid: 'Vérifiez le numéro de l\'ami : par exemple +7 900 123-45-67.',
    creditRow: 'Acompte d\'une réservation annulée',
    cutoffLabel: (m) => (m % 60 === 0 ? `${m / 60} h` : `${m} min`),
    policyText: (cut, amount) => `Annulation au plus tard ${cut} avant le rendez-vous : votre acompte de ${amount} n'est pas perdu, il est déduit de votre prochaine coupe. Après : l'acompte n'est pas remboursé.`,
    cancelInTime: (amount) => `Annuler la réservation ?\n\nPas de remboursement, mais ${amount} seront déduits de votre prochaine réservation (le nouvel acompte reste à payer).`,
    cancelLate: (cut, amount) => `Moins de ${cut} avant le rendez-vous : l'acompte de ${amount} ne sera pas rendu.\n\nAnnuler quand même ?`,
    cancelledCredit: (amount) => `Réservation annulée. ${amount} gardés pour votre prochaine réservation.`,
    cancelledLost: 'Réservation annulée. L\'acompte n\'est pas remboursé.',
    consentLabel: 'J\'accepte le <a href="/soglasie?lang=fr" target="_blank" rel="noopener">traitement de mes données personnelles</a> et j\'ai lu la <a href="/privacy?lang=fr" target="_blank" rel="noopener">politique de confidentialité</a>',
    consentRequired: 'Cochez le consentement au traitement des données — sans lui, la réservation est impossible.',
    bookNow: 'Réserver',
    myBooking: 'Ma réservation',
    myBookings: 'Mes réservations',
    statusConfirmed: 'Confirmée',
    statusPending: 'En attente de l\'acompte',
    statusPaidReported: 'Virement signalé — en attente de confirmation',
    payUntil: (time) => `À payer avant ${time}`,
    atSalonShort: (amount) => `Au salon : ${amount}`,
    cancelShort: 'Annuler',
    stepService: 'Prestation',
    servicesStep: 'Étape 1 · Choisissez une prestation',
    chooseServiceFirst: 'Choisissez d\'abord une prestation, puis la date et l\'heure.',
    chooseServiceBtn: 'Choisir une prestation',
    selected: 'Choisie',
    fromPrice: (price) => `dès ${price}`,
    galleryTitle: 'Nos réalisations',
    aboutTitle: 'Votre barbier',
    contactTitle: 'Contacts',
    addressLabel: 'Adresse',
    hoursLabel: 'Horaires',
    openMap: 'Ouvrir dans Yandex Maps',
    callUs: 'Appeler',
    photoAlt: 'Réalisation LK Studio',
    legalFooter: '<a href="/privacy?lang=fr" target="_blank" rel="noopener">Politique de confidentialité</a> · <a href="/soglasie?lang=fr" target="_blank" rel="noopener">Consentement</a>',
    sbpMissing: 'Demandez les coordonnées de virement au salon :',
  },
};

/* Accord russe : 1 день, 2-4 дня, 5+ дней */
function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

let LK_LANG = (() => {
  try {
    const saved = localStorage.getItem('lk_lang');
    if (saved === 'ru' || saved === 'fr') return saved;
  } catch { /* stockage indisponible */ }
  return 'ru';
})();

function t(key, ...args) {
  const v = LK_DICT[LK_LANG][key] ?? LK_DICT.ru[key] ?? key;
  return typeof v === 'function' ? v(...args) : v;
}

function lkLocale() {
  return LK_LANG === 'fr' ? 'fr-FR' : 'ru-RU';
}

/* 900 -> "900 ₽" ; 1300 -> "1 300 ₽" */
function money(n) {
  const num = Number(n) || 0;
  return num.toLocaleString(lkLocale(), { maximumFractionDigits: 0 }) + '\u00a0₽'; // espace insécable : « 1 500 ₽ » jamais coupé
}

/* Téléphone russe : 8 900 123 45 67 / 9001234567 / +7(900)… -> +79001234567.
   Numéro étranger (+33…, +375…) accepté s'il commence par + et fait 8 à 15 chiffres. */
function normalizePhone(raw) {
  const s = String(raw || '').trim();
  const digits = s.replace(/\D/g, '');
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return '+7' + digits.slice(1);
  if (digits.length === 10 && digits[0] === '9') return '+7' + digits;
  if (s.startsWith('+') && digits.length >= 8 && digits.length <= 15) return '+' + digits;
  return null;
}

/* Texte d'un service selon la langue : champs principaux en russe, traduction optionnelle dans s.fr */
function serviceText(s, field) {
  if (LK_LANG === 'fr' && s.fr && s.fr[field]) return s.fr[field];
  return s[field] || '';
}

function applyI18n(root = document) {
  document.documentElement.lang = LK_LANG;
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  root.querySelectorAll('[data-i18n-weekday]').forEach((el) => { el.textContent = t('weekdays')[Number(el.dataset.i18nWeekday)]; });
  const btn = document.getElementById('langToggle');
  if (btn) {
    btn.textContent = LK_LANG === 'ru' ? 'FR' : 'RU';
    btn.setAttribute('aria-label', LK_LANG === 'ru' ? 'Version française' : 'Русская версия');
  }
}

function setLang(lang) {
  if (lang !== 'ru' && lang !== 'fr') return;
  LK_LANG = lang;
  try { localStorage.setItem('lk_lang', lang); } catch { /* ignore */ }
  applyI18n();
  document.dispatchEvent(new CustomEvent('lk:lang', { detail: lang }));
}

/* Échappe le texte saisi par les clients avant de l'insérer en HTML (anti-injection). */
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

window.LKi18n = { t, money, normalizePhone, serviceText, applyI18n, setLang, esc, getLang: () => LK_LANG, locale: lkLocale };
})();
