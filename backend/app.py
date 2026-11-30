"""Servidor local: entrega o frontend e a API JSON em /api.

    python backend/app.py           → http://localhost:8000

Rotas ficam em backend/rotas/ (um Blueprint por área do sistema).
Todas as rotas da API exigem login, exceto as listadas em ROTAS_PUBLICAS.
"""
import psycopg2
import psycopg2.errors
from flask import Flask, jsonify, request, send_from_directory, session

import config
import db
from erros import ErroAPI
from rotas import BLUEPRINTS

ROTAS_PUBLICAS = {"/api/saude", "/api/login", "/api/logout", "/api/sessao"}

# restrição violada (nome gerado pelo PostgreSQL) → mensagem para o usuário
MENSAGENS_RESTRICAO = {
    "cliente_pkey": "Já existe um cliente com este CPF.",
    "funcionario_pkey": "Já existe um funcionário com este CPF.",
    "funcionario_cnh_key": "Esta CNH já pertence a outro funcionário.",
    "funcionario_login_key": "Este login já está em uso por outro funcionário.",
    "fornecedor_pkey": "Já existe um fornecedor com este CNPJ.",
    "veiculo_pkey": "Já existe um veículo com esta placa.",
    "fk_visita_veiculo": "Este veículo já foi usado em visitas e não pode ser removido.",
    "fk_visita_condutor": "Esta CNH consta em visitas já registradas e não pode ser alterada.",
    "fk_visita_funcionario": "Este funcionário tem visitas registradas.",
    "fk_venda_cliente": "Este cliente tem vendas registradas.",
    "fk_visita_cliente": "Este cliente tem visitas registradas.",
    "fk_venda_vendedor": "Este funcionário tem vendas registradas.",
    "chk_pronta_entrega_estoque": "Estoque insuficiente.",
    "chk_sob_medida_estoque": "Estoque insuficiente.",
}


def criar_app() -> Flask:
    app = Flask(__name__, static_folder=None)
    app.json.ensure_ascii = False
    app.json.sort_keys = False
    app.secret_key = config.SECRET_KEY
    app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")

    for bp in BLUEPRINTS:
        app.register_blueprint(bp, url_prefix="/api")

    # ── login obrigatório na API ──
    @app.before_request
    def exigir_login():
        if request.path.startswith("/api/") and request.path not in ROTAS_PUBLICAS and "usuario" not in session:
            return jsonify(erro="Sua sessão expirou. Entre novamente."), 401

    # ── saúde: o frontend usa para decidir entre servidor e mock ──
    @app.get("/api/saude")
    def saude():
        versao = db.consultar_um("SELECT current_database() AS banco, version() AS versao")
        return {"ok": True, "banco": f"{versao['banco']} · {versao['versao'].split(',')[0]}"}

    # ── erros → {"erro": "..."} (formato que o frontend exibe) ──
    @app.errorhandler(ErroAPI)
    def erro_api(e: ErroAPI):
        return jsonify(erro=e.mensagem), e.status

    @app.errorhandler(psycopg2.OperationalError)
    def banco_fora(e):
        app.logger.error("Falha de conexão com o banco: %s", e)
        return jsonify(erro="Não foi possível conectar ao banco de dados."), 503

    @app.errorhandler(psycopg2.IntegrityError)
    def violacao(e):
        msg = MENSAGENS_RESTRICAO.get(e.diag.constraint_name) or f"Dados inválidos: {e.diag.message_primary}"
        conflito = isinstance(e, (psycopg2.errors.UniqueViolation, psycopg2.errors.ForeignKeyViolation))
        return jsonify(erro=msg), 409 if conflito else 400

    @app.errorhandler(404)
    def nao_encontrado(e):
        return jsonify(erro="Rota não encontrada."), 404

    # ── frontend estático ──
    @app.get("/")
    def index():
        return send_from_directory(config.FRONTEND_DIR, "index.html")

    @app.get("/<path:arquivo>")
    def estaticos(arquivo):
        return send_from_directory(config.FRONTEND_DIR, arquivo)

    return app


app = criar_app()

if __name__ == "__main__":
    print(f"Servidor em http://{config.HOST}:{config.PORT}  (banco: {config.DB['dbname']}@{config.DB['host']})")
    app.run(host=config.HOST, port=config.PORT, debug=config.DEBUG)
