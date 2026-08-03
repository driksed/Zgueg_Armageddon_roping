@echo off
setlocal
cd /d "%~dp0"

set "HOST=127.0.0.1"
set "PORT=4173"
set "URL=http://%HOST%:%PORT%/"
set "NODE=C:\Users\acer\AppData\Local\Temp\opencode\node-v22.14.0-win-x64\node.exe"

if not exist "node_modules\vite\bin\vite.js" (
  echo [ERREUR] Les dependances sont absentes. Lancez d'abord npm install.
  pause
  exit /b 1
)

if not exist "%NODE%" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [ERREUR] Node.js est introuvable.
    pause
    exit /b 1
  )
  set "NODE=node"
)

powershell -NoProfile -Command "$client = New-Object Net.Sockets.TcpClient; try { $client.Connect('%HOST%', %PORT%); exit 0 } catch { exit 1 } finally { $client.Dispose() }" >nul 2>nul
if not errorlevel 1 (
  start "" "%URL%"
  exit /b 0
)

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process '%URL%'"
echo Serveur Zgueg Armageddon sur %URL%
echo Fermez cette fenetre pour arreter le serveur.
"%NODE%" "node_modules\vite\bin\vite.js" --host "%HOST%" --port "%PORT%" --strictPort

endlocal
