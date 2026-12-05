@echo off
REM ============================================================
REM  INSTALA LA TAREA PROGRAMADA DE MANTENIMIENTO
REM  Ejecuta la revision todos los dias a las 03:00; el propio
REM  sistema solo mueve la base de datos cuando pasan 5 dias.
REM
REM  Ejecutar este archivo con clic derecho > "Ejecutar como
REM  administrador" (la primera vez).
REM ============================================================
setlocal

set "SCRIPT=%~dp0tarea_mantenimiento_5dias.bat"
set "HORA=03:00"
if not "%~1"=="" set "HORA=%~1"

echo Creando tarea programada "Alarcon_Mantenimiento_DB"...
schtasks /Create /TN "Alarcon_Mantenimiento_DB" /SC DAILY /ST %HORA% /F /TR "\"%SCRIPT%\""

if errorlevel 1 (
    echo.
    echo No se pudo crear la tarea. Ejecuta este archivo como administrador.
    pause
    exit /b 1
)

REM Permitir que la tarea se ejecute con bateria y recupere ejecuciones perdidas.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = Get-ScheduledTask -TaskName 'Alarcon_Mantenimiento_DB'; $t.Settings.DisallowStartIfOnBatteries = $false; $t.Settings.StopIfGoingOnBatteries = $false; $t.Settings.StartWhenAvailable = $true; Set-ScheduledTask -TaskName 'Alarcon_Mantenimiento_DB' -Settings $t.Settings | Out-Null" >nul 2>&1

echo.
echo Tarea creada correctamente. Se ejecutara todos los dias a las %HORA%.
echo El mantenimiento real de la base de datos se hara cada 5 dias.
echo.
pause
exit /b 0
