"""VENDAS E AGENDA: visitas/entregas, disponibilidade de funcionários e veículos.

Camada de compatibilidade com o frontend:
  • tipo 'entrega' ↔ 'Entrega'; tipo 'visita' ↔ 'Entrega e instalação'
  • status: Concluído → concluido, Cancelado → cancelado, Inconcluído → pendente
  • o condutor (CNH) e o veículo são escolhidos aqui, se o front não escolher
  • a visita é do cliente (visita.cpf_cliente) e nasce sem venda; ela é ligada a uma venda
    na tela Registrar venda. Os serviços da venda são recalculados quando a visita muda.
  • só veículos com status 'Ativo' entram na agenda
  • preço do serviço = duração × preço/hora + distância × preço/km (gravado na visita;
    os padrões abaixo podem ser alterados no agendamento)
"""
from flask import Blueprint, request

from db import consultar, transacao
from erros import ErroAPI, cpf_de_id, data_iso, id_da_placa, opcional, placa_do_id
from rotas.vendas import recalcular_venda, resolver_cliente, valor_visita

bp = Blueprint("agenda", __name__)

TIPO_BANCO = {"visita": "Entrega e instalação", "entrega": "Entrega"}
PRECO_HORA = {"Entrega e instalação": 80, "Entrega": 0}     # padrões (mesmos valores do seed)
PRECO_KM = 2.0
DURACAO_PADRAO = 60                                          # minutos, p/ visita sem duração
STATUS_FRONT = ("pendente", "confirmado", "concluido", "cancelado")

# fim previsto da visita (início + duração)
FIM_VISITA = f"(v.data_hora_agendada + COALESCE(v.duracao_minutos, {DURACAO_PADRAO}) * interval '1 minute')"

AGENDAMENTO_VIEW = f"""
    SELECT v.id_visita AS id,
           CASE v.tipo WHEN 'Entrega' THEN 'entrega' ELSE 'visita' END AS tipo,
           v.data_hora_agendada::date AS data,
           to_char(v.data_hora_agendada, 'HH24:MI') AS inicio,
           to_char({FIM_VISITA}, 'HH24:MI') AS fim,
           c.nome_completo AS cliente, v.endereco,
           f.nome_completo AS funcionario,
           v.placa_veiculo AS veiculo,
           CASE v.status WHEN 'Concluído' THEN 'concluido' WHEN 'Cancelado' THEN 'cancelado'
                         ELSE 'pendente' END AS status,
           v.id_venda AS venda_id, ''::text AS obs,
           v.duracao_minutos, v.preco_por_hora, v.distancia_km, v.preco_por_km,
           {valor_visita('v')} AS valor
    FROM visita v
    JOIN cliente c     ON c.cpf = v.cpf_cliente
    JOIN funcionario f ON f.cpf = v.cpf_funcionario_designado
"""


def _minutos(hhmm):
    try:
        h, m = hhmm.split(":")
        return int(h) * 60 + int(m)
    except (AttributeError, ValueError):
        raise ErroAPI(400, "Horário inválido (use HH:MM).")


@bp.get("/agendamentos/precos")
def precos_padrao():
    """Preços sugeridos no formulário de agendamento, por tipo (front: visita/entrega)."""
    return {t: {"preco_por_hora": PRECO_HORA[b], "preco_por_km": PRECO_KM} for t, b in TIPO_BANCO.items()}


def _preco(b, campo, padrao, obrigatorio=False):
    x = b.get(campo)
    if x is None or x == "":
        if obrigatorio:
            raise ErroAPI(400, "Informe a distância (km) até o cliente para calcular o preço do serviço.")
        return padrao
    if isinstance(x, bool) or not isinstance(x, (int, float)) or x < 0:
        raise ErroAPI(400, "Distância e preços do serviço devem ser números maiores ou iguais a zero.")
    return round(float(x), 2)


@bp.get("/agendamentos")
def agendamentos():
    q = request.args
    params = {"de": opcional(q, "de"), "ate": opcional(q, "ate")}
    return {"agendamentos": consultar(AGENDAMENTO_VIEW + """
        WHERE (%(de)s::date  IS NULL OR v.data_hora_agendada >= %(de)s::date)
          AND (%(ate)s::date IS NULL OR v.data_hora_agendada <  %(ate)s::date + 1)
        ORDER BY v.data_hora_agendada, v.id_visita
    """, params)}


