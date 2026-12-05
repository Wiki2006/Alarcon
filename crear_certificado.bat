@echo off
title Servidor Local HTTPS Puerto 80
cd /d "%~dp0"
set "PATH=%PATH%;C:\Program Files\OpenSSL-Win64\bin;C:\wamp64\bin\apache\apache2.4.65\bin"
set "OPENSSL_CONF="
color 0A

echo [1/3] Generando certificados locales con OpenSSL...
openssl req -x509 -nodes -days 365 -newkey rsa:2048 -keyout server.key -out server.crt -subj "/CN=localhost"

if not exist server.key (
    echo.
    echo ========================================================
    echo ERROR: OpenSSL fallo al generar los certificados.
    echo ========================================================
    goto fin
)

echo.
echo [2/3] Certificados creados correctamente.
echo [3/3] Iniciando servidor seguro en puerto 443 para el puerto 80...
node server.js

:fin
pause