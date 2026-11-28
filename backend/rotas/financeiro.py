"""DADOS FINANCEIROS: categorias, volume de vendas, mais vendidos, lucro e vendedores."""
from flask import Blueprint, request

from db import consultar
from erros import exigir_periodo, opcional, periodo_anterior

bp = Blueprint("financeiro", __name__)

# Itens vendidos no período, já com produto/categoria/fornecedor e os filtros
# opcionais de tipo e categoria. Usado como CTE `linhas` nas consultas abaixo.
LINHAS = """
    SELECT v.id AS venda_id, v.vendedor_id, i.qtd, i.preco_unit, i.custo_unit,
           p.id AS produto_id, p.nome, p.tipo, p.unidade,
           c.nome AS categoria, f.nome AS fornecedor
    FROM venda v
    JOIN item_venda i ON i.venda_id = v.id
    JOIN produto    p ON p.id = i.produto_id
    JOIN categoria  c ON c.id = p.categoria_id
    JOIN fornecedor f ON f.id = p.fornecedor_id
    WHERE v.data BETWEEN %(de)s AND %(ate)s
      AND (%(tipo)s::text      IS NULL OR p.tipo = %(tipo)s)
      AND (%(categoria)s::text IS NULL OR c.nome = %(categoria)s)
"""

POR_PRODUTO = f"""
    WITH linhas AS ({LINHAS})
    SELECT produto_id, nome, tipo, categoria, unidade, fornecedor,
           SUM(qtd)              AS qtd,
           SUM(qtd * preco_unit) AS valor,
           SUM(qtd * custo_unit) AS custo
    FROM linhas
    GROUP BY produto_id, nome, tipo, categoria, unidade, fornecedor
"""


def _filtros(**extra):
    q = request.args
    return {**exigir_periodo(q), "tipo": opcional(q, "tipo"), "categoria": opcional(q, "categoria"), **extra}


@bp.get("/categorias")
def categorias():
    return {"categorias": [r["nome"] for r in consultar("SELECT nome FROM categoria ORDER BY id")]}


@bp.get("/vendas/volume")
def volume_vendas():
    resumo_sql = f"""
        WITH linhas AS ({LINHAS})
        SELECT COUNT(DISTINCT venda_id)                                AS pedidos,
               COALESCE(SUM(qtd), 0)                                   AS itens,
               COALESCE(SUM(qtd) FILTER (WHERE tipo = 'estoque'), 0)   AS itens_estoque,
               COALESCE(SUM(qtd) FILTER (WHERE tipo = 'medida'), 0)    AS itens_medida,
               COALESCE(SUM(qtd * preco_unit), 0)                      AS valor
        FROM linhas
    """
    f = _filtros()
    ant = {**f, **periodo_anterior(f["de"], f["ate"])}
    return {
        "resumo": consultar(resumo_sql, f)[0],
        "anterior": consultar(resumo_sql, ant)[0],
        "produtos": consultar(POR_PRODUTO + " ORDER BY valor DESC", f),
    }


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
    # quantidade vendida no período anterior (mês anterior), para comparação
    ant = {**f, **periodo_anterior(f["de"], f["ate"])}
    qtd_ant = {r["produto_id"]: r["qtd"] for r in consultar(POR_PRODUTO, ant)}
    for x in ranking:
        x["qtd_anterior"] = qtd_ant.get(x["produto_id"], 0)
    cats = consultar("SELECT nome FROM categoria WHERE %(categoria)s::text IS NULL OR nome = %(categoria)s ORDER BY id", f)
    return {"categorias": [
        {"categoria": c["nome"], "itens": [x for x in ranking if x["categoria"] == c["nome"]]} for c in cats
    ]}


@bp.get("/financeiro/lucro")
def lucro():
    f = _filtros()
    total_sql = f"""
        WITH linhas AS ({LINHAS})
        SELECT COALESCE(SUM(qtd * preco_unit), 0) AS receita,
               COALESCE(SUM(qtd * custo_unit), 0) AS custo
        FROM linhas
    """
    t = consultar(total_sql, f)[0]
    tp = consultar(total_sql, {**f, **periodo_anterior(f["de"], f["ate"])})[0]
    lucro_total = t["receita"] - t["custo"]

    produtos = consultar(f"""
        WITH g AS ({POR_PRODUTO})
        SELECT nome, tipo, categoria, fornecedor, qtd,
               valor AS receita, custo,
               valor / qtd                        AS preco_unit,
               custo / qtd                        AS custo_unit,
               (valor - custo) / NULLIF(valor, 0) AS margem,
               (valor - custo) / NULLIF(custo, 0) AS markup
        FROM g
        ORDER BY margem DESC NULLS LAST
    """, f)

    por_categoria = consultar(f"""
        WITH linhas AS ({LINHAS})
        SELECT c.nome AS categoria,
               COALESCE(SUM(l.qtd * l.preco_unit), 0) AS receita,
               COALESCE(SUM(l.qtd * l.custo_unit), 0) AS custo
        FROM categoria c
        LEFT JOIN linhas l ON l.categoria = c.nome
        GROUP BY c.id, c.nome
    """, f)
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


@bp.get("/vendedores/desempenho")
def vendedores():
    q = request.args
    params = {**exigir_periodo(q), "equipe": opcional(q, "equipe")}
    sql = """
        SELECT f.id, f.nome, f.equipe,
               COUNT(DISTINCT v.id)                    AS num_vendas,
               COALESCE(SUM(i.qtd * i.preco_unit), 0)  AS total
        FROM funcionario f
        LEFT JOIN venda v      ON v.vendedor_id = f.id AND v.data BETWEEN %(de)s AND %(ate)s
        LEFT JOIN item_venda i ON i.venda_id = v.id
        WHERE f.vendedor
          AND (%(equipe)s::text IS NULL OR f.equipe = %(equipe)s)
        GROUP BY f.id
        ORDER BY total DESC
    """
    vendedores_ = consultar(sql, params)
    anterior = {r["id"]: r["total"] for r in consultar(sql, {**params, **periodo_anterior(params["de"], params["ate"])})}
    for v in vendedores_:
        v["total_anterior"] = anterior.get(v["id"], 0)
    return {"vendedores": vendedores_}
