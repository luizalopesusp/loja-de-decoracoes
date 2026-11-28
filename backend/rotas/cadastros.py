"""CADASTROS: funcionários (com acesso ao sistema), veículos, produtos e fornecedores."""
import re

from flask import Blueprint, request, session
from werkzeug.security import generate_password_hash

from db import consultar, transacao
from erros import ErroAPI, inteiro, numero, opcao, texto

bp = Blueprint("cadastros", __name__)

EQUIPES = ("Venda", "Costura", "Instalação", "Gestão")
FUNCOES = ("visita", "entrega")
STATUS_VEICULO = ("ativo", "manutencao")
PLACA = re.compile(r"^[A-Z]{3}-?\d[A-Z0-9]\d{2}$")      # ABC-1234 ou Mercosul ABC1D23
LOGIN = re.compile(r"^[a-z0-9._-]{3,40}$")

# nunca selecionar senha_hash aqui: esta consulta vai para o navegador
FUNCIONARIO_VIEW = """
    SELECT f.id, f.nome, f.cargo, f.equipe, f.vendedor, f.login,
           f.login IS NOT NULL AS tem_acesso,
           COALESCE(array_agg(ff.funcao ORDER BY ff.funcao) FILTER (WHERE ff.funcao IS NOT NULL), '{}') AS funcoes
    FROM funcionario f
    LEFT JOIN funcionario_funcao ff ON ff.funcionario_id = f.id
"""


def _fmt_kg(kg: int) -> str:
    return f"{kg:,}".replace(",", ".") + " kg"


# ─────────────── FUNCIONÁRIOS ───────────────

@bp.get("/funcionarios")
def funcionarios():
    return {"funcionarios": consultar(FUNCIONARIO_VIEW + " GROUP BY f.id ORDER BY f.nome")}


def _ler_funcionario(b, atual=None):
    d = {
        "nome": texto(b, "nome", "Nome", 120),
        "cargo": texto(b, "cargo", "Cargo", 60),
        "equipe": opcao(b, "equipe", "Equipe", EQUIPES),
        "vendedor": bool(b.get("vendedor")),
    }
    funcoes = b.get("funcoes") or []
    if not isinstance(funcoes, list) or any(f not in FUNCOES for f in funcoes):
        raise ErroAPI(400, "Funções inválidas.")
    d["funcoes"] = sorted(set(funcoes))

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


def _salvar_funcoes(cur, fid, funcoes):
    cur.execute("DELETE FROM funcionario_funcao WHERE funcionario_id = %s", [fid])
    for fn in funcoes:
        cur.execute("INSERT INTO funcionario_funcao (funcionario_id, funcao) VALUES (%s, %s)", [fid, fn])


@bp.post("/funcionarios")
def criar_funcionario():
    d = _ler_funcionario(request.get_json(silent=True) or {})
    with transacao() as cur:
        cur.execute("""
            INSERT INTO funcionario (nome, cargo, equipe, vendedor, login, senha_hash)
            VALUES (%(nome)s, %(cargo)s, %(equipe)s, %(vendedor)s, %(login)s, %(senha_hash)s)
            RETURNING id
        """, d)
        fid = cur.fetchone()["id"]
        _salvar_funcoes(cur, fid, d["funcoes"])
        cur.execute(FUNCIONARIO_VIEW + " WHERE f.id = %s GROUP BY f.id", [fid])
        return {"funcionario": cur.fetchone()}, 201


@bp.put("/funcionarios/<int:id>")
def editar_funcionario(id):
    with transacao() as cur:
        cur.execute("SELECT * FROM funcionario WHERE id = %s FOR UPDATE", [id])
        atual = cur.fetchone()
        if not atual:
            raise ErroAPI(404, "Funcionário não encontrado.")
        d = _ler_funcionario(request.get_json(silent=True) or {}, atual)
        if id == session["usuario"]["id"] and not d["login"]:
            raise ErroAPI(400, "Você não pode remover o seu próprio acesso ao sistema.")
        cur.execute("""
            UPDATE funcionario SET nome = %(nome)s, cargo = %(cargo)s, equipe = %(equipe)s,
                   vendedor = %(vendedor)s, login = %(login)s, senha_hash = %(senha_hash)s
            WHERE id = %(id)s
        """, {**d, "id": id})
        _salvar_funcoes(cur, id, d["funcoes"])
        cur.execute(FUNCIONARIO_VIEW + " WHERE f.id = %s GROUP BY f.id", [id])
        f = cur.fetchone()
        if id == session["usuario"]["id"]:   # mantém o nome exibido no topo atualizado
            session["usuario"] = {k: f[k] for k in ("id", "nome", "cargo", "login", "vendedor")}
        return {"funcionario": f}


