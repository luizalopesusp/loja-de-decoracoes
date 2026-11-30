

BEGIN;

DROP VIEW IF EXISTS vw_estoque;

DROP TABLE IF EXISTS
    visita,
    veiculo,
    item_venda,
    venda,
    compra,
    produto_pronta_entrega,
    produto_sob_medida,
    produto,
    cliente,
    escala_horaria,
    funcionario,
    fornecedor
CASCADE;

CREATE TABLE fornecedor (
    cnpj VARCHAR(14) PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    telefone VARCHAR(20) NOT NULL,
    CONSTRAINT chk_fornecedor_cnpj
        CHECK (cnpj ~ '^[0-9]{14}$')
);

CREATE TABLE funcionario (
    cpf VARCHAR(11) PRIMARY KEY,
    nome_completo VARCHAR(150) NOT NULL,
    salario NUMERIC(10,2) NOT NULL,
    funcao VARCHAR(20) NOT NULL,
    cnh VARCHAR(20) UNIQUE,
    login VARCHAR(100) UNIQUE,
    senha_hash VARCHAR(255),
    
    CONSTRAINT chk_funcionario_credenciais
        CHECK ((login IS NULL) = (senha_hash IS NULL)),
    CONSTRAINT chk_funcionario_cpf
        CHECK (cpf ~ '^[0-9]{11}$'),
    CONSTRAINT chk_funcionario_salario
        CHECK (salario >= 0),
    CONSTRAINT chk_funcionario_funcao
        CHECK (funcao IN ('Vendedor', 'Costureiro', 'Instalador', 'Gestor'))
);


CREATE TABLE escala_horaria (
    cpf_funcionario VARCHAR(11) NOT NULL REFERENCES funcionario(cpf),
    dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
    hora_inicio TIME NOT NULL,
    hora_fim TIME NOT NULL,
    PRIMARY KEY (cpf_funcionario, dia_semana, hora_inicio),
    CHECK (hora_fim > hora_inicio)
);

CREATE TABLE cliente (
    cpf VARCHAR(11) PRIMARY KEY,
    nome_completo VARCHAR(150) NOT NULL,
    telefone VARCHAR(20) NOT NULL,
    endereco_completo TEXT NOT NULL,
    CONSTRAINT chk_cliente_cpf
        CHECK (cpf ~ '^[0-9]{11}$')
);

CREATE TABLE produto (
    id_produto INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    categoria VARCHAR(60) NOT NULL,
    cnpj_fornecedor VARCHAR(14) NOT NULL,
    CONSTRAINT chk_produto_categoria
        CHECK (categoria IN ('Móveis', 'Acabamentos', 'Iluminação', 'Decoração')),
    CONSTRAINT chk_produto_tipo
        CHECK (tipo IN ('Sob medida', 'Pronta-entrega')),
    CONSTRAINT fk_produto_fornecedor
        FOREIGN KEY (cnpj_fornecedor) REFERENCES fornecedor(cnpj),
    CONSTRAINT uq_produto_id_tipo
        UNIQUE (id_produto, tipo),
    CONSTRAINT uq_produto_id_fornecedor
        UNIQUE (id_produto, cnpj_fornecedor)
);

CREATE TABLE produto_sob_medida (
    id_produto INTEGER PRIMARY KEY,
    tipo VARCHAR(20) NOT NULL DEFAULT 'Sob medida',
    preco_por_metro NUMERIC(10,2) NOT NULL,
    tempo_estimado_instalacao INTEGER NOT NULL, -- minutos
    quantidade_estoque_metros NUMERIC(10,2) NOT NULL DEFAULT 0,
    CONSTRAINT chk_sob_medida_tipo
        CHECK (tipo = 'Sob medida'),
    CONSTRAINT chk_sob_medida_preco
        CHECK (preco_por_metro >= 0),
    CONSTRAINT chk_sob_medida_tempo
        CHECK (tempo_estimado_instalacao >= 0),
    CONSTRAINT chk_sob_medida_estoque
        CHECK (quantidade_estoque_metros >= 0),
    CONSTRAINT fk_sob_medida_produto
        FOREIGN KEY (id_produto, tipo)
        REFERENCES produto(id_produto, tipo)
);

