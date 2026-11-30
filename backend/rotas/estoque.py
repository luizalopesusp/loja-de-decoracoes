"""CONTROLE DE ESTOQUE: listagem de produtos e movimentações.

Camada de compatibilidade: o frontend ainda espera o formato do modelo antigo
(qtd_min, qtd_max, em_producao, nivel e uma lista de movimentações), mas o banco novo
guarda só o saldo (produto_pronta_entrega / produto_sob_medida) e as compras (compra).
Então esses campos são calculados aqui, e o histórico é montado a partir de compra e item_venda.
"""
from datetime import date

from flask import Blueprint, request

from db import consultar, transacao
from erros import ErroAPI, opcional

bp = Blueprint("estoque", __name__)

# Produtos no formato do frontend.
#  - qtd_min: venda média mensal dos últimos 90 dias (mínimo 1)  → "cobertura de 1 mês"
#  - qtd_max: 3× o mínimo (ou o saldo atual, se for maior)
#  - nivel  : crítico abaixo de metade do mínimo; baixo abaixo do mínimo
#  - custo  : custo médio de compra; em_producao: não existe no banco novo (sempre 0)
ESTOQUE_SQL = """
    WITH vendido AS (
        SELECT i.id_produto,
               SUM(CASE WHEN p.tipo = 'Sob medida'
                        THEN i.quantidade * COALESCE(i.metragem, 1)
                        ELSE i.quantidade END) AS qtd
        FROM item_venda i
        JOIN venda v   ON v.id_venda = i.id_venda
        JOIN produto p ON p.id_produto = i.id_produto
        WHERE v.data_transacao >= CURRENT_DATE - 90
        GROUP BY i.id_produto
    ), custo AS (
        SELECT id_produto, SUM(valor_total_pago) / NULLIF(SUM(quantidade), 0) AS custo_unit
        FROM compra
        GROUP BY id_produto
    ), base AS (
        SELECT e.id_produto AS id, e.nome,
               e.categoria,
               CASE WHEN e.tipo = 'Sob medida' THEN 'medida' ELSE 'estoque' END AS tipo,
               e.unidade,
               e.cnpj_fornecedor::bigint AS fornecedor_id, e.fornecedor,
               COALESCE(c.custo_unit, 0) AS custo,
               e.preco,
               e.quantidade_estoque AS qtd,
               0 AS em_producao,
               GREATEST(CEIL(COALESCE(v.qtd, 0) / 3.0), 1)::int AS qtd_min
        FROM vw_estoque e
        LEFT JOIN custo c   ON c.id_produto = e.id_produto
        LEFT JOIN vendido v ON v.id_produto = e.id_produto
    )
    SELECT b.*,
           GREATEST(b.qtd_min * 3, CEIL(b.qtd)::int) AS qtd_max,
           CASE WHEN b.qtd < b.qtd_min / 2.0 THEN 'critico'
                WHEN b.qtd < b.qtd_min       THEN 'baixo'
                ELSE 'normal' END AS nivel
    FROM base b
"""

# Histórico montado a partir das compras (entradas) e dos itens vendidos (saídas).
# O saldo é recalculado de trás para frente, a partir do saldo atual do produto.
MOVIMENTACOES_SQL = """
    WITH mov AS (
        SELECT p.id_produto, p.nome AS produto,
               c.data_transacao::date AS data,
               CASE WHEN p.tipo = 'Sob medida' THEN 'producao_fim' ELSE 'entrada' END AS tipo,
               c.quantidade AS qtd,
               c.quantidade AS delta,
               'Compra · ' || f.nome AS motivo,
               c.data_transacao::timestamp AS ordem_ts, 0 AS ordem_origem, c.id_compra AS ordem_id
        FROM compra c
        JOIN produto p    ON p.id_produto = c.id_produto
        JOIN fornecedor f ON f.cnpj = c.cnpj_fornecedor
        UNION ALL
        SELECT p.id_produto, p.nome,
               v.data_transacao::date,
               'saida',
               m.qtd,
               -m.qtd,
               'Venda #' || v.id_venda || ' · ' || COALESCE(cl.nome_completo, 'Balcão'),
               v.data_transacao, 1, i.id_item
        FROM item_venda i
        JOIN venda v     ON v.id_venda = i.id_venda
        LEFT JOIN cliente cl ON cl.cpf = v.cpf_cliente
        JOIN produto p   ON p.id_produto = i.id_produto
        CROSS JOIN LATERAL (
            SELECT CASE WHEN p.tipo = 'Sob medida'
                        THEN i.quantidade * COALESCE(i.metragem, 1)
                        ELSE i.quantidade END AS qtd
        ) m
    ), com_saldo AS (
        SELECT m.*,
               e.quantidade_estoque - COALESCE(SUM(m.delta) OVER (
                   PARTITION BY m.id_produto
                   ORDER BY m.ordem_ts DESC, m.ordem_origem DESC, m.ordem_id DESC
                   ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
               ), 0) AS saldo
        FROM mov m
        JOIN vw_estoque e ON e.id_produto = m.id_produto
    )
    SELECT ordem_origem || '-' || ordem_id AS id, data, id_produto AS produto_id, produto,
           tipo, qtd, motivo, saldo
    FROM com_saldo
    ORDER BY ordem_ts DESC, ordem_origem DESC, ordem_id DESC
    LIMIT %s
"""


