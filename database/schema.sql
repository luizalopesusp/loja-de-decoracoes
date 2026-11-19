-- ═══════════════════════════════════════════════════════════════════════════
-- ESQUEMA DO BANCO — Ateliê da Casa (PostgreSQL)
-- Derivado das coleções simuladas em frontend/js/mock.js.
-- Recriar do zero:  python backend/init_db.py --reset
-- ═══════════════════════════════════════════════════════════════════════════

DROP VIEW  IF EXISTS vw_estoque;
DROP TABLE IF EXISTS agendamento, movimentacao_estoque, item_venda, venda,
                     veiculo, funcionario_funcao, funcionario,
                     produto, fornecedor, categoria CASCADE;

-- ─────────────── PRODUTOS ───────────────
CREATE TABLE categoria (
  id    SERIAL PRIMARY KEY,
  nome  VARCHAR(60) NOT NULL UNIQUE
);

CREATE TABLE fornecedor (
  id    SERIAL PRIMARY KEY,
  nome  VARCHAR(120) NOT NULL
);

-- tipo: 'estoque' (pronta-entrega) | 'medida' (produzido sob encomenda)
CREATE TABLE produto (
  id            SERIAL PRIMARY KEY,
  nome          VARCHAR(120)  NOT NULL,
  categoria_id  INT           NOT NULL REFERENCES categoria(id),
  fornecedor_id INT           NOT NULL REFERENCES fornecedor(id),
  tipo          VARCHAR(10)   NOT NULL CHECK (tipo IN ('estoque', 'medida')),
  unidade       VARCHAR(10)   NOT NULL,
  custo         NUMERIC(10,2) NOT NULL CHECK (custo >= 0),
  preco         NUMERIC(10,2) NOT NULL CHECK (preco >= 0),
  qtd           INT           NOT NULL DEFAULT 0 CHECK (qtd >= 0),
  qtd_min       INT           NOT NULL DEFAULT 0 CHECK (qtd_min >= 0),
  qtd_max       INT           NOT NULL DEFAULT 0 CHECK (qtd_max >= 0),
  em_producao   INT           NOT NULL DEFAULT 0 CHECK (em_producao >= 0)
);

-- ─────────────── PESSOAS E FROTA ───────────────
CREATE TABLE funcionario (
  id        SERIAL PRIMARY KEY,
  nome      VARCHAR(120) NOT NULL,
  cargo     VARCHAR(60)  NOT NULL,
  equipe    VARCHAR(60)  NOT NULL,
  vendedor  BOOLEAN      NOT NULL DEFAULT FALSE
);

-- quais tipos de agendamento cada funcionário pode atender (multivalorado → tabela própria)
CREATE TABLE funcionario_funcao (
  funcionario_id INT         NOT NULL REFERENCES funcionario(id) ON DELETE CASCADE,
  funcao         VARCHAR(10) NOT NULL CHECK (funcao IN ('visita', 'entrega')),
  PRIMARY KEY (funcionario_id, funcao)
);

CREATE TABLE veiculo (
  id             SERIAL PRIMARY KEY,
  modelo         VARCHAR(60) NOT NULL,
  placa          VARCHAR(10) NOT NULL UNIQUE,
  capacidade_kg  INT         NOT NULL CHECK (capacidade_kg > 0),
  status         VARCHAR(12) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'manutencao'))
);

-- ─────────────── VENDAS ───────────────
CREATE TABLE venda (
  id           SERIAL PRIMARY KEY,
  data         DATE NOT NULL,
  vendedor_id  INT  NOT NULL REFERENCES funcionario(id)
);

-- custo/preço gravados no momento da venda (histórico não muda se o produto mudar)
CREATE TABLE item_venda (
  venda_id    INT           NOT NULL REFERENCES venda(id) ON DELETE CASCADE,
  produto_id  INT           NOT NULL REFERENCES produto(id),
  qtd         INT           NOT NULL CHECK (qtd > 0),
  preco_unit  NUMERIC(10,2) NOT NULL,
  custo_unit  NUMERIC(10,2) NOT NULL,
  PRIMARY KEY (venda_id, produto_id)
);

-- ─────────────── ESTOQUE ───────────────
CREATE TABLE movimentacao_estoque (
  id          SERIAL PRIMARY KEY,
  data        DATE        NOT NULL DEFAULT CURRENT_DATE,
  produto_id  INT         NOT NULL REFERENCES produto(id),
  tipo        VARCHAR(16) NOT NULL CHECK (tipo IN ('entrada', 'saida', 'ajuste', 'producao_inicio', 'producao_fim')),
  qtd         INT         NOT NULL CHECK (qtd >= 0),
  motivo      VARCHAR(200) NOT NULL DEFAULT '',
  saldo       INT         NOT NULL            -- saldo do produto após a movimentação
);

-- ─────────────── AGENDA ───────────────
CREATE TABLE agendamento (
  id              SERIAL PRIMARY KEY,
  tipo            VARCHAR(10)  NOT NULL CHECK (tipo IN ('visita', 'entrega')),
  data            DATE         NOT NULL,
  inicio          TIME         NOT NULL,
  fim             TIME         NOT NULL,
  cliente         VARCHAR(120) NOT NULL,
  endereco        VARCHAR(200) NOT NULL,
  obs             VARCHAR(300) NOT NULL DEFAULT '',
  status          VARCHAR(12)  NOT NULL DEFAULT 'pendente'
                  CHECK (status IN ('pendente', 'confirmado', 'concluido', 'cancelado')),
  funcionario_id  INT          NOT NULL REFERENCES funcionario(id),
  veiculo_id      INT          REFERENCES veiculo(id),
  CHECK (fim > inicio),
  CHECK (tipo <> 'entrega' OR veiculo_id IS NOT NULL)
);

-- ─────────────── ÍNDICES ───────────────
CREATE INDEX idx_venda_data           ON venda (data);
CREATE INDEX idx_item_venda_produto   ON item_venda (produto_id);
CREATE INDEX idx_agendamento_data     ON agendamento (data);

-- ─────────────── VISÕES ───────────────
-- produto + nomes de categoria/fornecedor + nível de estoque calculado
CREATE VIEW vw_estoque AS
SELECT p.*,
       c.nome AS categoria,
       f.nome AS fornecedor,
       CASE
         WHEN p.tipo = 'medida'           THEN 'normal'
         WHEN p.qtd <= p.qtd_min * 0.5    THEN 'critico'
         WHEN p.qtd <  p.qtd_min          THEN 'baixo'
         ELSE 'normal'
       END AS nivel
FROM produto p
JOIN categoria  c ON c.id = p.categoria_id
JOIN fornecedor f ON f.id = p.fornecedor_id;