CREATE TABLE produto_pronta_entrega (
    id_produto INTEGER PRIMARY KEY,
    tipo VARCHAR(20) NOT NULL DEFAULT 'Pronta-entrega',
    preco_unitario NUMERIC(10,2) NOT NULL,
    quantidade_estoque INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT chk_pronta_entrega_tipo
        CHECK (tipo = 'Pronta-entrega'),
    CONSTRAINT chk_pronta_entrega_preco
        CHECK (preco_unitario >= 0),
    CONSTRAINT chk_pronta_entrega_estoque
        CHECK (quantidade_estoque >= 0),
    CONSTRAINT fk_pronta_entrega_produto
        FOREIGN KEY (id_produto, tipo)
        REFERENCES produto(id_produto, tipo)
);

CREATE TABLE compra (
    id_compra INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    data_transacao DATE NOT NULL,
    id_produto INTEGER NOT NULL,
    cnpj_fornecedor VARCHAR(14) NOT NULL,
    quantidade NUMERIC(10,2) NOT NULL,
    valor_total_pago NUMERIC(12,2) NOT NULL,
    CONSTRAINT chk_compra_quantidade
        CHECK (quantidade > 0),
    CONSTRAINT chk_compra_valor
        CHECK (valor_total_pago >= 0),
    CONSTRAINT fk_compra_produto_fornecedor
        FOREIGN KEY (id_produto, cnpj_fornecedor)
        REFERENCES produto(id_produto, cnpj_fornecedor)
);

CREATE TABLE venda (
    id_venda INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    data_transacao TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cpf_vendedor VARCHAR(11) NOT NULL,
    cpf_cliente VARCHAR(11),          -- NULL = venda de balcão
    valor_total_produtos NUMERIC(12,2) NOT NULL DEFAULT 0,
    valor_total_servicos NUMERIC(12,2) NOT NULL DEFAULT 0,
    valor_final NUMERIC(12,2) NOT NULL DEFAULT 0,
    CONSTRAINT chk_venda_valores
        CHECK (
            valor_total_produtos >= 0
            AND valor_total_servicos >= 0
            AND valor_final >= 0
        ),
    CONSTRAINT fk_venda_vendedor
        FOREIGN KEY (cpf_vendedor) REFERENCES funcionario(cpf),
    CONSTRAINT fk_venda_cliente
        FOREIGN KEY (cpf_cliente) REFERENCES cliente(cpf)
);

CREATE TABLE item_venda (
    id_item INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_venda INTEGER NOT NULL,
    id_produto INTEGER NOT NULL,
    quantidade NUMERIC(10,2) NOT NULL,
    preco_unitario_pago NUMERIC(10,2) NOT NULL,
    metragem NUMERIC(10,2),
    CONSTRAINT chk_item_quantidade
        CHECK (quantidade > 0),
    CONSTRAINT chk_item_preco
        CHECK (preco_unitario_pago >= 0),
    CONSTRAINT chk_item_metragem
        CHECK (metragem IS NULL OR metragem > 0),
    CONSTRAINT fk_item_venda
        FOREIGN KEY (id_venda) REFERENCES venda(id_venda),
    CONSTRAINT fk_item_produto
        FOREIGN KEY (id_produto) REFERENCES produto(id_produto)
);

CREATE TABLE veiculo (
    placa VARCHAR(10) PRIMARY KEY,
    status VARCHAR(20) NOT NULL DEFAULT 'Ativo',
    modelo VARCHAR(60) NOT NULL,
    marca VARCHAR(60) NOT NULL,
    ano_fabricacao SMALLINT NOT NULL,
    capacidade_passageiros SMALLINT NOT NULL,
    data_ultima_revisao DATE,
    CONSTRAINT chk_veiculo_status
        CHECK (status IN ('Ativo', 'Inativo', 'Em manutenção')),
    CONSTRAINT chk_veiculo_ano
        CHECK (ano_fabricacao BETWEEN 1950 AND 2100),
    CONSTRAINT chk_veiculo_capacidade
        CHECK (capacidade_passageiros > 0)
);

