# Architecture

Ce document décrit l'architecture réellement implémentée. Il doit être mis à
jour avec chaque évolution structurelle afin qu'une nouvelle session de travail
puisse reprendre sans réanalyser l'ensemble du dépôt.

## Vue d'ensemble

```mermaid
flowchart LR
  Home[HomeScene] -->|Jouer avec un RoundBlueprint| Game[GameScene]
  Game -->|Échap ou P| Pause[PauseScene]
  Pause -->|Reprendre| Game
  Pause -->|Accueil| Home
  Home --> Session[GameSession]
  Pause --> Session
  Session --> Settings[GameSettingsStore / localStorage]
  Session --> Maps[MapRepository / IndexedDB]
  Game --> Simulation[GameSimulation]
  Simulation --> Terrain[TerrainMask]
```

`Phaser` gère les scènes, le rendu, la caméra et les entrées. La simulation ne
dépend pas de Phaser et reste testable avec Vitest.

## Scènes

### `HomeScene`

Responsabilités :

- afficher les modes disponibles et futurs ;
- sélectionner l'entraînement ou le duel Roper local ;
- présenter la bibliothèque locale de cartes ;
- décoder uniquement les miniatures de la page visible ;
- importer, sélectionner, renommer et supprimer des PNG ;
- ouvrir la liste WMDB déjà filtrée sur les cartes Roper ;
- basculer la racine du document en plein écran via l'API navigateur ;
- ouvrir les options globales ;
- créer un `RoundBlueprint` et démarrer `GameScene`.

L'import PNG n'existe plus dans la scène de jeu. Les opérations asynchrones sont
protégées par un numéro de génération lors de l'arrêt de la scène.

Les miniatures suivent le flux `Blob IndexedDB → object URL → HTMLImageElement →
texture Phaser`. L'object URL est révoquée après chargement et la texture est
supprimée à la pagination ou à l'arrêt de la scène. Les miniatures absentes
conservent un placeholder procédural.

### `GameScene`

Responsabilités :

- instancier une manche depuis un blueprint immuable ;
- exécuter `GameSimulation` à 50 Hz et interpoler le rendu ;
- traduire le clavier en `InputFrame` ;
- rendre terrain, eau, HUD et entités ;
- maintenir la texture visuelle synchronisée avec les cratères ;
- reconstruire entièrement la manche lors d'un redémarrage.

`GameScene` ne possède plus la sélection de carte, la persistance des réglages
ou l'importeur.

Le dessin du personnage est délégué à `ZguegRenderer`. Le renderer transforme
les états de simulation en poses et animations, sans modifier la collision. Sa
silhouette active suit le concept D : gland large, hampe courte, base
testiculaire et aucune main.

### `PauseScene`

Overlay Phaser lancé au-dessus de `GameScene`, qui est réellement mise en pause.
Il permet de reprendre, recommencer depuis le terrain original, appliquer les
options en direct ou retourner à l'accueil.

## Session

`src/session/GameSession.ts` est l'état applicatif partagé :

- mode sélectionné ;
- réglages courants ;
- métadonnées de la bibliothèque ;
- template de carte sélectionné ;
- accès au stockage des réglages et des cartes.

La session conserve uniquement le template décodé de la carte active. Les autres
PNG restent dans IndexedDB afin de borner l'utilisation mémoire.

## Cycle D'une Carte

```mermaid
flowchart TD
  PNG[Blob PNG] --> Decode[MapLoader]
  Decode --> Template[GameMapTemplate immuable]
  Template --> Blueprint[RoundBlueprint + layout initial]
  Blueprint --> Round[GameMap / TerrainMask mutable]
  Round -->|Explosion| Craters[Cratères de la manche]
  Blueprint -->|Recommencer| Fresh[Nouveau TerrainMask sans cratères]
```

`GameMapTemplate` conserve les cellules et pixels originaux. `RoundBlueprint`
fige le mode et le layout au lancement. Le layout contient un ou deux points
d'apparition selon le mode. `instantiateRound` clone le terrain et le layout :
le redémarrage restaure donc le PNG, les placements et tous les états de jeu.

