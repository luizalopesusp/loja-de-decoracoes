"""Erros da API e utilitários de validação dos parâmetros recebidos."""
from datetime import date, timedelta
from typing import Any, Dict, Optional


class ErroAPI(Exception):
    """Lance nas rotas para responder {"erro": mensagem} com o status indicado."""

    def __init__(self, status: int, mensagem: str):
        super().__init__(mensagem)
        self.status = status
        self.mensagem = mensagem


def opcional(q: Dict[str, Any], chave: str) -> Optional[str]:
    """Filtro opcional da query string: '' ou ausente → None (= sem filtro)."""
    v = q.get(chave)
    return v if v not in ("", None) else None


def exigir_periodo(q: Dict[str, Any]) -> Dict[str, str]:
    de, ate = q.get("de"), q.get("ate")
    if not de or not ate:
        raise ErroAPI(400, "Informe o período (de / até).")
    try:
        date.fromisoformat(de), date.fromisoformat(ate)
    except ValueError:
        raise ErroAPI(400, "Datas devem estar no formato AAAA-MM-DD.")
    if de > ate:
        raise ErroAPI(400, "A data inicial é posterior à final.")
    return {"de": de, "ate": ate}


def periodo_anterior(de: str, ate: str) -> Dict[str, str]:
    """Período usado na comparação: o mês anterior, se [de, ate] for um mês inteiro;
    senão, o período de mesmo tamanho imediatamente antes."""
    d0, d1 = date.fromisoformat(de), date.fromisoformat(ate)
    if d0.day == 1 and (d0.year, d0.month) == (d1.year, d1.month) and (d1 + timedelta(days=1)).day == 1:
        fim = d0 - timedelta(days=1)          # mês inteiro → o mês anterior inteiro
        return {"de": fim.replace(day=1).isoformat(), "ate": fim.isoformat()}
    tamanho = (d1 - d0).days + 1
    fim = d0 - timedelta(days=1)
    return {"de": (fim - timedelta(days=tamanho - 1)).isoformat(), "ate": fim.isoformat()}


# ── validação do corpo JSON (POST/PUT) ──

def texto(b: Dict[str, Any], campo: str, rotulo: str, maximo: int, obrigatorio: bool = True) -> Optional[str]:
    """Texto sem espaços nas pontas. Vazio → erro (ou None, se não obrigatório)."""
    v = b.get(campo)
    v = v.strip() if isinstance(v, str) else ""
    if not v:
        if obrigatorio:
            raise ErroAPI(400, f"Preencha o campo {rotulo}.")
        return None
    if len(v) > maximo:
        raise ErroAPI(400, f"O campo {rotulo} aceita no máximo {maximo} caracteres.")
    return v


def inteiro(b: Dict[str, Any], campo: str, rotulo: str, minimo: int = 0) -> int:
    v = b.get(campo)
    if isinstance(v, bool) or not isinstance(v, int):
        raise ErroAPI(400, f"{rotulo}: informe um número inteiro.")
    if v < minimo:
        raise ErroAPI(400, f"{rotulo}: o valor mínimo é {minimo}.")
    return v


def numero(b: Dict[str, Any], campo: str, rotulo: str, minimo: float = 0) -> float:
    v = b.get(campo)
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise ErroAPI(400, f"{rotulo}: informe um número.")
    if v < minimo:
        raise ErroAPI(400, f"{rotulo}: o valor mínimo é {minimo}.")
    return round(float(v), 2)


def opcao(b: Dict[str, Any], campo: str, rotulo: str, validas) -> str:
    v = b.get(campo)
    if v not in validas:
        raise ErroAPI(400, f"Valor inválido em {rotulo}.")
    return v


def data_iso(v: Any, rotulo: str = "Data") -> str:
    try:
        return date.fromisoformat(v).isoformat()
    except (TypeError, ValueError):
        raise ErroAPI(400, f"{rotulo}: use o formato AAAA-MM-DD.")

def cpf_de_id(n) -> str:
    return f"{int(n):011d}"

def cnpj_de_id(n) -> str:
    return f"{int(n):014d}"

_B36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"

def id_da_placa(placa: str) -> int:
    return int(placa, 36)

def placa_do_id(n) -> str:
    n, s = int(n), ""
    while n:
        n, r = divmod(n, 36)
        s = _B36[r] + s
    return s