# ─────────────── VEÍCULOS ───────────────

def _veiculo_view(v):
    return {**v, "capacidade": _fmt_kg(v["capacidade_kg"])}


@bp.get("/veiculos")
def veiculos():
    return {"veiculos": [_veiculo_view(v) for v in consultar("SELECT * FROM veiculo ORDER BY modelo, placa")]}


def _ler_veiculo(b):
    placa = (texto(b, "placa", "Placa", 10) or "").upper().replace(" ", "")
    if not PLACA.match(placa):
        raise ErroAPI(400, "Placa inválida. Use o formato ABC-1234 ou ABC1D23.")
    if "-" not in placa:
        placa = placa[:3] + "-" + placa[3:]
    return {
        "modelo": texto(b, "modelo", "Modelo", 60),
        "placa": placa,
        "capacidade_kg": inteiro(b, "capacidade_kg", "Capacidade (kg)", 1),
        "status": opcao(b, "status", "Status", STATUS_VEICULO),
    }


@bp.post("/veiculos")
def criar_veiculo():
    d = _ler_veiculo(request.get_json(silent=True) or {})
    with transacao() as cur:
        cur.execute("""
            INSERT INTO veiculo (modelo, placa, capacidade_kg, status)
            VALUES (%(modelo)s, %(placa)s, %(capacidade_kg)s, %(status)s) RETURNING *
        """, d)
        return {"veiculo": _veiculo_view(cur.fetchone())}, 201


@bp.put("/veiculos/<int:id>")
def editar_veiculo(id):
    d = _ler_veiculo(request.get_json(silent=True) or {})
    with transacao() as cur:
        cur.execute("""
            UPDATE veiculo SET modelo = %(modelo)s, placa = %(placa)s,
                   capacidade_kg = %(capacidade_kg)s, status = %(status)s
            WHERE id = %(id)s RETURNING *
        """, {**d, "id": id})
        v = cur.fetchone()
        if not v:
            raise ErroAPI(404, "Veículo não encontrado.")
        return {"veiculo": _veiculo_view(v)}


# ─────────────── FORNECEDORES ───────────────

FORNECEDOR_VIEW = """
    SELECT f.id, f.nome, f.cnpj, f.telefone, f.email,
           (SELECT COUNT(*) FROM produto p WHERE p.fornecedor_id = f.id) AS produtos
    FROM fornecedor f
"""
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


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
    d = {
        "nome": texto(b, "nome", "Nome", 120),
        "telefone": texto(b, "telefone", "Telefone", 20, obrigatorio=False),
        "email": (texto(b, "email", "E-mail", 120, obrigatorio=False) or "").lower() or None,
    }
    cnpj = re.sub(r"\D", "", b.get("cnpj") or "")
    if cnpj and not _cnpj_valido(cnpj):
        raise ErroAPI(400, "CNPJ inválido. Confira os 14 dígitos.")
    d["cnpj"] = f"{cnpj[:2]}.{cnpj[2:5]}.{cnpj[5:8]}/{cnpj[8:12]}-{cnpj[12:]}" if cnpj else None
    if d["email"] and not EMAIL.match(d["email"]):
        raise ErroAPI(400, "E-mail inválido.")
    return d


@bp.get("/fornecedores")
def fornecedores():
    return {"fornecedores": consultar(FORNECEDOR_VIEW + " ORDER BY f.nome")}


@bp.post("/fornecedores")
def criar_fornecedor():
    d = _ler_fornecedor(request.get_json(silent=True) or {})
    with transacao() as cur:
        cur.execute("""
            INSERT INTO fornecedor (nome, cnpj, telefone, email)
            VALUES (%(nome)s, %(cnpj)s, %(telefone)s, %(email)s) RETURNING id
        """, d)
        cur.execute(FORNECEDOR_VIEW + " WHERE f.id = %s", [cur.fetchone()["id"]])
        return {"fornecedor": cur.fetchone()}, 201


