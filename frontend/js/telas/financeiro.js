/* Telas de CONTROLE FINANCEIRO: volume de vendas, mais vendidos, lucro e vendedores.
   Cada função recebe os filtros do formulário (o mês já convertido em de/até
   pelo main.js) e preenche a tela. A comparação é sempre com o mês anterior. */
import { api } from '../api.js';
import {
  $, esc, fmtBRL, fmtInt, fmtPct, deltaHTML, stat, tipoTag, emptyRow, margemCls,
  PALETA, catCor, catDot, iniciais,
} from '../utils.js';

export async function carregarVendas(q) {
  const r = await api.volumeVendas(q);
  const a = r.resumo, p = r.anterior;
  $('#v-stats').innerHTML = [
    stat(fmtBRL(a.valor), 'Valor total das vendas', deltaHTML(a.valor, p.valor), 'positive'),
    stat(fmtInt(a.itens), `Itens vendidos · ${fmtInt(a.pedidos)} pedidos`, deltaHTML(a.itens, p.itens), 'accent'),
    stat(fmtInt(a.itens_estoque), 'Produtos de pronta entrega vendidos', deltaHTML(a.itens_estoque, p.itens_estoque)),
    stat(fmtInt(a.itens_medida), 'Produtos sob medida vendidos', deltaHTML(a.itens_medida, p.itens_medida)),
  ].join('');

  $('#v-tbody').innerHTML = r.produtos.length ? r.produtos.map(x => `
    <tr>
      <td>${esc(x.nome)}</td>
      <td>${tipoTag(x.tipo)}</td>
      <td class="muted">${catDot(x.categoria)}${esc(x.categoria)}</td>
      <td class="right">${fmtInt(x.qtd)} <span class="muted" style="font-size:11px">${esc(x.unidade)}</span></td>
      <td class="right">${fmtBRL(x.valor)}</td>
    </tr>`).join('') : emptyRow(5, 'Nenhuma venda neste mês');
}

/** Variação da quantidade vendida em relação ao mês anterior. */
function variacaoQtd(atual, anterior) {
  if (!anterior) return '<span class="badge badge-blue">novo</span>';
  const p = (atual - anterior) / anterior;
  const cls = p > 0.005 ? 'positive' : p < -0.005 ? 'negative' : 'muted';
  return `<span class="${cls}">${p > 0 ? '+' : ''}${fmtPct(p)}</span>`;
}

export async function carregarMaisVendidos(q) {
  const r = await api.maisVendidos(q);
  $('#mv-grid').innerHTML = r.categorias.length ? r.categorias.map(c => `
    <div class="table-wrap cat-card" style="--cat:${catCor(c.categoria)}">
      <table>
        <thead>
          <tr>
            <th colspan="2">${esc(c.categoria)}</th>
            <th class="right">Qtd.</th>
            <th class="right">Receita</th>
            <th class="right" title="Quantidade vendida em relação ao mês anterior">vs mês ant.</th>
          </tr>
        </thead>
        <tbody>
          ${c.itens.length ? c.itens.map((x, i) => `
            <tr>
              <td style="width:36px"><span class="rank ${i < 3 ? 'top' : ''}">${i + 1}</span></td>
              <td>${esc(x.nome)} ${x.tipo === 'medida' ? tipoTag('medida') : ''}</td>
              <td class="right">${fmtInt(x.qtd)}</td>
              <td class="right ${i === 0 ? 'positive' : ''}">${fmtBRL(x.valor)}</td>
              <td class="right" title="${fmtInt(x.qtd_anterior)} no mês anterior">${variacaoQtd(x.qtd, x.qtd_anterior)}</td>
            </tr>`).join('') : emptyRow(5, 'Sem vendas neste mês')}
        </tbody>
      </table>
    </div>`).join('') : `<div class="table-wrap"><table><tbody>${emptyRow(1)}</tbody></table></div>`;
}

/** Gráfico de colunas da margem por categoria (HTML + CSS, sem biblioteca). */
function graficoMargens(cats) {
  if (!cats.length) return '<div class="col-vazio">Sem vendas neste mês.</div>';
  const max = Math.max(...cats.map(c => c.margem), 0.01);
  const escala = Math.ceil(max * 10) / 10;                 // ex.: 43% → eixo até 50%
  const passos = 5;
  const grade = Array.from({ length: passos + 1 }, (_, i) => {
    const v = escala * (passos - i) / passos;
    return `<span style="top:${i / passos * 100}%" data-v="${fmtPct(v).replace(',0%', '%')}"></span>`;
  }).join('');
  const barras = cats.map(c => `
    <div class="col" style="--cor:${catCor(c.categoria)}">
      <div class="col-area">
        <span class="col-val ${margemCls(c.margem)}">${fmtPct(c.margem)}</span>
        <div class="col-bar" style="height:${Math.max(0, c.margem) / escala * 100}%" title="${esc(c.categoria)}: lucro de ${fmtBRL(c.lucro)} sobre ${fmtBRL(c.receita)}"></div>
      </div>
      <div class="col-rotulo">${esc(c.categoria)}<small>lucro ${fmtBRL(c.lucro)}</small></div>
    </div>`).join('');
  return `<div class="col-grade">${grade}</div><div class="col-barras">${barras}</div>`;
}

