@echo off
setlocal
rem Opens backend and frontend each in its own window, then shows the URLs.
set "ROOT=%~dp0"

start "AI Jobs - Backend" cmd /k call "%ROOT%start_backend.bat"
timeout /t 3 /nobreak >nul
start "AI Jobs - Frontend" cmd /k call "%ROOT%start_frontend.bat"

echo ========================================
echo Starting both services in separate windows.
echo.
echo   App:      http://localhost:3000
echo   API docs: http://localhost:8000/docs
echo.
echo The frontend needs about 10-20 seconds to compile.
echo Close a window (or press Ctrl+C in it) to stop that service.
echo ========================================
timeout /t 5 /nobreak >nul
