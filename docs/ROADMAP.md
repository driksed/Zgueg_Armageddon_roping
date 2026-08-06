# Roadmap

Ce document enregistre les améliorations demandées après la version 0.6.0. La
physique de corde actuelle reste la référence tant qu'une tâche ci-dessous ne la
modifie pas explicitement.

## Livré En 0.6.1

- Vie et nom au-dessus des zguegs visibles, avec gestion caméra/parachute.
- Résolution déterministe de la limite basse pour bazooka et grenade.
- Mèche sélectionnée et restante visible, verrouillée après le lancer.
- Bazooka recalibré avec une charge progressive de `60` à `720 px/s`.

## Livré En 0.6.2

- Dégâts de chute et de choc linéaires entre `400` et `800 px/s`.
- Protection contre les dégâts tant que la corde reste attachée.
- Déduplication des contacts d'un même épisode et métadonnée de projection par
  explosion.
- Phase de stabilisation bloquant les commandes avant la fin du tour.
- Premier rebond sous corde à 125 %, puis enveloppe d'énergie réduite à 75 % à
  chaque contact.
- Réarmement d'un seul rebond fort lors d'un nouvel appui horizontal ou d'un
  changement de direction.
- Tests de corridor vérifiant l'absence de boucle d'énergie infinie.

## Livré En 0.6.3

- Décodage reproductible du schéma local `Roper for 3.8.wsc`.
- Vie initiale `200 PV`, gravité, friction et plafonds de vitesse issus du schéma.
- Bazooka et grenade à puissance 2 : `45 PV`, atténuation radiale et cratère
  `85 px`.
- Formule exacte W:A des dégâts de chute et protection du premier impact après
  une projection par explosion.
- Animation de perte de PV et indicateur tête limité au nom et à la vie.
- Copie W:A 3.8 isolée, export `/getlog` et outils d'extraction documentés.

## Livré En 0.7.0

- Simulation gameplay à `50 Hz` avec quantification `16.16`.
- Rendu interpolé entre les ticks sans modifier le déterminisme.
- Masque raster du zgueg `9×16 px`.
- Marche W:A avec franchissement maximal de `14 px` en montée et `13 px` en
  descente, sans transformer les murs en supports.
- Ouverture du parachute après `0,4 s` de chute descendante et nouveau voile.

## Livré En 0.7.1

- Reroping avant et arrière conservé quand le parachute est sélectionné ou armé.
- Une voile ouverte est repliée uniquement après un nouvel ancrage de corde réussi.
- Inventaires d'équipe persistants entre les tours : `10` bazookas et `10`
  grenades, remis à zéro avec la manche.
- Corde et parachute illimités, affichés avec `∞` dans le HUD.
- Stocks finis affichés dans les slots, décrémentés sur un tir effectif et exposés
  dans les diagnostics navigateur.

## Retour De Test Après 0.7.0

- Les sensations de roping sont bonnes et proches de l'original. Préserver cette
  base et limiter les changements physiques aux écarts mesurés ou régressions.
- Afficher les munitions restantes dans le HUD : `10` bazookas et `10` grenades
  par équipe selon le schéma local `Roper for 3.8.wsc`.
- Conserver corde et parachute en quantité illimitée.
- Permettre le tir et le reroping même lorsque le parachute est sélectionné ou
  armé. La corde est une commande de mobilité disponible indépendamment de l'outil
  secondaire sélectionné.
- Refaire l'organisation générale de l'interface sur le modèle fonctionnel de W:A
  sans reprendre ses assets propriétaires.
- Remplacer le duel de deux zguegs codés en dur par des équipes et un écran de
  préparation permettant de choisir le nombre de joueurs et de membres engagés.

## Priorité Immédiate Après 0.7.0

1. Définir le modèle de match multi-équipes et l'écran de préparation.
2. Refaire le HUD avec la hiérarchie W:A : tour, équipe active, vent, temps,
   inventaire et sélection d'arme.
3. Reprendre caméra et zoom une fois la nouvelle surface HUD stabilisée.

## Retour De Test Après 0.6.2

- Ajouter une animation lisible lors de la perte de PV.
- Afficher uniquement le nom et la vie au-dessus de la tête du zgueg, sans cadre.
- Déclencher automatiquement le parachute après `0,4 s` de chute descendante.
- Refaire le graphisme du parachute.
- Reproduire les dégâts W:A du bazooka et de la grenade : maximum au centre de
  l'explosion, atténuation avec la distance, puis zéro hors de son rayon effectif.
- Remplacer le plafond provisoire des chutes par la formule W:A documentée et
  vérifier ses résultats à plusieurs vitesses.
- Mesurer dans W:A le rayon de dégâts, le cratère et le visuel des explosions du
  bazooka et de la grenade avant de modifier leur diamètre.
