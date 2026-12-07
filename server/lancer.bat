@echo off
cd /d "%~dp0\.."
where node >nul 2>nul || (echo Node n'est pas installe : https://nodejs.org & pause & exit /b)
start "" http://localhost:8080/
node server\server.mjs
pause
