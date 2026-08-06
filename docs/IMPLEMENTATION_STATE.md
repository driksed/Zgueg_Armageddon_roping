# État D'Implémentation

Dernière mise à jour : 3 août 2026.

## Terminé

- Accueil Phaser avec identité visuelle dédiée.
- Entraînement Roper et duel local deux joueurs actifs.
- Bibliothèque multi-cartes IndexedDB.
- Import multiple, sélection, renommage et suppression des PNG.
- Carte sélectionnée restaurée après rechargement.
- Miniatures persistées affichées et nettoyées à la pagination.
- Version `0.7.1` affichée sur l'accueil.
- Lien direct vers la liste WMDB filtrée sur les cartes Roper.
- Plein écran natif incluant le canvas et les overlays DOM.
- Options partagées entre accueil et pause.
- Pause réelle avec `Échap` ou `P`.
- Reprendre, recommencer, options et retour à l'accueil.
- Redémarrage depuis terrain et placements originaux.
- Application directe des options sans recréer la simulation.
- Tick gameplay W:A à `50 Hz`, indépendant de la fréquence de rendu.
- Positions et vitesses quantifiées sur la grille signée `16.16`.
- Interpolation visuelle Phaser entre les ticks physiques.
- Masque de collision du zgueg `9×16 px` à la place du cercle physique.
- Marche raster avec montée maximale de `14 px` et descente de `13 px`.
- Normales de support et vitesse d'impact remontées par `TerrainMask`.
- Déplacement au sol projeté sur la tangente des pentes.
- Rejet des murs verticaux comme support.
- Glissade par impact excessif ou explosion.
- Friction tangentielle basée sur la valeur W:A à 50 Hz.
- Diagnostic enrichi avec mobilité, normale et impact.
- Premier rebond à 125 % par inversion de la vitesse complète avant impact.
- Budget des rebonds suivants réduit à 75 % par contact sous corde.
- Un nouvel appui horizontal réarme un seul rebond fort ; maintenir la touche ne
  réarme pas la chaîne.
- Formule exacte W:A des dégâts de chute : composante verticale, seuil
  `8 px/tick`, coefficient du schéma et plafond physique `32 px/tick`.
- Premier impact après projection par explosion protégé comme dans le schéma
  Roper 3.8 ; la corde attachée protège également.
- Bazooka et grenade réglés sur la puissance 2 du schéma local : `45 PV` au
  contact, atténuation radiale, souffle `45 px` et cratère `85 px`.
- Vie initiale Roper réglée à `200 PV`.
- Animation flottante lors de chaque perte de PV.
- Événement d'impact avec normale, type de surface et projection par explosion.
- Phase `settling` sans commandes après un choc dommageable, suivie de la fin du
  tour une fois le zgueg réellement stabilisé.
- Corde toujours tendue et trajectoire contrainte sur un arc de rayon constant.
- Événement et son procédural de rebond sous corde.
- Allongement et raccourcissement radial visibles dans toutes les orientations.
- Reroping avant avec `Espace`, arrière avec `Entrée` et angle conservé en l'air.
- Match local alterné avec deux joueurs persistants, compte à rebours et victoire.
- Grenade à mèche 1–5 s, rebonds, explosion et dégâts multi-joueurs.
- Parachute automatique, pilotable et compatible avec le drop d'armes.
- Ouverture automatique après `0,4 s` de chute descendante et voile redessiné.
- Corde et reroping disponibles quand le parachute est sélectionné, armé ou déjà
  ouvert ; un tir sans ancrage conserve la voile.
- Inventaire de match par équipe : `10` bazookas, `10` grenades, corde et
  parachute illimités.
- Consommation d'une munition seulement à la création effective du projectile,
  conservation entre les tours et restauration au redémarrage.