- Autoriser la remontée contrôlée des pentes jusqu'à `89°` sans glissade passive.
- Auditer les données du jeu installé et les travaux de rétro-ingénierie publics
  avant toute nouvelle calibration empirique des armes et de la physique.

Le compteur du parachute démarre au début de la chute, pas pendant la montée ni à
la sélection de l'outil.

## Priorité 1 : Lisibilité Et Corrections De Gameplay

### Vie Au-Dessus Des Zguegs

Statut : livré en version 0.6.1.

- Afficher le nom, l'équipe et une barre de vie compacte en coordonnées monde.
- Masquer ou réduire l'indicateur pour les zguegs morts et hors caméra.
- Éviter le chevauchement avec le parachute, la corde et les bords de l'écran.
- Utiliser les couleurs d'équipe tout en conservant une lecture accessible.

Critère d'acceptation : les PV des deux joueurs restent lisibles sans consulter
le HUD principal, y compris pendant une projection.

### Limite Basse Des Projectiles

Statut : livré en version 0.6.1.

- Reproduire les traversées de limite avec chaque mode de cadre et niveau d'eau.
- Utiliser une collision balayée pour le bazooka et des sous-pas pour la grenade.
- Faire exploser sur un cadre inférieur fermé.
- Absorber dans l'eau ou supprimer proprement hors monde lorsque le bas est ouvert.
- Ne jamais laisser la caméra suivre un projectile déjà détruit.

Critère d'acceptation : bazooka et grenade ne traversent jamais visuellement une
limite fermée et disparaissent de manière déterministe sur une limite ouverte.

### Mèche De Grenade

Statut : livré en version 0.6.1.

- Afficher `1–5 s` directement dans le slot grenade sélectionné.
- Afficher la mèche restante près de la grenade en vol et dans le HUD de repli.
- Produire un retour visuel et sonore lors du changement avec les touches `1–5`.

Critère d'acceptation : la mèche choisie et le temps restant sont visibles sans
ouvrir le debug.

### Puissance Minimale Du Bazooka

Statut : livré en version 0.6.1.

- Retirer le plancher actuel qui donne une vitesse élevée à un appui bref.
- Séparer vitesse minimale, courbe de charge et vitesse héritée du zgueg.
- Calibrer un appui sans maintien pour que l'obus tombe juste à côté du tireur.
- Conserver une charge maximale utile sur les grandes cartes.

Critère d'acceptation : un tap produit un tir très court ; un maintien complet
conserve la portée actuelle sans saut brutal en début de charge.

### Dégâts De Chute Et De Choc

Statut : livré en version 0.6.2.

- Exploiter `lastImpactSpeed` et la normale d'impact déjà disponibles.
- Ajouter un seuil sans dégâts, puis une courbe progressive plafonnée.
- Distinguer atterrissage, mur, plafond et projection par explosion.
- Émettre un événement de dégâts avec source et intensité.
- Terminer le tour actif après un choc dommageable, une fois le mouvement stabilisé.
- Éviter les doubles dégâts issus du même impact ou des sous-pas de collision.

Critère d'acceptation : un petit atterrissage ne coûte rien ; un choc important
retire des PV une seule fois et déclenche la fin de tour.

### Décélération Des Rebondissements Sous Corde

Statut : livré en version 0.6.2.

- Reproduire le blocage entre deux structures avec une carte de test dédiée.
- Conserver le premier rebond lisible, puis amortir une séquence de contacts
  rapprochés sans intervention du joueur.
- Borner l'énergie après chaque rebond et appliquer une rétention tangentielle.
- Réinitialiser la séquence après commande de corde, nouvel ancrage ou absence de
  contact suffisamment longue.
- Ajouter un seuil de repos pour supprimer les boucles infinies.

Critère d'acceptation : un zgueg coincé perd progressivement sa vitesse et se
stabilise ; aucun rebond ne crée indéfiniment de l'énergie.

## Priorité 2 : Caméra Et Échelle

### Zoom

- Ajouter molette, boutons HUD et touches `+`, `-`, `0`.
- Borner le zoom selon les dimensions de la carte et la taille du viewport.
- Conserver le point sous le curseur lors d'un zoom souris.
- Ajouter `data-camera-zoom` pour les tests navigateur.

### Déplacement Manuel De La Caméra

- Déplacer la caméra par glisser souris avec bouton central ou droit.
- Suspendre temporairement le suivi automatique après un déplacement manuel.
- Ajouter une commande pour recentrer immédiatement sur le zgueg actif.
- Respecter les limites monde, l'eau et tous les niveaux de zoom.

### Politique De Suivi

