@echo off
setlocal
cd /d "%~dp0backend"

echo ========================================
echo AI Job Aggregator - Backend
echo ========================================
echo.

if not exist "venv\Scripts\python.exe" (
    echo [setup] Creating virtual environment...
    python -m venv venv
    if not exist "venv\Scripts\python.exe" (
        echo [error] Could not create venv. Is Python 3.11+ installed and on PATH?
        pause
        exit /b 1
    )
)

rem Only install when dependencies are missing, not on every start.
"venv\Scripts\python.exe" -c "import fastapi, uvicorn, sqlalchemy" 2>nul
if errorlevel 1 (
    echo [setup] Installing dependencies...
    "venv\Scripts\python.exe" -m pip install -q -r requirements.txt
    if errorlevel 1 (
        echo [error] pip install failed.
        pause
        exit /b 1
    )
)

echo.
echo ========================================
echo Backend:  http://localhost:8000
echo API docs: http://localhost:8000/docs
echo Press Ctrl+C to stop.
echo ========================================
echo.

"venv\Scripts\python.exe" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

echo.
echo Backend stopped.
pause
