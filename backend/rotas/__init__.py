"""Rotas da API, agrupadas por área. Para uma área nova, crie o módulo com um
Blueprint chamado `bp` e acrescente-o em BLUEPRINTS."""
from rotas import agenda, auth, cadastros, estoque, financeiro, vendas

BLUEPRINTS = [auth.bp, financeiro.bp, estoque.bp, agenda.bp, vendas.bp, cadastros.bp]
