# Zgueg Armageddon Roping

Prototype de jeu web 2D inspiré du mode **Roper** de *Worms Armageddon*.

Le projet cherche à retrouver la précision, l'inertie et le rythme du roping tout
en développant une identité parodique originale. Les vers sont remplacés par des
« zguegs », des personnages cartoon qui se déplacent à l'aide de leurs testicules
et utilisent une corde ninja.

> [!WARNING]
> Ce projet contient de l'humour visuel à caractère sexuel et s'adresse à un
> public averti.

> [!NOTE]
> Projet indépendant, non affilié à Team17 et non approuvé par Team17. Aucun
> sprite, son, niveau, code ou autre asset provenant de *Worms Armageddon* ne
> doit être utilisé. Tous les contenus visuels et sonores seront originaux.

## État du projet

Une tranche verticale du prototype Roper solo et deux joueurs est jouable dans un
navigateur desktop. Elle comprend :

- une arène originale utilisant un masque de collision bitmap ;
- un personnage soumis à une simulation personnalisée à pas fixe ;
- la corde, ses pivots, la conservation de l'élan et le rebond sur le terrain ;
- une caisse, un bazooka, des grenades réglables, le parachute et le vent ;
- un inventaire par équipe de 10 bazookas et 10 grenades, avec corde et parachute
  illimités ;
- un entraînement à cible et un duel local alterné à élimination ;
- un tour de 20 secondes, suivi de 5 secondes de repli ;
- l'import local de cartes PNG Roper et Shopper de la communauté ;
- l'eau, trois modes de cadre et un terrain destructible optionnel ;
- les sauts avant, arrière et le backflip par double appui ;
- un HUD néon à deux joueurs, un diagnostic et des sons procéduraux originaux ;
- un zgueg procédural expressif et animé selon son état ;
- un accueil, une pause et une bibliothèque persistante avec miniatures ;
- un lien direct vers les cartes Roper WMDB et un mode plein écran ;
- la version du build affichée sur l'accueil (`v0.7.1`).

La physique est fonctionnelle mais doit encore être étalonnée et améliorée par
des sessions de jeu comparatives.

## Lancement local

### Prérequis

- Node.js 20 ou plus récent ;
- npm, inclus avec Node.js.

### Installation

```bash
npm install
npm run dev
```

Vite affiche ensuite l'adresse locale à ouvrir dans le navigateur, généralement
`http://localhost:5173`.

Sous Windows, `LANCER_SERVEUR.bat` démarre directement Vite sur
`http://127.0.0.1:4173/` et ouvre le navigateur. Si ce port est déjà servi, le
lanceur ouvre simplement la partie existante.

### Vérifications

```bash
npm test
npm run test:browser
npm run typecheck
npm run build
```

Le build de production est généré dans `dist/`. Il peut être testé localement
avec `npm run preview`.

Les scénarios Playwright utilisent Chrome installé localement et vérifient aussi
le duel, le compte à rebours, les outils, le HUD et la galerie graphique.

## Importer une carte WMDB

