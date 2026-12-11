@echo off
cd /d "%~dp0"
echo local mirror: http://127.0.0.1:8891/
start "" http://127.0.0.1:8891/
node scripts\serve.mjs mirror 8891
