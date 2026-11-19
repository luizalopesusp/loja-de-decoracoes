"""Servidor local: entrega o frontend e a API JSON em /api.

    python backend/app.py           → http://localhost:8000

Rotas ficam em backend/rotas/ (um Blueprint por área do sistema).
"""
import psycopg2
from flask import Flask, jsonify, send_from_directory

import config
import db
from erros import ErroAPI
from rotas import BLUEPRINTS


def criar_app() -> Flask:
    app = Flask(__name__, static_folder=None)
    app.json.ensure_ascii = False
    app.json.sort_keys = False

    for bp in BLUEPRINTS:
        app.register_blueprint(bp, url_prefix="/api")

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
        return jsonify(erro=f"Dados inválidos: {e.diag.message_primary}"), 400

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
