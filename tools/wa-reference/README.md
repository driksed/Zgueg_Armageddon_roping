# Outils De Référence W:A

Ces scripts exploitent le mode officiel `/getlog` de W:A 3.8 sur une copie locale
isolée. Aucun exécutable, asset, replay ou log propriétaire n'est ajouté au dépôt.

## Environnement Courant

- Installation originale, jamais modifiée :
  `C:\Jeux\Worms Armageddon\Worms Armageddon`.
- Copie d'analyse :
  `%LOCALAPPDATA%\Temp\opencode\wa-3.8-analysis\game`.
- Le SHA-256 des deux `WA.exe` a été vérifié identique.
- OpenWA et wkJellyWorm ciblent actuellement 3.8.1 et ne sont pas injectés dans
  cette version 3.8.

## Exporter Un Log

```powershell
powershell -ExecutionPolicy Bypass -File tools/wa-reference/export-replay-log.ps1 `
  -Replay "C:\chemin\vers\test.WAgame"
```

Le `.log` est créé à côté du replay. W:A y expose notamment les armes utilisées,
les pertes de contrôle et les dégâts finaux.

## Extraire Les Événements

```powershell
node tools/wa-reference/extract-events.mjs `
  "C:\chemin\vers\test.log" `
  "C:\chemin\vers\events.json"
```

Le parseur décode le Windows-1252 et conserve les lignes brutes afin de ne pas
inventer un lien entre une explosion et une chute sur les replays complexes.

## Inspecter Un Schéma

```powershell
node tools/wa-reference/inspect-scheme.mjs `
  "C:\chemin\vers\Roper.wsc"
```

Le script expose les options principales, la puissance du bazooka et de la
grenade, puis les constantes physiques étendues des schémas version 3.

## Protocole

Créer des replays courts avec une seule variable : même carte, même schéma, un
seul tir et des cibles placées à des distances connues. Pour le bazooka et la
grenade, mesurer séparément :

1. impact centré sur le zgueg ;
2. distances croissantes par pas connus ;
3. premier point donnant zéro dégât ;
4. dégâts sans projection secondaire ;
5. même série avec projection et chute afin de mesurer les composantes séparées.

Le mode `/getlog` suffit pour la première calibration des dégâts. Un module
WormKit spécifique à 3.8 ne sera envisagé que pour les positions et vitesses par
tick impossibles à déduire des replays et de la documentation publique.
