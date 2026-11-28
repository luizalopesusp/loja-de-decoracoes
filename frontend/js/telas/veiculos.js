/* Tela CADASTRO DE VEÍCULOS: frota usada nas entregas. Veículos em manutenção
   continuam cadastrados, mas não podem ser escolhidos na agenda. */
import { api } from '../api.js';
import { $, esc, fmtInt, formData, emptyRow, stat, toast, validarForm } from '../utils.js';
import { controleCadastro, salvando } from './cadastro-base.js';

const PLACA = /^[A-Z]{3}-?\d[A-Z0-9]\d{2}$/;   // ABC-1234 ou Mercosul ABC1D23
let veiculos = [];
let ctl;

export async function carregarVeiculos() {
  veiculos = (await api.veiculos()).veiculos;
  const ativos = veiculos.filter(v => v.status === 'ativo');
  $('#cv-stats').innerHTML = [
    stat(fmtInt(veiculos.length), 'Veículos cadastrados'),
    stat(fmtInt(ativos.length), 'Disponíveis para entregas', '', 'positive'),
    stat(fmtInt(veiculos.length - ativos.length), 'Em manutenção', '', veiculos.length - ativos.length ? 'warning' : ''),
    stat(`${fmtInt(ativos.reduce((s, v) => s + v.capacidade_kg, 0))} kg`, 'Capacidade da frota ativa'),
  ].join('');
  renderLista();
}

function renderLista() {
  $('#cv-tbody').innerHTML = veiculos.length ? veiculos.map(v => `
    <tr class="${ctl.id === v.id ? 'selecionada' : ''}">
      <td><b>${esc(v.modelo)}</b></td>
      <td><code>${esc(v.placa)}</code></td>
      <td class="right">${esc(v.capacidade)}</td>
      <td>${v.status === 'ativo' ? '<span class="badge badge-green">Ativo</span>' : '<span class="badge badge-yellow">Em manutenção</span>'}</td>
      <td class="acoes"><button type="button" class="btn btn-ghost btn-sm" data-editar="${v.id}">Editar</button></td>
    </tr>`).join('') : emptyRow(5, 'Nenhum veículo cadastrado.');
}

export function iniciarVeiculos() {
  ctl = controleCadastro('cv', {
    novo: 'Novo veículo',
    salvarNovo: 'Cadastrar veículo',
    editar: v => `Editar ${v.modelo} ${v.placa}`,
    aoMudar: () => renderLista(),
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
    const corpo = { modelo: d.modelo.trim(), placa, capacidade_kg: Number(d.capacidade_kg), status: d.status };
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
