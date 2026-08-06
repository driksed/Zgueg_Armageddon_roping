# Recherche De Référence W:A

Dernière mise à jour : 3 août 2026.

## Installation Locale

- Dossier : `C:\Jeux\Worms Armageddon\Worms Armageddon`.
- Exécutable : `WA.exe`, version fichier et produit `3.8`.
- SHA-256 :
  `4699220FB8E21DB36950E1D55694FDD85A2192D04A260B608550DF184CAB69FA`.
- Schéma disponible : `User\Schemes\Roper for 3.8.wsc`, 399 octets.
- Replay disponible : un fichier `.WAgame` de 217851 octets.
- Aucun module `wk*.dll` actuellement installé.
- Le jeu fournit le réglage `LoadWormKitModules`, mais aucun module ne doit être
  ajouté avant sauvegarde et validation de sa compatibilité exacte avec 3.8.
- Copie d'analyse vérifiée par SHA-256 :
  `%LOCALAPPDATA%\Temp\opencode\wa-3.8-analysis\game`.

Les fichiers `.wsc` exposent les munitions, un niveau de puissance grossier, le
délai et la probabilité de caisse. Ils ne contiennent pas directement la gravité,
les rayons de collision, les impulsions ou toute la physique d'une arme. Le
schéma local est donc utile pour reproduire les règles Roper, pas suffisant pour
cloner le moteur.

Le schéma local a été décodé avec `tools/wa-reference/inspect-scheme.mjs` :

- vie initiale `200 PV` ;
- bazooka : `10` munitions, puissance `2`, aucun délai ;
- grenade : `10` munitions, puissance `2`, délai d'un tour ;
- bazooka et grenade à puissance `2`, soit `45 PV` maximum documentés ;
- diamètre de cratère documenté `85 px` ;
- dégâts de chute `FDBYTE=1` ;
- dégâts de chute après explosion désactivés ;
- vitesse maximale générale `32 px/tick`, corde `16`, jet pack `5`.

## Valeurs Documentées

- Simulation : `50 Hz`.
- Positions et vitesses : nombres signés en virgule fixe `16.16`.
- Gravité standard : `15728 / 65536 = 0.239990234375 px/tick²`.
- Rétention terrain : `62914 / 65536 = 0.959991455078125`.
- Vitesse maximale de corde : `16 px/tick`, soit `800 px/s`.
- Seuil documenté de dégâts de chute : `8 px/tick`, soit `400 px/s`.
- Bazooka et grenade à puissance 3 : maximum documenté de `50 PV` et diamètre de
  cratère d'environ `97 px`.
- Dégâts de chute maximaux documentés avec le plafond de vitesse standard :
  `67 PV`.

La cible produit est désormais la physique W:A mesurée. Le maximum d'une arme ne
s'applique qu'au voisinage immédiat du point d'impact ; les dégâts doivent
décroître avec la distance jusqu'à zéro hors du rayon effectif. Les premières
estimations `40 PV`, `30 PV` et `-20 %` ne sont pas des constantes retenues.

## Sources Publiques

- Physique :
  <https://web.archive.org/web/20221121172849id_/https://worms2d.info/Physics_Engine>
- Format des schémas :
  <https://web.archive.org/web/20241109035503id_/https://worms2d.info/Scheme_file>
- Bazooka :
  <https://web.archive.org/web/20221121162440if_/https://worms2d.info/Bazooka>
- Grenade :
  <https://web.archive.org/web/20221122000000if_/https://worms2d.info/Grenade>
- Dégâts de chute :
  <https://web.archive.org/web/20221121162953if_/https://worms2d.info/Fall_Damage>
- Table d'armes reconstruite par OpenWA :
  <https://github.com/feliwir/OpenWA/blob/master/crates/openwa-core/src/game/weapon.rs>
- Inspection mémoire OpenWA :
  <https://github.com/feliwir/OpenWA/blob/master/crates/openwa-debug-cli/src/main.rs>
- Hooks physiques et explosions wkJellyWorm :
  <https://github.com/rm-rf-worms/wkJellyWorm>

Les noms attribués aux champs internes par les projets de rétro-ingénierie restent
des interprétations. Par exemple, des entrées internes `100` et `50` ne doivent
pas être copiées directement comme 100 dégâts et 50 pixels : le résultat observé
à puissance 3 est 50 PV et un cratère proche de 97 pixels.

## Méthode Recommandée

1. Construire une carte de calibration originale avec sol, mur, plafond, pentes
   et repères de distance connus.
2. Enregistrer dans W:A 3.8 des replays hors ligne, un phénomène par replay :
   marche, saut, chute, corde, bazooka, grenade et explosion.
3. Exporter les événements avec le mode natif `/getlog`, validé sur la copie
   isolée, puis extraire actions et dégâts avec `tools/wa-reference`.
4. Comparer automatiquement les résultats à la simulation web et conserver
   les mesures sous forme de fixtures numériques, sans asset propriétaire.
5. Pour les positions par tick, utiliser OpenWA seulement après installation de
   l'édition Steam 3.8.1 compatible, ou construire une sonde spécifique à 3.8.
6. Réserver Ghidra et l'analyse statique de `WA.exe` aux quelques fonctions encore
   inconnues après mesure dynamique.

Cette méthode évite une réécriture empirique interminable : la documentation
fournit les unités et constantes globales, les replays donnent le comportement
réel, et l'instrumentation cible seulement les paramètres manquants.

## Limites

- Les adresses mémoire et structures sont spécifiques à la version 3.8.
- OpenWA cible actuellement l'exécutable Steam 3.8.1 et ne peut pas être injecté
  dans cette installation 3.8.
- wkJellyWorm est archivé, cible également 3.8.1 et modifie le gameplay ; il ne
  convient pas comme observateur neutre de cette installation.
- L'instrumentation doit rester hors ligne et sur l'installation possédée par
  l'utilisateur.
- Ne pas redistribuer `WA.exe`, les assets, les banques ou des données extraites
  propriétaires.
- Réimplémenter le comportement avec du code et des visuels originaux.
