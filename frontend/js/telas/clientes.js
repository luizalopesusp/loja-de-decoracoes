/* Tela CADASTRO DE CLIENTES (Cadastros): nome, CPF, telefone e endereço.
   O banco guarda o endereço num texto só (cliente.endereco_completo), então o
   formulário monta "Rua, número - Bairro, Cidade" a partir dos quatro campos. */
import { api } from '../api.js';
import { $, esc, fmtInt, formData, emptyRow, toast, validarForm, mascaraCpf, fmtCpf } from '../utils.js';
import { controleCadastro, salvando } from './cadastro-base.js';

let clientes = [];
let ctl;

const montarEndereco = d => `${d.rua.trim()}, ${d.numero.trim()} - ${d.bairro.trim()}, ${d.cidade.trim()}`;

/** Separa um endereço no formato gravado por esta tela. Endereços em outro formato
 *  (ex.: os do seed) vão inteiros para o campo Rua. */
function separarEndereco(texto) {
  const m = /^(.*), ([^,]+) - ([^,]+), (.+)$/.exec(texto || '');
  return m ? { rua: m[1], numero: m[2], bairro: m[3], cidade: m[4] } : { rua: texto || '', numero: '', bairro: '', cidade: '' };
}

export async function carregarClientes() {
  clientes = (await api.clientes({})).clientes;
  renderLista();
}

function renderLista() {
  const busca = $('#ccl-busca').value.trim().toLowerCase();
  const soNum = busca.replace(/\D/g, '');
  const lista = clientes.filter(c => !busca || c.nome.toLowerCase().includes(busca)
    || c.endereco.toLowerCase().includes(busca) || (soNum && c.cpf.includes(soNum)));
  $('#ccl-total').textContent = `${lista.length} de ${clientes.length}`;
  $('#ccl-tbody').innerHTML = lista.length ? lista.map(c => `
    <tr class="${ctl.id === c.id ? 'selecionada' : ''}">
      <td><b>${esc(c.nome)}</b><span class="sub">CPF ${esc(fmtCpf(c.cpf))}</span></td>
      <td style="white-space:nowrap">${esc(c.telefone)}</td>
      <td class="muted">${esc(c.endereco)}</td>
      <td class="right">${fmtInt(c.vendas)}</td>
      <td class="acoes"><button type="button" class="btn btn-ghost btn-sm" data-editar="${c.id}">Editar</button></td>
    </tr>`).join('') : emptyRow(5, clientes.length ? 'Nenhum cliente corresponde à busca.' : 'Nenhum cliente cadastrado.');
}

export function iniciarClientes() {
  ctl = controleCadastro('ccl', {
    novo: 'Novo cliente',
    salvarNovo: 'Cadastrar cliente',
    editar: c => `Editar ${c.nome.split(' ')[0]}`,
    aoMudar: c => {
      // o CPF é a chave do cliente: não muda depois do cadastro
      ctl.form.cpf.readOnly = !!c;
      if (c) Object.entries({ ...separarEndereco(c.endereco), cpf: fmtCpf(c.cpf) }).forEach(([k, v]) => { ctl.form[k].value = v; });
      renderLista();
    },
  });
  const f = ctl.form;
  f.cpf.addEventListener('input', () => { f.cpf.value = mascaraCpf(f.cpf.value); });
  $('#ccl-busca').addEventListener('input', renderLista);
  $('#ccl-tbody').addEventListener('click', e => {
    const b = e.target.closest('[data-editar]');
    if (b) ctl.editar(clientes.find(c => c.id === Number(b.dataset.editar)));
  });

  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validarForm(f)) return;
    const d = formData(f);
    const cpf = d.cpf.replace(/\D/g, '');
    if (cpf.length !== 11) { f.cpf.focus(); return toast('CPF inválido: informe os 11 dígitos.', true); }
    const corpo = { nome: d.nome.trim(), cpf, telefone: d.telefone.trim(), endereco: montarEndereco(d) };
    try {
      await salvando($('#ccl-salvar'), async () => {
        if (ctl.id) { await api.editarCliente(ctl.id, corpo); toast(`${corpo.nome} atualizado(a)`); }
        else { await api.criarCliente(corpo); toast(`${corpo.nome} cadastrado(a)`); }
      });
      ctl.novo();
      await carregarClientes();
    } catch (err) { toast(err.message, true); }
  });
  ctl.novo();
}
