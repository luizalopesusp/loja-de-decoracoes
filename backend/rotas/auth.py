"""LOGIN: entrar, sair e consultar quem está logado (cookie de sessão do Flask)."""
from flask import Blueprint, request, session
from werkzeug.security import check_password_hash

from db import consultar_um
from erros import ErroAPI

bp = Blueprint("auth", __name__)


def _publico(f):
    """Dados do usuário que podem ir para o navegador (nunca o hash da senha)."""
    return {"id": f["id"], "nome": f["nome"], "cargo": f["cargo"], "login": f["login"], "vendedor": f["vendedor"]}


@bp.post("/login")
def login():
    b = request.get_json(silent=True) or {}
    login_ = (b.get("login") or "").strip().lower()
    senha = b.get("senha") or ""
    if not login_ or not senha:
        raise ErroAPI(400, "Informe usuário e senha.")
    f = consultar_um("SELECT * FROM funcionario WHERE login = %s", [login_])
    # mesma mensagem para usuário inexistente e senha errada (não revela quais logins existem)
    if not f or not check_password_hash(f["senha_hash"], senha):
        raise ErroAPI(401, "Usuário ou senha incorretos.")
    session.clear()
    session["usuario"] = _publico(f)
    return {"usuario": session["usuario"]}


@bp.post("/logout")
def logout():
    session.clear()
    return {"ok": True}


@bp.get("/sessao")
def sessao():
    return {"usuario": session.get("usuario")}
