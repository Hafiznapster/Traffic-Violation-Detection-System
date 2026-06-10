@echo off
echo ===================================================
echo Starting Intelligent Traffic Violation System Demo
echo ===================================================

:: Copy .env from .env.example if it doesn't exist
if not exist .env (
    copy .env.example .env
    echo Created .env from .env.example
)

:: Check if venv python.exe exists and actually works
set VENV_OK=0
if exist venv\Scripts\python.exe (
    venv\Scripts\python.exe -c "import alembic, sqlalchemy, fastapi, email_validator" >nul 2>&1
    if not errorlevel 1 set VENV_OK=1
)

:: If venv is broken or missing, nuke it and recreate
if "%VENV_OK%"=="0" (
    echo Detected missing or broken venv, recreating...
    if exist venv rmdir /s /q venv
    if exist venv\.installed del venv\.installed 2>nul

    echo Creating virtual environment...
    python -m venv venv
    if errorlevel 1 (
        echo ERROR: Could not create venv. Make sure Python is installed and in PATH.
        pause
        exit /b 1
    )

    echo [0/4] Installing dependencies (first time, this may take 5-10 minutes^)...
    venv\Scripts\python.exe -m pip install --upgrade pip
    venv\Scripts\python.exe -m pip install -r requirements.txt
    if errorlevel 1 (
        echo ERROR: pip install failed.
        pause
        exit /b 1
    )
    echo installed > venv\.installed
) else (
    echo [0/4] Dependencies already installed, skipping...
)

set PYTHON=venv\Scripts\python.exe

:: Run migrations
echo [1/4] Running migrations...
%PYTHON% -m alembic -c alembic.ini upgrade head

:: Seed database
echo [2/4] Seeding database...
%PYTHON% setup_db.py

:: Start Backend
echo [3/4] Starting backend server on port 8000...
start cmd /k "%PYTHON% -m uvicorn backend.app.main:app --reload --port 8000"

:: Start Frontend
echo [4/4] Starting React frontend on port 5173...
start cmd /k "cd frontend && npm run dev"

echo.
echo ===================================================
echo SYSTEM IS RUNNING!
echo.
echo Frontend URL: http://localhost:5173
echo Backend API : http://localhost:8000/docs
echo.
echo Login Credentials:
echo   Police:  admin@example.com / admin123
echo   Citizen: car@gmail.com / car123
echo   Citizen: bike@gmail.com / bike123
echo ===================================================
pause
