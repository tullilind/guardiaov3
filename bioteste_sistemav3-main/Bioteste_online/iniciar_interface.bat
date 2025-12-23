@echo off
rem Script para subir o servidor da pasta Interface
rem Navega até a pasta 'interface' relativa à localização deste script
if not exist "interface" (
    echo [ERRO] A pasta 'interface' nao existe no diretório atual.
    pause
    exit /b 1
)
cd interface

rem Se houver um package.json, assume que é um projeto Node/React/Vue e usa npm start
if exist "package.json" (
    echo [INFO] Executando 'npm start' na pasta interface...
    call npm start
) else (
    rem Sem package.json: usa http-server via npx para servir arquivos estaticos
    echo [INFO] Nenhum package.json encontrado. Servindo arquivos estáticos na porta 40001...
    npx http-server -p 40001
)

pause