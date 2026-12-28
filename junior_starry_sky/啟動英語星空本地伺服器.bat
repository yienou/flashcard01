@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting English Starry Sky (Junior High TW Edition) on http://localhost:8791/ ...
start "" "http://localhost:8791/"
python -m http.server 8791
