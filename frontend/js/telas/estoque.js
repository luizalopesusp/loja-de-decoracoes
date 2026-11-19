/* Tela de CONTROLE DE ESTOQUE: cartões de produtos, últimas movimentações e
   o diálogo de "Movimentar". */
import { api } from '../api.js';
import { $, esc, fmtInt, fmtPct, fmtDia, formData, stat, tipoTag, emptyRow, catCor, toast } from '../utils.js';

const NIVEL_LABEL = { normal: 'Nível normal', baixo: 'Estoque baixo', critico: 'Estoque crítico' };
const NIVEL_COR   = { normal: 'positive', baixo: 'warning', critico: 'negative' };
const MOV_LABEL = {
  entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste (inventário)',
  producao_inicio: 'Início de produção', producao_fim: 'Produção concluída',
};
const MOV_BADGE = { entrada: 'badge-green', saida: 'badge-red', ajuste: 'badge-gray', producao_inicio: 'badge-yellow', producao_fim: 'badge-blue' };
let estoqueCache = [];

export async function carregarEstoque(q) {
  const [r, m] = await Promise.all([api.estoque(q), api.movimentacoes({ limite: 12 })]);
  estoqueCache = r.produtos;
  const s = r.resumo;
  $('#e-stats').innerHTML = [
    stat(fmtInt(s.produtos), `Produtos listados · ${fmtInt(s.unidades)} unid. em estoque`, '', 'accent'),
    stat(fmtInt(s.em_producao), 'Peças sob medida em produção'),
    stat(fmtInt(s.baixo), 'Abaixo do mínimo', '', 'warning'),
    stat(fmtInt(s.critico), 'Estoque crítico', '', 'negative'),
  ].join('');

  $('#e-grid').innerHTML = r.produtos.length ? r.produtos.map(p => {
    const medida = p.tipo === 'medida';
    // sob medida: a barra mostra a ocupação da capacidade mensal de produção
    const pct = Math.min(100, (medida ? p.em_producao : p.qtd) / Math.max(p.qtd_max, 1) * 100);
    const info = medida
      ? `<span>Produção ${fmtInt(p.em_producao)} de ${fmtInt(p.qtd_max)}/mês</span><span>${fmtPct(p.em_producao / p.qtd_max)} da capacidade</span>`
      : `<span>${NIVEL_LABEL[p.nivel]} · mín. ${fmtInt(p.qtd_min)}</span><span>máx. ${fmtInt(p.qtd_max)}</span>`;
    return `
    <div class="stock-card" style="--cat:${catCor(p.categoria)}">
      <div class="stock-card-name">${esc(p.nome)}</div>
      <div class="stock-card-cat">${esc(p.categoria)} · ${tipoTag(p.tipo)} · ${esc(p.fornecedor)}</div>
      <div class="stock-qtys">
        <div>
          <div class="stock-card-qty ${medida ? 'accent' : NIVEL_COR[p.nivel]}">${fmtInt(p.qtd)}</div>
          <div class="stock-card-qty-label">${esc(p.unidade)} ${medida ? 'prontas p/ entrega' : 'disponíveis'}</div>
        </div>
        ${medida ? `<div>
          <div class="stock-card-qty small">${fmtInt(p.em_producao)}</div>
          <div class="stock-card-qty-label">em produção</div>
        </div>` : ''}
      </div>
      <div class="stock-bar-wrap">
        <div class="stock-bar-track"><div class="stock-bar-fill ${medida ? (pct >= 85 ? 'baixo' : 'normal') : p.nivel}" style="width:${pct}%"></div></div>
        <div class="stock-bar-info">${info}</div>
      </div>
      <button class="btn btn-ghost btn-sm" type="button" data-mov="${p.id}">Movimentar</button>
    </div>`;
  }).join('') : `<div class="table-wrap" style="grid-column:1/-1"><table><tbody>${emptyRow(1)}</tbody></table></div>`;

  $('#e-mov').innerHTML = m.movimentacoes.length ? m.movimentacoes.map(x => `
    <tr>
      <td class="muted">${fmtDia(x.data)}</td>
      <td>${esc(x.produto)}</td>
      <td><span class="badge ${MOV_BADGE[x.tipo]}">${MOV_LABEL[x.tipo]}</span></td>
      <td class="right">${x.tipo === 'ajuste' ? '= ' : x.tipo === 'saida' ? '− ' : '+ '}${fmtInt(x.qtd)}</td>
      <td class="right muted">${fmtInt(x.saldo)}</td>
      <td class="muted">${esc(x.motivo) || '—'}</td>
    </tr>`).join('') : emptyRow(6, 'Nenhuma movimentação registrada');
}

function abrirMovimentacao(id) {
  const p = estoqueCache.find(x => x.id === id);
  if (!p) return;
  const f = $('#mov-form');
  f.reset();
  f.produto_id.value = p.id;
  $('#mov-title').textContent = `Movimentar · ${p.nome}`;
  const tipos = p.tipo === 'medida'
    ? ['producao_inicio', 'producao_fim', 'saida', 'ajuste']
    : ['entrada', 'saida', 'ajuste'];
  f.tipo.innerHTML = tipos.map(t => `<option value="${t}">${MOV_LABEL[t]}</option>`).join('');
  const atualizarHint = () => {
    const t = f.tipo.value;
    $('#mov-qtd-label').textContent = t === 'ajuste' ? 'Nova quantidade contada' : 'Quantidade';
    f.qtd.min = t === 'ajuste' ? 0 : 1;
    $('#mov-hint').textContent = {
      entrada: `Saldo atual: ${p.qtd} ${p.unidade}`,
      saida: `Saldo atual: ${p.qtd} ${p.unidade} — a saída não pode ultrapassar o saldo.`,
      ajuste: `Substitui o saldo atual (${p.qtd}) pela contagem física.`,
      producao_inicio: `Registra novas peças em produção (hoje: ${p.em_producao}).`,
      producao_fim: `Move peças de “em produção” (${p.em_producao}) para prontas (${p.qtd}).`,
    }[t];
  };
  f.tipo.onchange = atualizarHint;
  atualizarHint();
  $('#mov-dialog').showModal();
}

/** Liga os eventos da tela. `recarregar` é a função de navegação (main.js),
 *  recebida por parâmetro para evitar import circular. */
export function iniciarEstoque(recarregar) {
  $('#mov-form').addEventListener('submit', async e => {
    if (e.submitter?.value !== 'ok') return;
    e.preventDefault();
    const d = formData(e.target);
    try {
      await api.movimentar({ produto_id: Number(d.produto_id), tipo: d.tipo, qtd: Number(d.qtd), motivo: d.motivo });
      $('#mov-dialog').close();
      toast('Movimentação registrada');
      recarregar('estoque');
    } catch (err) { toast(err.message, true); }
  });

  $('#e-grid').addEventListener('click', e => {
    const b = e.target.closest('[data-mov]');
    if (b) abrirMovimentacao(Number(b.dataset.mov));
  });
}
