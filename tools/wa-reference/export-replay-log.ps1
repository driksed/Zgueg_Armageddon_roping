param(
  [Parameter(Mandatory = $true)]
  [string]$Replay,

  [string]$GameDirectory =
    "$env:LOCALAPPDATA\Temp\opencode\wa-3.8-analysis\game"
)

$ErrorActionPreference = "Stop"
$game = (Resolve-Path -LiteralPath $GameDirectory).Path
$replayPath = (Resolve-Path -LiteralPath $Replay).Path
$executable = Join-Path $game "WA.exe"

if (-not (Test-Path -LiteralPath $executable -PathType Leaf)) {
  throw "WA.exe introuvable dans $game"
}
if ([IO.Path]::GetExtension($replayPath) -ne ".WAgame") {
  throw "Le fichier doit avoir l'extension .WAgame"
}

$stdout = Join-Path $env:TEMP "wa-getlog-stdout.txt"
$stderr = Join-Path $env:TEMP "wa-getlog-stderr.txt"
$process = Start-Process `
  -FilePath $executable `
  -ArgumentList @("/getlog", "`"$replayPath`"") `
  -WorkingDirectory $game `
  -RedirectStandardOutput $stdout `
  -RedirectStandardError $stderr `
  -Wait `
  -PassThru

if ($process.ExitCode -ne 0) {
  throw "WA.exe /getlog a échoué avec le code $($process.ExitCode)."
}

$log = [IO.Path]::ChangeExtension($replayPath, ".log")
if (-not (Test-Path -LiteralPath $log -PathType Leaf)) {
  throw "Le replay a été traité mais aucun log n'a été créé."
}

$log