def _situacao(cur, data, inicio, fim, ignorar=None):
    """Situação de cada funcionário e veículo no intervalo. Devolve (funcionarios, veiculos)
    com campos internos (cpf, cnh, placa, livre); use _publico() antes de enviar ao navegador."""
    params = {"data": data, "inicio": inicio, "fim": fim, "ignorar": ignorar}
    conflito = f"""
        SELECT v.tipo, to_char(v.data_hora_agendada, 'HH24:MI') AS ini, to_char({FIM_VISITA}, 'HH24:MI') AS fim
        FROM visita v
        WHERE {{filtro}}
          AND v.status <> 'Cancelado'
          AND v.data_hora_agendada < (%(data)s::date + %(fim)s::time)
          AND (%(data)s::date + %(inicio)s::time) < {FIM_VISITA}
          AND (%(ignorar)s::int IS NULL OR v.id_visita <> %(ignorar)s)
        ORDER BY v.data_hora_agendada LIMIT 1
    """
    cur.execute(f"""
        SELECT f.cpf, f.cpf::bigint AS id, f.nome_completo AS nome, f.funcao, f.cnh,
               EXISTS (SELECT 1 FROM escala_horaria e
                        WHERE e.cpf_funcionario = f.cpf
                          AND e.dia_semana = EXTRACT(ISODOW FROM %(data)s::date)
                          AND e.hora_inicio <= %(inicio)s::time
                          AND e.hora_fim    >= %(fim)s::time) AS na_escala,
               c.tipo AS c_tipo, c.ini AS c_ini, c.fim AS c_fim
        FROM funcionario f
        LEFT JOIN LATERAL ({conflito.format(filtro="(v.cpf_funcionario_designado = f.cpf OR v.cnh_condutor = f.cnh)")}) c ON TRUE
        ORDER BY f.nome_completo
    """, params)
    rows = cur.fetchall()
    motoristas_livres = [r for r in rows if r["cnh"] and r["na_escala"] and r["c_tipo"] is None]

    funcs = []
    for r in rows:
        apto = r["funcao"] in ("Vendedor", "Instalador")
        ocupado = r["c_tipo"] is not None
        if not apto:
            motivo = "não faz atendimentos externos"
        elif not r["na_escala"]:
            motivo = "fora da escala neste horário"
        elif ocupado:
            motivo = f"{r['c_tipo']} {r['c_ini']}–{r['c_fim']}"
        elif not r["cnh"] and not motoristas_livres:
            motivo = "sem CNH e nenhum motorista livre"
        else:
            motivo = ""
        funcs.append({
            "cpf": r["cpf"], "cnh": r["cnh"], "id": r["id"], "nome": r["nome"], "cargo": r["funcao"],
            "detalhe": f"{r['funcao']} · {'com CNH' if r['cnh'] else 'sem CNH'}",
            "apto": apto, "disponivel": motivo == "", "motivo": motivo,
            "livre": r["na_escala"] and not ocupado,
        })

    cur.execute(f"""
        SELECT ve.placa, ve.modelo, ve.marca, ve.capacidade_passageiros,
               c.tipo AS c_tipo, c.ini AS c_ini, c.fim AS c_fim
        FROM veiculo ve
        LEFT JOIN LATERAL ({conflito.format(filtro="v.placa_veiculo = ve.placa")}) c ON TRUE
        WHERE ve.status = 'Ativo'
        ORDER BY ve.placa
    """, params)
    veics = []
    for r in cur.fetchall():
        ocupado = r["c_tipo"] is not None
        veics.append({
            "placa": r["placa"], "id": id_da_placa(r["placa"]), "nome": f"{r['modelo']} {r['placa']}",
            "detalhe": f"{r['marca']} · {r['capacidade_passageiros']} passageiros",
            "status": "ativo", "disponivel": not ocupado,
            "motivo": f"{r['c_tipo']} {r['c_ini']}–{r['c_fim']}" if ocupado else "",
        })
    return funcs, veics


def _publico(lista, campos):
    return [{k: x[k] for k in campos} for x in lista]


@bp.get("/disponibilidade")
def disponibilidade():
    q = request.args
    if not q.get("data") or not q.get("inicio") or not q.get("fim"):
        raise ErroAPI(400, "Informe data, início e fim.")
    data_iso(q["data"])
    with transacao() as cur:
        funcs, veics = _situacao(cur, q["data"], q["inicio"], q["fim"])
    return {
        "funcionarios": _publico(funcs, ("id", "nome", "cargo", "detalhe", "apto", "disponivel", "motivo")),
        "veiculos": _publico(veics, ("id", "nome", "detalhe", "status", "disponivel", "motivo")),
    }


def _venda_alvo(cur, cpf_cliente, venda_id):
    """Venda opcional: sem venda_id a visita fica sem venda até ser ligada no Registrar venda."""
    if venda_id is None:
        return None
    cur.execute("SELECT id_venda FROM venda WHERE id_venda = %s AND cpf_cliente = %s", [venda_id, cpf_cliente])
    r = cur.fetchone()
    if not r:
        raise ErroAPI(404, "Venda não encontrada para este cliente.")
    return r["id_venda"]


