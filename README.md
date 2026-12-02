# Mon Quotidien

Tableau de bord perso, installable sur Android comme une application (PWA) :

| Bloc | Ce qu'il fait | Réglage nécessaire |
|---|---|---|
| **Météo** | Temps actuel, 12 prochaines heures, conseils (parapluie, gel…) | Aucun |
| **Trajet** | Temps de trajet maison ↔ travail avec les bouchons en direct | Adresses + clé TomTom gratuite |
| **Agenda** *(masqué pour l'instant)* | Tes événements Google Agenda des prochains jours | ID client Google |
| **Tâches du jour** | Tes tâches Todoist du jour et en retard. Tu peux les cocher et en ajouter | Jeton Todoist |
| **Échéances** | Contrôle technique, assurance, anniversaires… avec compte à rebours et répétition | Aucun |
| **Habitudes** | Une case par jour, la semaine et la série en cours 🔥 | Aucun |
| **Carburant** | Stations SP98 les moins chères autour de toi (prix officiels) | Aucun |
| **Mes pleins** | Consommation L/100 km, coût aux 100 km, coût par mois | Aucun |
| **Budget** | Dépenses du mois, reste à dépenser par jour, catégories | Budget mensuel (facultatif) |

Chaque plein saisi est ajouté automatiquement au budget, dans la catégorie *Carburant*.
Tu peux masquer les blocs inutiles dans ⚙️ *Réglages → Blocs affichés*.

Tout est stocké **sur ton téléphone uniquement** : jetons, connexion Google, échéances, habitudes, dépenses, pleins. Il n'y a pas de serveur à toi : l'app parle directement aux services.

> ⚠️ Si tu effaces les données de Chrome ou si tu désinstalles l'app, tes saisies disparaissent. Pense à faire *Réglages → Sauvegarde → Exporter* de temps en temps. Le fichier contient aussi tes jetons : ne le partage pas.

---

## 1. Tester sur l'ordinateur

```powershell
node dev-server.mjs
```

Puis ouvre http://localhost:5173. Le bloc carburant marche tout de suite. Les deux autres demandent les réglages ci-dessous.

## 2. Mettre l'app en ligne (GitHub Pages, gratuit)

Le téléphone a besoin d'une adresse **https** pour installer l'app, utiliser le GPS et se connecter à Google.

1. Crée un compte sur https://github.com puis un dépôt, par exemple `mon-quotidien`.
2. Envoie-y tous les fichiers de ce dossier (bouton *Add file → Upload files* si tu ne connais pas git).
3. Dans le dépôt : *Settings → Pages → Branch : main / (root) → Save*.
4. Après une minute, l'app est en ligne sur `https://TON-PSEUDO.github.io/mon-quotidien/`.

> Le dépôt peut être public : il ne contient aucun mot de passe ni jeton. Ceux-ci restent dans ton téléphone.

## 3. Brancher Todoist

1. Sur https://app.todoist.com : *Paramètres → Intégrations → Développeur → Copier le jeton API*.
2. Dans l'app : ⚙️ *Réglages → Todoist → Jeton API* → colle-le → *Enregistrer*.

## 4. Brancher Google Agenda (facultatif, environ 10 minutes)

Le bloc Agenda est **masqué par défaut**. Pour l'activer : ⚙️ *Réglages → Blocs affichés → cocher Agenda*. La partie *Google Agenda* des réglages apparaît alors.

Google demande que chaque app déclare un « ID client ». Tu crées le tien :

1. Va sur https://console.cloud.google.com et crée un projet (ex. « Mon Quotidien »).
2. *API et services → Bibliothèque* → cherche **Google Calendar API** → *Activer*.
3. *API et services → Écran de consentement OAuth* (ou *Google Auth Platform*) :
   - Type d'utilisateur : **Externe**, nom de l'app : Mon Quotidien, ton e-mail.
   - Dans **Audience / Utilisateurs test**, ajoute **ton adresse Gmail**.
4. *Identifiants → Créer des identifiants → ID client OAuth* :
   - Type : **Application Web**.
   - **Origines JavaScript autorisées** : ajoute
     - `https://TON-PSEUDO.github.io`
     - `http://localhost:5173` (pour les tests sur l'ordinateur)
   - Pas besoin d'URI de redirection.
5. Copie l'ID client (il finit par `.apps.googleusercontent.com`).
6. Dans l'app : ⚙️ *Réglages → Google Agenda → ID client OAuth* → colle → *Enregistrer*, puis *Se connecter à Google*.

Google affichera « Google n'a pas validé cette application » : c'est normal, c'est **ta** app. Clique *Continuer*.

**Limite à connaître** : sans serveur, Google donne un accès valable **1 heure**. Ensuite l'app affiche ton dernier agenda connu et un bouton *Se connecter à Google* : un seul appui suffit pour rafraîchir.

## 5. Brancher le trafic (TomTom, gratuit)

1. Crée un compte sur https://developer.tomtom.com (gratuit, sans carte bancaire).
2. Dans ton tableau de bord développeur, copie la clé API (*Keys*) créée pour toi.
3. Dans l'app : ⚙️ *Réglages → Trajet* → tes deux adresses + la clé → *Enregistrer*.

L'offre gratuite autorise 2 500 calculs par jour : largement assez.
La destination se choisit toute seule : près de la maison → vers le travail, sinon → vers la maison. Les boutons 🏢 / 🏠 permettent de changer.

## 6. Installer sur ton Android

1. Ouvre l'adresse GitHub Pages dans **Chrome**.
2. Menu ⋮ → **Installer l'application** (ou *Ajouter à l'écran d'accueil*).
3. Autorise la **localisation** au premier lancement pour le carburant.

---

## Organisation du code

| Fichier | Rôle |
|---|---|
| `index.html`, `styles.css` | La page et son style (thème clair/sombre automatique) |
| `js/app.js` | Assemble les blocs, les réglages, l'actualisation |
| `js/gcal.js` | Connexion Google et lecture de l'agenda |
| `js/todoist.js` | Tâches Todoist (lecture, cocher, ajouter) |
| `js/fuel.js` | Prix des carburants autour de toi |
| `js/weather.js` | Météo (Open-Meteo) |
| `js/commute.js` | Trajet et trafic (TomTom) + recherche d'adresses (IGN) |
| `js/deadlines.js`, `js/habits.js` | Échéances et habitudes |
| `js/budget.js`, `js/fillups.js` | Budget et suivi des pleins |
| `js/form.js` | Fenêtre de saisie commune |
| `js/store.js`, `js/util.js` | Stockage local, sauvegarde et petites fonctions communes |
| `sw.js`, `manifest.webmanifest`, `icons/` | Ce qui rend l'app installable et utilisable hors ligne |

Après chaque modification des fichiers, change `VERSION` dans `sw.js` (`v1` → `v2`…) pour que le téléphone récupère la nouvelle version.

## Idées pour la suite

Chaque bloc est une `<section class="card">` dans `index.html` plus un module dans `js/`, donc facile à ajouter :

- Graphique du prix du carburant sur 30 jours
- Notifications (rappel d'échéance, habitude pas cochée le soir)
- Synchronisation entre plusieurs appareils (demande un petit serveur ou un stockage en ligne)
