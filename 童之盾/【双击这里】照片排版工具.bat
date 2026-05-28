@echo off
chcp 65001 >nul
cd /d "d:\Cursor\App\童之盾\tools\photo-to-word"
if exist "PhotoLayout.exe" (
    start "" "PhotoLayout.exe"
    exit /b 0
)
if exist "照片排版至Word.exe" (
    start "" "照片排版至Word.exe"
    exit /b 0
)
if exist ".venv\Scripts\pythonw.exe" (
    start "" ".venv\Scripts\pythonw.exe" "photo_to_word.py"
    exit /b 0
)
echo 未找到程序，请运行 tools\photo-to-word\build_exe.bat
pause
