# Hitclash — le tournoi de vos playlists

Chaque joueur colle sa playlist Spotify ou Deezer. Tous les sons sont mélangés, ils défilent par 8 (5 s chacun), on en garde 4, puis ça finit en duels jusqu'au son vainqueur.

## En ligne

Le site tourne sur le VPS, à côté de TCGFoot mais complètement séparé (utilisateur, dossier, service et port à part, mémoire et processeur plafonnés).
**Chaque modification poussée sur `main` est mise en ligne toute seule en 2 minutes maximum** : le serveur vérifie GitHub et installe la nouvelle version. Si elle ne démarre pas, il revient automatiquement à la précédente.

Installation initiale : `deploy/installer.sh` (lancé une seule fois depuis GitHub Actions).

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

