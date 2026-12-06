"""Run on the target OS, after installing backend/requirements.txt."""
import subprocess
import sys
from pathlib import Path
root = Path(__file__).resolve().parent.parent
subprocess.run([sys.executable, '-m', 'PyInstaller', '--noconfirm', '--clean', '--onedir', '--name', 'crate-relay-core', '--paths', str(root/'backend'), '--distpath', str(root/'build/python'), '--workpath', str(root/'build/pyinstaller'), '--specpath', str(root/'build'), str(root/'backend/service.py')], check=True, cwd=root)
