@echo off
rem Levanta backend y frontend en dos ventanas y abre el navegador
start "Backend" cmd /k "cd /d "%~dp0backend" && npm run dev"
start "Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev"
timeout /t 6 >nul
start http://localhost:5173
