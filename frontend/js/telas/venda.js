/* Tela REGISTRAR VENDA: dados da venda, produtos comprados (carrinho) e as
   visitas feitas ao cliente antes da compra. O cliente é opcional (venda de balcão).
   As visitas são agendadas antes, em Visitas e entregas, e ligadas à venda aqui.
   O resumo à direita é recalculado a cada alteração; o backend valida tudo de novo ao gravar. */
import { api } from '../api.js';
import { $, $$, esc, fmtBRL2, fmtInt, fmtPct, fmtDia, fmtData, fmtCpf, HOJE, emptyRow, tipoTag, toast, comCarregamento } from '../utils.js';

const st = {
  produtos: [],          // catálogo (GET /estoque)
  visitas: [],           // visitas agendadas ainda sem venda (passadas ou futuras)
  itens: new Map(),      // produto_id → { qtd, preco_unit }
  visitasSel: new Set(), // ids das visitas marcadas
};
let sessaoRef = null;
const prod = id => st.produtos.find(p => p.id === id);

export async function carregarRegistroVenda() {
  const f = $('#venda-form');
  if (!f.data.value) f.data.value = HOJE;
  const [e, fs, vs, rec, cs] = await Promise.all([
    api.estoque({}), api.funcionarios(), api.visitasSemVenda({}), api.vendas({ limite: 12 }),
    api.clientes({}),
  ]);
  renderClientes(cs.clientes);
  st.produtos = e.produtos;
  st.visitas = vs.visitas;
  // remove do carrinho produtos que deixaram de existir e visitas que já não estão livres
  for (const id of st.itens.keys()) if (!prod(id)) st.itens.delete(id);
  for (const id of st.visitasSel) if (!st.visitas.some(v => v.id === id)) st.visitasSel.delete(id);

  renderVendedores(fs.funcionarios.filter(x => x.vendedor));
  renderCatalogo();
  renderItens();
  renderVisitas();
  renderRecentes(rec.vendas);
  atualizarResumo();
}

// ─────────────── seleção de cliente, vendedor e produto ───────────────

function renderClientes(clientes) {
  const sel = $('#vd-cliente');
  const atual = sel.value;
  sel.innerHTML = `<option value="">Venda de balcão (sem cliente)</option>` +
    clientes.map(c => `<option value="${esc(c.cpf)}">${esc(c.nome)} · CPF ${esc(fmtCpf(c.cpf))}</option>`).join('');
  if (clientes.some(c => c.cpf === atual)) sel.value = atual;
}

function renderVendedores(vendedores) {
  const sel = $('#vd-vendedor');
  const atual = sel.value || (sessaoRef?.usuario?.vendedor ? String(sessaoRef.usuario.id) : '');
  sel.innerHTML = `<option value="">Selecione…</option>` +
    vendedores.map(v => `<option value="${v.id}">${esc(v.nome)} · ${esc(v.equipe)}</option>`).join('');
  if (vendedores.some(v => String(v.id) === atual)) sel.value = atual;
}

function descricaoSaldo(p) {
  return p.tipo === 'medida' ? 'sob medida' : `${fmtInt(p.qtd)} ${p.unidade} em estoque`;
}

function renderCatalogo() {
  const sel = $('#vi-produto');
  const atual = sel.value;
  const porCat = {};
  st.produtos.forEach(p => (porCat[p.categoria] ||= []).push(p));
  sel.innerHTML = `<option value="">Selecione um produto…</option>` + Object.entries(porCat).map(([cat, ps]) =>
    `<optgroup label="${esc(cat)}">` + ps.sort((a, b) => a.nome.localeCompare(b.nome)).map(p => {
      const esgotado = p.tipo === 'estoque' && p.qtd === 0;
      return `<option value="${p.id}" ${esgotado ? 'disabled' : ''}>${esc(p.nome)} — ${fmtBRL2(p.preco)} (${esgotado ? 'esgotado' : descricaoSaldo(p)})</option>`;
    }).join('') + `</optgroup>`).join('');
  if (prod(Number(atual))) sel.value = atual;
  mostrarInfoProduto();
}