## Persistance Des Cartes

`MapRepository` utilise la base IndexedDB `zgueg-armageddon`, version 1 :

| Object store | Clé | Contenu |
| --- | --- | --- |
| `maps` | `id` | nom, dimensions, seed, miniature, dates |
| `map-files` | `id` | Blob PNG original |
| `app-state` | `key` | identifiant de la carte sélectionnée |

Les métadonnées sont séparées des PNG pour afficher la bibliothèque sans charger
tous les fichiers lourds. Une transaction atomique enregistre métadonnées,
fichier et sélection. Le PNG reste limité à 16 Mo et 16 millions de pixels.

La version affichée par l'accueil vient de `package.json` via `src/buildInfo.ts`.
Elle n'est donc pas dupliquée dans la scène.

## Réglages

`GameSettingsStore` persiste les réglages normalisés dans `localStorage`.
`OptionsDialog` est un composant DOM réutilisé par l'accueil et la pause.

Depuis la pause, `GameSimulation.applySettings` préserve la manche :

| Réglage | Effet direct |
| --- | --- |
| Tour et repli | conserve le temps déjà écoulé |
| Eau | déplace immédiatement la surface |
| Cadre | change rendu et collision |
| Destruction | affecte uniquement les prochaines explosions |
| Vitesse | recale vitesses, vent et âge relatif des projectiles |

## Contacts Et Mobilité

`TerrainMask.resolveCircle` retourne désormais la normale de support, la vitesse
d'impact, sa normale avant projection et le nombre de contacts. Une normale dont la composante
verticale vers le haut est inférieure à `0.25` n'est pas un support : les murs
verticaux ne donnent donc pas l'état au sol.

La mobilité du joueur est explicite :

- `airborne` ;
- `grounded` ;
- `sliding` ;
- `roping`.

## Match Local

En mode `roper-2p`, `GameSimulation.players` conserve les deux zguegs et
`activePlayerIndex` expose celui piloté par le flux `InputFrame`. La corde, la
caisse collectée, l'outil, la charge et les règles sont des états de tour ; les
PV, positions, cratères et inventaires d'équipe sont des états de match
persistants. Chaque équipe démarre avec 10 bazookas et 10 grenades ; le stock est
conservé lors de l'alternance et restauré au redémarrage de la manche.

Un tour suit `countdown → active → retreat`. Un choc dommageable insère
`settling` depuis `active` ou `retreat` : les commandes et le chrono sont bloqués,
mais joueurs et projectiles continuent leur simulation jusqu'à stabilisation. Le
compte à rebours dure trois secondes et ne consomme pas le chrono. Une attaque,
un timeout ou la résolution du repli déclenche l'alternance. Les deux joueurs
continuent de subir gravité, terrain, explosions et eau. Une élimination termine
le match ; une double élimination produit un nul. Le redémarrage réinstancie le
blueprint et restaure le terrain original.

## Arsenal Et Parachute

`ProjectileState` est une union discriminée `bazooka | grenade`. Le bazooka
reçoit le vent et explose à l'impact. La grenade ignore le vent, utilise une
collision circulaire, rebondit avec restitution/friction dédiées et décrémente
une mèche réelle de une à cinq secondes. Les explosions portent leur rayon et
leur source, affectent tous les joueurs et peuvent creuser le terrain.

Les deux projectiles utilisent une intersection analytique tenant compte de leur
rayon pour la limite basse. Avec un cadre complet et une eau à zéro, le contact
est un impact de cadre ; dans les autres configurations, il devient un splash.
La vitesse du bazooka suit une courbe `smoothstep` testée entre `60` et
`720 px/s`, sans modifier sa vitesse maximale.

Le parachute appartient au joueur actif. `F7` l'arme ; il s'ouvre automatiquement
au seuil de chute configuré. Il reste déployé lors d'un changement d'arme,
autorise un drop avec `Entrée`, et se ferme au sol. Quand il est sélectionné ou
armé, `Espace` et `Entrée` continuent de piloter le reroping. Une corde qui trouve
un ancrage replie la voile ; un tir manqué la laisse ouverte.

