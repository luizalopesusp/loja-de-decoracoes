"""GESTÃO DE FUNCIONÁRIOS E VEÍCULOS: agenda de visitas/entregas e disponibilidade."""
from flask import Blueprint, request

from db import consultar, transacao
from erros import ErroAPI, opcional

bp = Blueprint("agenda", __name__)

STATUS = ("pendente", "confirmado", "concluido", "cancelado")

# agendamento + nomes do funcionário e do veículo (formato esperado pelo frontend)
AGENDAMENTO_VIEW = """
    SELECT a.*, f.nome AS funcionario,
           CASE WHEN v.id IS NULL THEN NULL ELSE v.modelo || ' · ' || v.placa END AS veiculo
    FROM agendamento a
    JOIN funcionario f  ON f.id = a.funcionario_id
    LEFT JOIN veiculo v ON v.id = a.veiculo_id
"""

# primeiro agendamento ativo que se sobrepõe a [inicio, fim) na data — usado em LATERAL
CONFLITO = """
    SELECT a.tipo, a.inicio, a.fim FROM agendamento a
    WHERE a.{campo} = {alias}.id AND a.data = %(data)s AND a.status <> 'cancelado'
      AND a.inicio < %(fim)s AND %(inicio)s < a.fim
      AND (%(ignorar)s::int IS NULL OR a.id <> %(ignorar)s)
    ORDER BY a.inicio LIMIT 1
"""


def _fmt_kg(kg: int) -> str:
    return f"{kg:,}".replace(",", ".") + " kg"


@bp.get("/funcionarios")
def funcionarios():
    return {"funcionarios": consultar("""
        SELECT f.*, COALESCE(array_agg(ff.funcao ORDER BY ff.funcao) FILTER (WHERE ff.funcao IS NOT NULL), '{}') AS funcoes
        FROM funcionario f
        LEFT JOIN funcionario_funcao ff ON ff.funcionario_id = f.id
        GROUP BY f.id ORDER BY f.id
    """)}


@bp.get("/veiculos")
def veiculos():
    vs = consultar("SELECT * FROM veiculo ORDER BY id")
    for v in vs:
        v["capacidade"] = _fmt_kg(v["capacidade_kg"])
    return {"veiculos": vs}


@bp.get("/agendamentos")
def agendamentos():
    q = request.args
    params = {"de": opcional(q, "de"), "ate": opcional(q, "ate")}
    return {"agendamentos": consultar(AGENDAMENTO_VIEW + """
        WHERE (%(de)s::date  IS NULL OR a.data >= %(de)s)
          AND (%(ate)s::date IS NULL OR a.data <= %(ate)s)
        ORDER BY a.data, a.inicio
    """, params)}


def calcular_disponibilidade(cur, tipo, data, inicio, fim, ignorar=None):
    params = {"tipo": tipo, "data": data, "inicio": inicio, "fim": fim, "ignorar": ignorar}
    cur.execute(f"""
        SELECT f.id, f.nome, f.cargo, f.cargo || ' · ' || f.equipe AS detalhe,
               EXISTS (SELECT 1 FROM funcionario_funcao ff
                       WHERE ff.funcionario_id = f.id AND ff.funcao = %(tipo)s) AS apto,
               c.tipo AS c_tipo, c.inicio AS c_inicio, c.fim AS c_fim
        FROM funcionario f
        LEFT JOIN LATERAL ({CONFLITO.format(campo='funcionario_id', alias='f')}) c ON TRUE
        ORDER BY f.id
    """, params)
    funcs = []
    for r in cur.fetchall():
        ocupado = r["apto"] and r["c_tipo"] is not None
        funcs.append({
            "id": r["id"], "nome": r["nome"], "cargo": r["cargo"], "detalhe": r["detalhe"], "apto": r["apto"],
            "disponivel": r["apto"] and not ocupado,
            "motivo": f"não realiza {tipo}s" if not r["apto"]
                      else f"{r['c_tipo']} {r['c_inicio']}–{r['c_fim']}" if ocupado else "",
        })

    cur.execute(f"""
        SELECT v.*, c.tipo AS c_tipo, c.inicio AS c_inicio, c.fim AS c_fim
        FROM veiculo v
        LEFT JOIN LATERAL ({CONFLITO.format(campo='veiculo_id', alias='v')}) c ON TRUE
        ORDER BY v.id
    """, params)
    veics = []
    for r in cur.fetchall():
        ativo = r["status"] == "ativo"
        ocupado = ativo and r["c_tipo"] is not None
        veics.append({
            "id": r["id"], "nome": f"{r['modelo']} · {r['placa']}", "detalhe": f"Capacidade {_fmt_kg(r['capacidade_kg'])}",
            "status": r["status"], "disponivel": ativo and not ocupado,
            "motivo": "em manutenção" if not ativo else f"{r['c_tipo']} {r['c_inicio']}–{r['c_fim']}" if ocupado else "",
        })
    return {"funcionarios": funcs, "veiculos": veics}


