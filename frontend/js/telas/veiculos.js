/* Tela CADASTRO DE VEÍCULOS: frota usada nas visitas e entregas. Só veículos com
   status Ativo aparecem na agenda; inativos e em manutenção continuam cadastrados. */
import { api } from '../api.js';
import { $, esc, fmtInt, fmtData, formData, emptyRow, stat, toast, validarForm } from '../utils.js';
import { controleCadastro, salvando } from './cadastro-base.js';

const PLACA = /^[A-Z]{3}-?\d[A-Z0-9]\d{2}$/;   // ABC-1234 ou Mercosul ABC1D23
const STATUS = { 'Ativo': 'badge-green', 'Inativo': 'badge-gray', 'Em manutenção': 'badge-yellow' };
let veiculos = [];
let ctl;

export async function carregarVeiculos() {
  veiculos = (await api.veiculos()).veiculos;
  const n = st => veiculos.filter(v => v.status === st).length;
  $('#cv-stats').innerHTML = [
    stat(fmtInt(veiculos.length), 'Veículos cadastrados'),
    stat(fmtInt(n('Ativo')), 'Ativos (aparecem na agenda)', '', 'positive'),
    stat(fmtInt(n('Em manutenção')), 'Em manutenção', '', n('Em manutenção') ? 'warning' : ''),
    stat(fmtInt(n('Inativo')), 'Inativos'),
  ].join('');
  renderLista();
}

function renderLista() {
  $('#cv-tbody').innerHTML = veiculos.length ? veiculos.map(v => `
    <tr class="${ctl.id === v.id ? 'selecionada' : ''}">
      <td><b>${esc(v.modelo)}</b><span class="sub">${esc(v.marca)}</span></td>
      <td><code>${esc(v.placa)}</code></td>
      <td class="right">${v.ano_fabricacao}</td>
      <td class="right">${fmtInt(v.capacidade_passageiros)}</td>
      <td class="muted">${v.data_ultima_revisao ? fmtData(v.data_ultima_revisao) : '—'}</td>
      <td><span class="badge ${STATUS[v.status] || 'badge-gray'}">${esc(v.status)}</span></td>
      <td class="acoes"><button type="button" class="btn btn-ghost btn-sm" data-editar="${v.id}">Editar</button></td>
    </tr>`).join('') : emptyRow(7, 'Nenhum veículo cadastrado.');
}

export function iniciarVeiculos() {
  ctl = controleCadastro('cv', {
    novo: 'Novo veículo',
    salvarNovo: 'Cadastrar veículo',
    editar: v => `Editar ${v.modelo} ${v.placa}`,
    aoMudar: v => {
      // a placa é a chave do veículo e está nas visitas: não muda depois do cadastro
      ctl.form.placa.readOnly = !!v;
      renderLista();
    },
  });
  const f = ctl.form;
  f.placa.addEventListener('input', () => { f.placa.value = f.placa.value.toUpperCase(); f.placa.classList.remove('invalido'); });
  $('#cv-tbody').addEventListener('click', e => {
    const b = e.target.closest('[data-editar]');
    if (b) ctl.editar(veiculos.find(v => v.id === Number(b.dataset.editar)));
  });

  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validarForm(f)) return;
    const d = formData(f);
    const placa = d.placa.trim().toUpperCase().replace(/\s/g, '');
    if (!PLACA.test(placa)) {
      f.placa.classList.add('invalido'); f.placa.focus();
      return toast('Placa inválida. Use o formato ABC-1234 ou ABC1D23.', true);
    }
    const corpo = {
      status: d.status, modelo: d.modelo.trim(), marca: d.marca.trim(), placa,
      ano_fabricacao: Number(d.ano_fabricacao), capacidade_passageiros: Number(d.capacidade_passageiros),
      data_ultima_revisao: d.data_ultima_revisao || null,
    };
    try {
      await salvando($('#cv-salvar'), async () => {
        if (ctl.id) { await api.editarVeiculo(ctl.id, corpo); toast(`${corpo.modelo} atualizado`); }
        else { await api.criarVeiculo(corpo); toast(`${corpo.modelo} cadastrado`); }
      });
      ctl.novo();
      await carregarVeiculos();
    } catch (err) { toast(err.message, true); }
  });
  ctl.novo();
}