- Hors tir : suivre le zgueg actif.
- Au déclenchement d'une arme : suivre le projectile vivant.
- Dès que le joueur produit une commande de déplacement pendant le repli : revenir
  sur le zgueg.
- Après disparition du projectile : revenir automatiquement sur le zgueg.
- Le déplacement manuel reste prioritaire jusqu'au recentrage explicite ou à une
  courte expiration configurable.

### Audit De L'Échelle Des Cartes

- Afficher en debug la résolution PNG, le viewport logique, le zoom et le ratio
  personnage/carte.
- Tester en priorité les cartes W:A de 1920 px de large.
- Comparer une capture de référence avant de modifier les pixels du terrain.
- Ne pas redimensionner le masque importé tant que le problème entre résolution,
  zoom initial et taille du zgueg n'est pas identifié.
- Choisir ensuite entre zoom initial par profil de carte, facteur d'unités monde,
  ou correction de la taille physique/visuelle des entités.

Décision requise : fournir une carte ou une capture où l'échelle paraît fausse,
car une largeur de 1920 px est normale pour de nombreuses cartes W:A et ne suffit
pas à déterminer le bon cadrage.

## Priorité 3 : Interface Et Outils

### Vent

- Remplacer l'indicateur discret par une jauge dédiée, contrastée et nommée.
- Afficher direction, force relative et valeur numérique en debug.
- Garantir sa visibilité sur fond clair et sombre.

### Barre D'Outils

- Afficher explicitement la ninja rope parmi les quatre outils.
- Remplacer les libellés principaux par des pictogrammes pixel-art originaux :
  corde, bazooka, grenade et parachute.
- Garder touche et nom dans une infobulle ou un libellé secondaire.
- Afficher sélection, indisponibilité contextuelle, mèche et état du parachute.
- Afficher `∞` pour la corde et le parachute, et le stock restant pour le bazooka
  et la grenade.
- Ne pas rendre la commande de corde indisponible quand le parachute est armé.
- Conserver la sélection au clic et les raccourcis F1/F2/F7/F8.

### Nettoyage Général

- Hiérarchiser HUD monde, HUD joueur, messages de tour et debug.
- Vérifier les résolutions desktop, plein écran et petits viewports.
- Ajouter des tests visuels ciblés ou des captures de référence stables.

## Priorité 4 : Équipes Persistantes

- Créer un `TeamStore` local basé sur `localStorage`, versionné et normalisé.
- Permettre création, renommage, suppression et couleur d'une équipe.
- Permettre de choisir le nom de chaque zgueg.
- Ajouter un écran de préparation pour sélectionner le nombre de joueurs, les
  équipes et le nombre de zguegs engagés par équipe.
- Stocker des identifiants stables plutôt que les noms dans la configuration du
  match.
- Faire porter l'inventaire, la couleur et l'ordre des zguegs par l'équipe, pas par
  un index de joueur codé en dur.
- Prévoir une équipe par défaut en cas de données anciennes ou invalides.

Critère d'acceptation : équipes, couleurs et noms survivent à un rechargement et
apparaissent dans le HUD, au-dessus des zguegs et dans le résultat du match.

## Priorité 5 : Replay Du Dernier Tour

- Enregistrer un snapshot déterministe au début du tour : terrain, joueurs, RNG,
  réglages, caisse, vent et états de match.
- Enregistrer les `InputFrame` à 50 Hz et les commandes de caméra séparément.
- Rejouer dans une simulation isolée et en lecture seule, sans modifier le match.
- Ajouter lecture/pause, vitesse `0.5×/1×/2×`, retour au match et redémarrage.
- Rendre le bouton `REPLAY` disponible à la fin d'un tour et dans la pause.
- Limiter la mémoire au dernier tour et invalider le replay après un redémarrage
  complet ou un changement de carte.

Critère d'acceptation : le replay reproduit positions, tirs, explosions, dégâts,
terrain détruit et résultat final du dernier tour.

## Ordre De Livraison Recommandé

1. Créer les équipes persistantes et l'écran de préparation multi-joueurs.
2. Refaire le HUD et la sélection d'armes selon la hiérarchie fonctionnelle W:A.
3. Implémenter zoom, déplacement souris et politique de suivi.
4. Auditer l'échelle avec une carte 1920 px de référence.
5. Ajouter le replay déterministe du dernier tour.

## Validation Transversale

- Préserver les tests de corde et de reroping existants.
- Ajouter des tests unitaires pour chaque seuil, collision et transition de tour.
- Étendre Playwright aux outils, caméra, équipes persistantes et replay.
- Vérifier TypeScript, Vitest, Playwright et le build à chaque lot.
- Documenter chaque calibration dans `docs/IMPLEMENTATION_STATE.md`.