@bp.get("/disponibilidade")
def disponibilidade():
    q = request.args
    if not q.get("data") or not q.get("inicio") or not q.get("fim"):
        raise ErroAPI(400, "Informe data, início e fim.")
    with transacao() as cur:
        return calcular_disponibilidade(cur, q.get("tipo"), q["data"], q["inicio"], q["fim"])


@bp.post("/agendamentos")
def agendar():
    b = request.get_json(silent=True) or {}
    for k in ("tipo", "data", "inicio", "fim", "cliente", "endereco", "funcionario_id"):
        if not b.get(k):
            raise ErroAPI(400, f"Campo obrigatório: {k}.")
    if b["fim"] <= b["inicio"]:
        raise ErroAPI(400, "O horário final deve ser depois do inicial.")
    if b["tipo"] == "entrega" and not b.get("veiculo_id"):
        raise ErroAPI(400, "Entregas exigem um veículo.")

    with transacao() as cur:
        # trava a agenda do dia para dois pedidos simultâneos não reservarem o mesmo recurso
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [b["data"]])
        d = calcular_disponibilidade(cur, b["tipo"], b["data"], b["inicio"], b["fim"])
        f = next((x for x in d["funcionarios"] if x["id"] == b["funcionario_id"]), None)
        if not f:
            raise ErroAPI(404, "Funcionário não encontrado.")
        if not f["disponivel"]:
            raise ErroAPI(409, f"{f['nome']} indisponível: {f['motivo']}.")
        if b.get("veiculo_id"):
            v = next((x for x in d["veiculos"] if x["id"] == b["veiculo_id"]), None)
            if not v:
                raise ErroAPI(404, "Veículo não encontrado.")
            if not v["disponivel"]:
                raise ErroAPI(409, f"{v['nome']} indisponível: {v['motivo']}.")

        cur.execute("""
            INSERT INTO agendamento (tipo, data, inicio, fim, cliente, endereco, obs, funcionario_id, veiculo_id)
            VALUES (%(tipo)s, %(data)s, %(inicio)s, %(fim)s, %(cliente)s, %(endereco)s, %(obs)s, %(funcionario_id)s, %(veiculo_id)s)
            RETURNING id
        """, {**b, "obs": b.get("obs") or "", "veiculo_id": b.get("veiculo_id") or None})
        novo_id = cur.fetchone()["id"]
        cur.execute(AGENDAMENTO_VIEW + " WHERE a.id = %s", [novo_id])
        return {"agendamento": cur.fetchone()}, 201


@bp.patch("/agendamentos/<int:id>")
def alterar(id):
    b = request.get_json(silent=True) or {}
    if b.get("status") not in STATUS:
        raise ErroAPI(400, "Status inválido.")
    with transacao() as cur:
        cur.execute("UPDATE agendamento SET status = %s WHERE id = %s", [b["status"], id])
        if cur.rowcount == 0:
            raise ErroAPI(404, "Agendamento não encontrado.")
        cur.execute(AGENDAMENTO_VIEW + " WHERE a.id = %s", [id])
        return {"agendamento": cur.fetchone()}
