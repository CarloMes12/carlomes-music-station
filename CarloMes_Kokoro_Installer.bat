@echo off
setlocal EnableExtensions
title Carlo.Mes Music Station - Installer Kokoro
color 0B
echo ==================================================
echo       CARLO.MES MUSIC STATION - INSTALLER
echo ==================================================
echo.
set "ROOT=%USERPROFILE%\CarloMes_Kokoro"
if not exist "%ROOT%" mkdir "%ROOT%" || goto fail
echo [1/5] Verifica Python 3.12...
call :findpython
if not defined PY (
    where winget >nul 2>&1 || goto fail
    winget install --id Python.Python.3.12 -e --source winget --accept-package-agreements --accept-source-agreements
    call :findpython
)
if not defined PY goto fail
echo [2/5] Preparazione ambiente Python...
if not exist "%ROOT%\venv\Scripts\python.exe" (
    "%PY%" -m venv "%ROOT%\venv" || goto fail
)
set "VP=%ROOT%\venv\Scripts\python.exe"
"%VP%" -c "import sys; assert sys.version_info[:2] == (3,12)" || goto fail
echo [3/5] Installazione librerie - attendere...
"%VP%" -m pip install --upgrade pip || goto fail
"%VP%" -m pip install "kokoro==0.9.4" soundfile "misaki[espeak]" fastapi uvicorn edge-tts || goto fail
echo [4/5] Download server Carlo.Mes...
curl.exe --fail --location --retry 3 --output "%ROOT%\music_station_server.py.new" "https://raw.githubusercontent.com/CarloMes12/carlomes-music-station/main/kokoro/music_station_server.py" || goto fail
move /y "%ROOT%\music_station_server.py.new" "%ROOT%\music_station_server.py" >nul || goto fail
echo [5/5] Download modello, prova voce e collegamento Chrome...
"%VP%" -u "%ROOT%\music_station_server.py" --install
if errorlevel 1 (
    echo Tentativo di installazione eSpeak NG...
    winget install --id eSpeak-NG.eSpeak-NG -e --source winget --accept-package-agreements --accept-source-agreements
    "%VP%" -u "%ROOT%\music_station_server.py" --install || goto fail
)
color 0A
echo.
echo ==================================================
echo       KOKORO SCARICATO E INSTALLATO!
echo       Ora puoi chiudere questa finestra.
echo       Apri DJ Control e premi Verifica Kokoro.
echo ==================================================
pause
exit /b 0

:findpython
set "PY="
for /f "delims=" %%P in ('py -3.12 -c "import sys; print(sys.executable)" 2^>nul') do set "PY=%%P"
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined PY if exist "%ProgramFiles%\Python312\python.exe" set "PY=%ProgramFiles%\Python312\python.exe"
exit /b 0

:fail
color 0C
echo.
echo Installazione non completata. Controlla gli errori qui sopra.
echo Non chiudere prima di aver salvato una foto dell'errore.
pause
exit /b 1
