/* Tela CADASTRAR FORNECEDOR (Controle de estoque): empresas que fornecem os
   produtos. Só o nome é obrigatório; CNPJ, telefone e e-mail são opcionais. */
import { api } from '../api.js';
import { $, esc, fmtInt, formData, emptyRow, toast, validarForm } from '../utils.js';
import { controleCadastro, salvando } from './cadastro-base.js';

let fornecedores = [];
let ctl;

/** Formata enquanto digita: 12345678000195 → 12.345.678/0001-95 */
function mascaraCnpj(v) {
  const d = v.replace(/\D/g, '').slice(0, 14);
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
          .replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}

function cnpjValido(v) {
  const d = v.replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const n = [...d].map(Number);
  const dv = tam => {
    const pesos = tam === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = pesos.reduce((s, p, i) => s + p * n[i], 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === n[12] && dv(13) === n[13];
}

export async function carregarFornecedores() {
  fornecedores = (await api.fornecedores()).fornecedores;
  renderLista();
}

function renderLista() {
  const busca = $('#cfo-busca').value.trim().toLowerCase();
  const soNum = busca.replace(/\D/g, '');
  const lista = fornecedores.filter(f => !busca || f.nome.toLowerCase().includes(busca)
    || (soNum && (f.cnpj || '').replace(/\D/g, '').includes(soNum)));
  $('#cfo-total').textContent = `${lista.length} de ${fornecedores.length}`;
  $('#cfo-tbody').innerHTML = lista.length ? lista.map(f => `
    <tr class="${ctl.id === f.id ? 'selecionada' : ''}">
      <td><b>${esc(f.nome)}</b><span class="sub">${f.cnpj ? `CNPJ ${esc(f.cnpj)}` : 'CNPJ não informado'}</span></td>
      <td>${f.telefone ? esc(f.telefone) : '<span class="muted">—</span>'}${f.email ? `<span class="sub">${esc(f.email)}</span>` : ''}</td>
      <td class="right">${fmtInt(f.produtos)}</td>
      <td class="acoes"><button type="button" class="btn btn-ghost btn-sm" data-editar="${f.id}">Editar</button></td>
    </tr>`).join('') : emptyRow(4, fornecedores.length ? 'Nenhum fornecedor corresponde à busca.' : 'Nenhum fornecedor cadastrado.');
}

export function iniciarFornecedores() {
  ctl = controleCadastro('cfo', {
    novo: 'Novo fornecedor',
    salvarNovo: 'Cadastrar fornecedor',
    editar: f => `Editar ${f.nome}`,
    aoMudar: () => renderLista(),
  });
  const f = ctl.form;
  f.cnpj.addEventListener('input', () => { f.cnpj.value = mascaraCnpj(f.cnpj.value); f.cnpj.classList.remove('invalido'); });
  $('#cfo-busca').addEventListener('input', renderLista);
  $('#cfo-tbody').addEventListener('click', e => {
    const b = e.target.closest('[data-editar]');
    if (b) ctl.editar(fornecedores.find(x => x.id === Number(b.dataset.editar)));
  });

  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validarForm(f)) return;
    const d = formData(f);
    const corpo = { nome: d.nome.trim(), cnpj: d.cnpj.trim(), telefone: d.telefone.trim(), email: d.email.trim() };
    if (corpo.cnpj && !cnpjValido(corpo.cnpj)) {
      f.cnpj.classList.add('invalido'); f.cnpj.focus();
      return toast('CNPJ inválido. Confira os 14 dígitos.', true);
    }
    if (corpo.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(corpo.email)) { f.email.focus(); return toast('E-mail inválido.', true); }
    try {
      await salvando($('#cfo-salvar'), async () => {
        if (ctl.id) { await api.editarFornecedor(ctl.id, corpo); toast(`${corpo.nome} atualizado`); }
        else { await api.criarFornecedor(corpo); toast(`${corpo.nome} cadastrado`); }
      });
      ctl.novo();
      await carregarFornecedores();
    } catch (err) { toast(err.message, true); }
  });
  ctl.novo();
}
