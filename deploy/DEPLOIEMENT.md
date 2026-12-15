# Mettre LK Studio en ligne (serveur en Russie)

Durée : environ 30 minutes, **faisable depuis le téléphone**.
Coût : un petit VPS (quelques centaines de roubles par mois) + un domaine `.ru` (par an).
Le serveur doit être **en Russie** : les données des clients (noms, téléphones) doivent y rester (152-ФЗ, art. 18 п. 5).

## 1. Louer le serveur (Timeweb Cloud conseillé : tout au même endroit)
- Créez un compte sur timeweb.cloud, puis **Облачные серверы → Создать**.
- Choisissez : **Ubuntu 24.04**, **Москва** ou **Санкт-Петербург**, **1 vCPU / 1–2 Go RAM**.
- Une fois créé, notez l'**IP** du serveur. Le **mot de passe root** est dans la fiche du serveur.

## 2. Acheter le domaine et le relier au serveur
- Dans Timeweb : **Домены → Зарегистрировать**, par ex. `lkstudio.ru` (ou un autre nom libre).
- Pour `.ru`, l'enregistrement demande une **vérification par Госуслуги** : faites-la tout de suite (elle peut prendre un peu de temps).
- **DNS** du domaine : deux enregistrements **A** vers l'IP du serveur : `@` et `www`.
  (Si domaine et serveur sont chez Timeweb, le panneau propose de le faire en un clic.)
- La mise en service prend de 15 min à quelques heures.

## 3. Installer le site (une seule commande)
**Depuis le téléphone** : dans la fiche du serveur, ouvrez **Консоль** (console dans le navigateur), connectez-vous avec `root` et le mot de passe.
Ou installez l'application **Termius** (Android / iPhone) → nouvel hôte : IP, utilisateur `root`, mot de passe.
**Depuis un PC Windows** : `ssh root@ADRESSE_IP` dans l'invite de commandes.

Puis collez :
```bash
curl -fsSL https://raw.githubusercontent.com/Marco-ops-code/lk-studio-barber/main/deploy/install.sh -o install.sh
bash install.sh lkstudio.ru
```
(remplacez `lkstudio.ru` par votre domaine)

Le script demande :
1. le **mot de passe admin** : appuyez sur **Entrée** pour qu'il en génère un solide, **notez-le** (il ne s'affiche qu'une fois) ;
2. le **jeton Telegram** et le **TELEGRAM_CHAT_ID** (Entrée pour passer) ;
3. l'**adresse Yandex** et son **mot de passe d'application** pour les e-mails (Entrée pour passer).
   Mot de passe d'application : Yandex ID → **Безопасность → Пароли приложений → Почта**.

À la fin : `✔ Terminé : https://lkstudio.ru`

## 4. Après l'installation
- Ouvrez `https://lkstudio.ru`, connectez-vous en admin et remplissez **Paramètres** (adresse, photos, SBP, données personnelles).
- ⚠ Arrêtez le site sur votre PC (`Ctrl+C`) : **un seul** site doit tourner avec le bot Telegram.

## Au quotidien
| Besoin | Commande (sur le serveur) |
|--------|---------------------------|
| Mettre à jour après une fusion GitHub | `bash /opt/lk-studio/deploy/update.sh` |
| Voir si le site tourne | `systemctl status lk-studio` |
| Voir les erreurs | `journalctl -u lk-studio -n 50` |
| Sauvegarde manuelle | `lk-studio-backup` |

Sauvegardes automatiques chaque nuit à 3 h 30 dans `/var/backups/lk-studio` (14 jours gardés).
