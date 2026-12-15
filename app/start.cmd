@echo off
rem Starts Beauty Beauty on http://localhost:3000 (needs Node 22.13 or newer)
cd /d "%~dp0"
node --version >nul 2>&1 || (echo Node.js 22.13+ is required. Install it from https://nodejs.org & pause & exit /b 1)
node server.js
pause
