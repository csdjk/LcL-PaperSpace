@echo off
chcp 65001 >nul
set "TOKF=%USERPROFILE%\ego\gh-deploy-20261211\token.txt"
if not exist "%TOKF%" (
  echo [ERROR] token not found: %TOKF%
  echo Create it with your GitHub PAT or rerun the device-flow.
  exit /b 1
)
set /p GH_TOKEN=<"%TOKF%"
cd /d "%~dp0.."
node scripts\deploy.mjs %*
