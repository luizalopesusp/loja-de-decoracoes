"""CONTROLE DE ESTOQUE: listagem de produtos e movimentações."""
from flask import Blueprint, request

from db import consultar, transacao
from erros import ErroAPI, opcional

bp = Blueprint("estoque", __name__)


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
    produtos = consultar("""
        SELECT id, nome, categoria, tipo, unidade, fornecedor_id, fornecedor,
               custo, preco, qtd, qtd_min, qtd_max, em_producao, nivel
        FROM vw_estoque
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
            "em_producao": sum(p["em_producao"] for p in produtos),
            "baixo": sum(p["nivel"] == "baixo" for p in produtos),
            "critico": sum(p["nivel"] == "critico" for p in produtos),
        },
        "produtos": produtos,
    }


@bp.get("/estoque/movimentacoes")
def movimentacoes():
    try:
        limite = int(request.args.get("limite") or 20)
    except ValueError:
        limite = 20
    return {"movimentacoes": consultar("""
        SELECT m.*, p.nome AS produto
        FROM movimentacao_estoque m
        JOIN produto p ON p.id = m.produto_id
        ORDER BY m.id DESC
        LIMIT %s
    """, [limite])}


@bp.post("/estoque/movimentacoes")
def movimentar():
    b = request.get_json(silent=True) or {}
    tipo = b.get("tipo")
    qtd = b.get("qtd")
    if not isinstance(qtd, int) or isinstance(qtd, bool) or qtd < 0 or (qtd == 0 and tipo != "ajuste"):
        raise ErroAPI(400, "Quantidade inválida.")

    with transacao() as cur:
        # FOR UPDATE trava a linha do produto até o fim da transação
        cur.execute("SELECT * FROM produto WHERE id = %s FOR UPDATE", [b.get("produto_id")])
        p = cur.fetchone()
        if not p:
            raise ErroAPI(404, "Produto não encontrado.")

        novo_qtd, nova_prod = p["qtd"], p["em_producao"]
        if tipo == "entrada":
            novo_qtd += qtd
        elif tipo == "saida":
            if qtd > p["qtd"]:
                raise ErroAPI(409, f"Saldo insuficiente (disponível: {p['qtd']} {p['unidade']})")
            novo_qtd -= qtd
        elif tipo == "ajuste":
            novo_qtd = qtd
        elif tipo in ("producao_inicio", "producao_fim"):
            if p["tipo"] != "medida":
                raise ErroAPI(400, "Somente produtos sob medida têm produção.")
            if tipo == "producao_inicio":
                nova_prod += qtd
            else:
                if qtd > p["em_producao"]:
                    raise ErroAPI(409, f"Há apenas {p['em_producao']} peça(s) em produção.")
                nova_prod -= qtd
                novo_qtd += qtd
        else:
            raise ErroAPI(400, "Tipo de movimentação inválido.")

        cur.execute("UPDATE produto SET qtd = %s, em_producao = %s WHERE id = %s", [novo_qtd, nova_prod, p["id"]])
        cur.execute("""
            INSERT INTO movimentacao_estoque (produto_id, tipo, qtd, motivo, saldo)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING *
        """, [p["id"], tipo, qtd, (b.get("motivo") or "")[:200],
              nova_prod if tipo == "producao_inicio" else novo_qtd])
        mov = cur.fetchone()
        cur.execute("SELECT * FROM vw_estoque WHERE id = %s", [p["id"]])
        produto = cur.fetchone()

    return {"movimentacao": mov, "produto": produto}, 201
