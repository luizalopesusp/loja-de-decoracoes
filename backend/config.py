"""Configuração do servidor e do banco, lida de variáveis de ambiente.

Os valores podem ficar no arquivo backend/.env (copie de .env.example);
variáveis já definidas no terminal têm prioridade sobre o arquivo.
"""
import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent      # raiz do projeto
FRONTEND_DIR = BASE_DIR / "frontend"
SCHEMA_SQL = BASE_DIR / "database" / "schema.sql"
SEED_SQL = BASE_DIR / "database" / "seed.sql"


def _carregar_env(arquivo: Path) -> None:
    """Leitor mínimo de .env (CHAVE=valor por linha), sem dependências."""
    if not arquivo.exists():
        return
    for linha in arquivo.read_text(encoding="utf-8").splitlines():
        linha = linha.strip()
        if not linha or linha.startswith("#") or "=" not in linha:
            continue
        chave, valor = linha.split("=", 1)
        os.environ.setdefault(chave.strip(), valor.strip().strip("'\""))


_carregar_env(Path(__file__).resolve().parent / ".env")

# Servidor HTTP
HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "8000"))
DEBUG = os.getenv("DEBUG", "1") == "1"

# Assina o cookie de sessão (login). Sem SECRET_KEY no .env, uma chave aleatória é
# gerada a cada vez que o servidor sobe — e todos precisam entrar de novo.
SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_hex(32)

# Banco de dados (parâmetros repassados ao psycopg2.connect)
DB = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", "5432")),
    "dbname": os.getenv("DB_NAME", "atelie"),
    "user": os.getenv("DB_USER", "postgres"),
    "password": os.getenv("DB_PASSWORD", ""),
    "connect_timeout": 3,
}
