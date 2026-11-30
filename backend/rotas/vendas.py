"""REGISTRAR VENDA: grava a venda com seus itens e baixa o estoque.

Camada de compatibilidade:
  • o cliente vem como texto (CPF ou nome) e é resolvido para um cliente cadastrado;
    vazio = venda de balcão (venda.cpf_cliente NULL);
  • produto sob medida sem `metragem` no corpo: a quantidade é tratada como metros;
  • a visita é agendada antes da venda (visita.id_venda NULL) e ligada a ela aqui, ao registrar.
    Pode ser anterior (medição, orçamento) ou posterior à venda (entrega, instalação).
"""
import re
from datetime import date

from flask import Blueprint, request

from db import consultar, transacao
from erros import ErroAPI, cpf_de_id, data_iso, texto

bp = Blueprint("vendas", __name__)


def valor_visita(a):
    """Preço do serviço de uma visita (alias `a`): duração × preço/hora + km × preço/km."""
    return (f"ROUND(COALESCE({a}.duracao_minutos, 0) / 60.0 * COALESCE({a}.preco_por_hora, 0)"
            f" + COALESCE({a}.distancia_km, 0) * COALESCE({a}.preco_por_km, 0), 2)")


VENDA_VIEW = f"""
    SELECT v.id_venda AS id, v.data_transacao::date AS data, c.nome_completo AS cliente, v.cpf_cliente,
           f.cpf::bigint AS vendedor_id, f.nome_completo AS vendedor, v.valor_final AS total,
           v.valor_total_produtos AS total_produtos, v.valor_total_servicos AS total_servicos,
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
                        'funcionario', fa.nome_completo, 'valor', {valor_visita('a')})
                        ORDER BY a.data_hora_agendada), '[]'::json)
              FROM visita a
              JOIN funcionario fa ON fa.cpf = a.cpf_funcionario_designado
              WHERE a.id_venda = v.id_venda AND a.status <> 'Cancelado') AS visitas
    FROM venda v
    LEFT JOIN cliente c ON c.cpf = v.cpf_cliente
    JOIN funcionario f  ON f.cpf = v.cpf_vendedor
"""


def recalcular_venda(cur, id_venda):
    """Serviços = soma das visitas não canceladas (duração × preço/hora + km × preço/km)."""
    cur.execute("""
        UPDATE venda ve
           SET valor_total_servicos = s.total,
               valor_final = ve.valor_total_produtos + s.total
          FROM (SELECT COALESCE(SUM(""" + valor_visita("v") + """), 0) AS total
                  FROM visita v
                 WHERE v.id_venda = %s AND v.status <> 'Cancelado') s
         WHERE ve.id_venda = %s
    """, [id_venda, id_venda])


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


# ─────────────── CLIENTES ───────────────
# O endereço é guardado num texto só (endereco_completo). A tela de cadastro monta esse texto
# a partir de rua, número, bairro e cidade.

CLIENTE_VIEW = """
    SELECT c.cpf::bigint AS id, c.cpf, c.nome_completo AS nome, c.telefone,
           c.endereco_completo AS endereco,
           (SELECT COUNT(*) FROM venda v WHERE v.cpf_cliente = c.cpf) AS vendas
    FROM cliente c
"""


@bp.get("/clientes")
def listar_clientes():
    busca = (request.args.get("busca") or "").strip()
    return {"clientes": consultar(CLIENTE_VIEW + """
        WHERE %(b)s = '' OR c.cpf = %(b)s OR position(lower(%(b)s) in lower(c.nome_completo)) > 0
        ORDER BY c.nome_completo
    """, {"b": busca})}


def _ler_cliente(b):
    return {"nome": texto(b, "nome", "Nome", 150),
            "telefone": texto(b, "telefone", "Telefone", 20),
            "endereco": texto(b, "endereco", "Endereço", 500)}


@bp.post("/clientes")
def criar_cliente():
    b = request.get_json(silent=True) or {}
    cpf = re.sub(r"\D", "", str(b.get("cpf") or ""))
    if len(cpf) != 11:
        raise ErroAPI(400, "Informe o CPF do cliente (11 dígitos).")
    d = {**_ler_cliente(b), "cpf": cpf}
    with transacao() as cur:
        cur.execute("""INSERT INTO cliente (cpf, nome_completo, telefone, endereco_completo)
                       VALUES (%(cpf)s, %(nome)s, %(telefone)s, %(endereco)s)""", d)
        cur.execute(CLIENTE_VIEW + " WHERE c.cpf = %s", [cpf])
        return {"cliente": cur.fetchone()}, 201


