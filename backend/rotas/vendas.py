"""REGISTRAR VENDA: grava a venda com seus produtos e as visitas que levaram a ela.

Uma venda tem:
  • itens (item_venda) — custo e preço gravados no momento da venda;
  • visitas (agendamento.venda_id) — visitas já realizadas ao cliente.

Efeito no estoque (registrado em movimentacao_estoque com motivo "Venda #id"):
  • produto de estoque  → saída (não pode passar do saldo);
  • produto sob medida  → início de produção da quantidade vendida.
"""
from datetime import date

from flask import Blueprint, request

from db import consultar, transacao
from erros import ErroAPI, data_iso, texto

bp = Blueprint("vendas", __name__)

VENDA_VIEW = """
    SELECT v.id, v.data, v.cliente, v.vendedor_id, f.nome AS vendedor,
           (SELECT COALESCE(SUM(i.qtd * i.preco_unit), 0) FROM item_venda i WHERE i.venda_id = v.id) AS total,
           (SELECT COALESCE(json_agg(json_build_object('produto', p.nome, 'qtd', i.qtd, 'unidade', p.unidade,
                                                      'preco_unit', i.preco_unit) ORDER BY p.nome), '[]')
              FROM item_venda i JOIN produto p ON p.id = i.produto_id WHERE i.venda_id = v.id) AS itens,
           (SELECT COALESCE(json_agg(json_build_object('id', a.id, 'data', a.data, 'funcionario', fa.nome)
                                     ORDER BY a.data), '[]')
              FROM agendamento a JOIN funcionario fa ON fa.id = a.funcionario_id WHERE a.venda_id = v.id) AS visitas
    FROM venda v
    JOIN funcionario f ON f.id = v.vendedor_id
"""


@bp.get("/vendas")
def listar():
    try:
        limite = min(100, max(1, int(request.args.get("limite") or 15)))
    except ValueError:
        limite = 15
    return {"vendas": consultar(VENDA_VIEW + " ORDER BY v.data DESC, v.id DESC LIMIT %s", [limite])}


@bp.get("/visitas/sem-venda")
def visitas_sem_venda():
    """Visitas realizadas (até a data da venda, nos 90 dias anteriores) ainda sem venda ligada."""
    ate = data_iso(request.args.get("ate") or date.today().isoformat())
    return {"visitas": consultar("""
        SELECT a.id, a.data, a.inicio, a.fim, a.cliente, a.endereco, a.status, f.nome AS funcionario
        FROM agendamento a
        JOIN funcionario f ON f.id = a.funcionario_id
        WHERE a.tipo = 'visita' AND a.venda_id IS NULL AND a.status <> 'cancelado'
          AND a.data BETWEEN %(ate)s::date - 90 AND %(ate)s::date
        ORDER BY a.data DESC, a.inicio DESC
    """, {"ate": ate})}


def _ler_itens(b):
    itens = b.get("itens")
    if not isinstance(itens, list) or not itens:
        raise ErroAPI(400, "Adicione pelo menos um produto à venda.")
    vistos = set()
    for it in itens:
        pid, qtd, preco = it.get("produto_id"), it.get("qtd"), it.get("preco_unit")
        if not isinstance(pid, int) or pid in vistos:
            raise ErroAPI(400, "Lista de produtos inválida (produto repetido ou sem código).")
        if isinstance(qtd, bool) or not isinstance(qtd, int) or qtd <= 0:
            raise ErroAPI(400, "Cada produto precisa de uma quantidade inteira maior que zero.")
        if isinstance(preco, bool) or not isinstance(preco, (int, float)) or preco < 0:
            raise ErroAPI(400, "Preço unitário inválido.")
        vistos.add(pid)
    return sorted(itens, key=lambda it: it["produto_id"])   # ordem fixa evita deadlock nos FOR UPDATE


