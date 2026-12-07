@echo off
chcp 65001 >nul
title Kart Party - Autoriser le jeu dans le pare-feu Windows
net session >nul 2>&1
if errorlevel 1 (
  echo.
  echo  Ce script doit etre lance en administrateur.
  echo  Clic droit sur ouvrir-pare-feu.bat puis "Executer en tant qu'administrateur".
  echo.
  pause
  exit /b 1
)

set "NODEEXE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODEEXE set "NODEEXE=%%i"

if defined NODEEXE (
  echo  Suppression des anciennes regles qui bloquent Node.js : %NODEEXE%
  netsh advfirewall firewall delete rule name=all program="%NODEEXE%" >nul 2>&1
)
netsh advfirewall firewall delete rule name="Kart Party" >nul 2>&1

rem Autorise le port 8080 uniquement depuis le reseau local (meme box / meme Wi-Fi)
netsh advfirewall firewall add rule name="Kart Party" dir=in action=allow protocol=TCP localport=8080 remoteip=localsubnet profile=any
if defined NODEEXE netsh advfirewall firewall add rule name="Kart Party" dir=in action=allow program="%NODEEXE%" remoteip=localsubnet profile=any >nul

echo.
echo  C'est fait : les appareils de votre reseau local peuvent se connecter au jeu.
echo  Relancez start.bat si le serveur etait deja ouvert.
echo.
pause