function mostrarInfoProduto() {
  const p = prod(Number($('#vi-produto').value));
  $('#vi-info').textContent = !p ? '' : p.tipo === 'medida'
    ? `Produto sob medida: a quantidade vendida entra em produção (hoje ${fmtInt(p.em_producao)} em produção).`
    : `Disponível: ${fmtInt(p.qtd)} ${p.unidade}. A venda dá baixa no estoque.`;
}

function adicionarItem() {
  const p = prod(Number($('#vi-produto').value));
  const qtd = Number($('#vi-qtd').value);
  if (!p) return toast('Escolha um produto para adicionar.', true);
  if (!Number.isInteger(qtd) || qtd < 1) return toast('Informe uma quantidade inteira maior que zero.', true);
  const it = st.itens.get(p.id);
  if (it) it.qtd += qtd;
  else st.itens.set(p.id, { qtd, preco_unit: p.preco });
  $('#vi-qtd').value = 1;
  $('#vi-produto').value = '';
  mostrarInfoProduto();
  renderItens();
  atualizarResumo();
  $('#vi-produto').focus();
}

// ─────────────── carrinho ───────────────

function problemaItem(p, it) {
  if (!Number.isInteger(it.qtd) || it.qtd < 1) return 'Quantidade inválida';
  if (!(it.preco_unit >= 0)) return 'Preço inválido';
  if (p.tipo === 'estoque' && it.qtd > p.qtd) return `Só há ${fmtInt(p.qtd)} ${p.unidade} em estoque`;
  return '';
}

function renderItens() {
  const linhas = [...st.itens.entries()].map(([id, it]) => {
    const p = prod(id);
    const prob = problemaItem(p, it);
    return `
    <tr data-id="${id}">
      <td>${esc(p.nome)} ${tipoTag(p.tipo)}<span class="sub">${esc(p.categoria)} · ${descricaoSaldo(p)}</span><span class="alerta">${esc(prob)}</span></td>
      <td class="right"><input type="number" min="1" step="1" value="${it.qtd}" data-campo="qtd" aria-label="Quantidade de ${esc(p.nome)}" class="${prob.startsWith('Só há') || prob.startsWith('Quant') ? 'invalido' : ''}"></td>
      <td class="right"><input type="number" min="0" step="0.01" value="${it.preco_unit}" data-campo="preco_unit" class="preco" aria-label="Preço unitário de ${esc(p.nome)}"></td>
      <td class="right subtotal">${fmtBRL2(it.qtd * it.preco_unit)}</td>
      <td class="acoes"><button type="button" class="btn btn-ghost btn-sm btn-icone" data-remover="${id}" aria-label="Remover ${esc(p.nome)}" title="Remover">✕</button></td>
    </tr>`;
  });
  $('#vi-tbody').innerHTML = linhas.length ? linhas.join('') : emptyRow(5, 'Nenhum produto adicionado. Escolha um produto acima.');
}

function alterarItem(input) {
  const tr = input.closest('tr');
  const id = Number(tr.dataset.id);
  const it = st.itens.get(id);
  it[input.dataset.campo] = input.value === '' ? NaN : Number(input.value);
  const prob = problemaItem(prod(id), it);
  $('.alerta', tr).textContent = prob;
  $('[data-campo="qtd"]', tr).classList.toggle('invalido', prob.startsWith('Só há') || prob.startsWith('Quant'));
  $('[data-campo="preco_unit"]', tr).classList.toggle('invalido', prob.startsWith('Preço'));
  $('.subtotal', tr).textContent = isFinite(it.qtd * it.preco_unit) ? fmtBRL2(it.qtd * it.preco_unit) : '—';
  atualizarResumo();
}

// ─────────────── visitas ───────────────

const STATUS_VISITA = { pendente: ['Pendente', 'badge-yellow'], confirmado: ['Confirmada', 'badge-blue'], concluido: ['Realizada', 'badge-green'] };

