"""Rotas da API, agrupadas por área. Para uma área nova, crie o módulo com um
Blueprint chamado `bp` e acrescente-o em BLUEPRINTS."""
from rotas import agenda, estoque, financeiro

BLUEPRINTS = [financeiro.bp, estoque.bp, agenda.bp]
