# Prototype diffusion 4 écrans Samsung

Page d’affichage synchronisée + backoffice, hébergeable gratuitement sur GitHub Pages.
Contenu : actualité IT, IA, automobile, heure, météo Open-Meteo, annonces et messages.

## Tester en local, sans compte

Dans ce dossier :

```bash
python3 -m http.server 8000
```

Puis ouvrir :

- Backoffice : http://localhost:8000/admin.html
- Écran 1 : http://localhost:8000/display.html?screen=1
- Écrans 2 à 4 : changer `screen=2`, `screen=3`, `screen=4`

En mode démo local, backoffice et écrans doivent être ouverts dans le même navigateur :
les changements passent par le stockage local du navigateur. C’est fait pour valider
le design et les fonctions avant le branchement réel.

## Publier sur GitHub Pages

1. Créer un dépôt GitHub, par exemple `ecrans-samsung`.
2. Pousser tout le contenu de ce dossier à la racine du dépôt, branche `main`.
3. Dans le dépôt : **Settings > Pages > Build and deployment > Source : GitHub Actions**.
4. Lancer le workflow **Actions > Mettre à jour les actualités et publier > Run workflow**.
5. URLs obtenues, par exemple :
   - `https://TONCOMPTE.github.io/ecrans-samsung/admin.html`
   - `https://TONCOMPTE.github.io/ecrans-samsung/display.html?screen=1`

Le workflow récupère les flux RSS toutes les 20 minutes et republie le site avec
un `data/news.json` frais. GitHub peut retarder les tâches planifiées : les
actualités ne sont pas garanties à la minute.

## Brancher Supabase pour les vrais écrans

Sans Supabase, un message envoyé depuis ton téléphone n’atteindra pas les Samsung.
Avec Supabase gratuit :

1. Créer un projet sur supabase.com.
2. **SQL Editor** : coller et exécuter `supabase/schema.sql`.
3. **Authentication > Users** : créer ton compte admin e-mail + mot de passe.
4. **Project Settings > API** : copier l’URL du projet et la clé `anon` / publishable.
5. Les coller dans `js/config.js`, puis pousser sur GitHub.
6. Ouvrir le backoffice publié, te connecter dans la section Supabase, envoyer un message.

Les écrans lisent l’état toutes les 5 secondes : un message apparaît donc en
5 secondes maximum. Ils signalent leur présence toutes les 10 secondes.

Ne jamais mettre la clé `service_role` dans `js/config.js`. Seule la clé
anon/publishable y a sa place ; les règles RLS du schéma protègent l’écriture.

## Régler les Samsung

Sur chaque écran : connecter le Wi-Fi, ouvrir le navigateur, aller sur l’URL
`display.html?screen=N` avec un numéro différent par écran, passer en plein écran,
désactiver la veille automatique et l’éco d’énergie. Tester d’abord un seul écran
pendant quelques heures : navigateur, veille, redémarrage après coupure.

## Limites du prototype

- Pas d’allumage/extinction des TV ni de contrôle HDMI/volume depuis le backoffice.
- Actualités rafraîchies toutes les 20 minutes par GitHub Actions.
- Internet obligatoire sur les écrans.
- Si le navigateur Samsung est instable, ajouter un lecteur Android par écran :
  mêmes URL, même backoffice, aucun changement côté serveur.

## Notes exploitation (v20)
- Production : GitHub Pages + Supabase (clé anon legacy publique dans js/config.js, jamais la clé secret).
- Seul le compte admin ccb2beordering@gmail.com peut écrire l'état (policy RLS par e-mail).
- Heartbeat écrans : trigger serveur last_seen, statut hors ligne après 35 s sans signal.
- Synchro écrans : polling 2 s, rechargement complet après chaque modification du backoffice (sauf actualisation ciblée d'un écran).
- Actualités régénérées par GitHub Actions toutes les 20 min ; Mobilité uniquement depuis avl.com/en/blog.
- Sauvegarde design v17 : workspace/ecrans-backup-v17 (retour arrière possible).