CREATE TABLE visita (
    id_visita INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_venda INTEGER,                 -- NULL até a visita ser ligada a uma venda
    cpf_cliente VARCHAR(11) NOT NULL,
    tipo VARCHAR(30) NOT NULL,
    data_hora_agendada TIMESTAMP NOT NULL,
    endereco TEXT NOT NULL,
    status VARCHAR(20) NOT NULL,
    cpf_funcionario_designado VARCHAR(11) NOT NULL,
    cnh_condutor VARCHAR(20) NOT NULL,
    placa_veiculo VARCHAR(10) NOT NULL,
    duracao_minutos INTEGER,
    preco_por_hora NUMERIC(10,2),
    distancia_km NUMERIC(10,2),
    preco_por_km NUMERIC(10,2),
    CONSTRAINT chk_visita_tipo
        CHECK (tipo IN ('Entrega', 'Entrega e instalação')),
    CONSTRAINT chk_visita_status
        CHECK (status IN ('Concluído', 'Cancelado', 'Inconcluído')),
    CONSTRAINT chk_visita_duracao
        CHECK (duracao_minutos IS NULL OR duracao_minutos >= 0),
    CONSTRAINT chk_visita_preco_hora
        CHECK (preco_por_hora IS NULL OR preco_por_hora >= 0),
    CONSTRAINT chk_visita_distancia
        CHECK (distancia_km IS NULL OR distancia_km >= 0),
    CONSTRAINT chk_visita_preco_km
        CHECK (preco_por_km IS NULL OR preco_por_km >= 0),
    CONSTRAINT fk_visita_venda
        FOREIGN KEY (id_venda) REFERENCES venda(id_venda),
    CONSTRAINT fk_visita_cliente
        FOREIGN KEY (cpf_cliente) REFERENCES cliente(cpf),
    CONSTRAINT fk_visita_funcionario
        FOREIGN KEY (cpf_funcionario_designado) REFERENCES funcionario(cpf),
    CONSTRAINT fk_visita_condutor
        FOREIGN KEY (cnh_condutor) REFERENCES funcionario(cnh),
    CONSTRAINT fk_visita_veiculo
        FOREIGN KEY (placa_veiculo) REFERENCES veiculo(placa)
);

CREATE INDEX idx_compra_data ON compra(data_transacao);
CREATE INDEX idx_venda_data ON venda(data_transacao);
CREATE INDEX idx_venda_vendedor ON venda(cpf_vendedor);
CREATE INDEX idx_item_venda_venda ON item_venda(id_venda);
CREATE INDEX idx_item_venda_produto ON item_venda(id_produto);
CREATE INDEX idx_visita_data ON visita(data_hora_agendada);
CREATE INDEX idx_visita_venda ON visita(id_venda);
CREATE INDEX idx_visita_cliente ON visita(cpf_cliente);


CREATE VIEW vw_estoque AS
SELECT p.id_produto, p.nome, p.tipo, p.categoria, p.cnpj_fornecedor,
       f.nome AS fornecedor,
       CASE WHEN p.tipo = 'Sob medida' THEN 'metro' ELSE 'unidade' END AS unidade,
       COALESCE(sm.preco_por_metro, pe.preco_unitario) AS preco,
       COALESCE(sm.quantidade_estoque_metros, pe.quantidade_estoque::NUMERIC(10,2)) AS quantidade_estoque,
       sm.tempo_estimado_instalacao
FROM produto p
JOIN fornecedor f ON f.cnpj = p.cnpj_fornecedor
LEFT JOIN produto_sob_medida sm ON sm.id_produto = p.id_produto
LEFT JOIN produto_pronta_entrega pe ON pe.id_produto = p.id_produto;

COMMIT;