@bp.put("/clientes/<int:id>")
def editar_cliente(id):
    """O CPF é a chave do cliente e não muda."""
    d = {**_ler_cliente(request.get_json(silent=True) or {}), "cpf": cpf_de_id(id)}
    with transacao() as cur:
        cur.execute("""UPDATE cliente SET nome_completo = %(nome)s, telefone = %(telefone)s,
                              endereco_completo = %(endereco)s
                       WHERE cpf = %(cpf)s""", d)
        if cur.rowcount == 0:
            raise ErroAPI(404, "Cliente não encontrado.")
        cur.execute(CLIENTE_VIEW + " WHERE c.cpf = %s", [d["cpf"]])
        return {"cliente": cur.fetchone()}


@bp.get("/vendas")
def listar():
    try:
        limite = min(100, max(1, int(request.args.get("limite") or 15)))
    except ValueError:
        limite = 15
    return {"vendas": consultar(VENDA_VIEW + " ORDER BY v.data_transacao DESC, v.id_venda DESC LIMIT %s", [limite])}


VISITA_LIVRE_VIEW = f"""
    SELECT a.id_visita AS id, a.data_hora_agendada::date AS data,
           to_char(a.data_hora_agendada, 'HH24:MI') AS inicio,
           to_char(a.data_hora_agendada + COALESCE(a.duracao_minutos, 60) * interval '1 minute', 'HH24:MI') AS fim,
           CASE a.tipo WHEN 'Entrega' THEN 'entrega' ELSE 'visita' END AS tipo,
           c.cpf::bigint AS cliente_id, c.cpf AS cliente_cpf, c.nome_completo AS cliente,
           a.endereco, f.nome_completo AS funcionario,
           CASE a.status WHEN 'Concluído' THEN 'concluido' ELSE 'pendente' END AS status,
           {valor_visita('a')} AS valor
    FROM visita a
    JOIN cliente c     ON c.cpf = a.cpf_cliente
    JOIN funcionario f ON f.cpf = a.cpf_funcionario_designado
    WHERE a.id_venda IS NULL AND a.status <> 'Cancelado'
"""


@bp.get("/visitas/sem-venda")
def visitas_sem_venda():
    """Visitas agendadas que ainda não foram ligadas a uma venda (`ate` opcional limita a data)."""
    q = request.args
    ate = data_iso(q["ate"], "Data") if q.get("ate") else None
    return {"visitas": consultar(VISITA_LIVRE_VIEW + """
          AND (%(ate)s::date IS NULL OR a.data_hora_agendada < %(ate)s::date + 1)
        ORDER BY a.data_hora_agendada DESC, a.id_visita DESC
    """, {"ate": ate})}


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
    visitas = b.get("visitas") or []
    if not isinstance(visitas, list) or any(isinstance(x, bool) or not isinstance(x, int) for x in visitas):
        raise ErroAPI(400, "Lista de visitas inválida.")
    visitas = sorted(set(visitas))
    itens = _ler_itens(b)
    try:
        cpf_vendedor = cpf_de_id(b.get("vendedor_id"))
    except (TypeError, ValueError):
        raise ErroAPI(400, "Selecione um vendedor válido.")

    with transacao() as cur:
        cpf_cliente = resolver_cliente(cur, b["cliente"]) if (b.get("cliente") or "").strip() else None

        # visitas escolhidas: ainda sem venda, não canceladas e todas do mesmo cliente da venda
        if visitas:
            cur.execute("""SELECT id_visita, id_venda, status, cpf_cliente, data_hora_agendada::date AS data
                           FROM visita WHERE id_visita = ANY(%s) ORDER BY id_visita FOR UPDATE""", [visitas])
            achadas = cur.fetchall()
            if len(achadas) != len(visitas):
                raise ErroAPI(404, "Visita não encontrada.")
            if any(a["id_venda"] is not None for a in achadas):
                raise ErroAPI(409, "Uma das visitas escolhidas já está ligada a outra venda.")
            if any(a["status"] == "Cancelado" for a in achadas):
                raise ErroAPI(409, "Visitas canceladas não podem ser ligadas a uma venda.")
            clientes = {a["cpf_cliente"] for a in achadas}
            if len(clientes) > 1:
                raise ErroAPI(409, "As visitas escolhidas são de clientes diferentes.")
            if cpf_cliente is None:
                cpf_cliente = clientes.pop()
            elif cpf_cliente not in clientes:
                raise ErroAPI(409, "As visitas escolhidas são de outro cliente.")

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

        if visitas:
            # visitas até a data da venda já aconteceram; as futuras continuam em aberto
            cur.execute("""UPDATE visita
                              SET id_venda = %s,
                                  status = CASE WHEN data_hora_agendada::date <= %s::date
                                                THEN 'Concluído' ELSE status END
                            WHERE id_visita = ANY(%s)""", [venda_id, data, visitas])
            recalcular_venda(cur, venda_id)

        cur.execute(VENDA_VIEW + " WHERE v.id_venda = %s", [venda_id])
        return {"venda": cur.fetchone()}, 201