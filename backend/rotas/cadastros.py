"""CADASTROS: funcionários, veículos, fornecedores e produtos.

Camada de compatibilidade com o frontend (ids numéricos):
  • funcionário: id = CPF como número; equipe = funcao (Vendedor, Costureiro, Instalador, Gestor)
  • fornecedor : id = CNPJ como número
  • veículo    : id = placa em base 36
  • produto    : id = id_produto; tipo 'estoque'/'medida' ↔ 'Pronta-entrega'/'Sob medida';
                 categoria = coluna produto.categoria
"""
import re

from flask import Blueprint, request, session
from werkzeug.security import generate_password_hash

from db import consultar, transacao
from erros import (ErroAPI, cnpj_de_id, cpf_de_id, data_iso, id_da_placa, inteiro, numero, opcao,
                   placa_do_id, texto)
from rotas.estoque import ESTOQUE_SQL
from rotas.financeiro import CATEGORIAS

bp = Blueprint("cadastros", __name__)

EQUIPES = ("Vendedor", "Costureiro", "Instalador", "Gestor")      # = chk_funcionario_funcao
TIPO_BANCO = {"estoque": "Pronta-entrega", "medida": "Sob medida"}
LOGIN = re.compile(r"^[a-z0-9._-]{3,40}$")
PLACA = re.compile(r"^[A-Z]{3}\d[A-Z0-9]\d{2}$")          # sem hífen: ABC1234 ou ABC1D23
HORA = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

# nunca selecionar senha_hash nem salário aqui: esta consulta vai para o navegador
FUNCIONARIO_VIEW = """
    SELECT f.cpf::bigint AS id, f.cpf, f.nome_completo AS nome, f.funcao AS cargo,
           f.funcao AS equipe, f.cnh,
           f.funcao = 'Vendedor' AS vendedor,
           CASE WHEN f.funcao IN ('Vendedor', 'Instalador') THEN ARRAY['visita', 'entrega']::text[]
                ELSE ARRAY[]::text[] END AS funcoes,
           f.login, f.login IS NOT NULL AS tem_acesso,
           (SELECT COALESCE(json_agg(json_build_object(
                       'dia', e.dia_semana,
                       'inicio', to_char(e.hora_inicio, 'HH24:MI'),
                       'fim', to_char(e.hora_fim, 'HH24:MI')) ORDER BY e.dia_semana, e.hora_inicio), '[]'::json)
              FROM escala_horaria e WHERE e.cpf_funcionario = f.cpf) AS escala
    FROM funcionario f
"""


# ─────────────── FUNCIONÁRIOS ───────────────

@bp.get("/funcionarios")
def funcionarios():
    return {"funcionarios": consultar(FUNCIONARIO_VIEW + " ORDER BY f.nome_completo")}


def _ler_escala(b):
    """[{dia: 1-7 (1 = segunda), inicio: 'HH:MM', fim: 'HH:MM'}] → lista validada."""
    escala = b.get("escala") or []
    if not isinstance(escala, list):
        raise ErroAPI(400, "Escala horária inválida.")
    vistos, saida = set(), []
    for e in escala:
        dia, ini, fim = (e or {}).get("dia"), (e or {}).get("inicio"), (e or {}).get("fim")
        if isinstance(dia, bool) or not isinstance(dia, int) or not 1 <= dia <= 7:
            raise ErroAPI(400, "Escala horária: dia da semana inválido.")
        if not (isinstance(ini, str) and HORA.match(ini) and isinstance(fim, str) and HORA.match(fim)):
            raise ErroAPI(400, "Escala horária: use horários no formato HH:MM.")
        if fim <= ini:
            raise ErroAPI(400, "Escala horária: o fim do expediente deve ser depois do início.")
        if (dia, ini) in vistos:
            raise ErroAPI(400, "Escala horária: horário repetido no mesmo dia.")
        vistos.add((dia, ini))
        saida.append((dia, ini, fim))
    return saida


