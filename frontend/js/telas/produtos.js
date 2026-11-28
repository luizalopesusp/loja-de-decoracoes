/* Tela CADASTRO DE PRODUTOS (Controle de estoque): lista filtrável e formulário
   de inclusão/edição. A quantidade só é informada no cadastro (saldo inicial);
   depois ela muda apenas por movimentação na tela de Estoque. */
import { api } from '../api.js';
import { $, esc, fmtBRL2, fmtInt, fmtPct, formData, emptyRow, tipoTag, catDot, margemCls, toast, validarForm } from '../utils.js';
import { controleCadastro, salvando } from './cadastro-base.js';

let produtos = [];
let ctl;
const NIVEL = { baixo: ['Baixo', 'badge-yellow'], critico: ['Crítico', 'badge-red'] };

export async function carregarProdutos() {
  const [e, f] = await Promise.all([api.estoque({}), api.fornecedores()]);
  produtos = e.produtos;
  const sel = $('#cp-fornecedor');
  const atual = sel.value;
  sel.innerHTML = `<option value="">Selecione…</option>` + f.fornecedores.map(x => `<option value="${x.id}">${esc(x.nome)}</option>`).join('');
  sel.value = atual;
  renderLista();
}

function renderLista() {
  const busca = $('#cp-busca').value.trim().toLowerCase();
  const cat = $('#cp-categoria').value;
  const lista = produtos
    .filter(p => (!busca || p.nome.toLowerCase().includes(busca) || p.fornecedor.toLowerCase().includes(busca)) && (!cat || p.categoria === cat))
    .sort((a, b) => a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome));
  $('#cp-total').textContent = `${lista.length} de ${produtos.length} produtos`;
  $('#cp-tbody').innerHTML = lista.length ? lista.map(p => {
    const margem = p.preco ? (p.preco - p.custo) / p.preco : 0;
    const nivel = NIVEL[p.nivel];
    const saldo = p.tipo === 'medida'
      ? `${fmtInt(p.qtd)} prontas<span class="sub">${fmtInt(p.em_producao)} em produção</span>`
      : `${fmtInt(p.qtd)} ${esc(p.unidade)}${nivel ? `<span class="sub"><span class="badge ${nivel[1]}">${nivel[0]}</span></span>` : `<span class="sub">mín. ${fmtInt(p.qtd_min)}</span>`}`;
    return `
    <tr class="${ctl.id === p.id ? 'selecionada' : ''}">
      <td><b>${esc(p.nome)}</b><span class="sub">${catDot(p.categoria)}${esc(p.categoria)}</span></td>
      <td>${tipoTag(p.tipo)}</td>
      <td class="muted">${esc(p.fornecedor)}</td>
      <td class="right muted">${fmtBRL2(p.custo)}</td>
      <td class="right">${fmtBRL2(p.preco)}</td>
      <td class="right ${margemCls(margem)}">${fmtPct(margem)}</td>
      <td class="right">${saldo}</td>
      <td class="acoes"><button type="button" class="btn btn-ghost btn-sm" data-editar="${p.id}">Editar</button></td>
    </tr>`;
  }).join('') : emptyRow(8, produtos.length ? 'Nenhum produto corresponde ao filtro.' : 'Nenhum produto cadastrado.');
}

function atualizarDicas() {
  const f = ctl.form;
  const medida = f.tipo.value === 'medida';
  $('#cp-min-label').textContent = medida ? 'Mín. pronto' : 'Estoque mín.';
  $('#cp-max-label').textContent = medida ? 'Produção/mês' : 'Estoque máx.';
  const custo = Number(f.custo.value), preco = Number(f.preco.value);
  const m = $('#cp-margem');
  if (f.custo.value === '' || f.preco.value === '' || !preco) { m.textContent = ''; return; }
  m.innerHTML = preco < custo
    ? `<span class="negative">Preço abaixo do custo: prejuízo de ${fmtBRL2(custo - preco)} por unidade.</span>`
    : `Margem de <b class="${margemCls((preco - custo) / preco)}">${fmtPct((preco - custo) / preco)}</b> · markup de ${custo ? fmtPct((preco - custo) / custo) : '—'} · lucro de ${fmtBRL2(preco - custo)} por unidade`;
}

export function iniciarProdutos() {
  ctl = controleCadastro('cp', {
    novo: 'Novo produto',
    salvarNovo: 'Cadastrar produto',
    editar: p => `Editar ${p.nome}`,
    aoMudar: p => {
      // saldo inicial só existe no cadastro
      $('#cp-qtd-row').hidden = !!p;
      ctl.form.qtd.disabled = !!p;
      atualizarDicas();
      renderLista();
    },
  });
  const f = ctl.form;
  f.addEventListener('input', e => { if (['tipo', 'custo', 'preco'].includes(e.target.name)) atualizarDicas(); });
  $('#cp-busca').addEventListener('input', renderLista);
  $('#cp-categoria').addEventListener('change', renderLista);
  $('#cp-tbody').addEventListener('click', e => {
    const b = e.target.closest('[data-editar]');
    if (b) ctl.editar(produtos.find(p => p.id === Number(b.dataset.editar)));
  });

  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validarForm(f)) return;
    const d = formData(f);
    const corpo = {
      nome: d.nome.trim(), categoria: d.categoria, fornecedor_id: Number(d.fornecedor_id),
      tipo: d.tipo, unidade: d.unidade.trim(),
      custo: Number(d.custo), preco: Number(d.preco),
      qtd_min: Number(d.qtd_min), qtd_max: Number(d.qtd_max),
    };
    if (corpo.qtd_max < corpo.qtd_min) { f.qtd_max.focus(); return toast('O máximo não pode ser menor que o mínimo.', true); }
    try {
      await salvando($('#cp-salvar'), async () => {
        if (ctl.id) {
          await api.editarProduto(ctl.id, corpo);
          toast(`Produto “${corpo.nome}” atualizado`);
        } else {
          await api.criarProduto({ ...corpo, qtd: Number(d.qtd) });
          toast(`Produto “${corpo.nome}” cadastrado`);
        }
      });
      ctl.novo();
      await carregarProdutos();
    } catch (err) { toast(err.message, true); }
  });
  ctl.novo();
}
