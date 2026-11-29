"""REGISTRAR VENDA: grava a venda com seus itens e baixa o estoque.

Camada de compatibilidade:
  • o cliente vem como texto (nome ou CPF) e é resolvido para um cliente cadastrado;
  • produto sob medida sem `metragem` no corpo: a quantidade é tratada como metros;
  • visitas agora nascem de uma venda (ver agenda.py), por isso não há mais "visitas sem venda".
"""
import re
from datetime import date

from flask import Blueprint, request

from db import consultar, transacao
from erros import ErroAPI, cpf_de_id, data_iso

bp = Blueprint("vendas", __name__)

VENDA_VIEW = """
    SELECT v.id_venda AS id, v.data_transacao::date AS data, c.nome_completo AS cliente,
           f.cpf::bigint AS vendedor_id, f.nome_completo AS vendedor, v.valor_final AS total,
           (SELECT COALESCE(json_agg(json_build_object(
                        'produto', p.nome, 'qtd', m.qtd,
                        'unidade', CASE WHEN p.tipo = 'Sob medida' THEN 'm' ELSE 'un.' END,
                        'preco_unit', i.preco_unitario_pago) ORDER BY p.nome, i.id_item), '[]'::json)
              FROM item_venda i
              JOIN produto p ON p.id_produto = i.id_produto
              CROSS JOIN LATERAL (
                  SELECT CASE WHEN p.tipo = 'Sob medida' THEN i.quantidade * COALESCE(i.metragem, 1)
                              ELSE i.quantidade END AS qtd) m
              WHERE i.id_venda = v.id_venda) AS itens,
           (SELECT COALESCE(json_agg(json_build_object(
                        'id', a.id_visita, 'data', a.data_hora_agendada::date,
                        'funcionario', fa.nome_completo) ORDER BY a.data_hora_agendada), '[]'::json)
              FROM visita a
              JOIN funcionario fa ON fa.cpf = a.cpf_funcionario_designado
              WHERE a.id_venda = v.id_venda AND a.status <> 'Cancelado') AS visitas
    FROM venda v
    JOIN cliente c     ON c.cpf = v.cpf_cliente
    JOIN funcionario f ON f.cpf = v.cpf_vendedor
"""


def resolver_cliente(cur, valor):
    """Texto digitado → CPF de um cliente cadastrado (nome exato, trecho único do nome ou CPF)."""
    v = (valor or "").strip()
    if not v:
        raise ErroAPI(400, "Informe o cliente (nome completo ou CPF). Toda venda precisa de um cliente cadastrado.")
    digitos = re.sub(r"\D", "", v)
    if len(digitos) == 11:
        cur.execute("SELECT cpf FROM cliente WHERE cpf = %s", [digitos])
        r = cur.fetchone()
        if r:
            return r["cpf"]
    cur.execute("SELECT cpf FROM cliente WHERE lower(nome_completo) = lower(%s)", [v])
    achados = cur.fetchall()
    if not achados:
        cur.execute("""SELECT cpf, nome_completo FROM cliente
                       WHERE position(lower(%s) in lower(nome_completo)) > 0
                       ORDER BY nome_completo LIMIT 6""", [v])
        achados = cur.fetchall()
    if len(achados) == 1:
        return achados[0]["cpf"]
    if not achados:
        raise ErroAPI(404, f"Cliente “{v}” não encontrado. Informe o nome completo ou o CPF de um cliente cadastrado.")
    nomes = ", ".join(a.get("nome_completo", a["cpf"]) for a in achados[:5])
    raise ErroAPI(409, f"Mais de um cliente corresponde a “{v}” ({nomes}). Digite o nome completo ou o CPF.")


@bp.get("/clientes")
def listar_clientes():
    busca = (request.args.get("busca") or "").strip()
    return {"clientes": consultar("""
        SELECT cpf, nome_completo AS nome, telefone, endereco_completo AS endereco
        FROM cliente
        WHERE %(b)s = '' OR cpf = %(b)s OR position(lower(%(b)s) in lower(nome_completo)) > 0
        ORDER BY nome_completo LIMIT 50
    """, {"b": busca})}


@bp.post("/clientes")
def criar_cliente():
    b = request.get_json(silent=True) or {}
    cpf = re.sub(r"\D", "", str(b.get("cpf") or ""))
    nome, tel, end = (str(b.get(k) or "").strip() for k in ("nome", "telefone", "endereco"))
    if len(cpf) != 11 or not (nome and tel and end):
        raise ErroAPI(400, "Informe CPF (11 dígitos), nome, telefone e endereço do cliente.")
    with transacao() as cur:
        cur.execute("""INSERT INTO cliente (cpf, nome_completo, telefone, endereco_completo)
                       VALUES (%s, %s, %s, %s)""", [cpf, nome, tel, end])
    return {"cliente": {"cpf": cpf, "nome": nome, "telefone": tel, "endereco": end}}, 201


@bp.get("/vendas")
def listar():
    try:
        limite = min(100, max(1, int(request.args.get("limite") or 15)))
    except ValueError:
        limite = 15
    return {"vendas": consultar(VENDA_VIEW + " ORDER BY v.data_transacao DESC, v.id_venda DESC LIMIT %s", [limite])}