1. Télécharger le PNG d'une carte Roper ou Shopper depuis
   [Worms Map Database, filtre Roper](https://www.wmdb.org/maps/?map[type]=roper).
2. Depuis l'accueil, cliquer sur `IMPORTER PNG` ou déposer un ou plusieurs
   fichiers directement sur le canvas.
3. Attendre la création du masque de collision et le placement automatique du
   zgueg, de la caisse et de la cible.

Le noir pur et les pixels transparents sont considérés comme du vide. Tout autre
pixel visible est du terrain solide. La carte est utilisée à sa résolution
native et la caméra suit le personnage. Un indicateur montre l'obus lorsqu'il
quitte l'écran pendant le repli.

La première version cible les cartes Roper et Shopper de taille classique. Les
RopeRace géantes nécessiteront plus tard un rendu découpé en tuiles. Le chargement
direct par URL WMDB est également différé : le site ne permet pas la lecture des
pixels depuis un autre domaine, et cette fonction demandera un proxy contrôlé.

Les cartes importées sont conservées dans IndexedDB. L'accueil permet de les
sélectionner, les renommer et les supprimer. Les données restent propres à
l'origine du site : changer de port, utiliser la navigation privée ou effacer les
données du navigateur peut présenter une bibliothèque vide.

Une miniature WebP ou PNG est stockée avec chaque carte. Seules les miniatures de
la page visible sont décodées, et leurs URLs temporaires sont révoquées dès que
Phaser a créé les textures.

## Options de partie

Le bouton `OPTIONS` de l'accueil configure les prochaines parties. En jeu,
`Échap`, `P` ou `O` ouvre la pause. Les options de pause s'appliquent directement
à la manche sans effacer les positions ou les cratères.

- Cadre complet, aucun cadre, ou cadre uniquement en haut et sur les côtés.
- Temps du tour réglable de 5 à 120 secondes.
- Temps de repli réglable de 0 à 30 secondes.
- Niveau d'eau réglable de 0 à 200 pixels depuis le bas du PNG.
- Terrain destructible activable ou désactivable.
- Vitesse globale de la physique réglable de 60 à 110 %, à 100 % par défaut.

Les réglages sont conservés dans le stockage local du navigateur. L'eau détruit
le zgueg au contact et absorbe les projectiles sans explosion. En mode
destructible, une explosion efface réellement les pixels du masque de collision,
ce qui modifie aussi les contacts de la corde.

## Vision

- Retrouver une sensation de corde proche de *Worms Armageddon*.
- Proposer des commandes réactives qui récompensent la maîtrise et la vitesse.
- Construire une direction artistique en pixel art parodique et originale.
- Séparer le moteur, les règles et les objectifs afin d'accueillir plusieurs
  modes de jeu.
- Commencer par des parties locales avant d'envisager le multijoueur en ligne.

La fidélité physique sera évaluée à partir de captures et de vidéos de référence.
Les mesures porteront notamment sur l'accélération, la vitesse maximale, la
longueur de corde, le balancement, l'enroulement, le déroulement et la
conservation de l'élan au décrochage.

Les valeurs W:A documentées sont centralisées dans `src/physics/WaReference.ts`.
Le rebond sous corde inverse la vitesse complète avant impact avec une restitution
de `1.25`, puis la reprojette sur l'arc tendu de la corde. Cette calibration est
séparée de l'option globale RubberWorm `WormBounce` et s'appuie sur deux références
vidéo publiques : le tutoriel de Mablak et un tour Roper de TdCxSenator.

Le bazooka utilise une charge progressive de `60` à `720 px/s` : un appui bref
tombe près du zgueg sans réduire la portée maximale. Bazooka et grenade partagent
une résolution exacte de la limite basse : explosion sur cadre fermé, splash sur
eau ou sortie ouverte.

## Premier prototype

Le MVP est un entraînement Roper solo avec une cible fixe.

### Boucle de jeu

1. Le joueur dispose de 20 secondes par défaut.
2. Il se déplace principalement avec la corde ninja.
3. Il doit récupérer la caisse présente dans l'arène.
4. Il doit tirer au bazooka depuis la corde et toucher la cible.
5. Le chrono de repli démarre dès le drop de l'obus.
6. Il doit rester vivant jusqu'à la validation du tour.

Un tour est réussi uniquement si la caisse a été récupérée, si la cible a été
touchée légalement et si le personnage a survécu.

### Règles

- **CBA, Crate Before Attack** : la caisse doit être récupérée avant toute
  attaque valide.
- **AFR, Attack From Rope** : l'attaque doit être effectuée depuis la corde.
- Les décrochages et les nouveaux tirs de corde sont illimités pendant le tour.
- Le vent influence la trajectoire du bazooka.
- Les explosions infligent des dégâts et projettent les personnages.
- Le terrain peut être statique ou creusé par les explosions selon les options.
- Le repli reste contrôlable au-delà de son chrono si l'obus est encore en vol.

Le moteur permettra de tirer depuis le sol afin de tester les armes et de servir
d'autres modes. Dans le profil Roper, un tel tir sera signalé comme une violation
de la règle AFR et ne pourra pas valider le tour.

### Commandes prévues

| Action | Commande |
| --- | --- |
| Se déplacer, viser ou se balancer | Flèches directionnelles |
| Raccourcir ou allonger la corde | Haut / Bas |
| Sélectionner la corde | `F8` ou clic HUD |
| Sélectionner le bazooka | `F1` ou clic HUD |
| Sélectionner la grenade | `F2` ou clic HUD |
| Sélectionner le parachute | `F7` ou clic HUD |
| Régler la mèche de grenade | `1` à `5` |
| Utiliser l'outil sélectionné | Espace |
| Lâcher la corde | Espace lorsque la corde est active |
| Rerope dans le sens du déplacement | Espace en l'air après un décrochage |
| Rerope vers le précédent ancrage | Entrée en l'air après un décrochage |
| Reroper avec le parachute armé ou ouvert | Espace, ou Entrée vers l'ancien ancrage |
| Sauter vers l'avant | Entrée au sol |
| Lâcher l'obus depuis la corde | Entrée sur corde avec le bazooka |
| Lâcher une arme depuis le parachute | Entrée avec bazooka ou grenade |
| Fermer le parachute sans tirer la corde | Sélectionner une arme puis Espace |
| Sauter vers l'arrière | Retour arrière |
| Déclencher un backflip | Deux fois Retour arrière en moins de 300 ms |
| Ouvrir la pause | `Échap` ou `P` |
| Ouvrir directement les options de pause | `O` |
| Recommencer la manche depuis la carte originale | `R` |

Les entrées du jeu seront exprimées sous forme d'actions indépendantes des
touches. Cette couche permettra d'ajouter plus tard des commandes
personnalisables sans modifier la simulation.

L'angle du premier accrochage réussi est conservé pendant tous les reropes d'un
même vol. Il est libéré au prochain contact au sol.

### Présentation

Quatre propositions pixel-art sont disponibles dans
[`docs/ZGUEG_CONCEPTS.md`](docs/ZGUEG_CONCEPTS.md). Le concept D a été retenu :
gland large, hampe courte et étroite, volumes testiculaires utilisés comme pieds
et absence de mains.

- Suivi doux du zgueg sur les cartes plus grandes que l'écran.
- Nom et barre de vie au-dessus de chaque zgueg visible, adaptés au parachute.
- Personnage cartoon original dessiné procéduralement avec contours marqués,
  grands yeux, expressions et squash/stretch.
- Animations de repos, marche, corde, rebond, saut, backflip, glissade, victoire
  et défaite pilotées par l'état de simulation.
- Effets sonores originaux pour la corde, la caisse, le tir, l'impact,
  l'explosion et la validation du tour.
- Interface adaptée aux différentes tailles de fenêtre sur navigateur desktop.
- Mèche choisie dans le slot grenade et temps restant au-dessus du projectile.

Le tactile et les commandes mobiles ne font pas partie du premier prototype.

## Choix techniques

- **TypeScript** pour le code du jeu.
- **Vite** pour le développement et la production du build web.
- **Phaser** pour le rendu, les scènes, la caméra, les entrées et l'audio.
- **Physique personnalisée** pour le personnage, la corde et leurs collisions.
- **Simulation à pas fixe** pour obtenir un comportement stable et mesurable.
- **Graine aléatoire contrôlée** pour reproduire le vent, les caisses et les
  scénarios de test.
- **Échelle de mouvement** qui ralentit les vitesses et impulsions linéairement,
  et les accélérations au carré, sans modifier les chronos.

La corde ne reposera pas directement sur une chaîne de contraintes Matter.js.
Ses paramètres doivent rester explicites, mesurables et rapidement ajustables.

## Architecture prévue

L'architecture séparera les capacités du moteur des règles propres à chaque
mode. Elle restera volontairement simple : il ne s'agit pas de construire un
système de plugins avant d'en avoir besoin.

L'architecture courante et l'état précis de l'implémentation sont documentés
dans [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) et
[`docs/IMPLEMENTATION_STATE.md`](docs/IMPLEMENTATION_STATE.md).

### Simulation commune

- Boucle à pas fixe et temps de jeu.
- Terrain, collisions et limites de carte.
- Mouvement des personnages.
- Accroche, balancement, longueur et décrochage de la corde.
- Vent, projectiles, explosions, dégâts et projection.
- Générateur aléatoire déterministe et journal d'événements.

### Systèmes de jeu

- Moteur de tours et gestion du joueur actif.
- Équipes, inventaires, points de vie, morts et victoire.
- Registre d'armes extensible, avec le bazooka comme première arme.
- Caisses configurables : apparition, contenu et ramassage.
- Actions de contrôle indépendantes du clavier.
- Stratégies de caméra adaptées à la carte et au mode.

### Règles composables

Les règles seront évaluées à partir des événements produits par la simulation,
par exemple le ramassage d'une caisse ou le déclenchement d'une arme.

- `CBA` : caisse avant attaque.
- `AFR` : attaque depuis la corde.
- `KTL` : attaque de l'équipe en tête, prévue pour le Shopper.
- Restrictions de cible et pénalités configurables.

### Objectifs de mode

- Toucher une cible.
- Survivre jusqu'à la fin du tour.
- Éliminer les adversaires.
- Franchir des checkpoints dans l'ordre.
- Atteindre une zone d'arrivée.
- Enregistrer un temps de parcours.

### Métadonnées des cartes

Une carte pourra déclarer les informations nécessaires à ses modes :

- points d'apparition des personnages ;
- zones d'apparition des caisses ;
- cibles d'entraînement ;
- départ, arrivée et checkpoints de course ;
- limites et comportement de la caméra ;
- modes de jeu compatibles.

## Modes de jeu prévus

### Entraînement Roper

Premier prototype solo : récupérer une caisse, attaquer une cible depuis la
corde et survivre dans le temps imparti.

### Roper

Match local alterné utilisant la corde, les caisses et les règles CBA et AFR.
Chaque joueur conserve ses PV et sa position ; terrain et cratères sont partagés.
Une attaque ou un timeout passe la main après un compte à rebours de trois
secondes. Le dernier zgueg vivant gagne.

### Shopper classique

Match local alterné centré sur la collecte de caisses d'armes. Il réutilisera
les inventaires, les armes et les règles composables, notamment CBA, AFR et KTL.

### RopeRace

Course locale alternée sur des cartes longues. Chaque joueur effectuera son
parcours avec la corde en passant par les checkpoints dans l'ordre. Le meilleur
temps remportera la partie. Ce mode nécessitera une caméra mobile et des cartes
spécifiques, mais pas les systèmes de combat.

### Multijoueur en ligne

Le réseau ne sera étudié qu'après validation des matchs locaux. La séparation
entre commandes, simulation et affichage ainsi que le déterminisme du moteur
prépareront cette évolution sans imposer immédiatement une architecture réseau
complexe.

## Jalons

### 1. Socle web

- Initialiser TypeScript, Vite et Phaser.
- Créer les scènes principales et la boucle de simulation à pas fixe.
- Ajouter un affichage de diagnostic pour les valeurs physiques.

### 2. Personnage et terrain

- Afficher une première arène statique.
- Implémenter le déplacement au sol, les chutes et les collisions.
- Intégrer les premiers sprites du zgueg.

### 3. Corde ninja

- Détecter un point d'accroche sur le terrain.
- Gérer la longueur, l'enroulement et le déroulement.
- Appliquer les forces de balancement et les contrôles directionnels.
- Conserver l'élan au décrochage.
- Autoriser les nouveaux tirs de corde en plein vol.

### 4. Boucle Roper solo

- Ajouter les chronos configurables de tour et de repli.
- Faire apparaître et ramasser une caisse.
- Évaluer les règles CBA et AFR.
- Ajouter la cible et les états de réussite ou d'échec.

### 5. Bazooka et vent

- Implémenter la visée et le tir depuis le sol ou la corde.
- Appliquer le vent à la trajectoire du projectile.
- Gérer les impacts, les dégâts et la projection.
- Faire suivre le projectile par l'affichage si la carte l'exige plus tard.

### 6. Identité et validation

- Finaliser une première passe de pixel art et d'animations.
- Ajouter les effets sonores originaux.
- Mesurer et ajuster la physique à partir des références.
- Tester la boucle complète sur les navigateurs desktop ciblés.

### 7. Évolutions après le MVP

- Étendre les équipes et ajouter les inventaires.
- Calibrer le Roper local complet sur plusieurs cartes.
- Ajouter les armes et le Shopper classique.
- Ajouter les cartes longues, checkpoints et parties RopeRace.
- Étudier ensuite le multijoueur en ligne.

## Critères de validation du MVP

- La simulation est stable et reproductible avec une même graine.
- Les paramètres physiques sont regroupés dans une configuration centrale.
- La corde peut s'accrocher et pivoter sur les surfaces valides.
- Le balancement, le changement de longueur et le décrochage sont réactifs.
- L'élan est conservé de manière cohérente après le lâcher de corde.
- Le vent est visible dans l'interface et modifie la trajectoire du bazooka.
- Les violations CBA et AFR sont correctement détectées.
- La boucle caisse, attaque et survie est réalisable avec les durées par défaut.
- Le jeu reste lisible sur différentes tailles de fenêtre desktop.
- Tous les assets intégrés au projet sont originaux ou accompagnés d'une licence
  compatible clairement documentée.

## Hors périmètre du MVP

- Adversaire contrôlé par l'ordinateur.
- Équipes de plusieurs zguegs et inventaires limités.
- Armes supplémentaires au-delà du bazooka et de la grenade.
- Shopper et RopeRace jouables.
- Génération procédurale de cartes.
- Contrôles tactiles.
- Multijoueur en ligne.
