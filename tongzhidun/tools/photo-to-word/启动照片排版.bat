@echo off
chcp 65001 >nul
cd /d "%~dp0"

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

echo 未找到程序。请先双击 build_exe.bat 打包。
pause
