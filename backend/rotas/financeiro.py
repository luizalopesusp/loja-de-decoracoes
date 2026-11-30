"""DADOS FINANCEIROS: categorias, volume de vendas, mais vendidos, lucro e vendedores."""
from flask import Blueprint, request

from db import consultar
from erros import exigir_periodo, opcional, periodo_anterior

bp = Blueprint("financeiro", __name__)

# Categoria (o que é o produto) ≠ tipo (Pronta-entrega / Sob medida). Mesmos valores de chk_produto_categoria.
CATEGORIAS = ("Móveis", "Acabamentos", "Iluminação", "Decoração")

# Itens vendidos no período, com quantidade, valor e custo já calculados.
#  - qtd   : metros (sob medida = quantidade × metragem) ou unidades (pronta-entrega)
#  - valor : qtd × preço pago
#  - custo : qtd × custo médio de compra do produto (compras até o fim do período)
# Usado como CTE `linhas` nas consultas abaixo.
LINHAS = """
    SELECT v.id_venda AS venda_id, v.cpf_vendedor,
           p.id_produto AS produto_id, p.nome,
           CASE WHEN p.tipo = 'Sob medida' THEN 'medida' ELSE 'estoque' END AS tipo,
           p.categoria,
           CASE WHEN p.tipo = 'Sob medida' THEN 'metro' ELSE 'unidade' END AS unidade,
           f.nome AS fornecedor,
           m.qtd,
           m.qtd * i.preco_unitario_pago AS valor,
           m.qtd * COALESCE(c.custo_unit, 0) AS custo
    FROM venda v
    JOIN item_venda i ON i.id_venda = v.id_venda
    JOIN produto p    ON p.id_produto = i.id_produto
    JOIN fornecedor f ON f.cnpj = p.cnpj_fornecedor
    CROSS JOIN LATERAL (
        SELECT CASE WHEN p.tipo = 'Sob medida'
                    THEN i.quantidade * COALESCE(i.metragem, 1)
                    ELSE i.quantidade END AS qtd
    ) m
    LEFT JOIN LATERAL (
        SELECT SUM(cp.valor_total_pago) / NULLIF(SUM(cp.quantidade), 0) AS custo_unit
        FROM compra cp
        WHERE cp.id_produto = p.id_produto
          AND cp.data_transacao <= %(ate)s::date
    ) c ON TRUE
    WHERE v.data_transacao >= %(de)s::date
      AND v.data_transacao <  %(ate)s::date + 1
      AND (%(tipo)s::text      IS NULL OR (CASE WHEN p.tipo = 'Sob medida' THEN 'medida' ELSE 'estoque' END) = %(tipo)s)
      AND (%(categoria)s::text IS NULL OR p.categoria = %(categoria)s)
"""

POR_PRODUTO = f"""
    WITH linhas AS ({LINHAS})
    SELECT produto_id, nome, tipo, categoria, unidade, fornecedor,
           SUM(qtd)   AS qtd,
           SUM(valor) AS valor,
           SUM(custo) AS custo
    FROM linhas
    GROUP BY produto_id, nome, tipo, categoria, unidade, fornecedor
"""


def _filtros(**extra):
    q = request.args
    return {**exigir_periodo(q), "tipo": opcional(q, "tipo"), "categoria": opcional(q, "categoria"), **extra}


@bp.get("/categorias")
def categorias():
    return {"categorias": list(CATEGORIAS)}


# Requisito 1 — volume de vendas no período
@bp.get("/vendas/volume")
def volume_vendas():
    resumo_sql = f"""
        WITH linhas AS ({LINHAS})
        SELECT COUNT(DISTINCT venda_id)                                AS pedidos,
               COALESCE(SUM(qtd), 0)                                   AS itens,
               COALESCE(SUM(qtd) FILTER (WHERE tipo = 'estoque'), 0)   AS itens_estoque,
               COALESCE(SUM(qtd) FILTER (WHERE tipo = 'medida'), 0)    AS itens_medida,
               COALESCE(SUM(valor), 0)                                 AS valor
        FROM linhas
    """
    f = _filtros()
    ant = {**f, **periodo_anterior(f["de"], f["ate"])}
    return {
        "resumo": consultar(resumo_sql, f)[0],
        "anterior": consultar(resumo_sql, ant)[0],
        "produtos": consultar(POR_PRODUTO + " ORDER BY valor DESC", f),
    }