def _ler_funcionario(b, atual=None):
    d = {
        "nome": texto(b, "nome", "Nome", 150),
        "funcao": opcao(b, "equipe", "Equipe", EQUIPES),
        "cnh": texto(b, "cnh", "CNH", 20, obrigatorio=False),
        "salario": numero(b, "salario", "Salário") if b.get("salario") not in (None, "") else None,
        "escala": _ler_escala(b),
    }
    # acesso ao sistema: login vazio → sem acesso; senha vazia na edição → mantém a atual
    login = (texto(b, "login", "Login", 40, obrigatorio=False) or "").lower() or None
    senha = b.get("senha") or ""
    if login and not LOGIN.match(login):
        raise ErroAPI(400, "Login: use de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.")
    if senha and len(senha) < 6:
        raise ErroAPI(400, "A senha precisa ter pelo menos 6 caracteres.")
    if login and not senha and not (atual and atual["senha_hash"]):
        raise ErroAPI(400, "Defina uma senha para o novo acesso.")
    d["login"] = login
    d["senha_hash"] = None if not login else generate_password_hash(senha) if senha else atual["senha_hash"]
    return d


def _gravar_escala(cur, cpf, escala):
    cur.execute("DELETE FROM escala_horaria WHERE cpf_funcionario = %s", [cpf])
    for dia, ini, fim in escala:
        cur.execute("INSERT INTO escala_horaria (cpf_funcionario, dia_semana, hora_inicio, hora_fim) "
                    "VALUES (%s, %s, %s, %s)", [cpf, dia, ini, fim])


@bp.post("/funcionarios")
def criar_funcionario():
    b = request.get_json(silent=True) or {}
    cpf = re.sub(r"\D", "", str(b.get("cpf") or ""))
    if len(cpf) != 11:
        raise ErroAPI(400, "Informe o CPF do funcionário (11 dígitos).")
    d = _ler_funcionario(b)
    if d["salario"] is None:
        raise ErroAPI(400, "Informe o salário do funcionário.")
    with transacao() as cur:
        cur.execute("""
            INSERT INTO funcionario (cpf, nome_completo, salario, funcao, cnh, login, senha_hash)
            VALUES (%(cpf)s, %(nome)s, %(salario)s, %(funcao)s, %(cnh)s, %(login)s, %(senha_hash)s)
        """, {**d, "cpf": cpf})
        _gravar_escala(cur, cpf, d["escala"])
        cur.execute(FUNCIONARIO_VIEW + " WHERE f.cpf = %s", [cpf])
        return {"funcionario": cur.fetchone()}, 201


@bp.put("/funcionarios/<int:id>")
def editar_funcionario(id):
    """O CPF é a chave do funcionário e não muda. Salário vazio mantém o atual."""
    cpf = cpf_de_id(id)
    with transacao() as cur:
        cur.execute("SELECT * FROM funcionario WHERE cpf = %s FOR UPDATE", [cpf])
        atual = cur.fetchone()
        if not atual:
            raise ErroAPI(404, "Funcionário não encontrado.")
        d = _ler_funcionario(request.get_json(silent=True) or {}, atual)
        if id == session["usuario"]["id"] and not d["login"]:
            raise ErroAPI(400, "Você não pode remover o seu próprio acesso ao sistema.")
        cur.execute("""
            UPDATE funcionario SET nome_completo = %(nome)s, funcao = %(funcao)s,
                   salario = COALESCE(%(salario)s, salario), cnh = %(cnh)s,
                   login = %(login)s, senha_hash = %(senha_hash)s
            WHERE cpf = %(cpf)s
        """, {**d, "cpf": cpf})
        _gravar_escala(cur, cpf, d["escala"])
        cur.execute(FUNCIONARIO_VIEW + " WHERE f.cpf = %s", [cpf])
        f = cur.fetchone()
        if id == session["usuario"]["id"]:   # mantém o nome exibido no topo atualizado
            session["usuario"] = {**session["usuario"], "nome": f["nome"], "nome_completo": f["nome"],
                                  "cargo": f["cargo"], "funcao": f["cargo"],
                                  "login": f["login"], "vendedor": f["vendedor"]}
        return {"funcionario": f}


