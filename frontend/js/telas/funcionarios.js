/* Tela CADASTRO DE FUNCIONÁRIOS: dados pessoais (nome, CPF, CNH, salário), equipe
   (uma só por funcionário), escala horária e acesso ao sistema (usuário e senha). */
import { api } from '../api.js';
import { $, $$, esc, fmtInt, formData, emptyRow, stat, iniciais, PALETA, toast, validarForm, mascaraCpf, fmtCpf } from '../utils.js';
import { controleCadastro, salvando } from './cadastro-base.js';

export const EQUIPES = ['Vendedor', 'Costureiro', 'Instalador', 'Gestor'];   // = funcionario.funcao
const PLURAL = { Vendedor: 'Vendedores', Costureiro: 'Costureiros', Instalador: 'Instaladores', Gestor: 'Gestores' };
const DIAS =['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];             // dia_semana 1..7 (ISO)
let funcionarios = [];
let ctl, sessaoRef;

export async function carregarFuncionarios() {
  funcionarios = (await api.funcionarios()).funcionarios;
  const n = cond => fmtInt(funcionarios.filter(cond).length);
  $('#cf-stats').innerHTML = [
    stat(fmtInt(funcionarios.length), 'Funcionários'),
    ...EQUIPES.map(e => stat(n(f => f.equipe === e), PLURAL[e])),
    stat(n(f => f.tem_acesso), 'Com acesso ao sistema'),
  ].join('');
  renderLista();
}

/** "Seg–Sex 08:00–17:00" (agrupa dias seguidos com o mesmo horário). */
function resumoEscala(escala) {
  if (!escala?.length) return '';
  const porDia = {};
  escala.forEach(e => (porDia[e.dia] ||= []).push(`${e.inicio}–${e.fim}`));
  const grupos = [];
  for (let d = 1; d <= 7; d++) {
    if (!porDia[d]) continue;
    const h = porDia[d].join(', ');
    const ult = grupos[grupos.length - 1];
    if (ult && ult.h === h && ult.fim === d - 1) ult.fim = d;
    else grupos.push({ ini: d, fim: d, h });
  }
  return grupos.map(g => `${DIAS[g.ini - 1]}${g.fim > g.ini ? '–' + DIAS[g.fim - 1] : ''} ${g.h}`).join(' · ');
}

function renderLista() {
  const busca = $('#cf-busca').value.trim().toLowerCase();
  const soNum = busca.replace(/\D/g, '');
  const equipe = $('#cf-equipe').value;
  const lista = funcionarios.filter(f =>
    (!busca || f.nome.toLowerCase().includes(busca) || (soNum && f.cpf.includes(soNum))) && (!equipe || f.equipe === equipe));
  $('#cf-total').textContent = `${lista.length} de ${funcionarios.length}`;
  $('#cf-tbody').innerHTML = lista.length ? lista.map(f => {
    const cor = PALETA[EQUIPES.indexOf(f.equipe) % PALETA.length] || PALETA[0];
    const escala = resumoEscala(f.escala);
    return `
    <tr class="${ctl.id === f.id ? 'selecionada' : ''}">
      <td>
        <div style="display:flex;align-items:center;gap:10px">
          <span class="seller-avatar" style="--cat:${cor};width:32px;height:32px;font-size:11.5px">${esc(iniciais(f.nome))}</span>
          <div><b>${esc(f.nome)}</b>${sessaoRef?.usuario?.id === f.id ? ' <span class="badge badge-gray">você</span>' : ''}<span class="sub">CPF ${esc(fmtCpf(f.cpf))}${f.cnh ? ' · com CNH' : ''}</span></div>
        </div>
      </td>
      <td class="muted">${esc(f.equipe)}</td>
      <td class="muted" style="font-size:12.5px">${escala ? esc(escala) : '<span class="muted">Sem escala</span>'}</td>
      <td>${f.tem_acesso ? `<code>${esc(f.login)}</code>` : '<span class="muted">Sem acesso</span>'}</td>
      <td class="acoes"><button type="button" class="btn btn-ghost btn-sm" data-editar="${f.id}">Editar</button></td>
    </tr>`;
  }).join('') : emptyRow(5, funcionarios.length ? 'Nenhum funcionário corresponde ao filtro.' : 'Nenhum funcionário cadastrado.');
}

// ─────────────── escala horária ───────────────
// Uma linha por dia: marcar o dia libera os horários. Um intervalo por dia; ao editar,
// um dia com dois turnos (ex.: 08–12 e 13–17) aparece como o intervalo do primeiro ao último.

function renderEscala() {
  $('#cf-escala').innerHTML = DIAS.map((nome, i) => `
    <div class="escala-dia" data-dia="${i + 1}">
      <label class="check"><input type="checkbox" data-campo="ativo"><span>${nome}</span></label>
      <input type="time" data-campo="inicio" value="08:00" step="900" aria-label="Início ${nome}" disabled>
      <span class="muted">às</span>
      <input type="time" data-campo="fim" value="17:00" step="900" aria-label="Fim ${nome}" disabled>
    </div>`).join('');
}

function preencherEscala(escala = []) {
  $$('#cf-escala .escala-dia').forEach(linha => {
    const turnos = escala.filter(e => e.dia === Number(linha.dataset.dia));
    const ativo = turnos.length > 0;
    $('[data-campo="ativo"]', linha).checked = ativo;
    $('[data-campo="inicio"]', linha).value = ativo ? turnos[0].inicio : '08:00';
    $('[data-campo="fim"]', linha).value = ativo ? turnos[turnos.length - 1].fim : '17:00';
    $$('input[type="time"]', linha).forEach(x => { x.disabled = !ativo; });
  });
}

function lerEscala() {
  return $$('#cf-escala .escala-dia')
    .filter(l => $('[data-campo="ativo"]', l).checked)
    .map(l => ({ dia: Number(l.dataset.dia), inicio: $('[data-campo="inicio"]', l).value, fim: $('[data-campo="fim"]', l).value }));
}

export function iniciarFuncionarios(sessao) {
  sessaoRef = sessao;
  const opts = EQUIPES.map(e => `<option>${e}</option>`).join('');
  $('#cf-equipe').insertAdjacentHTML('beforeend', opts);
  $('#cf-equipe-f').innerHTML = `<option value="">Selecione…</option>` + opts;
  renderEscala();

  ctl = controleCadastro('cf', {
    novo: 'Novo funcionário',
    salvarNovo: 'Cadastrar funcionário',
    editar: f => `Editar ${f.nome.split(' ')[0]}`,
    aoMudar: f => {
      const form = ctl.form;
      // CPF é a chave: não muda na edição. O salário não vem do servidor: vazio mantém o atual.
      form.cpf.readOnly = !!f;
      if (f) form.cpf.value = fmtCpf(f.cpf);
      form.salario.required = !f;
      form.salario.value = '';
      form.salario.placeholder = f ? 'Manter o atual' : '';
      preencherEscala(f?.escala);
      form.senha.value = '';
      form.senha.placeholder = f?.tem_acesso ? 'Manter a atual' : 'Mín. 6 caracteres';
      $('#cf-dica-acesso').textContent = f?.tem_acesso
        ? 'Deixe a senha em branco para manter a atual. Apague o usuário para remover o acesso.'
        : 'Deixe o usuário em branco para quem não precisa entrar no sistema.';
      renderLista();
    },
  });
  const f = ctl.form;
  f.cpf.addEventListener('input', () => { f.cpf.value = mascaraCpf(f.cpf.value); });
  $('#cf-escala').addEventListener('change', e => {
    if (e.target.dataset.campo !== 'ativo') return;
    $$('input[type="time"]', e.target.closest('.escala-dia')).forEach(x => { x.disabled = !e.target.checked; });
  });
  $('#cf-busca').addEventListener('input', renderLista);
  $('#cf-equipe').addEventListener('change', renderLista);
  $('#cf-tbody').addEventListener('click', e => {
    const b = e.target.closest('[data-editar]');
    if (b) ctl.editar(funcionarios.find(x => x.id === Number(b.dataset.editar)));
  });

  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validarForm(f)) return;
    const d = formData(f);
    const cpf = f.cpf.value.replace(/\D/g, '');
    if (cpf.length !== 11) { f.cpf.focus(); return toast('CPF inválido: informe os 11 dígitos.', true); }
    const escala = lerEscala();
    const errEscala = escala.find(x => !x.inicio || !x.fim || x.fim <= x.inicio);
    if (errEscala) return toast(`Escala de ${DIAS[errEscala.dia - 1]}: o fim deve ser depois do início.`, true);
    const login = d.login.trim().toLowerCase();
    const atual = funcionarios.find(x => x.id === ctl.id);
    if (login && !/^[a-z0-9._-]{3,40}$/.test(login)) { f.login.focus(); return toast('Usuário: use de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.', true); }
    if (login && !d.senha && !atual?.tem_acesso) { f.senha.focus(); return toast('Defina uma senha para o novo acesso.', true); }
    const corpo = {
      nome: d.nome.trim(), cpf, cnh: d.cnh.trim(), equipe: d.equipe,
      salario: d.salario === '' ? null : Number(d.salario),
      escala, login, senha: d.senha,
    };
    try {
      await salvando($('#cf-salvar'), async () => {
        if (ctl.id) {
          const { funcionario } = await api.editarFuncionario(ctl.id, corpo);
          if (funcionario.id === sessaoRef?.usuario?.id) {   // atualiza o nome no topo
            Object.assign(sessaoRef.usuario, { nome: funcionario.nome, cargo: funcionario.cargo, login: funcionario.login, vendedor: funcionario.vendedor });
            $('#usuario-nome').textContent = funcionario.nome;
            $('#usuario-cargo').textContent = funcionario.cargo;
            $('#usuario-avatar').textContent = iniciais(funcionario.nome);
          }
          toast(`${corpo.nome} atualizado(a)`);
        } else {
          await api.criarFuncionario(corpo);
          toast(`${corpo.nome} cadastrado(a)`);
        }
      });
      ctl.novo();
      await carregarFuncionarios();
    } catch (err) { toast(err.message, true); }
  });
  ctl.novo();
}
