@echo off
title Spelling Tutor - Deploy Menu
cd /d "%~dp0.."
rem Everything runs from one parsed block, so a pull that changes this file cannot break the run.
(
  echo Getting the latest code for the spelling app and the Astro Project...
  git fetch --prune && git pull --ff-only || echo   Could not update the spelling app. Deploying what is on disk.
  git -C "..\Astro Project" fetch --prune && git -C "..\Astro Project" pull --ff-only || echo   Could not update the Astro Project. Deploying what is on disk.
  echo.
  powershell -NoProfile -ExecutionPolicy Bypass -File "tools\deploy_apis.ps1"
  if errorlevel 1 pause
  exit /b
)