- Stocks visibles dans les slots HUD et exposés aux tests navigateur.
- Pénalité miroir pour les dégâts issus d'une attaque Roper illégale.
- HUD néon avec cartes de vie, timer, vent et outils cliquables.
- Vie et nom seuls affichés au-dessus des zguegs visibles, sans cadre.
- Limite basse exacte pour bazooka et grenade selon cadre et eau.
- Mèche visible dans le slot, en vol et pendant le repli.
- Charge bazooka progressive de `60` à `720 px/s`.
- Renderer basé sur le concept D : gland large, hampe étroite, pieds testiculaires
  et aucune main.
- Quatre propositions pixel-art archivées dans `docs/ZGUEG_CONCEPTS.md`, D retenu.
- Galerie web des quatre propositions accessible depuis l'accueil.

## Vérification Courante

- TypeScript : valide avec `tsc --noEmit`.
- Vitest : 77 tests réussis sur 13 fichiers.
- Playwright : 4 scénarios réussis, dont duel, outils, viewport mobile, plein
  écran, lien WMDB et galerie graphique.
- Build Vite : réussi.
- Avertissement restant : bundle Phaser supérieur à 500 ko après minification.

## Retour Manuel Après 0.7.0

- Les sensations de roping sont jugées bonnes et similaires à W:A. Le moteur
  actuel devient la base à préserver pendant les prochains lots.
- Le HUD devait afficher les quantités de bazookas et de grenades. Le schéma local
  Roper 3.8 fournit `10` munitions pour chacune ; livré en `0.7.1`.
- La corde et le parachute restent illimités ; livré en `0.7.1`.
- La mobilité corde est désormais indépendante du parachute sélectionné ou armé ;
  livré en `0.7.1`.
- La prochaine refonte d'interface doit reprendre l'organisation et la lisibilité
  de W:A tout en conservant des graphismes originaux.
- Le match doit opposer des équipes configurables, avec choix du nombre de joueurs
  et des membres engagés, plutôt que deux zguegs codés en dur.

## À Vérifier Manuellement

- Focus clavier lors de la fermeture des options.
- Sensation des pentes raster irrégulières sur plusieurs cartes WMDB.
- Calibration du seuil de glissade et de la reprise d'adhérence.
- Comportement corde/terrain dans les angles serrés.
- Calibration comparative du premier rebond à 125 % et de l'enveloppe à 75 %
  avec les vidéos W:A de référence.
- Replays courts à enregistrer pour confirmer chaque distance d'explosion.
- Vérification des miniatures dans Safari/WebKit.
- Calibration des rebonds et dégâts de grenade.
- Sensation du parachute sur les grandes cartes.
- Session manuelle complète du duel avec attaque illégale et double élimination.

## Prochaine Étape

La liste priorisée des corrections et évolutions est maintenue dans
`docs/ROADMAP.md`.

1. Concevoir la préparation des équipes et le choix du nombre de joueurs avant la
   refonte du HUD dans une organisation proche de W:A.
2. Améliorer ensuite caméra, zoom et échelle des cartes.

## Décisions Produit

- L'application démarre toujours sur l'accueil.
- Les PNG sont persistés localement dans une bibliothèque multi-cartes.
- L'import est disponible uniquement depuis l'accueil.
- `Recommencer` restaure terrain, cratères et placements originaux.
- Les options de pause s'appliquent à la manche en cours.
- L'eau peut tuer immédiatement après application d'un nouveau niveau.
- Les anciens cratères ne sont pas rebouchés en désactivant la destruction.
- Un cadre ne peut pas être fermé si le joueur se trouve hors de l'arène.
- Le rebond de corde est classique et interne, pas un réglage RubberWorm global.
- Les touches `1–5` règlent la mèche ; les outils utilisent F1/F2/F7/F8 ou le HUD.
- Les positions, PV et cratères persistent entre les tours du duel.
- La corde et le parachute sont illimités ; bazooka et grenade consomment
  l'inventaire défini par le schéma.
- L'interface peut reprendre la structure fonctionnelle de W:A, jamais ses assets.
- Les visuels sont originaux et ne réutilisent aucun asset W:A.