# Requisito 1 — os X mais vendidos, por categoria
@bp.get("/vendas/mais-vendidos")
def mais_vendidos():
    try:
        top = max(1, int(request.args.get("top") or 5))
    except ValueError:
        top = 5
    f = _filtros(top=top)
    ranking = consultar(f"""
        WITH g AS ({POR_PRODUTO}),
             r AS (SELECT g.*, ROW_NUMBER() OVER (PARTITION BY categoria ORDER BY qtd DESC, valor DESC) AS pos FROM g)
        SELECT * FROM r WHERE pos <= %(top)s ORDER BY pos
    """, f)
    # quantidade vendida no período anterior, para comparação
    ant = {**f, **periodo_anterior(f["de"], f["ate"])}
    qtd_ant = {r["produto_id"]: r["qtd"] for r in consultar(POR_PRODUTO, ant)}
    for x in ranking:
        x["qtd_anterior"] = qtd_ant.get(x["produto_id"], 0)
    cats = [c for c in CATEGORIAS if f["categoria"] in (None, c)]
    return {"categorias": [
        {"categoria": c, "itens": [x for x in ranking if x["categoria"] == c]} for c in cats
    ]}


# Requisito 2 — lucro percentual (custo de compra dos fornecedores × preço de venda)
@bp.get("/financeiro/lucro")
def lucro():
    f = _filtros()
    total_sql = f"""
        WITH linhas AS ({LINHAS})
        SELECT COALESCE(SUM(valor), 0) AS receita,
               COALESCE(SUM(custo), 0) AS custo
        FROM linhas
    """
    t = consultar(total_sql, f)[0]
    tp = consultar(total_sql, {**f, **periodo_anterior(f["de"], f["ate"])})[0]
    lucro_total = t["receita"] - t["custo"]

    produtos = consultar(f"""
        WITH g AS ({POR_PRODUTO})
        SELECT nome, tipo, categoria, fornecedor, qtd,
               valor AS receita, custo,
               valor / NULLIF(qtd, 0)             AS preco_unit,
               custo / NULLIF(qtd, 0)             AS custo_unit,
               (valor - custo) / NULLIF(valor, 0) AS margem,
               (valor - custo) / NULLIF(custo, 0) AS markup
        FROM g
        ORDER BY margem DESC NULLS LAST
    """, f)

    por_categoria = consultar(f"""
        WITH linhas AS ({LINHAS})
        SELECT c.nome AS categoria,
               COALESCE(SUM(l.valor), 0) AS receita,
               COALESCE(SUM(l.custo), 0) AS custo
        FROM unnest(%(categorias)s::text[]) AS c(nome)
        LEFT JOIN linhas l ON l.categoria = c.nome
        GROUP BY c.nome
    """, {**f, "categorias": list(CATEGORIAS)})
    for c in por_categoria:
        c["lucro"] = c["receita"] - c["custo"]
        c["margem"] = c["lucro"] / c["receita"] if c["receita"] else 0
    por_categoria.sort(key=lambda c: c["margem"], reverse=True)

    return {
        "resumo": {
            "receita": t["receita"], "custo": t["custo"], "lucro": lucro_total,
            "margem": lucro_total / t["receita"] if t["receita"] else 0,
            "markup": lucro_total / t["custo"] if t["custo"] else 0,
            "margem_anterior": (tp["receita"] - tp["custo"]) / tp["receita"] if tp["receita"] else None,
        },
        "por_categoria": por_categoria,
        "produtos": produtos,
    }


# Requisito 3 — desempenho dos vendedores
@bp.get("/vendedores/desempenho")
def vendedores():
    params = exigir_periodo(request.args)
    sql = """
        SELECT f.cpf AS id, f.cpf, f.nome_completo AS nome, f.funcao AS equipe,
               COUNT(v.id_venda)                  AS num_vendas,
               COALESCE(SUM(v.valor_final), 0)    AS total
        FROM funcionario f
        LEFT JOIN venda v ON v.cpf_vendedor = f.cpf
                         AND v.data_transacao >= %(de)s::date
                         AND v.data_transacao <  %(ate)s::date + 1
        WHERE f.funcao = 'Vendedor'
        GROUP BY f.cpf, f.nome_completo, f.funcao
        ORDER BY total DESC, f.cpf
    """
    vendedores_ = consultar(sql, params)
    anterior = {r["id"]: r["total"] for r in consultar(sql, {**params, **periodo_anterior(params["de"], params["ate"])})}
    for v in vendedores_:
        v["total_anterior"] = anterior.get(v["id"], 0)
    return {"vendedores": vendedores_}