@bp.get("/visitas/sem-venda")
def visitas_sem_venda():
    """No modelo novo toda visita já nasce ligada a uma venda: nunca há visita sem venda."""
    return {"visitas": []}


def _ler_itens(b):
    itens = b.get("itens")
    if not isinstance(itens, list) or not itens:
        raise ErroAPI(400, "Adicione pelo menos um produto à venda.")
    vistos = set()
    for it in itens:
        pid, qtd, preco, metr = it.get("produto_id"), it.get("qtd"), it.get("preco_unit"), it.get("metragem")
        if not isinstance(pid, int) or pid in vistos:
            raise ErroAPI(400, "Lista de produtos inválida (produto repetido ou sem código).")
        if isinstance(qtd, bool) or not isinstance(qtd, int) or qtd <= 0:
            raise ErroAPI(400, "Cada produto precisa de uma quantidade inteira maior que zero.")
        if isinstance(preco, bool) or not isinstance(preco, (int, float)) or preco < 0:
            raise ErroAPI(400, "Preço unitário inválido.")
        if metr is not None and (isinstance(metr, bool) or not isinstance(metr, (int, float)) or metr <= 0):
            raise ErroAPI(400, "Metragem inválida.")
        vistos.add(pid)
    return sorted(itens, key=lambda it: it["produto_id"])   # ordem fixa evita deadlock nos FOR UPDATE


@bp.post("/vendas")
def registrar():
    b = request.get_json(silent=True) or {}
    data = data_iso(b.get("data"), "Data da venda")
    if data > date.today().isoformat():
        raise ErroAPI(400, "A data da venda não pode estar no futuro.")
    if b.get("visitas"):
        raise ErroAPI(400, "Visitas não são mais ligadas a uma venda já existente: toda visita é agendada "
                           "a partir de uma venda (tela Visitas e entregas).")
    itens = _ler_itens(b)
    try:
        cpf_vendedor = cpf_de_id(b.get("vendedor_id"))
    except (TypeError, ValueError):
        raise ErroAPI(400, "Selecione um vendedor válido.")

    with transacao() as cur:
        cpf_cliente = resolver_cliente(cur, b.get("cliente"))
        cur.execute("SELECT 1 FROM funcionario WHERE cpf = %s AND funcao = 'Vendedor'", [cpf_vendedor])
        if not cur.fetchone():
            raise ErroAPI(400, "Selecione um vendedor válido.")

        # trava os produtos até o fim da transação (duas vendas ao mesmo tempo não furam o saldo)
        cur.execute("""
            SELECT p.id_produto, p.nome, p.tipo,
                   COALESCE(sm.quantidade_estoque_metros, pe.quantidade_estoque) AS saldo
            FROM produto p
            LEFT JOIN produto_sob_medida sm     ON sm.id_produto = p.id_produto
            LEFT JOIN produto_pronta_entrega pe ON pe.id_produto = p.id_produto
            WHERE p.id_produto = ANY(%s)
            ORDER BY p.id_produto
            FOR UPDATE OF p
        """, [[it["produto_id"] for it in itens]])
        produtos = {p["id_produto"]: p for p in cur.fetchall()}

        linhas, total_produtos = [], 0.0
        for it in itens:
            p = produtos.get(it["produto_id"])
            if not p:
                raise ErroAPI(404, f"Produto {it['produto_id']} não encontrado.")
            medida = p["tipo"] == "Sob medida"
            metragem = float(it.get("metragem") or 1) if medida else None
            consumo = it["qtd"] * (metragem or 1)
            if consumo > float(p["saldo"]):
                un = "m" if medida else "un."
                raise ErroAPI(409, f"Saldo insuficiente de {p['nome']} (disponível: {float(p['saldo']):g} {un})")
            preco = round(it["preco_unit"], 2)
            total_produtos += consumo * preco
            linhas.append((p, it["qtd"], preco, metragem, consumo))
        total_produtos = round(total_produtos, 2)

        cur.execute("""
            INSERT INTO venda (data_transacao, cpf_vendedor, cpf_cliente,
                               valor_total_produtos, valor_total_servicos, valor_final)
            VALUES (%s::date + LOCALTIME, %s, %s, %s, 0, %s)
            RETURNING id_venda
        """, [data, cpf_vendedor, cpf_cliente, total_produtos, total_produtos])
        venda_id = cur.fetchone()["id_venda"]

        for p, qtd, preco, metragem, consumo in linhas:
            cur.execute("""
                INSERT INTO item_venda (id_venda, id_produto, quantidade, preco_unitario_pago, metragem)
                VALUES (%s, %s, %s, %s, %s)
            """, [venda_id, p["id_produto"], qtd, preco, metragem])
            if p["tipo"] == "Sob medida":
                cur.execute("""UPDATE produto_sob_medida
                               SET quantidade_estoque_metros = quantidade_estoque_metros - %s
                               WHERE id_produto = %s""", [consumo, p["id_produto"]])
            else:
                cur.execute("""UPDATE produto_pronta_entrega
                               SET quantidade_estoque = quantidade_estoque - %s
                               WHERE id_produto = %s""", [qtd, p["id_produto"]])

        cur.execute(VENDA_VIEW + " WHERE v.id_venda = %s", [venda_id])
        return {"venda": cur.fetchone()}, 201