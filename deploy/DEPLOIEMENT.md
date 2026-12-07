# Mettre LK Studio en ligne (serveur en Russie)

Durée : environ 30 minutes. Coût : un petit VPS (quelques centaines de roubles par mois) + un nom de domaine `.ru` (par an).

## 1. Louer le serveur
Chez un hébergeur russe (Timeweb Cloud, Beget, …) :
- **Ubuntu 24.04**, 1 à 2 Go de RAM, **centre de données en Russie** (Moscou ou Saint-Pétersbourg).
- Notez l'**adresse IP** et le **mot de passe root** reçus par email.

## 2. Acheter le domaine et le relier au serveur
- Achetez par ex. `lkstudio.ru` (chez l'hébergeur ou un registraire).
- Dans la gestion DNS du domaine, créez deux enregistrements **A** :
  - `@` → adresse IP du serveur
  - `www` → adresse IP du serveur
- Attendez 15 min à quelques heures (propagation).

## 3. Installer le site (une seule commande)
Sous Windows, ouvrez l'invite de commandes :
```bat
ssh root@ADRESSE_IP
```
(répondez `yes`, puis collez le mot de passe root — il ne s'affiche pas, c'est normal)

Puis sur le serveur :
```bash
curl -fsSL https://raw.githubusercontent.com/Marco-ops-code/lk-studio-barber/main/deploy/install.sh -o install.sh
bash install.sh lkstudio.ru
```
Le script demande : le **mot de passe admin**, le **jeton Telegram** et le **TELEGRAM_CHAT_ID** (les mêmes que dans votre `.env` sur le PC).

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
