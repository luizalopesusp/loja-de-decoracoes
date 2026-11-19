"""Conexão com o PostgreSQL.

Uso nas rotas:

    from db import consultar, consultar_um, transacao

    produtos = consultar("SELECT * FROM produto WHERE tipo = %(tipo)s", {"tipo": "estoque"})
    p = consultar_um("SELECT * FROM produto WHERE id = %s", [1])

    with transacao() as cur:          # várias instruções, commit no final
        cur.execute("UPDATE ...", ...)    # qualquer exceção → rollback
        cur.execute("INSERT ... RETURNING *", ...)
        nova = cur.fetchone()

Sempre passe valores por parâmetro (%s / %(nome)s), nunca concatenando
strings no SQL — evita SQL injection e problemas de aspas.

Linhas voltam como dicionários. Para facilitar o JSON enviado ao frontend:
NUMERIC → float, DATE → 'AAAA-MM-DD' e TIME → 'HH:MM'.
"""
from contextlib import contextmanager
from typing import Any, Dict, List, Optional

import psycopg2.extensions as ext
from psycopg2.extras import RealDictCursor
from psycopg2.pool import ThreadedConnectionPool

import config

# ── conversão de tipos do banco para tipos simples de JSON ──
ext.register_type(ext.new_type(ext.DECIMAL.values, "NUM_FLOAT",
                               lambda v, cur: float(v) if v is not None else None))
ext.register_type(ext.new_type((1082,), "DATE_STR", lambda v, cur: v))                     # date
ext.register_type(ext.new_type((1083,), "TIME_STR", lambda v, cur: v[:5] if v else v))     # time

_pool: Optional[ThreadedConnectionPool] = None


def _obter_pool() -> ThreadedConnectionPool:
    """Cria o pool na primeira utilização (o servidor sobe mesmo com o banco fora do ar)."""
    global _pool
    if _pool is None:
        _pool = ThreadedConnectionPool(1, 10, cursor_factory=RealDictCursor, **config.DB)
    return _pool


@contextmanager
def transacao():
    """Abre uma transação e entrega um cursor. Commit ao sair; rollback se houver erro."""
    pool = _obter_pool()
    conn = pool.getconn()
    try:
        with conn.cursor() as cur:
            yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        pool.putconn(conn)


def consultar(sql: str, params: Any = None) -> List[Dict[str, Any]]:
    """Executa um SELECT e devolve todas as linhas."""
    with transacao() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def consultar_um(sql: str, params: Any = None) -> Optional[Dict[str, Any]]:
    """Executa um SELECT e devolve a primeira linha (ou None)."""
    with transacao() as cur:
        cur.execute(sql, params)
        return cur.fetchone()


def executar(sql: str, params: Any = None) -> int:
    """Executa INSERT/UPDATE/DELETE e devolve o número de linhas afetadas."""
    with transacao() as cur:
        cur.execute(sql, params)
        return cur.rowcount


def executar_script(sql: str) -> None:
    """Executa um arquivo SQL inteiro (ex.: database/schema.sql)."""
    with transacao() as cur:
        cur.execute(sql)


def fechar() -> None:
    global _pool
    if _pool is not None:
        _pool.closeall()
        _pool = None

