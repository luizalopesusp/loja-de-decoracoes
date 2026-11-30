/* Tela de VISITAS E ENTREGAS (Vendas e agenda): calendário, lista do mês/dia, formulário de
   agendamento e disponibilidade de funcionários e veículos. */
import { api } from '../api.js';
import {
  $, $$, esc, pad, iso, parseISO, fmtDia, fmtDataLonga, fmtBRL2, HOJE, formData, emptyRow, toast, comCarregamento,
} from '../utils.js';

const monthNames = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const STATUS = {
  pendente:   ['Pendente', 'badge-yellow'],
  confirmado: ['Confirmado', 'badge-green'],
  concluido:  ['Concluído', 'badge-gray'],
  cancelado:  ['Cancelado', 'badge-red'],
};
const cal = { ano: new Date().getFullYear(), mes: new Date().getMonth(), selecionado: null, eventos: [] };

let clientes = [];
let precos = null;   // preços padrão por tipo: { visita: {preco_por_hora, preco_por_km}, entrega: {...} }

const minutos = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const num = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** Preços padrão do tipo escolhido (o usuário pode alterar antes de agendar). */
function aplicarPrecosPadrao() {
  const f = $('#ag-form');
  const p = precos?.[f.tipo.value];
  if (!p) return;
  f.preco_por_hora.value = p.preco_por_hora;
  f.preco_por_km.value = p.preco_por_km;
  atualizarPreco();
}

/** Mostra o cálculo do preço do serviço: duração × R$/hora + km × R$/km. */
function atualizarPreco() {
  const d = formData($('#ag-form'));
  const el = $('#ag-preco');
  if (!d.inicio || !d.fim || d.fim <= d.inicio || d.distancia_km === '' || d.preco_por_hora === '' || d.preco_por_km === '') {
    el.textContent = 'Preencha horário, distância e preços para calcular o valor do serviço.';
    return;
  }
  const h = (minutos(d.fim) - minutos(d.inicio)) / 60;
  const km = Number(d.distancia_km), ph = Number(d.preco_por_hora), pk = Number(d.preco_por_km);
  const total = Math.round((h * ph + km * pk) * 100) / 100;
  el.innerHTML = `Valor do serviço: <b>${fmtBRL2(total)}</b> · ${num(h)} h × ${fmtBRL2(ph)} + ${num(km)} km × ${fmtBRL2(pk)}`;
}

/** Lista de clientes do formulário (o endereço do cliente é sugerido ao escolher). */
async function carregarClientesAgenda() {
  clientes = (await api.clientes({})).clientes;
  const sel = $('#ag-cliente');
  const atual = sel.value;
  sel.innerHTML = `<option value="">Selecione…</option>` +
    clientes.map(c => `<option value="${esc(c.cpf)}">${esc(c.nome)}</option>`).join('');
  if (clientes.some(c => c.cpf === atual)) sel.value = atual;
}

export async function carregarAgenda() {
  const de = iso(new Date(cal.ano, cal.mes, 1));
  const ate = iso(new Date(cal.ano, cal.mes + 1, 0));
  const r = await api.agendamentos({ de, ate });
  cal.eventos = r.agendamentos;
  renderCalendario();
  renderListaAgenda();
}

function renderCalendario() {
  $('#cal-month-label').textContent = `${monthNames[cal.mes]} ${cal.ano}`;
  const porDia = {};
  cal.eventos.forEach(e => (porDia[e.data] ||= []).push(e));

  const first = new Date(cal.ano, cal.mes, 1).getDay();
  const dias = new Date(cal.ano, cal.mes + 1, 0).getDate();
  const diasAnt = new Date(cal.ano, cal.mes, 0).getDate();
  let html = '';
  for (let i = first - 1; i >= 0; i--) html += `<div class="cal-cell other-month"><span class="cal-num">${diasAnt - i}</span></div>`;
  for (let d = 1; d <= dias; d++) {
    const key = `${cal.ano}-${pad(cal.mes + 1)}-${pad(d)}`;
    const evs = porDia[key] || [];
    const cls = ['cal-cell', key === HOJE && 'today', key === cal.selecionado && 'selected', evs.length && 'has-events'].filter(Boolean).join(' ');
    html += `<div class="${cls}" data-dia="${key}"><span class="cal-num">${d}</span>` +
      evs.slice(0, 3).map(e => `<div class="cal-event ${e.tipo} ${e.status}" title="${esc(e.inicio + ' ' + e.cliente)}">${e.inicio} ${esc(e.cliente)}</div>`).join('') +
      (evs.length > 3 ? `<div class="cal-more">+${evs.length - 3} mais</div>` : '') + `</div>`;
  }
  const total = first + dias;
  for (let d = 1; d <= (total > 35 ? 42 : 35) - total; d++) html += `<div class="cal-cell other-month"><span class="cal-num">${d}</span></div>`;
  $('#calendar-cells').innerHTML = html;
}