@bp.put("/fornecedores/<int:id>")
def editar_fornecedor(id):
    d = _ler_fornecedor(request.get_json(silent=True) or {})
    with transacao() as cur:
        cur.execute("""
            UPDATE fornecedor SET nome = %(nome)s, cnpj = %(cnpj)s, telefone = %(telefone)s, email = %(email)s
            WHERE id = %(id)s
        """, {**d, "id": id})
        if cur.rowcount == 0:
            raise ErroAPI(404, "Fornecedor não encontrado.")
        cur.execute(FORNECEDOR_VIEW + " WHERE f.id = %s", [id])
        return {"fornecedor": cur.fetchone()}


# ─────────────── PRODUTOS ───────────────


def _ler_produto(cur, b):
    d = {
        "nome": texto(b, "nome", "Nome", 120),
        "tipo": opcao(b, "tipo", "Tipo", ("estoque", "medida")),
        "unidade": texto(b, "unidade", "Unidade", 10),
        "custo": numero(b, "custo", "Custo"),
        "preco": numero(b, "preco", "Preço de venda"),
        "qtd_min": inteiro(b, "qtd_min", "Estoque mínimo"),
        "qtd_max": inteiro(b, "qtd_max", "Estoque máximo"),
    }
    if d["qtd_max"] < d["qtd_min"]:
        raise ErroAPI(400, "O estoque máximo não pode ser menor que o mínimo.")
    cur.execute("SELECT id FROM categoria WHERE nome = %s", [b.get("categoria")])
    cat = cur.fetchone()
    if not cat:
        raise ErroAPI(400, "Categoria inválida.")
    cur.execute("SELECT id FROM fornecedor WHERE id = %s", [b.get("fornecedor_id")])
    if not cur.fetchone():
        raise ErroAPI(400, "Fornecedor inválido.")
    d["categoria_id"] = cat["id"]
    d["fornecedor_id"] = b["fornecedor_id"]
    return d


@bp.post("/produtos")
def criar_produto():
    b = request.get_json(silent=True) or {}
    qtd = inteiro(b, "qtd", "Quantidade inicial")
    with transacao() as cur:
        d = _ler_produto(cur, b)
        cur.execute("""
            INSERT INTO produto (nome, categoria_id, fornecedor_id, tipo, unidade, custo, preco, qtd, qtd_min, qtd_max)
            VALUES (%(nome)s, %(categoria_id)s, %(fornecedor_id)s, %(tipo)s, %(unidade)s, %(custo)s, %(preco)s,
                    %(qtd)s, %(qtd_min)s, %(qtd_max)s)
            RETURNING id
        """, {**d, "qtd": qtd})
        pid = cur.fetchone()["id"]
        if qtd > 0:   # o saldo inicial também fica registrado nas movimentações
            cur.execute("""
                INSERT INTO movimentacao_estoque (produto_id, tipo, qtd, motivo, saldo)
                VALUES (%s, 'entrada', %s, 'Estoque inicial (cadastro)', %s)
            """, [pid, qtd, qtd])
        cur.execute("SELECT * FROM vw_estoque WHERE id = %s", [pid])
        return {"produto": cur.fetchone()}, 201


@bp.put("/produtos/<int:id>")
def editar_produto(id):
    """Altera o cadastro. A quantidade em estoque só muda por movimentação."""
    b = request.get_json(silent=True) or {}
    with transacao() as cur:
        cur.execute("SELECT tipo FROM produto WHERE id = %s FOR UPDATE", [id])
        atual = cur.fetchone()
        if not atual:
            raise ErroAPI(404, "Produto não encontrado.")
        d = _ler_produto(cur, b)
        if d["tipo"] != atual["tipo"]:
            cur.execute("SELECT 1 FROM produto WHERE id = %s AND em_producao > 0", [id])
            if cur.fetchone():
                raise ErroAPI(409, "Há peças em produção: conclua a produção antes de mudar o tipo.")
        cur.execute("""
            UPDATE produto SET nome = %(nome)s, categoria_id = %(categoria_id)s, fornecedor_id = %(fornecedor_id)s,
                   tipo = %(tipo)s, unidade = %(unidade)s, custo = %(custo)s, preco = %(preco)s,
                   qtd_min = %(qtd_min)s, qtd_max = %(qtd_max)s
            WHERE id = %(id)s
        """, {**d, "id": id})
        cur.execute("SELECT * FROM vw_estoque WHERE id = %s", [id])
        return {"produto": cur.fetchone()}