export async function carregarLucro(q) {
  const r = await api.lucro(q);
  const a = r.resumo;
  const dpp = a.margem_anterior == null ? null : (a.margem - a.margem_anterior) * 100;
  const cats = r.por_categoria.filter(c => c.receita > 0);
  const deltaCls = dpp == null ? 'delta-flat' : dpp > 0.05 ? 'delta-up' : dpp < -0.05 ? 'delta-down' : 'delta-flat';

  $('#l-cards').innerHTML = `
    <div class="lucro-card">
      <div class="lucro-card-title">Margem no mês</div>
      <div class="lucro-big ${margemCls(a.margem)}">${fmtPct(a.margem)}</div>
      <div class="lucro-sub">Sobre ${fmtBRL(a.receita)} em vendas</div>
      <div class="stat-delta lucro-delta ${deltaCls}">${dpp == null ? 'sem vendas no mês anterior'
        : `${dpp >= 0 ? '+' : ''}${dpp.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p. vs mês anterior (${fmtPct(a.margem_anterior)})`}</div>
      <div class="lucro-compare">
        <div><div class="lc-label">Custo dos fornecedores</div><div class="lc-value negative">${fmtBRL(a.custo)}</div></div>
        <div><div class="lc-label">Lucro bruto</div><div class="lc-value positive">${fmtBRL(a.lucro)}</div></div>
      </div>
    </div>`;

  $('#l-cats').innerHTML = graficoMargens(cats);

  $('#l-tbody').innerHTML = r.produtos.length ? r.produtos.map(x => `
    <tr>
      <td>${esc(x.nome)} ${x.tipo === 'medida' ? tipoTag('medida') : ''}<div class="muted" style="font-size:11px">${catDot(x.categoria)}${esc(x.categoria)}</div></td>
      <td class="muted">${esc(x.fornecedor)}</td>
      <td class="right muted">${fmtBRL(x.custo_unit)}</td>
      <td class="right">${fmtBRL(x.preco_unit)}</td>
      <td class="right">${fmtInt(x.qtd)}</td>
      <td class="right muted">${fmtBRL(x.custo)}</td>
      <td class="right">${fmtBRL(x.receita)}</td>
      <td class="right">${fmtBRL(x.receita - x.custo)}</td>
      <td class="right ${margemCls(x.margem)}" style="font-weight:600">${fmtPct(x.margem)}</td>
    </tr>`).join('') : emptyRow(9, 'Nenhuma venda neste mês');
}

export async function carregarVendedores(q) {
  const r = await api.vendedores(q);
  const vs = r.vendedores;
  const total = vs.reduce((s, v) => s + v.total, 0);
  const totalAnt = vs.reduce((s, v) => s + (v.total_anterior || 0), 0);
  const ativos = vs.filter(v => v.num_vendas > 0);
  const melhor = vs[0];

  const destaque = melhor && melhor.total
    ? `<div class="stat stat-destaque">
         <div class="stat-value">${fmtBRL(melhor.total)}</div>
         <div class="stat-label">Melhor resultado do mês</div>
         <div class="stat-nome"><span class="seller-avatar">${esc(iniciais(melhor.nome))}</span>${esc(melhor.nome)}</div>
       </div>`
    : stat('—', 'Melhor resultado do mês');
  $('#s-stats').innerHTML = [
    destaque,
    stat(fmtBRL(total), 'Total da equipe', deltaHTML(total, totalAnt), 'accent'),
    stat(fmtBRL(ativos.length ? total / ativos.length : 0), 'Média por vendedor', '', 'positive'),
  ].join('');

  const max = Math.max(1, ...vs.map(v => v.total));
  const posCls = ['gold', 'silver', 'bronze'];
  const variacao = v => {
    if (!v.total_anterior) return '';
    const p = (v.total - v.total_anterior) / v.total_anterior;
    return ` · <span class="${p > 0.005 ? 'positive' : p < -0.005 ? 'negative' : ''}">${p > 0 ? '+' : ''}${fmtPct(p)} vs mês anterior</span>`;
  };
  $('#s-list').innerHTML = `
    <div class="seller-row seller-head">
      <span style="min-width:20px"></span>
      <span style="flex:1;padding-left:48px">Vendedor</span>
      <span class="seller-track-wrap">Participação</span>
      <span style="min-width:110px;text-align:right">Total vendido</span>
    </div>` + (vs.length ? vs.map((v, i) => `
    <div class="seller-row" style="--cat:${PALETA[i % PALETA.length]}">
      <span class="seller-pos ${v.total ? posCls[i] || '' : ''}">${i + 1}</span>
      <div class="seller-avatar">${esc(iniciais(v.nome))}</div>
      <div class="seller-info">
        <div class="seller-name">${esc(v.nome)}</div>
        <div class="seller-sales-label">${fmtInt(v.num_vendas)} vendas · ticket médio ${v.num_vendas ? fmtBRL(v.total / v.num_vendas) : '—'}${variacao(v)}</div>
      </div>
      <div class="seller-track-wrap">
        <div class="seller-track"><div class="seller-fill" style="width:${v.total / max * 100}%"></div></div>
        <div class="seller-share">${total ? fmtPct(v.total / total) : '—'} do total</div>
      </div>
      <div class="seller-total">${fmtBRL(v.total)}</div>
    </div>`).join('') : `<div class="seller-row" style="justify-content:center;color:var(--muted)">Nenhum vendedor encontrado</div>`);
}
