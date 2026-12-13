# LK Studio BarberShop

Espace de gestion et de réservation pour le salon LK Studio BarberShop.

## Démarrage rapide

```bash
npm install
cp .env.example .env   # ou copiez manuellement sur Windows
npm start
```

Ouvrez [http://localhost:3000](http://localhost:3000)

## Russie : langue, roubles, fuseau horaire

- **Site client en russe par défaut**, bouton **FR** en haut pour passer en français. L'espace admin reste en français.
- **Prix en roubles (₽)** partout (prestations, acompte, statistiques).
- **Téléphone** : `8 900…`, `9001234567` ou `+7 (900)…` sont acceptés et enregistrés au format `+79001234567`.
- **Fuseau horaire** du salon : `SALON_TZ` (par défaut `Europe/Moscow`). Les créneaux déjà passés aujourd'hui ne sont plus réservables.
- **Emails / SMS** aux clients envoyés en russe.
- Traduction française d'une prestation : champ `fr` dans `data/store.json` (ex. `"fr": { "name": "Coupe homme", "description": "…" }`).

## Acompte par virement SBP (mode par défaut)

1. Le client réserve : le créneau passe **« en attente d'acompte »** et il voit le numéro SBP, la banque, le bénéficiaire et le montant.
2. Il paie puis appuie sur **« Я перевёл(а) предоплату »**.
3. Dans **Agenda**, la réservation affiche « Acompte signalé ✓ ». Après vérification de la réception, cliquez **« Confirmer l'acompte »** : le client reçoit la confirmation.
4. Sans paiement signalé, le créneau se libère après le délai réglé (60 min par défaut). Une réservation signalée payée n'expire jamais : c'est vous qui confirmez ou annulez.

Réglages : **Paramètres → Acompte par virement SBP** (numéro, banque, bénéficiaire, délai).
Pour tester sans rien encaisser : `PAYMENT_SIMULATION=true` dans `.env`.

## Offres clients (non cumulables)

| Offre | Règle par défaut |
|-------|------------------|
| Première visite | −100 ₽ pour un numéro de téléphone jamais venu |
| Fidélité | après 5 visites confirmées, la suivante −50 % |
| Parrainage | l'ami (nouveau client) −15 % ; le parrain −15 % sur sa prochaine visite, une fois l'ami venu |

Le prix final est toujours calculé par le serveur ; le client voit prix, réduction, total, acompte et reste à payer au salon.
Réglages : **Paramètres → Offres clients**.

## Polices

**Manrope** (texte) et **Cormorant Garamond** (titres), hébergées dans `public/fonts/` : latin, accents français, cyrillique et ₽ (158 Ko au total).
Aucune requête vers Google Fonts : les adresses IP des visiteurs ne partent pas à l'étranger (152-ФЗ). Licence SIL Open Font License (`public/fonts/OFL-*.txt`).

## Mise en ligne

Serveur Ubuntu **en Russie** (exigence 152-ФЗ) : voir **[deploy/DEPLOIEMENT.md](deploy/DEPLOIEMENT.md)** — une commande installe tout (Node.js, service, nginx, HTTPS, pare-feu, sauvegarde nocturne).

## Vitrine du salon

Admin → Paramètres → **Vitrine du salon** :
- **Photos « Наши работы »** (24 max) : ajoutées depuis le téléphone ou le PC, réduites automatiquement, stockées dans `storage/gallery/` (hors git).
- **Barbier** : nom + présentation (russe, français facultatif).
- **Contacts** : adresse et téléphone (Message d'accueil), lien Yandex Maps (sinon recherche automatique par l'adresse), Telegram, VK, WhatsApp (liens `https://` uniquement).

## Données personnelles (152-ФЗ)

- Case **« согласие на обработку персональных данных »** obligatoire, décochée par défaut ; date et version enregistrées avec chaque réservation.
- Deux documents séparés, générés depuis les réglages : **/soglasie** (consentement) et **/privacy** (politique) — `?lang=fr` pour la traduction.
- Admin → Paramètres → **Données personnelles** : nom complet de l'opérateur, statut, ИНН, contact.
- Admin → Clients → **Supprimer les données du client** (retrait du consentement).
- ⚠ Les données doivent être stockées sur un serveur **en Russie** (ч. 5 ст. 18 152-ФЗ). Modèles de textes à faire valider par un juriste.

## Annulation et avoir (pas de remboursement)

- **Annulation au moins 1 h avant** (réglable : `Paramètres → Annulation sans perte jusqu'à`) : l'acompte payé devient un **avoir**.
  À la prochaine réservation, le client paie un nouvel acompte et l'avoir est déduit du **reste à payer au salon**.
- **Moins d'1 h avant** (ou absence) : l'acompte est perdu, ainsi que l'avoir éventuellement utilisé pour ce rendez-vous.
- **Annulation par le salon** : le client garde toujours son acompte en avoir.
- Virement signalé mais pas encore confirmé, puis annulé à temps : bouton Telegram « 🎟 Virement reçu : garder l'avoir ».

## Alertes Telegram (gérant)

Un message Telegram à chaque **nouvelle réservation**, **virement signalé**, **annulation** et **créneau libéré**,
avec un bouton **« ✅ Confirmer l'acompte »** qui confirme la réservation et prévient le client.

1. Dans Telegram, ouvrez **@BotFather** → `/newbot` → choisissez un nom → copiez le jeton.
2. Dans `.env` : `TELEGRAM_BOT_TOKEN=le_jeton`
3. Ouvrez votre nouveau bot et envoyez `/start`.
4. `npm run telegram` → copiez la ligne `TELEGRAM_CHAT_ID=…` affichée dans `.env`.
5. `npm run telegram` à nouveau → message de test. Puis relancez `npm start`.

Seuls les clics venant de votre conversation sont acceptés. Si Telegram est indisponible, les réservations continuent normalement.

## Fonctionnalités

- **Réservation client** — calendrier, créneaux horaires, dépôt
- **Tableau de bord admin** — statistiques et prochains RDV
- **Agenda** — liste complète des réservations
- **Paramètres** — horaires, pattern d'ouverture, message d'accueil
- **Thème sombre / clair** — palette or (#d4af37) conservée

## Connexion admin

Aucun mot de passe par défaut : définissez `ADMIN_PASSWORD` (8 caractères minimum) dans `.env`, sinon l'espace admin reste fermé.
Après 5 essais ratés, la connexion est bloquée 15 min. La session admin dure 12 h.

## Structure

```
├── server.js          # API Express
├── data/store.json    # Valeurs de départ (copiées dans storage/ au 1er lancement)
├── storage/           # Données réelles du salon — ignoré par git
├── public/
│   ├── index.html
│   ├── assets/        # logos, portrait, photo du hero, icônes
│   ├── css/           # styles.css + premium.css
│   └── js/            # app.js, i18n.js, effects.js, intro.js
└── LK.HTML            # Ancien prototype (conservé)
```

## Phases implémentées

| Phase | Contenu |
|-------|---------|
| **1–2** | Design, wizard réservation, confirmation |
| **3** | Clients, notes, export CSV, blocage créneaux, stats avancées |
| **4** | Stripe Checkout (si clés `.env`) — sinon simulation |
| **5** | Email SMTP + SMS Twilio (optionnel) — sinon journal local + rappels J-1 |

## Configuration Stripe (Phase 4)

```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
APP_URL=http://localhost:3000
```

## Configuration notifications (Phase 5)

```env
SMTP_HOST=smtp.gmail.com
SMTP_USER=votre@email.com
SMTP_PASS=mot_de_passe_app
SMTP_FROM="LK Studio <noreply@lkstudio.fr>"
```

Sans SMTP : les messages sont enregistrés dans `data/notifications.json`.

## API (nouvelles routes)

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/api/settings` | Paramètres publics |
| GET | `/api/bookings` | Liste des réservations |
| POST | `/api/create-booking-intent` | Créer une réservation |
| POST | `/api/confirm-booking` | Confirmer après paiement |
| POST | `/api/cancel-booking` | Annuler (client) |
| POST | `/api/admin/login` | Auth admin |
| GET | `/api/stats` | Statistiques (admin) |
| PUT | `/api/admin/settings` | Modifier paramètres (admin) |
| DELETE | `/api/admin/bookings/:id` | Annuler (admin) |
| GET | `/api/admin/export/agenda` | Export CSV (admin) |
| PUT | `/api/admin/clients/:phone/notes` | Notes client (admin) |
| GET | `/api/admin/notifications` | Journal notifications (admin) |
| GET | `/api/payment/verify` | Vérifier paiement Stripe |
| POST | `/api/stripe/webhook` | Webhook Stripe |

## Déploiement via GitHub

Le dépôt est configuré pour travailler directement sur GitHub :

**Dépôt :** https://github.com/Marco-ops-code/lk-studio-barber

### Workflows GitHub Actions

| Fichier | Rôle |
|---------|------|
| `.github/workflows/ci.yml` | Vérifie le projet à chaque push/PR |
| `.github/workflows/deploy-render.yml` | Déploie sur Render (si secret configuré) |
| `.github/workflows/azure-webapps-node.yml` | Option Azure (si secret configuré) |

### Base de données en production

Les données (réservations, paramètres) sont stockées dans des fichiers JSON.
En production, définissez `DATA_DIR=/var/data` pour un stockage persistant
(le dossier `data/` du dépôt sert de modèle initial).

### Déployer sur Render (recommandé)

1. Créez un compte sur [render.com](https://render.com)
2. **New → Blueprint** → connectez le dépôt GitHub `lk-studio-barber`
3. Render lit `render.yaml` (disque persistant 1 Go sur `/var/data`)
4. Ajoutez les variables d'environnement (`ADMIN_PASSWORD`, `APP_URL`, Stripe, SMTP…)
5. Optionnel : copiez le **Deploy Hook** Render dans les secrets GitHub `RENDER_DEPLOY_HOOK`

Chaque push sur `main` déclenche alors la CI, puis le déploiement automatique.
