@echo off
setlocal
cd /d "%~dp0"
title Architectural Model Cloud Worker

echo ============================================================
echo  Architectural Model Cloud Worker
echo ============================================================
echo Waiting for cloud jobs...
echo Press Ctrl+C to stop the worker.
echo.

if not exist ".env" (
  echo ERROR: .env was not found.
  echo Copy .env.example to .env and add the Cloud API settings first.
  echo.
  echo Press any key to close.
  pause >nul
  exit /b 1
)

call npm.cmd run cloud-worker
set "WORKER_EXIT=%ERRORLEVEL%"
echo.
if not "%WORKER_EXIT%"=="0" (
  echo Cloud worker stopped with an error. Exit code: %WORKER_EXIT%
) else (
  echo Cloud worker stopped normally.
)
echo Press any key to close.
pause >nul
exit /b %WORKER_EXIT%
