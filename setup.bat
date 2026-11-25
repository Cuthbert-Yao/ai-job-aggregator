@echo off
echo ========================================
echo AI Job Aggregator - Setup
echo ========================================
echo.

echo [1/3] Setting up Backend...
cd backend

if not exist venv (
    echo Creating virtual environment...
    python -m venv venv
)

call venv\Scripts\activate
echo Installing dependencies...
pip install -r requirements.txt

echo Initializing database...
python init_db.py

cd ..

echo.
echo [2/3] Setting up Frontend...
cd frontend

if not exist node_modules (
    echo Installing dependencies...
    call npm install
)

cd ..

echo.
echo ========================================
echo Setup Complete!
echo ========================================
echo.
echo To start the application:
echo 1. Open a new terminal and run: start_backend.bat
echo 2. Open another terminal and run: start_frontend.bat
echo.
echo Backend URL: http://localhost:8000
echo Frontend URL: http://localhost:3000
echo API Docs: http://localhost:8000/docs
echo.
pause
