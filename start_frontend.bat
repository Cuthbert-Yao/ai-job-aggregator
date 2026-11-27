@echo off
setlocal
cd /d "%~dp0frontend"

echo ========================================
echo AI Job Aggregator - Frontend
echo ========================================
echo.

if not exist "node_modules" (
    echo [setup] Installing npm packages, this takes a few minutes...
    call npm install
    if errorlevel 1 (
        echo [error] npm install failed.
        pause
        exit /b 1
    )
)

echo.
echo ========================================
echo Frontend: http://localhost:3000
echo Press Ctrl+C to stop.
echo ========================================
echo.

call npm run dev

echo.
echo Frontend stopped.
pause
