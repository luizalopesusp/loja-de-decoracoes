/* Tela CADASTRO DE FUNCIONÁRIOS: equipe, atribuições (vendas, visitas,
   entregas) e acesso ao sistema (usuário e senha). */
import { api } from '../api.js';
import { $, esc, fmtInt, formData, emptyRow, stat, iniciais, PALETA, toast, validarForm } from '../utils.js';
import { controleCadastro, salvando } from './cadastro-base.js';

export const EQUIPES = ['Venda', 'Costura', 'Instalação', 'Gestão'];
let funcionarios = [];
let ctl, sessaoRef;

export async function carregarFuncionarios() {
  funcionarios = (await api.funcionarios()).funcionarios;
  const n = cond => fmtInt(funcionarios.filter(cond).length);
  $('#cf-stats').innerHTML = [
    stat(fmtInt(funcionarios.length), 'Funcionários'),
    stat(n(f => f.vendedor), 'Vendedores'),
    stat(n(f => f.funcoes.includes('visita')), 'Fazem visitas'),
    stat(n(f => f.funcoes.includes('entrega')), 'Fazem entregas'),
    stat(n(f => f.tem_acesso), 'Com acesso ao sistema'),
  ].join('');
  renderLista();
}

function renderLista() {
  const busca = $('#cf-busca').value.trim().toLowerCase();
  const equipe = $('#cf-equipe').value;
  const lista = funcionarios.filter(f =>
    (!busca || f.nome.toLowerCase().includes(busca) || f.cargo.toLowerCase().includes(busca)) && (!equipe || f.equipe === equipe));
  $('#cf-total').textContent = `${lista.length} de ${funcionarios.length}`;
  $('#cf-tbody').innerHTML = lista.length ? lista.map(f => {
    const atua = [
      f.vendedor && '<span class="badge badge-teal">Vendas</span>',
      f.funcoes.includes('visita') && '<span class="badge badge-blue">Visitas</span>',
      f.funcoes.includes('entrega') && '<span class="badge badge-coral">Entregas</span>',
    ].filter(Boolean).join('');
    const cor = PALETA[EQUIPES.indexOf(f.equipe) % PALETA.length] || PALETA[0];
    return `
    <tr class="${ctl.id === f.id ? 'selecionada' : ''}">
      <td>
        <div style="display:flex;align-items:center;gap:10px">
          <span class="seller-avatar" style="--cat:${cor};width:32px;height:32px;font-size:11.5px">${esc(iniciais(f.nome))}</span>
          <div><b>${esc(f.nome)}</b>${sessaoRef?.usuario?.id === f.id ? ' <span class="badge badge-gray">você</span>' : ''}<span class="sub">${esc(f.cargo)}</span></div>
        </div>
      </td>
      <td class="muted">${esc(f.equipe)}</td>
      <td><div class="badges">${atua || '<span class="muted">—</span>'}</div></td>
      <td>${f.tem_acesso ? `<code>${esc(f.login)}</code>` : '<span class="muted">Sem acesso</span>'}</td>
      <td class="acoes"><button type="button" class="btn btn-ghost btn-sm" data-editar="${f.id}">Editar</button></td>
    </tr>`;
  }).join('') : emptyRow(5, funcionarios.length ? 'Nenhum funcionário corresponde ao filtro.' : 'Nenhum funcionário cadastrado.');
}

export function iniciarFuncionarios(sessao) {
  sessaoRef = sessao;
  const opts = EQUIPES.map(e => `<option>${e}</option>`).join('');
  $('#cf-equipe').insertAdjacentHTML('beforeend', opts);
  $('#cf-equipe-f').innerHTML = `<option value="">Selecione…</option>` + opts;

  ctl = controleCadastro('cf', {
    novo: 'Novo funcionário',
    salvarNovo: 'Cadastrar funcionário',
    editar: f => `Editar ${f.nome.split(' ')[0]}`,
    aoMudar: f => {
      const senha = ctl.form.senha;
      senha.value = '';
      senha.placeholder = f?.tem_acesso ? 'Manter a atual' : 'Mín. 6 caracteres';
      $('#cf-dica-acesso').textContent = f?.tem_acesso
        ? 'Deixe a senha em branco para manter a atual. Apague o usuário para remover o acesso.'
        : 'Deixe o usuário em branco para quem não precisa entrar no sistema.';
      renderLista();
    },
  });
  const f = ctl.form;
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
    const login = d.login.trim().toLowerCase();
    const atual = funcionarios.find(x => x.id === ctl.id);
    if (login && !/^[a-z0-9._-]{3,40}$/.test(login)) { f.login.focus(); return toast('Usuário: use de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.', true); }
    if (login && !d.senha && !atual?.tem_acesso) { f.senha.focus(); return toast('Defina uma senha para o novo acesso.', true); }
    const corpo = {
      nome: d.nome.trim(), cargo: d.cargo.trim(), equipe: d.equipe,
      vendedor: f.vendedor.checked,
      funcoes: [...f.querySelectorAll('[name="funcoes"]:checked')].map(x => x.value),
      login, senha: d.senha,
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
