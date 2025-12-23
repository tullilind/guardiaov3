@echo off
setlocal
title AR Solus - Iniciador e Reparador
color 0B

echo.
echo =================================================================
echo.
echo      AAA   RRRRR      SSSS   OOO   L      U   U   SSSS
echo     A   A  R   R     S      O   O  L      U   U  S
echo     AAAAA  RRRRR      SSS   O   O  L      U   U   SSS
echo     A   A  R  R          S  O   O  L      U   U      S
echo     A   A  R   R     SSSS    OOO   LLLLL   UUU   SSSS
echo.
echo          SISTEMA DE GESTAO LABORATORIAL E ESTOQUE
echo =================================================================
echo.

:: --- 1. CORRECAO CRITICA DO AMBIENTE NPM (O Erro que voce mandou) ---
echo [1/4] Verificando ambiente Windows (NPM Fix)...
if not exist "%APPDATA%\npm" (
    echo     - Criando pasta de configuracao ausente...
    md "%APPDATA%\npm"
)
echo     - Ambiente verificado.

:: --- 2. INICIANDO API (BANCO DE DADOS) ---
echo.
echo [2/4] Iniciando API (Banco de Dados)...

if not exist "banco_dados" (
    echo [ERRO FATAL] A pasta 'banco_dados' nao existe!
    pause
    exit
)

cd banco_dados
:: Instala dependencias da API. Se package.json existir, usa npm install; se nao, instala modulos essenciais
if exist "package.json" (
    if not exist "node_modules" (
        echo     - Instalando dependencias da API pelo package.json...
        call npm install
        if %errorlevel% neq 0 (
            echo [ERRO] Falha ao instalar dependencias da API. Verifique sua internet.
            pause
            exit
        )
    )
) else (
    echo     - Arquivo package.json nao encontrado. Instalando dependencias essenciais...
    call npm install express sqlite3 sqlite cors bcrypt helmet express-rate-limit multer xlsx
    if %errorlevel% neq 0 (
        echo [ERRO] Falha ao instalar modulos essenciais. Verifique sua internet.
        pause
        exit
    )
)

:: Inicia a API em nova janela visivel (sem /min para ver erros)
start "AR Solus - API" cmd /k "node server.js"
cd ..

:: --- 3. INICIANDO INTERFACE VISUAL ---
echo.
echo [3/4] Iniciando Interface...

if exist "interface" (
    cd interface
    rem Se houver package.json, trata como projeto de front‑end
    if exist "package.json" (
        if not exist "node_modules" (
            echo     - Instalando dependencias da Interface...
            call npm install
            if %errorlevel% neq 0 (
                echo [ERRO] Falha ao instalar dependencias da Interface. Tente rodar 'npm cache clean --force'.
                pause
                exit
            )
        )
        echo     - Subindo servidor visual (npm start)...
        start "AR Solus - Interface" cmd /k "npm start"
        cd ..
    ) else (
        rem Sem package.json: servir conteudo estatico via http-server na porta 40001
        echo [INFO] Nenhum package.json encontrado na pasta 'interface'. Servindo arquivos estaticos na porta 40001...
        start "AR Solus - Interface" cmd /k "npx http-server -p 40001"
        cd ..
    )
) else (
    echo [AVISO] A pasta 'interface' nao existe. Pulando etapa da Interface.
)

:: --- 4. FINALIZANDO ---
echo.
echo [4/4] Abrindo navegador...
echo.
echo     Aguardando 10 segundos para os servidores subirem...
timeout /t 10 >nul

start http://localhost:40001

echo =================================================================
echo    SISTEMA INICIADO!
echo.
echo    - Se as outras janelas pretas estiverem abertas, deu certo.
echo    - Se alguma janela fechou ou mostrou erro vermelho, leia o erro nela.
echo =================================================================
echo.
pause