# ─────────────── VEÍCULOS ───────────────
# Só veículos com status 'Ativo' aparecem na agenda (ver agenda.py).

STATUS_VEICULO = ("Ativo", "Inativo", "Em manutenção")      # = chk_veiculo_status

VEICULO_VIEW = """
    SELECT placa, status, modelo, marca, ano_fabricacao, capacidade_passageiros,
           data_ultima_revisao::text AS data_ultima_revisao
    FROM veiculo
"""


def _veiculo_view(r):
    return {**r, "id": id_da_placa(r["placa"])}


def _ler_placa(b):
    placa = (texto(b, "placa", "Placa", 10) or "").upper().replace(" ", "").replace("-", "")
    if not PLACA.match(placa):
        raise ErroAPI(400, "Placa inválida. Use o formato ABC-1234 ou ABC1D23.")
    return placa


def _ler_veiculo(b):
    revisao = b.get("data_ultima_revisao") or None
    d = {
        "status": opcao(b, "status", "Status", STATUS_VEICULO),
        "modelo": texto(b, "modelo", "Modelo", 60),
        "marca": texto(b, "marca", "Marca", 60),
        "ano_fabricacao": inteiro(b, "ano_fabricacao", "Ano de fabricação", 1950),
        "capacidade_passageiros": inteiro(b, "capacidade_passageiros", "Capacidade de passageiros", 1),
        "data_ultima_revisao": data_iso(revisao, "Data da última revisão") if revisao else None,
    }
    if d["ano_fabricacao"] > 2100:
        raise ErroAPI(400, "Ano de fabricação inválido.")
    return d


@bp.get("/veiculos")
def veiculos():
    return {"veiculos": [_veiculo_view(r) for r in consultar(VEICULO_VIEW + " ORDER BY placa")]}


@bp.post("/veiculos")
def criar_veiculo():
    b = request.get_json(silent=True) or {}
    d = {**_ler_veiculo(b), "placa": _ler_placa(b)}
    with transacao() as cur:
        cur.execute("""
            INSERT INTO veiculo (placa, status, modelo, marca, ano_fabricacao, capacidade_passageiros,
                                 data_ultima_revisao)
            VALUES (%(placa)s, %(status)s, %(modelo)s, %(marca)s, %(ano_fabricacao)s,
                    %(capacidade_passageiros)s, %(data_ultima_revisao)s)
        """, d)
        cur.execute(VEICULO_VIEW + " WHERE placa = %s", [d["placa"]])
        return {"veiculo": _veiculo_view(cur.fetchone())}, 201


@bp.put("/veiculos/<int:id>")
def editar_veiculo(id):
    """A placa é a chave do veículo (e está nas visitas), por isso não muda na edição."""
    d = {**_ler_veiculo(request.get_json(silent=True) or {}), "placa": placa_do_id(id)}
    with transacao() as cur:
        cur.execute("""
            UPDATE veiculo SET status = %(status)s, modelo = %(modelo)s, marca = %(marca)s,
                   ano_fabricacao = %(ano_fabricacao)s, capacidade_passageiros = %(capacidade_passageiros)s,
                   data_ultima_revisao = %(data_ultima_revisao)s
            WHERE placa = %(placa)s
        """, d)
        if cur.rowcount == 0:
            raise ErroAPI(404, "Veículo não encontrado.")
        cur.execute(VEICULO_VIEW + " WHERE placa = %s", [d["placa"]])
        return {"veiculo": _veiculo_view(cur.fetchone())}


# ─────────────── FORNECEDORES ───────────────
# CNPJ e telefone são obrigatórios.