function renderVisitas() {
  const busca = $('#vv-busca').value.trim().toLowerCase();
  const cpf = $('#vd-cliente').value;   // com cliente escolhido, só as visitas dele
  const casa = v => [v.cliente, v.endereco, v.funcionario, fmtData(v.data), fmtDia(v.data)].some(t => t.toLowerCase().includes(busca));
  let lista = st.visitas.filter(v => (!cpf || v.cliente_cpf === cpf) && (!busca || casa(v)));
  // as já marcadas aparecem primeiro
  lista = lista.map((v, i) => [v, i]).sort((a, b) => st.visitasSel.has(b[0].id) - st.visitasSel.has(a[0].id) || a[1] - b[1]).map(([v]) => v);

  $('#vv-lista').innerHTML = lista.length ? lista.map(v => {
    const [lbl, cls] = v.status === 'pendente' && v.data > HOJE ? ['Agendada', 'badge-blue']
      : STATUS_VISITA[v.status] || [v.status, 'badge-gray'];
    return `
    <label class="visita-item">
      <input type="checkbox" value="${v.id}" ${st.visitasSel.has(v.id) ? 'checked' : ''}>
      <span class="visita-txt"><b>${esc(v.cliente)}</b><small>${esc(v.endereco)} · ${esc(v.funcionario)}</small></span>
      <span class="visita-data">${fmtData(v.data)}<small>${v.inicio}–${v.fim}</small><b>${fmtBRL2(v.valor)}</b><span class="badge ${cls}">${lbl}</span></span>
    </label>`;
  }).join('') : `<div class="vazio">${!st.visitas.length ? 'Não há visitas agendadas sem venda. Vendas de balcão não precisam de visita.'
    : cpf && !st.visitas.some(v => v.cliente_cpf === cpf) ? 'Este cliente não tem visitas agendadas sem venda.'
    : 'Nenhuma visita corresponde à pesquisa.'}</div>`;
}

// ─────────────── resumo ───────────────

function atualizarResumo() {
  let itens = 0, estoque = 0, medida = 0, total = 0, custo = 0;
  const problemas = [];
  for (const [id, it] of st.itens) {
    const p = prod(id);
    const prob = problemaItem(p, it);
    if (prob) { problemas.push(`${p.nome}: ${prob.charAt(0).toLowerCase() + prob.slice(1)}`); continue; }
    itens += it.qtd;
    if (p.tipo === 'medida') medida += it.qtd; else estoque += it.qtd;
    total += it.qtd * it.preco_unit;
    custo += it.qtd * p.custo;
  }
  $('#vr-itens').textContent = fmtInt(itens);
  $('#vr-estoque').textContent = fmtInt(estoque);
  $('#vr-medida').textContent = fmtInt(medida);
  const servicos = [...st.visitasSel].reduce((s, id) => s + (st.visitas.find(v => v.id === id)?.valor || 0), 0);
  $('#vr-visitas').textContent = fmtInt(st.visitasSel.size);
  // margem só dos produtos (o serviço não tem custo de compra)
  $('#vr-margem').textContent = total ? fmtPct((total - custo) / total) : '—';
  $('#vr-margem').className = total && (total - custo) / total < 0.15 ? 'warning' : '';
  $('#vr-produtos').textContent = fmtBRL2(total);
  $('#vr-servicos').textContent = fmtBRL2(servicos);
  $('#vr-total').textContent = fmtBRL2(total + servicos);
  $('#vr-avisos').innerHTML = problemas.map(esc).join('<br>');
  $('#vr-salvar').disabled = !st.itens.size || problemas.length > 0;
}

// ─────────────── vendas recentes ───────────────

