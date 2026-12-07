# HitVersus — le tournoi de vos playlists

Chaque joueur colle sa playlist Spotify ou Deezer. Tous les sons sont mélangés, ils défilent par 8 (5 s chacun), on en garde 4, puis ça finit en duels jusqu'au son vainqueur.

## En ligne

Hébergé sur Render (offre gratuite, voir `render.yaml`). Chaque modification poussée sur `main` est mise en ligne automatiquement.
Sur l'offre gratuite, le site s'endort après 15 minutes sans visite et met environ 1 minute à se réveiller.

## Mode démo (développement)

`DEMO=1` active des faux liens `demo:A`, `demo:B`… pour tester sans Spotify ni Deezer.

## Règles

- 2 à 4 joueurs (ou solo). Durée : courte 64 sons, moyenne 128, longue 256.
- Chaque joueur fournit une part égale ; personne ne sait de qui vient un son.
- **Poules** : 8 sons, on en garde 4, tant qu'il reste plus de 16 sons.
- **Tableau final** : huitièmes, quarts, demies, finale en duels.
- **Égalité** : on revote seulement entre les sons à égalité, puis tirage au sort.
- **Joker** (1 par partie, en poules) : sauver un de ses sons éliminés. Il prend la place du qualifié le moins voté. Personne ne sait qui l'a utilisé.
- **Score caché du meilleur DJ** : +1 par son qualifié en poule, +2 par duel gagné, +5 pour le vainqueur. Doublon : les points vont aux deux joueurs.

## Structure

- `server/importers.js` : import Spotify (lecteur public) et Deezer (API publique)
- `server/game.js` : salons et logique du tournoi
- `server/index.js` : serveur web + temps réel
- `public/` : le site (HTML/CSS/JS)


## Plus tard (noté)
- Panneau admin (quand il y aura les comptes et le nom de domaine).
- Statistiques de votes : enregistrer ce que les joueurs votent (base de données gratuite à brancher, Render gratuit efface ses fichiers à chaque redémarrage), puis afficher en fin de partie le classement moyen de tous les joueurs sous le classement du joueur.
- Modes « C'est le son de qui ? », classement à l'aveugle, compléter les paroles.
