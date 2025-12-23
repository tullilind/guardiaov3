const express = require('express');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const cors = require('cors');
// MUDANÇA AQUI: Trocamos bcrypt por bcryptjs para não dar erro no Windows
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const XLSX = require('xlsx');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 40002;

// ==================================================================
// 1. CONFIGURAÇÕES
// ==================================================================

// Multer para upload de arquivos
const upload = multer({ 
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB
});

// Rate Limiting (Pode ajustar ou comentar se estiver atrapalhando testes)
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100, // Aumentei para facilitar testes
    message: { success: false, message: 'Muitas tentativas. Aguarde 15 minutos.' }
});

const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000, // Aumentei drasticamente para evitar bloqueio
    message: { success: false, message: 'Muitas requisições. Tente novamente em 15min' }
});

// ==================================================================
// SEÇÃO: SEGURANÇA E CORS (CORRIGIDA PARA PRIVATE NETWORK)
// ==================================================================

// Helmet configurado para permitir carregamento Cross-Origin
app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }, // Permite recursos de fora
    crossOriginEmbedderPolicy: false
}));

// 1. Middleware Manual de Cabeçalhos (CRÍTICO PARA O ERRO LOOPBACK)
// Isso deve vir ANTES do cors() e das rotas
app.use((req, res, next) => {
    // Permite qualquer origem
    res.header("Access-Control-Allow-Origin", req.headers.origin || "*");
    
    // Métodos permitidos
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
    
    // Cabeçalhos permitidos
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization, Access-Control-Allow-Private-Network");
    
    // ESTA É A CORREÇÃO PRINCIPAL PARA O ERRO "PRIVATE ADDRESS SPACE":
    res.header("Access-Control-Allow-Private-Network", "true");
    
    // Credenciais (opcional, mas bom ter se usar cookies/auth no futuro)
    res.header("Access-Control-Allow-Credentials", "true");

    // Se for preflight (OPTIONS), responde imediatamente com 200
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// 2. Configuração via pacote 'cors' (como backup)
app.use(cors({
    origin: true, // Reflete a origem da requisição
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Access-Control-Allow-Private-Network']
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Log de requisições
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} - Origin: ${req.headers.origin}`);
    next();
});

// ==================================================================
// 2. BANCO DE DADOS
// ==================================================================

let dbInstance = null;

async function getDb() {
    if (dbInstance) return dbInstance;

    const db = await open({
        filename: './dados.db',
        driver: sqlite3.Database
    });
    
    // Otimizações do SQLite
    await db.run('PRAGMA foreign_keys = ON;');
    await db.run('PRAGMA journal_mode = WAL;');
    await db.run('PRAGMA synchronous = NORMAL;');
    await db.run('PRAGMA cache_size = -64000;');
    await db.run('PRAGMA temp_store = MEMORY;');
    
    dbInstance = db;
    return dbInstance;
}

async function initDb() {
    const db = await getDb();
    console.log(">> Inicializando banco de dados...");

    // Tabela de usuários
    await db.exec(`
        CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT NOT NULL,
            data_nascimento TEXT,
            usuario TEXT UNIQUE NOT NULL,
            senha TEXT NOT NULL,
            email TEXT,
            celular TEXT,
            token TEXT,
            unidade TEXT,
            acesso_adm INTEGER DEFAULT 0,
            fun TEXT,
            ativo INTEGER DEFAULT 1,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_usuarios_usuario ON usuarios(usuario);
        CREATE INDEX IF NOT EXISTS idx_usuarios_ativo ON usuarios(ativo);
    `);

    // Tabela de clientes
    await db.exec(`
        CREATE TABLE IF NOT EXISTS clientes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT NOT NULL,
            data_nascimento TEXT,
            cpf TEXT UNIQUE NOT NULL,
            email TEXT,
            celular TEXT,
            cep TEXT,
            numero_casa TEXT,
            ref TEXT,
            sexo TEXT,
            foto_base64 TEXT,
            token TEXT,
            ativo INTEGER DEFAULT 1,
            created_at TEXT DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_clientes_cpf ON clientes(cpf);
        CREATE INDEX IF NOT EXISTS idx_clientes_nome ON clientes(nome);
    `);

    // Tabela de atendimentos
    await db.exec(`
        CREATE TABLE IF NOT EXISTS atendimentos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            requerimento TEXT UNIQUE NOT NULL,
            recepcionista TEXT,
            data_cadastro TEXT DEFAULT (datetime('now')),
            cod_paciente TEXT,
            nome_paciente TEXT NOT NULL,
            sexo TEXT,
            data_nascimento TEXT,
            rg TEXT,
            cpf TEXT,
            telefone TEXT,
            celular TEXT,
            email TEXT,
            fax TEXT,
            carteira_plano TEXT,
            carteira_validade TEXT,
            carteira_sus TEXT,
            uf TEXT,
            cidade TEXT,
            endereco TEXT,
            cep TEXT,
            prev_laudo TEXT,
            convenio TEXT,
            departamento TEXT,
            posto_coleta TEXT,
            setor TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_atendimentos_cpf ON atendimentos(cpf);
        CREATE INDEX IF NOT EXISTS idx_atendimentos_data ON atendimentos(data_cadastro);
        CREATE INDEX IF NOT EXISTS idx_atendimentos_requerimento ON atendimentos(requerimento);
    `);

    // Tabela de agendamentos
    await db.exec(`
        CREATE TABLE IF NOT EXISTS agendamento_domiciliar (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            id_cliente INTEGER NOT NULL,
            data_agendamento TEXT NOT NULL,
            hora_agendamento TEXT NOT NULL,
            rua TEXT,
            bairro TEXT,
            cidade TEXT,
            ref TEXT,
            cartao_desconto_plano TEXT,
            forma_pagamento TEXT,
            troco_para REAL,
            status_pagamento TEXT DEFAULT 'Pendente',
            taxa_deslocamento REAL DEFAULT 0,
            status TEXT DEFAULT 'Pendente',
            observacoes TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (id_cliente) REFERENCES clientes(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_agendamento_data ON agendamento_domiciliar(data_agendamento);
        CREATE INDEX IF NOT EXISTS idx_agendamento_status ON agendamento_domiciliar(status);
    `);

    // Tabela de arquivos
    await db.exec(`
        CREATE TABLE IF NOT EXISTS arquivos_agendamento (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            id_agendamento INTEGER NOT NULL,
            nome_arquivo TEXT NOT NULL,
            tipo_arquivo TEXT,
            dados_base64 TEXT NOT NULL,
            tamanho_kb INTEGER,
            created_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (id_agendamento) REFERENCES agendamento_domiciliar(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_arquivos_agendamento ON arquivos_agendamento(id_agendamento);
    `);

    // Tabela de fornecedores
    await db.exec(`
        CREATE TABLE IF NOT EXISTS fornecedores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome_empresa TEXT NOT NULL,
            cnpj TEXT UNIQUE NOT NULL,
            contato_nome TEXT,
            celular TEXT,
            email TEXT,
            endereco TEXT,
            ativo INTEGER DEFAULT 1,
            created_at TEXT DEFAULT (datetime('now'))
        );
    `);

    // Tabela de estoque
    await db.exec(`
        CREATE TABLE IF NOT EXISTS estoque (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome_produto TEXT NOT NULL,
            quantidade_atual INTEGER DEFAULT 0,
            quantidade_minima INTEGER DEFAULT 0,
            valor_unitario REAL DEFAULT 0,
            data_validade TEXT,
            lote TEXT,
            id_fornecedor INTEGER,
            updated_at TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (id_fornecedor) REFERENCES fornecedores(id)
        );
        CREATE INDEX IF NOT EXISTS idx_estoque_alerta ON estoque(quantidade_atual, quantidade_minima);
    `);

    // Tabela de pesquisa de qualidade
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pesquisa_qualidade (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            data_resposta TEXT DEFAULT (datetime('now')),
            unidade TEXT,
            convenio TEXT,
            avaliacao_tempo_espera INTEGER,
            avaliacao_recepcao INTEGER,
            avaliacao_coleta INTEGER,
            avaliacao_clareza_info INTEGER,
            avaliacao_prazo_entrega INTEGER,
            motivo_escolha TEXT,
            sugestoes_criticas TEXT,
            autoriza_contato INTEGER DEFAULT 0,
            nome_opcional TEXT,
            celular_opcional TEXT,
            email_opcional TEXT,
            id_cliente INTEGER,
            FOREIGN KEY (id_cliente) REFERENCES clientes(id)
        );
    `);

    // Tabela de log de importações
    await db.exec(`
        CREATE TABLE IF NOT EXISTS importacao_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            arquivo_nome TEXT NOT NULL,
            tipo_dados TEXT NOT NULL,
            total_linhas INTEGER,
            importados INTEGER,
            duplicados INTEGER,
            erros INTEGER,
            detalhes TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );
    `);

    // Tabela para dados importados do arquivo TESTE2_convertido.xlsx
    await db.exec(`
        CREATE TABLE IF NOT EXISTS importacao_teste2 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            OH_Codi TEXT,
            OH_DataEntr TEXT,
            OH_Medi TEXT,
            OH_Repa TEXT,
            OH_Unit TEXT,
            OH_Conv TEXT,
            OA_PresNume TEXT,
            OA_ProgAnal TEXT,
            OA_ProgImpe TEXT,
            TA_Desc TEXT,
            TA_Mneu TEXT,
            OH_StatAmmi TEXT,
            PA_Nome TEXT,
            PA_Cogn TEXT,
            TI_Prez TEXT,
            TI_PrezCost TEXT,
            TI_PrezTota TEXT,
            TI_Ch TEXT,
            TI_CodiConv TEXT,
            X_Arch TEXT,
            RM_Nome TEXT,
            RM_Cogn TEXT,
            RM_CodiRegi TEXT,
            PA_CartIden TEXT,
            RM_Perc TEXT,
            PA_Codi TEXT,
            X_EstadoAmostra TEXT,
            X_EstadoExame TEXT,
            OH_CashTota TEXT,
            OH_CashDisc TEXT,
            OH_CashPaym TEXT,
            OH_CashBala TEXT,
            OA_Anal TEXT,
            X_Camp TEXT,
            X_Barcode TEXT,
            Urgente TEXT,
            Departamento TEXT,
            OA_PrezTota TEXT,
            PA_Nasc TEXT
        );
    `);

    // Tabela para dados importados do arquivo de amostra
    await db.exec(`
        CREATE TABLE IF NOT EXISTS importacao_amostra (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            requerimento TEXT,
            recepcionista TEXT,
            data_cadastro TEXT,
            cod_paciente TEXT,
            nome TEXT,
            sexo TEXT,
            data_nasc TEXT,
            rg TEXT,
            cpf TEXT,
            telefone TEXT,
            celular TEXT,
            email TEXT,
            fax TEXT,
            carteira_plano TEXT,
            carteira_validade TEXT,
            carteira_sus TEXT,
            uf TEXT,
            cidade TEXT,
            endereco TEXT,
            cep TEXT,
            prev_laudo TEXT,
            convenio TEXT,
            departamento TEXT,
            pcoleta TEXT,
            setor TEXT
        );
    `);

    // Criar usuário admin padrão
    const adminExists = await db.get('SELECT id FROM usuarios WHERE usuario = ?', ['admin']);
    if (!adminExists) {
        const hashSenha = await bcrypt.hash('admin123', 10);
        await db.run(
            'INSERT INTO usuarios (nome, usuario, senha, acesso_adm, ativo) VALUES (?, ?, ?, ?, ?)',
            ['Administrador', 'admin', hashSenha, 1, 1]
        );
        console.log('✅ Usuário admin criado: admin/admin123');
    }

    console.log("✅ Banco inicializado!");
}

// ==================================================================
// 3. HELPERS
// ==================================================================

const Res = {
    ok: (res, data, msg = 'Sucesso') => 
        res.status(200).json({ success: true, message: msg, data }),
    
    created: (res, data, msg = 'Criado com sucesso') => 
        res.status(201).json({ success: true, message: msg, data }),
    
    error: (res, err, msg = 'Erro interno', code = 500) => {
        console.error(`❌ [ERROR] ${msg}:`, err?.message || err);
        res.status(code).json({ 
            success: false, 
            message: msg, 
            error: process.env.NODE_ENV === 'production' ? undefined : err?.message 
        });
    },
    
    badRequest: (res, msg) => 
        res.status(400).json({ success: false, message: msg }),
    
    notFound: (res, msg = 'Recurso não encontrado') => 
        res.status(404).json({ success: false, message: msg })
};

// Validação de CPF (CORRIGIDA - REMOVIDO 'let' DUPLICADO)
function validarCPF(cpf) {
    cpf = cpf.replace(/\D/g, '');
    if (cpf.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(cpf)) return false;
    
    let soma = 0;
    for (let i = 0; i < 9; i++) {
        soma += parseInt(cpf.charAt(i)) * (10 - i);
    }
    let resto = 11 - (soma % 11); // Primeira declaração (correto usar let)
    let digito1 = resto >= 10 ? 0 : resto;
    
    soma = 0;
    for (let i = 0; i < 10; i++) {
        soma += parseInt(cpf.charAt(i)) * (11 - i);
    }
    resto = 11 - (soma % 11); // MUDANÇA AQUI: Removido o 'let'
    let digito2 = resto >= 10 ? 0 : resto;
    
    return digito1 === parseInt(cpf.charAt(9)) && digito2 === parseInt(cpf.charAt(10));
}

// ==================================================================
// 4. ROTAS DE AUTENTICAÇÃO
// ==================================================================

app.get('/health', (req, res) => {
    res.json({ 
        status: 'online', 
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});

app.post('/auth/login', loginLimiter, async (req, res) => {
    try {
        const { usuario, senha } = req.body;
        
        console.log('🔥 Recebendo login:', { usuario, senhaLength: senha?.length });
        
        if (!usuario || !senha) {
            console.log('⚠️ Campos vazios');
            return Res.badRequest(res, 'Usuário e senha são obrigatórios');
        }

        if (senha.length < 6) {
            console.log('⚠️ Senha muito curta');
            return Res.badRequest(res, 'Senha deve ter no mínimo 6 caracteres');
        }
        
        const db = await getDb();
        
        const user = await db.get(
            'SELECT * FROM usuarios WHERE usuario = ? AND ativo = 1', 
            [usuario.trim().toLowerCase()]
        );
        
        if (!user) {
            console.log(`⚠️ Usuário não encontrado: ${usuario}`);
            return Res.badRequest(res, 'Usuário ou senha incorretos');
        }
        
        console.log(`🔍 Usuário encontrado: ${usuario}`);
        
        const senhaValida = await bcrypt.compare(senha, user.senha);
        
        if (!senhaValida) {
            console.log(`⚠️ Senha incorreta`);
            return Res.badRequest(res, 'Usuário ou senha incorretos');
        }
        
        console.log(`✅ Login bem-sucedido: ${usuario}`);
        
        await db.run(
            'UPDATE usuarios SET updated_at = datetime("now") WHERE id = ?',
            [user.id]
        );
        
        const { senha: _, ...userData } = user;
        
        Res.ok(res, userData, 'Login realizado com sucesso');
    } catch (err) {
        console.error('❌ Erro no login:', err);
        Res.error(res, err, 'Erro ao realizar login');
    }
});

// ==================================================================
// 5. ROTAS DE IMPORTAÇÃO
// ==================================================================

app.post('/importar/excel', upload.single('arquivo'), async (req, res) => {
    const db = await getDb();
    
    try {
        if (!req.file) {
            return Res.badRequest(res, 'Nenhum arquivo enviado');
        }

        const { tipo } = req.body;
        if (!['clientes', 'atendimentos'].includes(tipo)) {
            return Res.badRequest(res, 'Tipo inválido. Use: clientes ou atendimentos');
        }

        console.log(`📊 Importando ${tipo} do arquivo: ${req.file.originalname}`);

        const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const dados = XLSX.utils.sheet_to_json(sheet);

        const resultado = {
            total: dados.length,
            importados: 0,
            duplicados: 0,
            erros: 0,
            detalhes: []
        };

        // INICIA TRANSAÇÃO
        await db.run('BEGIN TRANSACTION');

        try {
            if (tipo === 'clientes') {
                for (const linha of dados) {
                    try {
                        const cpf = (linha.cpf || linha.CPF || '').toString().replace(/\D/g, '');
                        
                        if (!cpf || cpf.length !== 11) {
                            resultado.erros++;
                            resultado.detalhes.push(`CPF inválido: ${linha.nome || 'sem nome'}`);
                            continue;
                        }

                        const existe = await db.get('SELECT id FROM clientes WHERE cpf = ?', [cpf]);
                        if (existe) {
                            resultado.duplicados++;
                            continue;
                        }

                        await db.run(`
                            INSERT INTO clientes (nome, cpf, data_nascimento, celular, email, sexo, cep)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                        `, [
                            linha.nome || linha.Nome || '',
                            cpf,
                            linha.data_nascimento || linha['Data Nascimento'] || null,
                            linha.celular || linha.Celular || null,
                            linha.email || linha.Email || null,
                            linha.sexo || linha.Sexo || null,
                            linha.cep || linha.CEP || null
                        ]);

                        resultado.importados++;
                    } catch (err) {
                        resultado.erros++;
                        resultado.detalhes.push(`Erro na linha: ${err.message}`);
                    }
                }
            } else if (tipo === 'atendimentos') {
                for (const linha of dados) {
                    try {
                        const requerimento = (linha.requerimento || linha.Requerimento || '').toString().trim();

                        if (!requerimento) {
                            resultado.erros++;
                            resultado.detalhes.push(`Requerimento vazio`);
                            continue;
                        }

                        const nome_paciente = linha.nome_paciente || linha['Nome Paciente'] || linha.paciente || '';
                        const cpfLimpo = ((linha.cpf || linha.CPF || '') + '').replace(/\D/g, '');
                        const data_nascimento = linha.data_nascimento || linha['Data Nascimento'] || linha.nascimento || null;
                        const sexo = linha.sexo || linha.Sexo || null;
                        const telefone = linha.telefone || linha.Telefone || null;
                        const celular = linha.celular || linha.Celular || null;
                        const email = linha.email || linha.Email || null;
                        const endereco = linha.endereco || linha.Endereco || null;
                        const cidade = linha.cidade || linha.Cidade || null;
                        const uf = linha.uf || linha.UF || null;
                        const cep = linha.cep || linha.CEP || null;
                        const convenio = linha.convenio || linha.Convenio || null;
                        const departamento = linha.departamento || linha.Departamento || null;
                        const posto_coleta = linha.posto_coleta || linha['Posto Coleta'] || linha.unidade || null;
                        const setor = linha.setor || linha.Setor || null;
                        const data_cadastro = linha.data_cadastro || linha['Data Cadastro'] || new Date().toISOString();

                        const existente = await db.get('SELECT id FROM atendimentos WHERE requerimento = ?', [requerimento]);
                        
                        if (existente) {
                            await db.run(
                                `UPDATE atendimentos SET 
                                    nome_paciente = ?, cpf = ?, data_nascimento = ?, sexo = ?,
                                    telefone = ?, celular = ?, email = ?, endereco = ?, cidade = ?, uf = ?, cep = ?,
                                    convenio = ?, departamento = ?, posto_coleta = ?, setor = ?, data_cadastro = ?
                                 WHERE id = ?`,
                                [
                                    nome_paciente, cpfLimpo, data_nascimento, sexo,
                                    telefone, celular, email, endereco, cidade, uf, cep,
                                    convenio, departamento, posto_coleta, setor, data_cadastro,
                                    existente.id
                                ]
                            );
                            resultado.duplicados++;
                        } else {
                            await db.run(
                                `INSERT INTO atendimentos (
                                    requerimento, nome_paciente, cpf, data_nascimento, sexo,
                                    telefone, celular, email, endereco, cidade, uf, cep,
                                    convenio, departamento, posto_coleta, setor, data_cadastro
                                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                                [
                                    requerimento, nome_paciente, cpfLimpo, data_nascimento, sexo,
                                    telefone, celular, email, endereco, cidade, uf, cep,
                                    convenio, departamento, posto_coleta, setor, data_cadastro
                                ]
                            );
                            resultado.importados++;
                        }
                    } catch (err) {
                        resultado.erros++;
                        resultado.detalhes.push(`Erro: ${err.message}`);
                    }
                }
            }

            // COMMIT DA TRANSAÇÃO
            await db.run('COMMIT');
            console.log('✅ Transação confirmada no banco!');

            // Salva log de importação
            await db.run(`
                INSERT INTO importacao_logs (arquivo_nome, tipo_dados, total_linhas, importados, duplicados, erros, detalhes)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [
                req.file.originalname,
                tipo,
                resultado.total,
                resultado.importados,
                resultado.duplicados,
                resultado.erros,
                JSON.stringify(resultado.detalhes)
            ]);

            Res.ok(res, resultado, `Importação concluída: ${resultado.importados} registros salvos`);
        } catch (err) {
            // ROLLBACK EM CASO DE ERRO
            await db.run('ROLLBACK');
            console.error('❌ Rollback executado:', err);
            throw err;
        }
    } catch (err) {
        console.error('❌ Erro na importação:', err);
        Res.error(res, err, 'Erro ao importar arquivo');
    }
});

// ==================================================================
// IMPORTAÇÃO TESTE2
// ==================================================================

app.post('/importar/teste2', upload.single('arquivo'), async (req, res) => {
    const db = await getDb();
    
    try {
        if (!req.file) {
            return Res.badRequest(res, 'Nenhum arquivo enviado');
        }

        console.log('📊 Importando TESTE2:', req.file.originalname);

        const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const dados = XLSX.utils.sheet_to_json(sheet);

        // INICIA TRANSAÇÃO
        await db.run('BEGIN TRANSACTION');

        let importados = 0;
        const erros = [];

        try {
            for (const linha of dados) {
                try {
                    await db.run(
                        `INSERT INTO importacao_teste2 (
                            OH_Codi, OH_DataEntr, OH_Medi, OH_Repa, OH_Unit, OH_Conv,
                            OA_PresNume, OA_ProgAnal, OA_ProgImpe, TA_Desc, TA_Mneu,
                            OH_StatAmmi, PA_Nome, PA_Cogn, TI_Prez, TI_PrezCost,
                            TI_PrezTota, TI_Ch, TI_CodiConv, X_Arch, RM_Nome, RM_Cogn,
                            RM_CodiRegi, PA_CartIden, RM_Perc, PA_Codi, X_EstadoAmostra,
                            X_EstadoExame, OH_CashTota, OH_CashDisc, OH_CashPaym,
                            OH_CashBala, OA_Anal, X_Camp, X_Barcode, Urgente,
                            Departamento, OA_PrezTota, PA_Nasc
                        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
                        [
                            linha.OH_Codi || null, linha.OH_DataEntr || null, linha.OH_Medi || null,
                            linha.OH_Repa || null, linha.OH_Unit || null, linha.OH_Conv || null,
                            linha.OA_PresNume || null, linha.OA_ProgAnal || null, linha.OA_ProgImpe || null,
                            linha.TA_Desc || null, linha.TA_Mneu || null, linha.OH_StatAmmi || null,
                            linha.PA_Nome || null, linha.PA_Cogn || null, linha.TI_Prez || null,
                            linha.TI_PrezCost || null, linha.TI_PrezTota || null, linha.TI_Ch || null,
                            linha.TI_CodiConv || null, linha.X_Arch || null, linha.RM_Nome || null,
                            linha.RM_Cogn || null, linha.RM_CodiRegi || null, linha.PA_CartIden || null,
                            linha.RM_Perc || null, linha.PA_Codi || null, linha.X_EstadoAmostra || null,
                            linha.X_EstadoExame || null, linha.OH_CashTota || null, linha.OH_CashDisc || null,
                            linha.OH_CashPaym || null, linha.OH_CashBala || null, linha.OA_Anal || null,
                            linha.X_Camp || null, linha.X_Barcode || null, linha.Urgente || null,
                            linha.Departamento || null, linha.OA_PrezTota || null, linha.PA_Nasc || null
                        ]
                    );
                    importados++;
                } catch (erroLinha) {
                    erros.push(erroLinha.message);
                }
            }

            // COMMIT DA TRANSAÇÃO
            await db.run('COMMIT');
            console.log('✅ TESTE2 - Transação confirmada!');

            Res.ok(res, { 
                total: dados.length, 
                importados, 
                erros: erros.length 
            }, `TESTE2 importado: ${importados} registros salvos`);
        } catch (err) {
            await db.run('ROLLBACK');
            throw err;
        }
    } catch (err) {
        console.error('❌ Erro ao importar TESTE2:', err);
        Res.error(res, err, 'Erro ao importar TESTE2');
    }
});

// ==================================================================
// IMPORTAÇÃO AMOSTRA
// ==================================================================

app.post('/importar/amostra', upload.single('arquivo'), async (req, res) => {
    const db = await getDb();
    
    try {
        if (!req.file) {
            return Res.badRequest(res, 'Nenhum arquivo enviado');
        }

        console.log('📊 Importando AMOSTRA:', req.file.originalname);

        const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const dados = XLSX.utils.sheet_to_json(sheet);

        // INICIA TRANSAÇÃO
        await db.run('BEGIN TRANSACTION');

        let importados = 0;
        const erros = [];

        try {
            for (const linha of dados) {
                try {
                    const registro = {
                        requerimento: linha.Requerimento || linha.requerimento || null,
                        recepcionista: linha.Recepcionista || linha.recepcionista || null,
                        data_cadastro: linha.DataCadastro || linha.data_cadastro || null,
                        cod_paciente: linha.CodPaciente || linha.cod_paciente || null,
                        nome: linha.Nome || linha.nome || null,
                        sexo: linha.Sexo || linha.sexo || null,
                        data_nasc: linha.DataNasc || linha.data_nasc || null,
                        rg: linha.RG || linha.rg || null,
                        cpf: (linha.CPF || linha.cpf || '').toString().replace(/\D/g, '') || null,
                        telefone: linha.Telefone || linha.telefone || null,
                        celular: linha.Celular || linha.celular || null,
                        email: linha.eMail || linha.email || linha.Email || null,
                        fax: linha.Fax || linha.fax || null,
                        carteira_plano: linha.CarteiraPlano || linha.carteira_plano || null,
                        carteira_validade: linha.CarteiraValidade || linha.carteira_validade || null,
                        carteira_sus: linha.CarteiraSUS || linha.carteira_sus || null,
                        uf: linha.UF || linha.uf || null,
                        cidade: linha.Cidade || linha.cidade || null,
                        endereco: linha.Endereco || linha.endereco || null,
                        cep: (linha.CEP || linha.cep || '') ? (linha.CEP || linha.cep).toString() : null,
                        prev_laudo: linha.PrevLaudo || linha.prev_laudo || null,
                        convenio: linha.Convenio || linha.convenio || null,
                        departamento: linha.Departamento || linha.departamento || null,
                        pcoleta: linha.PColeta || linha.pcoleta || linha['Posto Coleta'] || null,
                        setor: linha.Setor || linha.setor || null
                    };

                    await db.run(
                        `INSERT INTO importacao_amostra (
                            requerimento, recepcionista, data_cadastro, cod_paciente,
                            nome, sexo, data_nasc, rg, cpf, telefone, celular, email,
                            fax, carteira_plano, carteira_validade, carteira_sus,
                            uf, cidade, endereco, cep, prev_laudo, convenio,
                            departamento, pcoleta, setor
                        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
                        [
                            registro.requerimento, registro.recepcionista, registro.data_cadastro,
                            registro.cod_paciente, registro.nome, registro.sexo, registro.data_nasc,
                            registro.rg, registro.cpf, registro.telefone, registro.celular,
                            registro.email, registro.fax, registro.carteira_plano,
                            registro.carteira_validade, registro.carteira_sus, registro.uf,
                            registro.cidade, registro.endereco, registro.cep, registro.prev_laudo,
                            registro.convenio, registro.departamento, registro.pcoleta, registro.setor
                        ]
                    );
                    importados++;
                } catch (erroLinha) {
                    erros.push(erroLinha.message);
                }
            }

            // COMMIT DA TRANSAÇÃO
            await db.run('COMMIT');
            console.log('✅ AMOSTRA - Transação confirmada!');

            Res.ok(res, { 
                total: dados.length, 
                importados, 
                erros: erros.length 
            }, `AMOSTRA importada: ${importados} registros salvos`);
        } catch (err) {
            await db.run('ROLLBACK');
            throw err;
        }
    } catch (err) {
        console.error('❌ Erro ao importar AMOSTRA:', err);
        Res.error(res, err, 'Erro ao importar arquivo de amostra');
    }
});

// ==================================================================
// ROTAS DE CONSULTA
// ==================================================================

app.get('/importar/logs', async (req, res) => {
    try {
        const db = await getDb();
        const logs = await db.all(`
            SELECT * FROM importacao_logs 
            ORDER BY created_at DESC 
            LIMIT 50
        `);
        Res.ok(res, logs);
    } catch (err) {
        Res.error(res, err);
    }
});

app.get('/teste2', async (req, res) => {
    const { busca, limit = 100, offset = 0 } = req.query;
    try {
        const db = await getDb();
        let query = 'SELECT * FROM importacao_teste2 WHERE 1=1';
        const params = [];

        if (busca) {
            query += ' AND (PA_Nome LIKE ? OR OH_Codi LIKE ? OR TA_Desc LIKE ? OR Departamento LIKE ?)';
            const like = `%${busca}%`;
            params.push(like, like, like, like);
        }

        query += ' ORDER BY OH_DataEntr DESC LIMIT ? OFFSET ?';
        params.push(parseInt(limit), parseInt(offset));

        const dados = await db.all(query, params);
        Res.ok(res, dados, 'Registros de TESTE2 recuperados');
    } catch (err) {
        Res.error(res, err, 'Erro ao listar registros de TESTE2');
    }
});

app.delete('/teste2', async (req, res) => {
    try {
        const db = await getDb();
        const result = await db.run('DELETE FROM importacao_teste2');
        const removidos = result.changes || 0;
        Res.ok(res, { removidos }, `Tabela TESTE2 zerada: ${removidos} registros removidos`);
    } catch (err) {
        Res.error(res, err, 'Erro ao zerar tabela TESTE2');
    }
});

app.get('/amostras', async (req, res) => {
    const { busca, limit = 100, offset = 0 } = req.query;
    try {
        const db = await getDb();
        let query = 'SELECT * FROM importacao_amostra WHERE 1=1';
        const params = [];

        if (busca) {
            query += ' AND (nome LIKE ? OR cpf LIKE ? OR requerimento LIKE ? OR pcoleta LIKE ? OR departamento LIKE ?)';
            const like = `%${busca}%`;
            params.push(like, like, like, like, like);
        }

        query += ' ORDER BY data_cadastro DESC LIMIT ? OFFSET ?';
        params.push(parseInt(limit), parseInt(offset));

        const dados = await db.all(query, params);
        Res.ok(res, dados, 'Registros de amostra recuperados');
    } catch (err) {
        Res.error(res, err, 'Erro ao listar registros de amostra');
    }
});

app.delete('/amostras', async (req, res) => {
    try {
        const db = await getDb();
        const result = await db.run('DELETE FROM importacao_amostra');
        const removidos = result.changes || 0;
        Res.ok(res, { removidos }, `Tabela de amostra zerada: ${removidos} registros removidos`);
    } catch (err) {
        Res.error(res, err, 'Erro ao zerar tabela de amostra');
    }
});

// ==================================================================
// 6. ROTAS DE USUÁRIOS
// ==================================================================

app.post('/usuarios', async (req, res) => {
    const { nome, usuario, senha, email, celular, unidade, acesso_adm, fun } = req.body;
    
    if (!nome || !usuario || !senha) {
        return Res.badRequest(res, 'Campos obrigatórios: nome, usuario, senha');
    }

    if (senha.length < 6) {
        return Res.badRequest(res, 'Senha deve ter no mínimo 6 caracteres');
    }
    
    try {
        const db = await getDb();
        const hashSenha = await bcrypt.hash(senha, 10);

        const result = await db.run(
            `INSERT INTO usuarios (nome, usuario, senha, email, celular, unidade, acesso_adm, fun) 
             VALUES (?,?,?,?,?,?,?,?)`,
            [nome, usuario.trim().toLowerCase(), hashSenha, email, celular, unidade, acesso_adm || 0, fun]
        );
        
        Res.created(res, { id: result.lastID });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return Res.badRequest(res, 'Usuário já cadastrado');
        }
        Res.error(res, err, 'Erro ao cadastrar usuário');
    }
});

app.get('/usuarios', async (req, res) => {
    try {
        const db = await getDb();
        const usuarios = await db.all(
            'SELECT id, nome, usuario, email, celular, unidade, acesso_adm, fun, ativo FROM usuarios WHERE ativo = 1'
        );
        Res.ok(res, usuarios);
    } catch (err) {
        Res.error(res, err);
    }
});

// ==================================================================
// 7. ROTAS DE CLIENTES
// ==================================================================

app.post('/clientes', async (req, res) => {
    const { nome, cpf, data_nascimento, celular, email, cep, numero_casa, ref, sexo, foto_base64 } = req.body;
    
    if (!nome || !cpf) {
        return Res.badRequest(res, 'Nome e CPF são obrigatórios');
    }

    const cpfLimpo = cpf.replace(/\D/g, '');
    if (!validarCPF(cpfLimpo)) {
        return Res.badRequest(res, 'CPF inválido');
    }
    
    try {
        const db = await getDb();
        
        const result = await db.run(
            `INSERT INTO clientes (nome, cpf, data_nascimento, celular, email, cep, numero_casa, ref, sexo, foto_base64) 
             VALUES (?,?,?,?,?,?,?,?,?,?)`,
            [nome, cpfLimpo, data_nascimento, celular, email, cep, numero_casa, ref, sexo, foto_base64]
        );
        
        Res.created(res, { id: result.lastID });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return Res.badRequest(res, 'CPF já cadastrado');
        }
        Res.error(res, err, 'Erro ao cadastrar cliente');
    }
});

app.get('/clientes', async (req, res) => {
    const { busca, limit = 50, offset = 0 } = req.query;
    
    try {
        const db = await getDb();
        let query = 'SELECT * FROM clientes WHERE ativo = 1';
        const params = [];
        
        if (busca) {
            query += ' AND (nome LIKE ? OR cpf LIKE ?)';
            params.push(`%${busca}%`, `%${busca}%`);
        }
        
        query += ' ORDER BY nome LIMIT ? OFFSET ?';
        params.push(parseInt(limit), parseInt(offset));
        
        const clientes = await db.all(query, params);
        Res.ok(res, clientes);
    } catch (err) {
        Res.error(res, err);
    }
});

// ==================================================================
// 8. ROTAS DE ATENDIMENTOS
// ==================================================================

app.post('/atendimentos', async (req, res) => {
    const { requerimento, nome_paciente, cpf } = req.body;
    
    if (!requerimento || !nome_paciente) {
        return Res.badRequest(res, 'Requerimento e nome do paciente são obrigatórios');
    }
    
    try {
        const db = await getDb();
        
        const result = await db.run(`
            INSERT INTO atendimentos (
                requerimento, nome_paciente, cpf, data_nascimento, sexo,
                telefone, celular, email, endereco, cidade, uf, cep,
                convenio, departamento, posto_coleta, setor
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            requerimento, nome_paciente,
            req.body.cpf || null, req.body.data_nascimento || null, req.body.sexo || null,
            req.body.telefone || null, req.body.celular || null, req.body.email || null,
            req.body.endereco || null, req.body.cidade || null, req.body.uf || null,
            req.body.cep || null, req.body.convenio || null, req.body.departamento || null,
            req.body.posto_coleta || null, req.body.setor || null
        ]);
        
        Res.created(res, { id: result.lastID });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return Res.badRequest(res, 'Requerimento já cadastrado');
        }
        Res.error(res, err, 'Erro ao cadastrar atendimento');
    }
});

app.get('/atendimentos', async (req, res) => {
    const { busca, limit = 100, offset = 0 } = req.query;

    try {
        const db = await getDb();
        let query = 'SELECT * FROM atendimentos WHERE 1=1';
        const params = [];

        if (busca) {
            query += ' AND (nome_paciente LIKE ? OR cpf LIKE ? OR requerimento LIKE ? OR departamento LIKE ? OR posto_coleta LIKE ? OR cidade LIKE ? OR setor LIKE ?)';
            const like = `%${busca}%`;
            params.push(like, like, like, like, like, like, like);
        }

        query += ' ORDER BY data_cadastro DESC LIMIT ? OFFSET ?';
        params.push(parseInt(limit), parseInt(offset));

        const atendimentos = await db.all(query, params);
        Res.ok(res, atendimentos);
    } catch (err) {
        Res.error(res, err);
    }
});

// ==================================================================
// 9. ROTAS DE DASHBOARD
// ==================================================================

app.get('/dashboard/resumo', async (req, res) => {
    try {
        const db = await getDb();
        
        const [totalClientes, totalAgendamentos, totalUsuarios, totalAtendimentos] = await Promise.all([
            db.get('SELECT COUNT(*) as total FROM clientes WHERE ativo = 1'),
            db.get('SELECT COUNT(*) as total FROM agendamento_domiciliar WHERE status != "Cancelado"'),
            db.get('SELECT COUNT(*) as total FROM usuarios WHERE ativo = 1'),
            db.get('SELECT COUNT(*) as total FROM atendimentos')
        ]);
        
        Res.ok(res, {
            clientes: totalClientes.total,
            agendamentos: totalAgendamentos.total,
            usuarios: totalUsuarios.total,
            atendimentos: totalAtendimentos.total
        });
    } catch (err) {
        Res.error(res, err);
    }
});

// ==================================================================
// 10. TRATAMENTO DE ERROS
// ==================================================================

app.use((req, res) => {
    Res.notFound(res, 'Rota não encontrada');
});

app.use((err, req, res, next) => {
    console.error('❌ Erro não tratado:', err);
    Res.error(res, err, 'Erro interno do servidor');
});

// ==================================================================
// 11. GRACEFUL SHUTDOWN
// ==================================================================

process.on('SIGTERM', async () => {
    console.log('🛑 Encerrando servidor...');
    if (dbInstance) {
        await dbInstance.close();
    }
    process.exit(0);
});

// ==================================================================
// 12. INICIALIZAÇÃO
// ==================================================================

// MUDANÇA: Ouvindo em 0.0.0.0 para garantir acesso externo
initDb().then(() => {
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`\n🚀 API RODANDO: http://0.0.0.0:${PORT}`);
        console.log(`📊 Health Check: http://localhost:${PORT}/health`);
        console.log(`🔐 Usuário padrão: admin / admin123`);
        console.log(`🔥 Importação: POST /importar/excel`);
        console.log(`🔥 Importação TESTE2: POST /importar/teste2`);
        console.log(`🔥 Importação AMOSTRA: POST /importar/amostra`);
        console.log(`🔒 Segurança: PRIVATE NETWORK ACCESS ENABLED`);
        console.log(`⚡ Performance: SQLite WAL + Cache + Transações\n`);
    });
}).catch(err => {
    console.error('❌ Erro fatal ao iniciar:', err);
    process.exit(1);
});