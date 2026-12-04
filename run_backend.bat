@echo off
chcp 65001 >nul
echo ===================================================
echo [Customer 360] Starting FastAPI backend and services
echo ===================================================
cd /d "%~dp0customer360-backend"

where docker >nul 2>nul
if errorlevel 1 (
    echo Docker Desktop is required by this launcher.
    echo See customer360-backend\README.md for native Python startup steps.
    pause
    exit /b 1
)

if not exist .env copy .env.example .env >nul
docker compose up --build
