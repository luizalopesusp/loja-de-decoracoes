/* Tela INÍCIO: primeira página depois do login. Resumo do mês, atalhos para
   as partes do sistema, produtos em alerta e as próximas visitas agendadas.
   Usa só rotas que já existem (vendas, lucro, estoque e agenda). */
import { api } from '../api.js';
import {
  $, esc, fmtBRL, fmtInt, fmtPct, HOJE, addDays, parseISO, deltaHTML, stat,
  intervaloMes, nomeMes, MES_ATUAL,
} from '../utils.js';

const STATUS = { pendente: ['Pendente', 'badge-yellow'], confirmado: ['Confirmada', 'badge-green'] };
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
let sessaoRef = null;

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export async function carregarInicio() {
  const nome = sessaoRef?.usuario?.nome?.split(' ')[0] || '';
  $('#in-saudacao').textContent = `${saudacao()}${nome ? `, ${nome}` : ''}`;
  const data = parseISO(HOJE).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  $("#in-data").textContent = data.charAt(0).toUpperCase() + data.slice(1);
  $('#in-mes').textContent = nomeMes(MES_ATUAL);

  const mes = intervaloMes(MES_ATUAL);
  const [vol, luc, est, ag] = await Promise.all([
    api.volumeVendas(mes), api.lucro(mes), api.estoque({}),
    api.agendamentos({ de: HOJE, ate: addDays(HOJE, 30) }),
  ]);

  const ativos = ag.agendamentos.filter(a => a.status === 'pendente' || a.status === 'confirmado');
  const hoje = ativos.filter(a => a.data === HOJE);
  const alertas = est.produtos.filter(p => p.nivel === 'critico' || p.nivel === 'baixo');
  const r = luc.resumo;
  const dpp = r.margem_anterior == null ? null : (r.margem - r.margem_anterior) * 100;

  $('#in-stats').innerHTML = [
    stat(fmtBRL(vol.resumo.valor), 'Vendas do mês', deltaHTML(vol.resumo.valor, vol.anterior.valor), 'positive'),
    stat(fmtPct(r.margem), 'Margem do mês', dpp == null ? '' :
      `<div class="stat-delta ${dpp > 0.05 ? 'delta-up' : dpp < -0.05 ? 'delta-down' : 'delta-flat'}">${dpp >= 0 ? '+' : ''}${dpp.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p. vs mês anterior</div>`),
    stat(fmtInt(alertas.length), 'Produtos com estoque baixo', `<div class="stat-delta delta-flat">${fmtInt(est.resumo.critico)} em nível crítico</div>`, alertas.length ? 'warning' : ''),
    stat(fmtInt(hoje.length), 'Compromissos hoje',
      `<div class="stat-delta delta-flat">${fmtInt(hoje.filter(a => a.tipo === 'visita').length)} visitas · ${fmtInt(hoje.filter(a => a.tipo === 'entrega').length)} entregas</div>`),
  ].join('');

  // próximas visitas (as entregas ficam na agenda completa)
  const visitas = ativos.filter(a => a.tipo === 'visita').slice(0, 7);
  $('#in-visitas').innerHTML = visitas.length ? visitas.map(v => {
    const d = parseISO(v.data);
    const [lbl, cls] = STATUS[v.status];
    const quando = v.data === HOJE ? 'Hoje' : v.data === addDays(HOJE, 1) ? 'Amanhã'
      : d.toLocaleDateString('pt-BR', { weekday: 'long' });
    return `
    <div class="proxima">
      <div class="proxima-dia ${v.data === HOJE ? 'hoje' : ''}"><b>${d.getDate()}</b><small>${MESES_CURTOS[d.getMonth()]}</small></div>
      <div class="proxima-txt">
        <div class="proxima-hora">${quando} · ${v.inicio}–${v.fim}</div>
        <b>${esc(v.cliente)}</b>
        <small>${esc(v.endereco)}</small>
        <small>com ${esc(v.funcionario)}</small>
      </div>
      <span class="badge ${cls}">${lbl}</span>
    </div>`;
  }).join('') : '<div class="vazio-card">Nenhuma visita agendada para os próximos 30 dias.<br><a class="link-header" href="#agenda">Agendar uma visita</a></div>';

  const ordem = { critico: 0, baixo: 1 };
  $('#in-alertas').innerHTML = alertas.length ? alertas.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || a.qtd - b.qtd).slice(0, 5).map(p => `
    <div class="alerta-linha">
      <span class="badge ${p.nivel === 'critico' ? 'badge-red' : 'badge-yellow'}">${p.nivel === 'critico' ? 'Crítico' : 'Baixo'}</span>
      <b>${esc(p.nome)}</b>
      <span class="qtd">${fmtInt(p.qtd)} de mín. ${fmtInt(p.qtd_min)} ${esc(p.unidade)}</span>
    </div>`).join('') + (alertas.length > 5 ? `<div class="alerta-linha"><span class="muted">e mais ${alertas.length - 5} produto(s)…</span></div>` : '')
    : '<div class="vazio-card">Todos os produtos estão acima do estoque mínimo.</div>';
}

export function iniciarInicio(sessao) {
  sessaoRef = sessao;
}
