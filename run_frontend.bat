@echo off
chcp 65001 >nul
echo ===================================================
echo [Customer 360] Starting the React/TypeScript development server...
echo ===================================================
cd customer360-frontend
if not exist node_modules (
  echo Installing frontend dependencies...
  npm.cmd install
  if errorlevel 1 (
    echo Failed to install frontend dependencies.
    pause
    exit /b 1
  )
)
npm.cmd run dev
pause