@bp.get("/estoque")
def listar():
    q = request.args
    busca = (q.get("busca") or "").strip()
    params = {
        "busca": f"%{busca}%" if busca else None,
        "tipo": opcional(q, "tipo"),
        "categoria": opcional(q, "categoria"),
        "nivel": opcional(q, "nivel"),
    }
    produtos = consultar(f"""
        SELECT * FROM ({ESTOQUE_SQL}) t
        WHERE (%(busca)s::text     IS NULL OR nome ILIKE %(busca)s)
          AND (%(tipo)s::text      IS NULL OR tipo = %(tipo)s)
          AND (%(categoria)s::text IS NULL OR categoria = %(categoria)s)
          AND (%(nivel)s::text     IS NULL OR nivel = %(nivel)s)
        ORDER BY CASE nivel WHEN 'critico' THEN 0 WHEN 'baixo' THEN 1 ELSE 2 END, nome
    """, params)
    return {
        "resumo": {
            "produtos": len(produtos),
            "unidades": sum(p["qtd"] for p in produtos),
            "em_producao": 0,
            "baixo": sum(p["nivel"] == "baixo" for p in produtos),
            "critico": sum(p["nivel"] == "critico" for p in produtos),
        },
        "produtos": produtos,
    }


@bp.get("/estoque/movimentacoes")
def movimentacoes():
    try:
        limite = max(1, int(request.args.get("limite") or 20))
    except ValueError:
        limite = 20
    return {"movimentacoes": consultar(MOVIMENTACOES_SQL, [limite])}


@bp.post("/estoque/movimentacoes")
def movimentar():
    b = request.get_json(silent=True) or {}
    tipo = b.get("tipo")
    qtd = b.get("qtd")
    if tipo not in ("entrada", "saida", "ajuste", "producao_inicio", "producao_fim"):
        raise ErroAPI(400, "Tipo de movimentação inválido.")
    if isinstance(qtd, bool) or not isinstance(qtd, (int, float)) or qtd < 0 or (qtd == 0 and tipo != "ajuste"):
        raise ErroAPI(400, "Quantidade inválida.")

    with transacao() as cur:
        # FOR UPDATE trava a linha do produto até o fim da transação
        cur.execute("SELECT id_produto, tipo, cnpj_fornecedor FROM produto WHERE id_produto = %s FOR UPDATE",
                    [b.get("produto_id")])
        p = cur.fetchone()
        if not p:
            raise ErroAPI(404, "Produto não encontrado.")

        medida = p["tipo"] == "Sob medida"
        # nomes fixos (nunca vêm do usuário), por isso podem entrar no SQL
        tabela, coluna = (("produto_sob_medida", "quantidade_estoque_metros") if medida
                          else ("produto_pronta_entrega", "quantidade_estoque"))
        if not medida and qtd != int(qtd):
            raise ErroAPI(400, "Este produto é vendido em unidades: informe um número inteiro.")

        cur.execute(f"SELECT {coluna} AS saldo FROM {tabela} WHERE id_produto = %s", [p["id_produto"]])
        saldo = float(cur.fetchone()["saldo"])
        motivo = (b.get("motivo") or "").strip()[:200]

        if tipo in ("producao_inicio", "producao_fim") and not medida:
            raise ErroAPI(400, "Somente produtos sob medida têm produção.")
        if tipo == "producao_inicio":
            raise ErroAPI(400, "O banco não controla peças em produção. Use “Produção concluída” "
                               "para dar entrada do material em metros.")

        if tipo in ("entrada", "producao_fim"):
            # a entrada vira uma compra: valor informado ou, se não vier, o último custo unitário pago
            if b.get("valor_total") is not None:
                valor = b["valor_total"]
                if isinstance(valor, bool) or not isinstance(valor, (int, float)) or valor < 0:
                    raise ErroAPI(400, "Valor total inválido.")
            else:
                cur.execute("""
                    SELECT valor_total_pago / quantidade AS custo_unit FROM compra
                    WHERE id_produto = %s ORDER BY data_transacao DESC, id_compra DESC LIMIT 1
                """, [p["id_produto"]])
                ultimo = cur.fetchone()
                if not ultimo:
                    raise ErroAPI(409, "Este produto ainda não tem nenhuma compra registrada, "
                                       "então não há custo de referência para a entrada.")
                valor = round(float(ultimo["custo_unit"]) * qtd, 2)
            cur.execute("""
                INSERT INTO compra (data_transacao, id_produto, cnpj_fornecedor, quantidade, valor_total_pago)
                VALUES (CURRENT_DATE, %s, %s, %s, %s)
            """, [p["id_produto"], p["cnpj_fornecedor"], qtd, valor])
            novo = saldo + qtd
        elif tipo == "saida":
            if qtd > saldo:
                raise ErroAPI(409, f"Saldo insuficiente (disponível: {saldo:g} {'m' if medida else 'un.'})")
            novo = saldo - qtd
        else:  # ajuste
            novo = qtd

        cur.execute(f"UPDATE {tabela} SET {coluna} = %s WHERE id_produto = %s", [novo, p["id_produto"]])
        cur.execute(f"SELECT * FROM ({ESTOQUE_SQL}) t WHERE id = %s", [p["id_produto"]])
        produto = cur.fetchone()

    mov = {"id": None, "data": date.today().isoformat(), "produto_id": p["id_produto"],
           "tipo": tipo, "qtd": qtd, "motivo": motivo, "saldo": novo}
    return {"movimentacao": mov, "produto": produto}, 201