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
    """Período de mesmo tamanho imediatamente antes de [de, ate]."""
    d0, d1 = date.fromisoformat(de), date.fromisoformat(ate)
    tamanho = (d1 - d0).days + 1
    fim = d0 - timedelta(days=1)
    return {"de": (fim - timedelta(days=tamanho - 1)).isoformat(), "ate": fim.isoformat()}
