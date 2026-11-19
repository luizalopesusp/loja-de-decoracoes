/* Telas de DADOS FINANCEIROS: volume de vendas, mais vendidos, lucro e vendedores.
   Cada função recebe os filtros do formulário (objeto simples) e preenche a tela. */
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
    stat(fmtInt(a.itens_estoque), 'Produtos de estoque', deltaHTML(a.itens_estoque, p.itens_estoque)),
    stat(fmtInt(a.itens_medida), 'Produtos sob medida', deltaHTML(a.itens_medida, p.itens_medida)),
  ].join('');

  $('#v-tbody').innerHTML = r.produtos.length ? r.produtos.map(x => `
    <tr>
      <td>${esc(x.nome)}</td>
      <td>${tipoTag(x.tipo)}</td>
      <td class="muted">${catDot(x.categoria)}${esc(x.categoria)}</td>
      <td class="right">${fmtInt(x.qtd)} <span class="muted" style="font-size:11px">${esc(x.unidade)}</span></td>
      <td class="right">${fmtBRL(x.valor)}</td>
      <td class="right muted">${fmtBRL(x.valor / x.qtd)}</td>
    </tr>`).join('') : emptyRow(6);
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
          </tr>
        </thead>
        <tbody>
          ${c.itens.length ? c.itens.map((x, i) => `
            <tr>
              <td style="width:36px"><span class="rank ${i < 3 ? 'top' : ''}">${i + 1}</span></td>
              <td>${esc(x.nome)} ${x.tipo === 'medida' ? tipoTag('medida') : ''}</td>
              <td class="right">${fmtInt(x.qtd)}</td>
              <td class="right ${i === 0 ? 'positive' : ''}">${fmtBRL(x.valor)}</td>
            </tr>`).join('') : emptyRow(4, 'Sem vendas no período')}
        </tbody>
      </table>
    </div>`).join('') : `<div class="table-wrap"><table><tbody>${emptyRow(1)}</tbody></table></div>`;
}

export async function carregarLucro(q) {
  const r = await api.lucro(q);
  const a = r.resumo;
  const dpp = a.margem_anterior == null ? null : (a.margem - a.margem_anterior) * 100;
  const cats = r.por_categoria.filter(c => c.receita > 0);
  const maior = cats[0], menor = cats[cats.length - 1];

  $('#l-cards').innerHTML = `
    <div class="lucro-card">
      <div class="lucro-card-title">Margem no período</div>
      <div class="lucro-big ${margemCls(a.margem)}">${fmtPct(a.margem)}</div>
      <div class="lucro-sub">Sobre ${fmtBRL(a.receita)} em vendas · markup de ${fmtPct(a.markup)}</div>
      <div class="lucro-compare">
        <div><div class="lc-label">Custo dos fornecedores</div><div class="lc-value negative">${fmtBRL(a.custo)}</div></div>
        <div><div class="lc-label">Lucro bruto</div><div class="lc-value positive">${fmtBRL(a.lucro)}</div></div>
      </div>
    </div>
    <div class="lucro-card">
      <div class="lucro-card-title">Variação vs período anterior</div>
      <div class="lucro-big accent">${dpp == null ? '—' : (dpp >= 0 ? '+' : '') + dpp.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' p.p.'}</div>
      <div class="lucro-sub">Período anterior: ${a.margem_anterior == null ? 'sem vendas' : fmtPct(a.margem_anterior)}</div>
      <div class="lucro-compare">
        <div><div class="lc-label">Maior margem</div><div class="lc-value positive">${maior ? esc(maior.categoria) + ' ' + fmtPct(maior.margem) : '—'}</div></div>
        <div><div class="lc-label">Menor margem</div><div class="lc-value warning">${menor ? esc(menor.categoria) + ' ' + fmtPct(menor.margem) : '—'}</div></div>
      </div>
    </div>`;

  const maxM = Math.max(0.01, ...cats.map(c => c.margem));
  $('#l-cats').innerHTML = cats.length ? cats.map(c => `
    <div class="bar-row">
      <div class="bar-name">${catDot(c.categoria)}${esc(c.categoria)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.max(0, c.margem / maxM * 100)}%;background:${catCor(c.categoria)}"></div></div>
      <div class="bar-val"><strong class="${margemCls(c.margem)}">${fmtPct(c.margem)}</strong> · ${fmtBRL(c.lucro)}</div>
    </div>`).join('') : '<div class="form-hint">Sem vendas no período.</div>';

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
      <td class="right muted">${fmtPct(x.markup)}</td>
    </tr>`).join('') : emptyRow(10);
}

export async function carregarVendedores(q) {
  const r = await api.vendedores(q);
  const vs = r.vendedores;
  const total = vs.reduce((s, v) => s + v.total, 0);
  const ativos = vs.filter(v => v.num_vendas > 0);
  const melhor = vs[0];

  $('#s-stats').innerHTML = [
    stat(fmtBRL(total), 'Total da equipe', '', 'accent'),
    stat(fmtInt(ativos.length), `Vendedores com vendas · de ${vs.length}`),
    stat(fmtBRL(ativos.length ? total / ativos.length : 0), 'Média por vendedor ativo', '', 'positive'),
    stat(melhor && melhor.total ? fmtBRL(melhor.total) : '—', melhor && melhor.total ? `Melhor resultado · ${esc(melhor.nome)}` : 'Melhor resultado'),
  ].join('');

  const max = Math.max(1, ...vs.map(v => v.total));
  const posCls = ['gold', 'silver', 'bronze'];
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
        <div class="seller-sales-label">${fmtInt(v.num_vendas)} vendas · ${esc(v.equipe)} · ticket médio ${v.num_vendas ? fmtBRL(v.total / v.num_vendas) : '—'}</div>
      </div>
      <div class="seller-track-wrap">
        <div class="seller-track"><div class="seller-fill" style="width:${v.total / max * 100}%"></div></div>
        <div class="seller-share">${total ? fmtPct(v.total / total) : '—'} do total</div>
      </div>
      <div class="seller-total">${fmtBRL(v.total)}</div>
    </div>`).join('') : `<div class="seller-row" style="justify-content:center;color:var(--muted)">Nenhum vendedor encontrado</div>`);
}
