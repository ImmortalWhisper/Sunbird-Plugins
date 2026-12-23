@echo off
setlocal
cd /d "%~dp0"
if not exist dist mkdir dist
set FLAGS=/nologo /std:c++20 /EHsc /W4 /O2 /MT /guard:cf
set LIBS=mfplay.lib mfuuid.lib ole32.lib user32.lib gdi32.lib
cl %FLAGS% /LD native\player.cpp /Fo:dist\player.obj /Fe:dist\pip.dll /link /Brepro /guard:cf %LIBS% || exit /b 1
if exist native\test.cpp cl %FLAGS% native\test.cpp /Fo:dist\test.obj /Fe:dist\test.exe /link %LIBS% || exit /b 1
