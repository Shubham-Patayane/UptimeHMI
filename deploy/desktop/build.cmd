@echo off
REM Build UptimeHMI with Nuitka (native compile) -> dist_nuitka\UptimeHMI.exe
REM
REM Prerequisites (in .venv). The short temp path avoids the Windows 260-character limit while Nuitka builds:
REM   $env:TEMP='C:\t'; $env:TMP='C:\t'; uv sync; uv pip install --cache-dir C:\t\uv nuitka==4.4.4 ordered-set zstandard
REM   (or: .\.venv\Scripts\python.exe -m pip install nuitka ordered-set zstandard)
REM
REM Usage:
REM   .\deploy\desktop\build.cmd
REM Faster, for a PC with memory to spare (4 files at once need about 16 GB):
REM   $env:UPTIME_HMI_BUILD_JOBS = "4"
REM Optionally override Python:
REM   $env:UPTIME_HMI_RELEASE_PY = "C:\path\to\.venv\Scripts\python.exe"
REM   .\deploy\desktop\build.cmd
setlocal EnableDelayedExpansion
cd /d "%~dp0..\.."

if not defined UPTIME_HMI_RELEASE_PY set "PY=%CD%\.venv\Scripts\python.exe"
if defined UPTIME_HMI_RELEASE_PY set "PY=%UPTIME_HMI_RELEASE_PY%"
if not exist "%PY%" (
  echo ERROR: Python not found at %PY%
  exit /b 1
)

"%PY%" -m nuitka --version
if errorlevel 1 (
  echo ERROR: Nuitka is not installed in .venv. Run: uv pip install nuitka ordered-set zstandard
  exit /b 1
)
"%PY%" -c "import webview, clr"
if errorlevel 1 (
  echo ERROR: pywebview is not installed in .venv. Run: uv sync
  exit /b 1
)

echo.
echo === 1/3 React UI ===
pushd frontend
call npx -y pnpm@9.15.9 install --frozen-lockfile
if errorlevel 1 exit /b 1
call npx -y pnpm@9.15.9 build
if errorlevel 1 exit /b 1
cd /d "%~dp0..\.."

echo.
echo === 2/3 Nuitka compile (slow: the first run can take an hour or more) ===
REM Nuitka refuses --mingw64 on Python 3.13+ unless the experimental flag is given. A build with
REM the MinGW64 that Nuitka downloads works. Remove the flag if Nuitka drops the check.
REM The plugin keeps the huge generated OPC UA modules as bytecode: gcc runs out of memory on them.
REM One file compiles at a time unless UPTIME_HMI_BUILD_JOBS asks for more.
set "MEMORY=--low-memory"
if defined UPTIME_HMI_BUILD_JOBS set "MEMORY=--jobs=%UPTIME_HMI_BUILD_JOBS%"
echo Compiling with %MEMORY%
"%PY%" -m nuitka ^
  --onefile ^
  %MEMORY% ^
  --lto=no ^
  --mingw64 ^
  --experimental=force-mingw64 ^
  --assume-yes-for-downloads ^
  --windows-console-mode=disable ^
  --user-plugin=deploy\desktop\nuitka_plugin.py ^
  --windows-icon-from-ico=backend\station\client\uptime_hmi.ico ^
  --output-dir=dist_nuitka ^
  --output-filename=UptimeHMI.exe ^
  --remove-output ^
  --include-package=station ^
  --include-package=simulators ^
  --include-package-data=station ^
  --include-data-files=contracts\layout.json=station/contracts/layout.json ^
  --include-data-files=contracts\widget-cards.json=station/contracts/widget-cards.json ^
  --include-module=webview.platforms.winforms ^
  --include-module=webview.platforms.edgechromium ^
  --nofollow-import-to=webview.platforms.android ^
  --nofollow-import-to=webview.platforms.cocoa ^
  --nofollow-import-to=webview.platforms.gtk ^
  --nofollow-import-to=webview.platforms.qt ^
  --include-package-data=webview ^
  --include-package-data=pythonnet ^
  --include-package-data=clr_loader ^
  --include-package=uvicorn ^
  --include-package=fastapi ^
  --include-package=starlette ^
  --include-package=anyio ^
  --include-package=httpx ^
  --include-package=httptools ^
  --include-package=websockets ^
  --include-package=asyncua ^
  --include-data-dir=frontend\apps\hmi\dist=dist ^
  --include-data-files=LICENSE=LICENSE.txt ^
  --include-data-files=NOTICE=NOTICE.txt ^
  deploy\desktop\entry.py
if errorlevel 1 (
  echo ERROR: Nuitka build failed. Copy the last ~40 lines of output for review.
  exit /b 1
)

echo.
echo === 3/3 Verify ===
if not exist "dist_nuitka\UptimeHMI.exe" (
  echo ERROR: dist_nuitka\UptimeHMI.exe not found.
  exit /b 1
)
REM Pass these two on together with the exe.
copy /y LICENSE dist_nuitka\LICENSE.txt >nul
if errorlevel 1 exit /b 1
copy /y NOTICE dist_nuitka\NOTICE.txt >nul
if errorlevel 1 exit /b 1
echo Built: dist_nuitka\UptimeHMI.exe
echo Test it on a dev PC before any release.
endlocal
