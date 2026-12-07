@echo off
chcp 65001 >nul
title Kart Party - Serveur
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [ERREUR] Node.js n'est pas installe sur ce PC.
  echo  Installez la version "LTS" depuis https://nodejs.org puis relancez start.bat
  echo.
  start https://nodejs.org/fr/download
  pause
  exit /b 1
)

node -e "process.exit(Number(process.versions.node.split('.')[0])>=18?0:1)"
if errorlevel 1 (
  echo.
  echo  [ERREUR] Votre version de Node.js est trop ancienne : il faut la 18 ou plus recente.
  echo  Installez la derniere version "LTS" depuis https://nodejs.org puis relancez start.bat
  echo.
  start https://nodejs.org/fr/download
  pause
  exit /b 1
)

set KP_OPEN=1
node --no-warnings server\server.mjs
pause
