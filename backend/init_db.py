"""Cria as tabelas (database/schema.sql) e popula com os dados de exemplo (database/seed.sql).

    python backend/init_db.py            # cria o banco do zero, se ainda não existir
    python backend/init_db.py --reset    # APAGA tudo e recria
    python backend/init_db.py --sem-dados

O banco (DB_NAME) é criado automaticamente se o usuário tiver permissão.
Os dois arquivos .sql já trazem seu próprio BEGIN/COMMIT, por isso rodam em
uma conexão em modo autocommit (cada arquivo é uma transação só).
"""
import argparse
import sys

import psycopg2
from psycopg2 import sql

import config


def criar_banco_se_preciso() -> None:
    """Cria o banco se ele não existir. Não depende do texto do erro (no Windows em português a
    mensagem do PostgreSQL pode chegar ilegível): se `atelie` não conecta mas `postgres` conecta,
    o servidor, o usuário e a senha estão certos, então o que falta é o banco."""
    try:
        psycopg2.connect(**config.DB).close()
        return
    except psycopg2.OperationalError:
        pass
    # se isto falhar também, o problema é servidor parado, porta ou senha: o erro sobe para main()
    conn = psycopg2.connect(**{**config.DB, "dbname": "postgres"})
    print(f"Criando o banco '{config.DB['dbname']}'…")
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
        conn = psycopg2.connect(**config.DB)
    except psycopg2.OperationalError as e:
        print(f"Erro ao conectar no PostgreSQL ({config.DB['user']}@{config.DB['host']}:{config.DB['port']}):\n  {e}")
        print("Confira as variáveis DB_* em backend/.env")
        return 1

    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT to_regclass('public.produto') IS NOT NULL")
            existe = cur.fetchone()[0]
            if existe and not args.reset:
                print("As tabelas já existem. Use --reset para apagar e recriar.")
                return 0

            cur.execute(config.SCHEMA_SQL.read_text(encoding="utf-8"))
            if not args.sem_dados:
                cur.execute(config.SEED_SQL.read_text(encoding="utf-8"))

            cur.execute("""
                SELECT 'produtos' AS t, COUNT(*) FROM produto UNION ALL
                SELECT 'clientes',      COUNT(*) FROM cliente UNION ALL
                SELECT 'vendas',        COUNT(*) FROM venda   UNION ALL
                SELECT 'visitas',       COUNT(*) FROM visita
            """)
            print("Banco pronto: " + ", ".join(f"{n} {t}" for t, n in cur.fetchall()))
    except psycopg2.Error as e:
        print(f"Erro ao executar os scripts SQL:\n  {e}")
        return 1
    finally:
        conn.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())