@bp.post("/agendamentos")
def agendar():
    b = request.get_json(silent=True) or {}
    for k in ("tipo", "data", "inicio", "fim", "cliente", "endereco", "funcionario_id"):
        if not b.get(k):
            raise ErroAPI(400, f"Campo obrigatório: {k}.")
    if b["tipo"] not in TIPO_BANCO:
        raise ErroAPI(400, "Tipo inválido.")
    data_iso(b["data"])
    duracao = _minutos(b["fim"]) - _minutos(b["inicio"])
    if duracao <= 0:
        raise ErroAPI(400, "O horário final deve ser depois do inicial.")
    try:
        cpf_func = cpf_de_id(b["funcionario_id"])
    except (TypeError, ValueError):
        raise ErroAPI(400, "Funcionário inválido.")
    tipo = TIPO_BANCO[b["tipo"]]
    distancia = _preco(b, "distancia_km", None, obrigatorio=True)
    preco_hora = _preco(b, "preco_por_hora", PRECO_HORA[tipo])
    preco_km = _preco(b, "preco_por_km", PRECO_KM)

    with transacao() as cur:
        # trava a agenda do dia para dois pedidos simultâneos não reservarem o mesmo recurso
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", [b["data"]])
        cpf_cliente = resolver_cliente(cur, b["cliente"])
        venda_id = _venda_alvo(cur, cpf_cliente, b.get("venda_id"))
        funcs, veics = _situacao(cur, b["data"], b["inicio"], b["fim"])

        f = next((x for x in funcs if x["cpf"] == cpf_func), None)
        if not f:
            raise ErroAPI(404, "Funcionário não encontrado.")
        if not f["disponivel"]:
            raise ErroAPI(409, f"{f['nome']} indisponível: {f['motivo']}.")

        # condutor: o próprio funcionário (se tem CNH) ou outro funcionário livre com CNH
        if b.get("condutor_id") is not None:
            try:
                cond = next((x for x in funcs if x["cpf"] == cpf_de_id(b["condutor_id"])), None)
            except (TypeError, ValueError):
                cond = None
        elif f["cnh"]:
            cond = f
        else:
            cond = next((x for x in funcs if x["livre"] and x["cnh"]), None)
        if not cond or not cond["cnh"] or not cond["livre"]:
            raise ErroAPI(409, "Nenhum motorista com CNH disponível neste horário.")

        # veículo: o escolhido ou o primeiro livre
        if b.get("veiculo_id"):
            placa = placa_do_id(b["veiculo_id"])
            v = next((x for x in veics if x["placa"] == placa), None)
            if not v:
                raise ErroAPI(404, "Veículo não encontrado.")
            if not v["disponivel"]:
                raise ErroAPI(409, f"{v['nome']} indisponível: {v['motivo']}.")
        else:
            v = next((x for x in veics if x["disponivel"]), None)
            if not v:
                raise ErroAPI(409, "Nenhum veículo disponível neste horário.")

        cur.execute("""
            INSERT INTO visita (id_venda, cpf_cliente, tipo, data_hora_agendada, endereco, status,
                                cpf_funcionario_designado, cnh_condutor, placa_veiculo,
                                duracao_minutos, preco_por_hora, distancia_km, preco_por_km)
            VALUES (%s, %s, %s, %s::date + %s::time, %s, 'Inconcluído', %s, %s, %s, %s, %s, %s, %s)
            RETURNING id_visita
        """, [venda_id, cpf_cliente, tipo, b["data"], b["inicio"], b["endereco"].strip(), cpf_func, cond["cnh"],
              v["placa"], duracao, preco_hora, distancia, preco_km])
        novo_id = cur.fetchone()["id_visita"]
        if venda_id is not None:
            recalcular_venda(cur, venda_id)
        cur.execute(AGENDAMENTO_VIEW + " WHERE v.id_visita = %s", [novo_id])
        return {"agendamento": cur.fetchone()}, 201


@bp.patch("/agendamentos/<int:id>")
def alterar(id):
    b = request.get_json(silent=True) or {}
    novo = b.get("status")
    if novo not in STATUS_FRONT:
        raise ErroAPI(400, "Status inválido.")
    with transacao() as cur:
        cur.execute("SELECT id_venda, status FROM visita WHERE id_visita = %s FOR UPDATE", [id])
        atual = cur.fetchone()
        if not atual:
            raise ErroAPI(404, "Agendamento não encontrado.")
        # 'confirmado' não existe no banco: fica como está (em aberto)
        if novo != "confirmado":
            status_banco = {"pendente": "Inconcluído", "concluido": "Concluído", "cancelado": "Cancelado"}[novo]
            if atual["status"] == "Cancelado" and status_banco != "Cancelado":
                raise ErroAPI(409, "Agendamento cancelado não pode ser reativado: agende novamente.")
            dist, dur = b.get("distancia_km"), b.get("duracao_minutos")       # opcionais (ao concluir)
            for x in (dist, dur):
                if x is not None and (isinstance(x, bool) or not isinstance(x, (int, float)) or x < 0):
                    raise ErroAPI(400, "Distância e duração devem ser números maiores ou iguais a zero.")
            cur.execute("""
                UPDATE visita SET status = %s,
                       distancia_km = COALESCE(%s, distancia_km),
                       duracao_minutos = COALESCE(%s, duracao_minutos)
                WHERE id_visita = %s
            """, [status_banco, dist, int(dur) if dur is not None else None, id])
            if atual["id_venda"] is not None:
                recalcular_venda(cur, atual["id_venda"])
        cur.execute(AGENDAMENTO_VIEW + " WHERE v.id_visita = %s", [id])
        return {"agendamento": cur.fetchone()}