@echo off
echo ========================================
echo Starting AI Job Aggregator Frontend
echo ========================================
echo.

cd frontend

if not exist node_modules (
    echo Installing dependencies...
    call npm install
)

echo.
echo ========================================
echo Starting Next.js server on http://localhost:3000
echo ========================================
echo.

npm run dev