Une attaque Roper illégale conserve ses dégâts physiques. En duel, le tireur
reçoit en plus le même dégât calculé que celui infligé à l'adversaire.

## HUD

Le HUD reste rendu par Phaser : cartes de vie opposées, joueur actif, timer
central, vent, barre d'outils cliquable, mèche et aide contextuelle. Les touches
F sélectionnent les outils ; les chiffres `1–5` sont réservés à la grenade. Les
slots affichent les stocks finis du bazooka et de la grenade, et `∞` pour la corde
et le parachute. Les attributs `data-*` du canvas exposent mode, joueur, phase,
outil et inventaire actif à Playwright.

Les indicateurs proches des zguegs sont des containers écran pilotés par le
helper pur `resolveZguegIndicatorLayout`. Celui-ci transforme coordonnées monde,
scroll et zoom, réserve la hauteur du parachute, évite les bandes du HUD et masque
les joueurs hors caméra. La mèche en vol reste un texte monde attaché à la
grenade ; la valeur sélectionnée reste dans le slot HUD.

Les positions utilisent la grille `16.16`. Les vitesses publiques restent en
pixels par seconde, mais sont quantifiées après conversion en pixels par tick W:A.
La logique avance à 50 Hz ; Phaser interpole joueurs et projectiles entre deux
états sans modifier la simulation.

Le zgueg utilise le masque raster W:A `9×16 px`. En marche contrôlée, le solveur
cherche une position libre au même niveau, puis jusqu'à 14 pixels plus haut ou 13
pixels plus bas. Une marche trop haute reste bloquante et une paroi verticale ne
devient jamais un support. La glissade conserve la résolution par normale.

Un impact déclenche la glissade à `500 * motionScale`. Une explosion peut armer
une glissade différée jusqu'au prochain contact. À vitesse 100 %, la rétention
tangentielle est appliquée une fois par tick de 20 ms :

```ts
Math.pow(0.959991455078125, 50 * motionScale * delta)
```

## Rebond Sous Corde

Les valeurs documentées de W:A sont regroupées dans
`src/physics/WaReference.ts`, avec les valeurs estimées explicitement signalées.
Le solveur classique de corde n'étant pas publié, sa restitution terrain est une
valeur de calibration séparée de RubberWorm.

Lorsqu'un impact a lieu sous corde, la simulation conserve la vitesse complète
avant la dépenetration. Elle l'inverse et l'amplifie, puis la reprojette sur la
tangente de la corde :

```ts
velocity = incomingVelocity * -ropeTerrainRestitution;
velocity -= ropeRadial * dot(velocity, ropeRadial);
```

La restitution du premier contact vaut `1.25`. Sa vitesse sortante initialise un
budget ; chaque contact suivant est plafonné au budget précédent, puis prépare un
nouveau plafond à 75 % de sa vitesse réellement reprojetée. Un nouvel appui
horizontal ou un changement de direction réarme exactement un rebond fort. Un
maintien continu ne réarme pas la chaîne. La position est elle aussi reprojetée
sur le rayon configuré : la corde reste tendue et sa longueur ne change pas
pendant l'impact. Un verrou local au pas de simulation et un seuil minimal
empêchent les doubles impulsions et micro-rebonds. Un contact sous corde reste en
mobilité `roping` : il ne déclenche ni `landed`, ni adhérence, ni glissade
ordinaire. L'événement `rope-bounced` expose vitesses entrante et sortante, force
du rebond, et alimente son et animation d'impact.

Haut et Bas pilotent un moteur radial. Sa consigne repart à chaque pas de la
longueur géométrique réelle du chemin de corde, puis ajoute ou retire la vitesse
de réglage. La contrainte est bilatérale : hors commande de longueur, la position
reste sur un arc de rayon constant et la vitesse reste tangentielle.

## Dégâts D'Impact

