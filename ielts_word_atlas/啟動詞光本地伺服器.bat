@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting Word Atlas Studio on http://localhost:8789/word_atlas.html ...
start "" "http://localhost:8789/word_atlas.html"
python -m http.server 8789