function renderListaAgenda() {
  const dia = cal.selecionado && cal.eventos.length && cal.selecionado.startsWith(`${cal.ano}-${pad(cal.mes + 1)}`) ? cal.selecionado : null;
  const lista = dia ? cal.eventos.filter(e => e.data === dia) : cal.eventos;
  $('#ag-list-title').textContent = dia ? `Agendamentos de ${fmtDataLonga(dia)}` : `Agendamentos de ${monthNames[cal.mes].toLowerCase()}`;
  $('#ag-show-month').hidden = !dia;
  $('#ag-tbody').innerHTML = lista.length ? lista.map(e => {
    const [lbl, badge] = STATUS[e.status];
    const podeCancelar = e.status === 'pendente' || e.status === 'confirmado';
    return `
    <tr>
      <td class="muted">${fmtDia(e.data)}</td>
      <td class="muted" style="white-space:nowrap">${e.inicio}–${e.fim}</td>
      <td><span class="badge ${e.tipo === 'entrega' ? 'badge-coral' : 'badge-blue'}">${e.tipo === 'entrega' ? 'Entrega' : 'Visita'}</span></td>
      <td>${esc(e.cliente)}${e.venda_id ? ` <span class="badge badge-teal">Venda #${e.venda_id}</span>` : ''}<span class="sub">${esc(e.endereco)}</span></td>
      <td style="white-space:nowrap">${esc(e.funcionario)}</td>
      <td class="muted" style="white-space:nowrap">${e.veiculo ? esc(e.veiculo) : '—'}</td>
      <td class="right" style="white-space:nowrap" title="${esc(`${num((e.duracao_minutos || 0) / 60)} h × ${fmtBRL2(e.preco_por_hora || 0)} + ${num(e.distancia_km || 0)} km × ${fmtBRL2(e.preco_por_km || 0)}`)}">${fmtBRL2(e.valor)}</td>
      <td><span class="badge ${badge}">${lbl}</span></td>
      <td style="white-space:nowrap">${e.status === 'pendente' ? `<button class="btn btn-ghost btn-sm" data-status="confirmado" data-id="${e.id}">Confirmar</button> ` : ''}${podeCancelar ? `<button class="btn btn-ghost btn-sm" data-status="cancelado" data-id="${e.id}">Cancelar</button>` : ''}</td>
    </tr>`;
  }).join('') : emptyRow(9, dia ? 'Nenhum agendamento neste dia' : 'Nenhum agendamento neste mês');
}

export async function atualizarDisponibilidade() {
  const f = $('#ag-form');
  const d = formData(f);
  const entrega = d.tipo === 'entrega';
  $('#ag-veic-row').querySelector('label').textContent = entrega ? 'Veículo (obrigatório)' : 'Veículo (opcional)';
  f.veiculo_id.required = entrega;

  if (!d.data || !d.inicio || !d.fim || d.fim <= d.inicio) {
    $('#ag-hint').textContent = d.fim && d.inicio && d.fim <= d.inicio ? 'O horário final deve ser depois do inicial.' : '';
    return;
  }
  $('#av-title').textContent = `Disponibilidade · ${fmtDataLonga(d.data)}, ${d.inicio}–${d.fim}`;

  const r = await api.disponibilidade({ tipo: d.tipo, data: d.data, inicio: d.inicio, fim: d.fim });
  const motivo = x => x.disponivel ? '' : x.motivo;

  const prevF = f.funcionario_id.value, prevV = f.veiculo_id.value;
  const funcs = [...r.funcionarios].sort((a, b) => b.disponivel - a.disponivel);
  f.funcionario_id.innerHTML = `<option value="">Selecione…</option>` + funcs.map(x =>
    `<option value="${x.id}" ${x.disponivel ? '' : 'disabled'}>${esc(x.nome)} — ${esc(x.cargo)}${x.disponivel ? '' : ' (' + esc(motivo(x)) + ')'}</option>`).join('');
  const veics = [...r.veiculos].sort((a, b) => b.disponivel - a.disponivel);
  f.veiculo_id.innerHTML = `<option value="">${entrega ? 'Selecione…' : 'Sem veículo'}</option>` + veics.map(x =>
    `<option value="${x.id}" ${x.disponivel ? '' : 'disabled'}>${esc(x.nome)}${x.disponivel ? '' : ' (' + esc(motivo(x)) + ')'}</option>`).join('');
  // mantém a escolha anterior se ainda estiver disponível
  if (funcs.some(x => String(x.id) === prevF && x.disponivel)) f.funcionario_id.value = prevF;
  if (veics.some(x => String(x.id) === prevV && x.disponivel)) f.veiculo_id.value = prevV;

  const nF = funcs.filter(x => x.disponivel).length, nV = veics.filter(x => x.disponivel).length;
  $('#ag-hint').textContent = `${nF} funcionário(s) e ${nV} veículo(s) livres neste horário.`;

  const item = (x, ok) => `<div class="avail-item"><div>${esc(x.nome)}<small>${esc(x.detalhe)}</small></div>${ok}</div>`;
  $('#av-func').innerHTML = r.funcionarios.map(x => item(x,
    x.disponivel ? '<span class="badge badge-green">Disponível</span>'
    : !x.apto ? '<span class="badge badge-gray">Não atende</span>'
    : `<span class="badge badge-yellow" title="${esc(x.motivo)}">Ocupado</span>`)).join('');
  $('#av-veic').innerHTML = r.veiculos.map(x => item(x,
    x.disponivel ? '<span class="badge badge-green">Disponível</span>'
    : `<span class="badge badge-blue" title="${esc(x.motivo)}">Em uso</span>`)).join('');
}

/** Recarrega calendário e disponibilidade (usado pela navegação). */
export async function recarregarAgenda() {
  const precisaPrecos = !precos;
  await Promise.all([carregarAgenda(), carregarClientesAgenda(), precos || api.precosVisita().then(p => { precos = p; })]);
  if (precisaPrecos) aplicarPrecosPadrao();
  await atualizarDisponibilidade();
}

/** Liga os eventos da tela (chamado uma vez pelo main.js). */
export function iniciarAgenda() {
  $('#ag-data').value = HOJE;
  $('#ag-cliente').addEventListener('change', e => {
    const c = clientes.find(x => x.cpf === e.target.value);
    if (c) $('#ag-endereco').value = c.endereco;
  });

  $('#ag-form').addEventListener('input', e => {
    if (e.target.name === 'tipo') aplicarPrecosPadrao();
    if (['inicio', 'fim', 'distancia_km', 'preco_por_hora', 'preco_por_km'].includes(e.target.name)) atualizarPreco();
    if (['tipo', 'data', 'inicio', 'fim'].includes(e.target.name)) comCarregamento(null, atualizarDisponibilidade);
  });

  $('#ag-form').addEventListener('submit', async e => {
    e.preventDefault();
    const d = formData(e.target);
    if (d.fim <= d.inicio) return toast('O horário final deve ser depois do inicial.', true);
    try {
      await api.agendar({
        tipo: d.tipo, data: d.data, inicio: d.inicio, fim: d.fim,
        cliente: d.cliente, endereco: d.endereco.trim(),
        funcionario_id: Number(d.funcionario_id),
        veiculo_id: d.veiculo_id ? Number(d.veiculo_id) : null,
        distancia_km: Number(d.distancia_km),
        preco_por_hora: Number(d.preco_por_hora),
        preco_por_km: Number(d.preco_por_km),
        obs: d.obs.trim(),
      });
      toast(`${d.tipo === 'entrega' ? 'Entrega' : 'Visita'} agendada para ${fmtDataLonga(d.data)}`);
      ['cliente', 'endereco', 'obs', 'distancia_km'].forEach(n => e.target[n].value = '');
      atualizarPreco();
      const dt = parseISO(d.data);
      cal.ano = dt.getFullYear(); cal.mes = dt.getMonth(); cal.selecionado = d.data;
      await carregarAgenda();
      await atualizarDisponibilidade();
    } catch (err) { toast(err.message, true); }
  });

  $('#calendar-cells').addEventListener('click', e => {
    const c = e.target.closest('[data-dia]');
    if (!c) return;
    cal.selecionado = c.dataset.dia;
    $('#ag-data').value = cal.selecionado;
    renderCalendario();
    renderListaAgenda();
    comCarregamento(null, atualizarDisponibilidade);
  });

  $$('[data-cal]').forEach(b => b.addEventListener('click', () => {
    cal.mes += Number(b.dataset.cal);
    if (cal.mes > 11) { cal.mes = 0; cal.ano++; }
    if (cal.mes < 0) { cal.mes = 11; cal.ano--; }
    comCarregamento($('.calendar-grid'), carregarAgenda);
  }));

  $('#ag-show-month').addEventListener('click', () => { cal.selecionado = null; renderCalendario(); renderListaAgenda(); });

  $('#ag-tbody').addEventListener('click', async e => {
    const b = e.target.closest('[data-status]');
    if (!b) return;
    try {
      await api.alterarAgendamento(Number(b.dataset.id), { status: b.dataset.status });
      toast(b.dataset.status === 'cancelado' ? 'Agendamento cancelado' : 'Agendamento confirmado');
      await carregarAgenda();
      await atualizarDisponibilidade();
    } catch (err) { toast(err.message, true); }
  });
}