@bp.post("/vendas")
def registrar():
    b = request.get_json(silent=True) or {}
    data = data_iso(b.get("data"), "Data da venda")
    if data > date.today().isoformat():
        raise ErroAPI(400, "A data da venda não pode estar no futuro.")
    cliente = texto(b, "cliente", "Cliente", 120, obrigatorio=False)
    itens = _ler_itens(b)
    visitas = b.get("visitas") or []
    if not isinstance(visitas, list) or not all(isinstance(x, int) for x in visitas):
        raise ErroAPI(400, "Lista de visitas inválida.")
    visitas = sorted(set(visitas))

    with transacao() as cur:
        cur.execute("SELECT id, nome FROM funcionario WHERE id = %s AND vendedor", [b.get("vendedor_id")])
        if not cur.fetchone():
            raise ErroAPI(400, "Selecione um vendedor válido.")

        # trava os produtos até o fim da transação (duas vendas ao mesmo tempo não furam o saldo)
        cur.execute("SELECT * FROM produto WHERE id = ANY(%s) ORDER BY id FOR UPDATE",
                    [[it["produto_id"] for it in itens]])
        produtos = {p["id"]: p for p in cur.fetchall()}
        for it in itens:
            p = produtos.get(it["produto_id"])
            if not p:
                raise ErroAPI(404, f"Produto {it['produto_id']} não encontrado.")
            if p["tipo"] == "estoque" and it["qtd"] > p["qtd"]:
                raise ErroAPI(409, f"Saldo insuficiente de {p['nome']} (disponível: {p['qtd']} {p['unidade']})")

        # visitas: precisam ser visitas realizadas até a data da venda e ainda sem venda
        if visitas:
            cur.execute("SELECT * FROM agendamento WHERE id = ANY(%s) ORDER BY id FOR UPDATE", [visitas])
            achadas = cur.fetchall()
            if len(achadas) != len(visitas):
                raise ErroAPI(404, "Alguma das visitas selecionadas não existe mais.")
            for a in achadas:
                if a["tipo"] != "visita" or a["status"] == "cancelado":
                    raise ErroAPI(400, f"O agendamento #{a['id']} não é uma visita válida.")
                if a["venda_id"] is not None:
                    raise ErroAPI(409, f"A visita de {a['cliente']} já está ligada à venda #{a['venda_id']}.")
                if a["data"] > data:
                    raise ErroAPI(400, f"A visita de {a['cliente']} é posterior à data da venda.")
            cliente = cliente or achadas[0]["cliente"]

        cur.execute("INSERT INTO venda (data, vendedor_id, cliente) VALUES (%s, %s, %s) RETURNING id",
                    [data, b["vendedor_id"], cliente])
        venda_id = cur.fetchone()["id"]
        motivo = f"Venda #{venda_id}" + (f" · {cliente}" if cliente else "")

        for it in itens:
            p = produtos[it["produto_id"]]
            cur.execute("""
                INSERT INTO item_venda (venda_id, produto_id, qtd, preco_unit, custo_unit)
                VALUES (%s, %s, %s, %s, %s)
            """, [venda_id, p["id"], it["qtd"], round(it["preco_unit"], 2), p["custo"]])
            if p["tipo"] == "estoque":
                saldo = p["qtd"] - it["qtd"]
                cur.execute("UPDATE produto SET qtd = %s WHERE id = %s", [saldo, p["id"]])
                tipo_mov = "saida"
            else:
                saldo = p["em_producao"] + it["qtd"]
                cur.execute("UPDATE produto SET em_producao = %s WHERE id = %s", [saldo, p["id"]])
                tipo_mov = "producao_inicio"
            cur.execute("""
                INSERT INTO movimentacao_estoque (produto_id, tipo, qtd, motivo, saldo)
                VALUES (%s, %s, %s, %s, %s)
            """, [p["id"], tipo_mov, it["qtd"], motivo[:200], saldo])

        if visitas:
            cur.execute("UPDATE agendamento SET venda_id = %s, status = 'concluido' WHERE id = ANY(%s)",
                        [venda_id, visitas])

        cur.execute(VENDA_VIEW + " WHERE v.id = %s", [venda_id])
        return {"venda": cur.fetchone()}, 201
