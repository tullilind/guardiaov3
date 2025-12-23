@echo off
setlocal
cd /d "%~dp0"
title SISTEMA BIOTESTE - AUTO REPARO E INICIALIZACAO
color 0F

:INICIO
cls
echo.
echo ============================================================
echo      SISTEMA BIOTESTE - GERENCIADOR DE INICIALIZACAO
echo ============================================================
echo.

REM ------------------------------------------------------------
REM 1. VERIFICAR NODE.JS
REM ------------------------------------------------------------
echo [1/4] Verificando instalacao do Node.js...
where node >nul 2>&1
if %errorlevel% neq 0 (
    color 0C
    echo.
    echo [ERRO CRITICO] O Node.js nao foi encontrado no seu computador.
    echo Por favor, instale em: https://nodejs.org/
    echo.
    pause
    exit
)
echo    - Node.js detectado com sucesso.

REM ------------------------------------------------------------
REM 2. GARANTIR DEPENDENCIAS (CRIAR PACKAGE.JSON)
REM ------------------------------------------------------------
echo [2/4] Verificando lista de dependencias...

REM Recria o arquivo para garantir que o CORS e BCRYPTJS estao la
call :GERAR_JSON
echo    - Arquivo package.json atualizado/verificado.

REM ------------------------------------------------------------
REM 3. INSTALAR BIBLIOTECAS
REM ------------------------------------------------------------
echo [3/4] Instalando/Atualizando bibliotecas...
echo.
echo    ... Aguarde, isso pode levar alguns segundos ...
echo.

if not exist "node_modules" (
    call npm install --loglevel=error
) else (
    REM Se ja existe, vamos garantir apenas as criticas para ser mais rapido
    call npm install cors bcryptjs express --save --loglevel=error
)

echo.
echo    - Bibliotecas prontas.

REM ------------------------------------------------------------
REM 4. RODAR O SERVIDOR
REM ------------------------------------------------------------
:RODAR
cls
color 0A
echo.
echo ============================================================
echo                 SERVIDOR ONLINE
echo ============================================================
echo.
echo  STATUS: TENTANDO INICIAR...
echo  URL:    http://localhost:40002
echo.
echo  NOTA: Se der erro abaixo, leia a mensagem em vermelho.
echo ============================================================
echo.

if not exist "server.js" (
    color 0C
    echo [ERRO] O arquivo 'server.js' nao existe nesta pasta!
    echo Certifique-se de que o arquivo .BAT esta junto com o server.js
    pause
    goto INICIO
)

REM Executa o servidor
node server.js

REM ============================================================
REM SE O CODIGO CHEGAR AQUI, O SERVIDOR CAIU/DEU ERRO
REM ============================================================
color 0C
echo.
echo ============================================================
echo            O SERVIDOR PAROU DE RODAR
echo ============================================================
echo.
echo POSSIVEIS CAUSAS:
echo 1. Erro no codigo do server.js (Ex: 'let resto' duplicado)
echo 2. Porta 40002 ja esta em uso
echo.
echo Leia o erro acima para corrigir.
echo.
echo Pressione qualquer tecla para tentar reiniciar...
pause >nul
goto INICIO

REM ============================================================
REM FUNCAO PARA CRIAR O PACKAGE.JSON CORRETO
REM ============================================================
:GERAR_JSON
echo { > package.json
echo   "name": "bioteste-sistema", >> package.json
echo   "version": "1.0.0", >> package.json
echo   "description": "Servidor Bioteste", >> package.json
echo   "main": "server.js", >> package.json
echo   "scripts": { "start": "node server.js" }, >> package.json
echo   "dependencies": { >> package.json
echo     "bcryptjs": "^2.4.3", >> package.json
echo     "cors": "^2.8.5", >> package.json
echo     "express": "^4.18.2", >> package.json
echo     "express-rate-limit": "^7.1.5", >> package.json
echo     "helmet": "^7.1.0", >> package.json
echo     "multer": "^1.4.5-lts.1", >> package.json
echo     "sqlite": "^5.0.1", >> package.json
echo     "sqlite3": "^5.1.6", >> package.json
echo     "xlsx": "^0.18.5" >> package.json
echo   } >> package.json
echo } >> package.json
exit /b