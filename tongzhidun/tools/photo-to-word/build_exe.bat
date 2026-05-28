@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [1/3] 创建虚拟环境并安装依赖...
if not exist .venv (
    python -m venv .venv
)
call .venv\Scripts\activate.bat
python -m pip install -q --upgrade pip
pip install -q -r requirements.txt

echo [2/3] 打包 exe（无控制台窗口）...
pyinstaller --noconfirm --clean ^
  --onefile ^
  --windowed ^
  --name "PhotoLayout" ^
  --collect-all docx ^
  --collect-all pillow_heif ^
  --hidden-import layouts ^
  --hidden-import core ^
  --hidden-import settings ^
  photo_to_word.py

echo.
echo [3/3] 完成
copy /Y dist\PhotoLayout.exe PhotoLayout.exe
echo 可执行文件：PhotoLayout.exe（请双击此新版，勿用旧界面）
echo 将此 exe 发给他人即可使用（无需安装 Python）。
pause