`src/physics/ImpactDamage.ts` applique la formule W:A. La composante verticale est
divisée par `motionScale`, puis convertie en pixels par tick à 50 Hz. Le schéma
Roper utilise `FDBYTE=1`, donc `FDCOEF=50`; le premier dégât apparaît à
`8 px/tick` et le plafond physique standard de `32 px/tick` produit `67 PV`.
Les murs et plafonds ne déclenchent pas cette formule.

`GameSimulation` verrouille chaque épisode après le premier dégât et ne le réarme
qu'après 50 ms de mouvement calme. La corde attachée protège entièrement. Une
impulsion d'explosion pose un marqueur. Comme l'option étendue du schéma local est
désactivée, le premier atterrissage après explosion ne cause pas de dégât de
chute. Pour le joueur actif survivant, un dégât bascule en `settling`; 250 ms au
sol sous le seuil de repos sont nécessaires avant la résolution du tour.
`impact-damage` alimente le son et les diagnostics.

## Dégâts D'Explosion

`src/physics/ExplosionDamage.ts` calcule la distance entre les volumes du
projectile et du zgueg, pas seulement entre leurs centres. La puissance 2 du
schéma local donne `45 PV` au contact, puis une atténuation jusqu'à zéro au-delà
du rayon de `45 px`. Le masque destructif utilise séparément le diamètre de
cratère documenté de `85 px`. L'événement `health-damaged` pilote l'animation de
perte de PV quel que soit son origine.

## Reroping

Le premier accrochage réussi d'un vol mémorise son élévation. Après décrochage,
`Espace` tire avec cette élévation dans le sens horizontal de la vitesse, tandis
que `Entrée` tire vers le précédent ancrage. Une vitesse horizontale quasi nulle
utilise le côté opposé à l'ancrage comme repli. Le verrou d'angle et l'ancrage
mémorisé sont effacés au prochain contact au sol.

## Points D'Entrée

| Fichier | Rôle |
| --- | --- |
| `src/main.ts` | configuration Phaser et ordre des scènes |
| `src/session/GameSession.ts` | état partagé et orchestration des cartes |
| `src/maps/MapRepository.ts` | bibliothèque IndexedDB |
| `src/maps/GameMap.ts` | template, blueprint et manche mutable |
| `src/maps/MapLoader.ts` | validation et décodage PNG |
| `src/ui/OptionsDialog.ts` | formulaire d'options partagé |
| `src/scenes/HomeScene.ts` | accueil et bibliothèque |
| `src/scenes/GameScene.ts` | boucle, rendu et caméra |
| `src/scenes/PauseScene.ts` | pause et navigation |
| `src/physics/WaReference.ts` | constantes W:A sourcées et calibrations |
| `src/physics/ImpactDamage.ts` | courbe pure et classification des chocs |
| `src/physics/ExplosionDamage.ts` | atténuation radiale des explosions |
| `src/presentation/ZguegRenderer.ts` | poses et dessin procédural animé |
| `src/simulation/GameSimulation.ts` | règles et physique |
| `src/simulation/TerrainMask.ts` | collision bitmap et destruction |

## Invariants

- Le template d'une carte n'est jamais détruit par une manche.
- Un redémarrage utilise le même blueprint et le même layout.
- Les cartes non sélectionnées ne sont pas décodées en mémoire.
- Seules les miniatures de la page d'accueil visible possèdent une texture.
- Les chronos restent en temps réel quand la vitesse physique change.
- Une paroi verticale ne produit jamais de support au sol.
- Les scènes d'interface ne modifient pas directement le masque de collision.

## Tests

Vitest couvre la simulation, le terrain, les réglages, le déterminisme et la
reconstruction des manches. `tests/application.e2e.ts` utilise Playwright avec
un PNG généré pendant le test pour contrôler la chaîne complète : import,
persistance et miniature après rechargement, version, jeu, pause, options,
renommage et suppression. Les tests de simulation couvrent également les rebonds
sous corde sur sol, mur, plafond et corridor, les dégâts et leur stabilisation,
ainsi que tours, grenade et parachute.
