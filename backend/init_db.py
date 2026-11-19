"""Cria as tabelas (database/schema.sql) e popula com dados de exemplo.

    python backend/init_db.py            # cria o banco do zero, se ainda não existir
    python backend/init_db.py --reset    # APAGA tudo e recria
    python backend/init_db.py --sem-dados

O banco (DB_NAME) é criado automaticamente se o usuário tiver permissão.
"""
import argparse
import sys

import psycopg2
from psycopg2 import sql

import config
import db
import seed


def criar_banco_se_preciso() -> None:
    try:
        psycopg2.connect(**config.DB).close()
        return
    except psycopg2.OperationalError as e:
        if "does not exist" not in str(e) and "não existe" not in str(e):
            raise
    print(f"Criando o banco '{config.DB['dbname']}'…")
    conn = psycopg2.connect(**{**config.DB, "dbname": "postgres"})
    conn.autocommit = True
    with conn.cursor() as cur:
        cur.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(config.DB["dbname"])))
    conn.close()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--reset", action="store_true", help="apaga e recria todas as tabelas")
    ap.add_argument("--sem-dados", action="store_true", help="cria só as tabelas, sem dados de exemplo")
    args = ap.parse_args()

    try:
        criar_banco_se_preciso()
        existe = db.consultar_um("SELECT to_regclass('public.produto') IS NOT NULL AS existe")["existe"]
    except psycopg2.OperationalError as e:
        print(f"Erro ao conectar no PostgreSQL ({config.DB['user']}@{config.DB['host']}:{config.DB['port']}):\n  {e}")
        print("Confira as variáveis DB_* em backend/.env")
        return 1

    if existe and not args.reset:
        print("As tabelas já existem. Use --reset para apagar e recriar.")
        return 0

    with db.transacao() as cur:
        cur.execute(config.SCHEMA_SQL.read_text(encoding="utf-8"))
        if not args.sem_dados:
            seed.popular(cur)
    resumo = db.consultar("""
        SELECT 'produtos' AS t, COUNT(*) FROM produto UNION ALL
        SELECT 'vendas', COUNT(*) FROM venda UNION ALL
        SELECT 'agendamentos', COUNT(*) FROM agendamento
    """)
    print("Banco pronto: " + ", ".join(f"{r['count']} {r['t']}" for r in resumo))
    return 0


if __name__ == "__main__":
    sys.exit(main())
