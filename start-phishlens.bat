@echo off
rem PhishLens launcher: double-click to start the site and open it in Google Chrome.
rem Keep this window open while you use the site. Closing it stops the site.
setlocal
title PhishLens
cd /d "%~dp0"
if not defined PHISHLENS_PORT set "PHISHLENS_PORT=3000"
set "URL=http://127.0.0.1:%PHISHLENS_PORT%"

rem Find Google Chrome. If it is not installed, the default browser is used.
set "CHROME="
if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo  Node.js is not installed.
  echo  Install it from https://nodejs.org  then double-click this again.
  echo.
  pause
  exit /b 1
)

rem 1) Already running? Just open the browser.
powershell -NoProfile -Command "try { $r = Invoke-WebRequest '%URL%' -UseBasicParsing -TimeoutSec 3; if ($r.Content -cmatch '<title>PhishLens') { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 (
  echo  PhishLens is already running. Opening %URL% ...
  if not defined PHISHLENS_NO_BROWSER call :open
  ping -n 4 127.0.0.1 >nul
  exit /b 0
)

rem 2) First run: install the libraries.
if not exist "node_modules\next" (
  echo  First run: installing libraries, please wait ...
  call npm install
  if errorlevel 1 goto fail
)

rem 3) Build the site if it was never built or the code changed since the last build.
powershell -NoProfile -Command "$b = '.next\BUILD_ID'; if (-not (Test-Path $b)) { exit 1 }; $t = (Get-Item $b).LastWriteTime; $newer = Get-ChildItem src, next.config.ts, package.json -Recurse -File | Where-Object { $_.LastWriteTime -gt $t }; if ($newer) { exit 1 } else { exit 0 }"
if errorlevel 1 (
  echo  Preparing the site, this takes about a minute the first time ...
  call npm run build
  if errorlevel 1 goto fail
)

rem 4) Open Chrome as soon as the site answers.
if not defined PHISHLENS_NO_BROWSER start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 90; $i++) { try { Invoke-WebRequest '%URL%' -UseBasicParsing -TimeoutSec 2 | Out-Null; if ($env:CHROME) { Start-Process $env:CHROME $env:URL } else { Start-Process $env:URL }; break } catch { Start-Sleep -Seconds 1 } }"

echo.
echo  ==========================================================
echo    PhishLens is running at %URL%
echo    Keep this window open. Close it to stop the site.
echo  ==========================================================
echo.
call npx next start -H 127.0.0.1 -p %PHISHLENS_PORT%
if errorlevel 1 goto fail
exit /b 0

:open
if defined CHROME (start "" "%CHROME%" "%URL%") else (start "" "%URL%")
exit /b 0

:fail
echo.
echo  Something went wrong (see the messages above).
echo  If port %PHISHLENS_PORT% is used by another program, close it and try again.
echo.
pause
exit /b 1