FORNECEDOR_VIEW = """
    SELECT f.cnpj::bigint AS id,
           substr(f.cnpj, 1, 2) || '.' || substr(f.cnpj, 3, 3) || '.' || substr(f.cnpj, 6, 3) || '/' ||
           substr(f.cnpj, 9, 4) || '-' || substr(f.cnpj, 13, 2) AS cnpj,
           f.nome, f.telefone,
           (SELECT COUNT(*) FROM produto p WHERE p.cnpj_fornecedor = f.cnpj) AS produtos
    FROM fornecedor f
"""


def _cnpj_valido(digitos: str) -> bool:
    if len(digitos) != 14 or len(set(digitos)) == 1:
        return False
    n = [int(c) for c in digitos]
    for tam in (12, 13):
        pesos = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] if tam == 12 else [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        r = sum(a * b for a, b in zip(n[:tam], pesos)) % 11
        if n[tam] != (0 if r < 2 else 11 - r):
            return False
    return True


def _ler_fornecedor(b):
    cnpj = re.sub(r"\D", "", b.get("cnpj") or "")
    if not cnpj:
        raise ErroAPI(400, "Informe o CNPJ do fornecedor.")
    if not _cnpj_valido(cnpj):
        raise ErroAPI(400, "CNPJ inválido. Confira os 14 dígitos.")
    return {"nome": texto(b, "nome", "Nome", 150),
            "telefone": texto(b, "telefone", "Telefone", 20),
            "cnpj": cnpj}


@bp.get("/fornecedores")
def fornecedores():
    return {"fornecedores": consultar(FORNECEDOR_VIEW + " ORDER BY f.nome")}


@bp.post("/fornecedores")
def criar_fornecedor():
    d = _ler_fornecedor(request.get_json(silent=True) or {})
    with transacao() as cur:
        cur.execute("INSERT INTO fornecedor (cnpj, nome, telefone) VALUES (%(cnpj)s, %(nome)s, %(telefone)s)", d)
        cur.execute(FORNECEDOR_VIEW + " WHERE f.cnpj = %s", [d["cnpj"]])
        return {"fornecedor": cur.fetchone()}, 201


@bp.put("/fornecedores/<int:id>")
def editar_fornecedor(id):
    d = _ler_fornecedor(request.get_json(silent=True) or {})
    with transacao() as cur:
        cur.execute("""
            UPDATE fornecedor SET cnpj = %(cnpj)s, nome = %(nome)s, telefone = %(telefone)s
            WHERE cnpj = %(atual)s
        """, {**d, "atual": cnpj_de_id(id)})
        if cur.rowcount == 0:
            raise ErroAPI(404, "Fornecedor não encontrado.")
        cur.execute(FORNECEDOR_VIEW + " WHERE f.cnpj = %s", [d["cnpj"]])
        return {"fornecedor": cur.fetchone()}


# ─────────────── PRODUTOS ───────────────
# qtd_min, qtd_max e unidade enviados pelo front são ignorados (calculados/derivados em estoque.py).

def _ler_produto(cur, b):
    try:
        cnpj = cnpj_de_id(b.get("fornecedor_id"))
    except (TypeError, ValueError):
        raise ErroAPI(400, "Fornecedor inválido.")
    cur.execute("SELECT 1 FROM fornecedor WHERE cnpj = %s", [cnpj])
    if not cur.fetchone():
        raise ErroAPI(400, "Fornecedor inválido.")
    tempo = b.get("tempo_estimado_instalacao", 60)       # minutos; o formulário não pede
    if isinstance(tempo, bool) or not isinstance(tempo, int) or tempo < 0:
        raise ErroAPI(400, "Tempo estimado de instalação inválido.")
    return {
        "nome": texto(b, "nome", "Nome", 150),
        "tipo": TIPO_BANCO[opcao(b, "tipo", "Tipo", tuple(TIPO_BANCO))],
        "categoria": opcao(b, "categoria", "Categoria", CATEGORIAS),
        "preco": numero(b, "preco", "Preço de venda"),
        "custo": numero(b, "custo", "Custo"),
        "cnpj": cnpj,
        "tempo": tempo,
    }


@bp.post("/produtos")
def criar_produto():
    b = request.get_json(silent=True) or {}
    qtd = b.get("qtd")
    if isinstance(qtd, bool) or not isinstance(qtd, (int, float)) or qtd < 0:
        raise ErroAPI(400, "Quantidade inicial: informe um número maior ou igual a zero.")
    with transacao() as cur:
        d = _ler_produto(cur, b)
        medida = d["tipo"] == "Sob medida"
        if not medida and qtd != int(qtd):
            raise ErroAPI(400, "Este produto é vendido em unidades: informe um número inteiro.")
        cur.execute("INSERT INTO produto (nome, tipo, categoria, cnpj_fornecedor) "
                    "VALUES (%(nome)s, %(tipo)s, %(categoria)s, %(cnpj)s) "
                    "RETURNING id_produto", d)
        pid = cur.fetchone()["id_produto"]
        if medida:
            cur.execute("""
                INSERT INTO produto_sob_medida (id_produto, preco_por_metro, tempo_estimado_instalacao,
                                                quantidade_estoque_metros)
                VALUES (%s, %s, %s, %s)
            """, [pid, d["preco"], d["tempo"], qtd])
        else:
            cur.execute("""
                INSERT INTO produto_pronta_entrega (id_produto, preco_unitario, quantidade_estoque)
                VALUES (%s, %s, %s)
            """, [pid, d["preco"], int(qtd)])
        if qtd > 0:   # o estoque inicial vira uma compra, que é de onde vem o custo do produto
            cur.execute("""
                INSERT INTO compra (data_transacao, id_produto, cnpj_fornecedor, quantidade, valor_total_pago)
                VALUES (CURRENT_DATE, %s, %s, %s, %s)
            """, [pid, d["cnpj"], qtd, round(d["custo"] * qtd, 2)])
        cur.execute(f"SELECT * FROM ({ESTOQUE_SQL}) t WHERE id = %s", [pid])
        return {"produto": cur.fetchone()}, 201


@bp.put("/produtos/<int:id>")
def editar_produto(id):
    """Altera nome, categoria, fornecedor e preço. O saldo só muda por movimentação."""
    b = request.get_json(silent=True) or {}
    with transacao() as cur:
        cur.execute("SELECT tipo, cnpj_fornecedor FROM produto WHERE id_produto = %s FOR UPDATE", [id])
        atual = cur.fetchone()
        if not atual:
            raise ErroAPI(404, "Produto não encontrado.")
        d = _ler_produto(cur, b)
        if d["tipo"] != atual["tipo"]:
            raise ErroAPI(409, "O tipo do produto não pode ser alterado depois do cadastro.")
        if d["cnpj"] != atual["cnpj_fornecedor"]:
            cur.execute("SELECT 1 FROM compra WHERE id_produto = %s LIMIT 1", [id])
            if cur.fetchone():
                raise ErroAPI(409, "Este produto já tem compras registradas: o fornecedor não pode ser trocado.")
        cur.execute("UPDATE produto SET nome = %s, categoria = %s, cnpj_fornecedor = %s WHERE id_produto = %s",
                    [d["nome"], d["categoria"], d["cnpj"], id])
        if d["tipo"] == "Sob medida":
            cur.execute("UPDATE produto_sob_medida SET preco_por_metro = %s WHERE id_produto = %s", [d["preco"], id])
        else:
            cur.execute("UPDATE produto_pronta_entrega SET preco_unitario = %s WHERE id_produto = %s", [d["preco"], id])
        cur.execute(f"SELECT * FROM ({ESTOQUE_SQL}) t WHERE id = %s", [id])
        return {"produto": cur.fetchone()}