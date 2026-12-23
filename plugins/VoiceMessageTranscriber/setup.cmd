@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".venv\Scripts\python.exe" (
  where py.exe >nul 2>nul
  if errorlevel 1 (
    python -m venv .venv || goto fail
  ) else (
    py -3.12 -m venv .venv || goto fail
  )
)
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check --only-binary=:all: -r requirements.txt || goto fail
".venv\Scripts\python.exe" install_model.py || goto fail
pause
exit /b 0
:fail
echo Setup failed. Use 64-bit Python 3.12 and check the error above.
pause
exit /b 1