function renderRecentes(vendas) {
  $('#vd-recentes').innerHTML = vendas.length ? vendas.map(v => {
    const nomes = v.itens.map(i => `${i.produto} × ${i.qtd}`);
    const visitas = v.visitas.map(x => `${fmtDia(x.data)} com ${x.funcionario}`).join('\n');
    return `
    <tr>
      <td class="muted">#${v.id}</td>
      <td class="muted">${fmtData(v.data)}</td>
      <td>${v.cliente ? esc(v.cliente) : '<span class="muted">Balcão</span>'}</td>
      <td>${esc(v.vendedor)}</td>
      <td class="lista-produtos" title="${esc(nomes.join('\n'))}">${esc(nomes.slice(0, 2).join(', '))}${nomes.length > 2 ? ` <span class="muted">+${nomes.length - 2}</span>` : ''}</td>
      <td>${v.visitas.length ? `<span class="badge badge-teal" title="${esc(visitas)}">${v.visitas.length} visita${v.visitas.length > 1 ? 's' : ''}</span>` : '<span class="muted">—</span>'}</td>
      <td class="right"><b>${fmtBRL2(v.total)}</b></td>
    </tr>`;
  }).join('') : emptyRow(7, 'Nenhuma venda registrada ainda.');
}

// ─────────────── eventos ───────────────

function limpar() {
  st.itens.clear();
  st.visitasSel.clear();
  const f = $('#venda-form');
  f.cliente.value = '';
  f.data.value = HOJE;
  $('#vv-busca').value = '';
  renderItens();
  renderVisitas();
  atualizarResumo();
}

export function iniciarRegistroVenda(sessao) {
  sessaoRef = sessao;
  const f = $('#venda-form');
  f.data.max = HOJE;

  $('#vi-produto').addEventListener('change', mostrarInfoProduto);
  $('#vi-add').addEventListener('click', adicionarItem);
  $('#vi-qtd').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); adicionarItem(); } });

  $('#vi-tbody').addEventListener('input', e => { if (e.target.dataset.campo) alterarItem(e.target); });
  $('#vi-tbody').addEventListener('click', e => {
    const b = e.target.closest('[data-remover]');
    if (!b) return;
    st.itens.delete(Number(b.dataset.remover));
    renderItens();
    atualizarResumo();
  });

  $('#vv-busca').addEventListener('input', renderVisitas);
  $('#vd-cliente').addEventListener('change', () => {
    // visitas marcadas de outro cliente deixam de valer
    for (const id of st.visitasSel) {
      const v = st.visitas.find(x => x.id === id);
      if (!v || (f.cliente.value && v.cliente_cpf !== f.cliente.value)) st.visitasSel.delete(id);
    }
    renderVisitas();
    atualizarResumo();
  });
  $('#vv-lista').addEventListener('change', e => {
    const id = Number(e.target.value);
    if (e.target.checked) {
      st.visitasSel.add(id);
      const v = st.visitas.find(x => x.id === id);
      // a visita define o cliente da venda
      if (v && !f.cliente.value) { f.cliente.value = v.cliente_cpf; renderVisitas(); }
    } else st.visitasSel.delete(id);
    atualizarResumo();
  });

  $('#vr-limpar').addEventListener('click', limpar);

  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!f.data.value) return toast('Informe a data da venda.', true), f.data.focus();
    if (f.data.value > HOJE) return toast('A data da venda não pode estar no futuro.', true), f.data.focus();
    if (!f.vendedor_id.value) return toast('Selecione o vendedor.', true), f.vendedor_id.focus();
    if (!st.itens.size) return toast('Adicione pelo menos um produto.', true);

    const btn = $('#vr-salvar');
    btn.disabled = true; btn.textContent = 'Registrando…';
    try {
      const { venda } = await api.registrarVenda({
        data: f.data.value,
        vendedor_id: Number(f.vendedor_id.value),
        cliente: f.cliente.value,
        itens: [...st.itens].map(([produto_id, it]) => ({ produto_id, qtd: it.qtd, preco_unit: it.preco_unit })),
        visitas: [...st.visitasSel],
      });
      toast(`Venda #${venda.id} registrada · ${fmtBRL2(venda.total)}`);
      limpar();
      await comCarregamento($('#registrar-venda'), carregarRegistroVenda);
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.textContent = 'Registrar venda';
      atualizarResumo();
    }
  });
}
