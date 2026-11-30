/* ═══════════════════════════════════════════════════════════════════════════
   PONTO DE ENTRADA — login, menu superior, navegação entre telas e inicialização.
   Para criar uma tela nova: crie js/telas/<nome>.js exportando
   `carregar<Nome>(filtros)`, adicione a <section id="..."> no index.html,
   um link no menu (<a href="#id" data-section="id">) e registre a função em TELAS.
   ═══════════════════════════════════════════════════════════════════════════ */
import { api, conectar, conexao } from './api.js';
import { $, $$, esc, formData, toast, comCarregamento, definirCategorias, iniciais, intervaloMes, ultimosMeses, nomeMes, MES_ATUAL } from './utils.js';
import { carregarVendas, carregarMaisVendidos, carregarLucro, carregarVendedores } from './telas/financeiro.js';
import { carregarEstoque, iniciarEstoque } from './telas/estoque.js';
import { recarregarAgenda, iniciarAgenda } from './telas/agenda.js';
import { carregarRegistroVenda, iniciarRegistroVenda } from './telas/venda.js';
import { carregarProdutos, iniciarProdutos } from './telas/produtos.js';
import { carregarFuncionarios, iniciarFuncionarios } from './telas/funcionarios.js';
import { carregarVeiculos, iniciarVeiculos } from './telas/veiculos.js';
import { carregarFornecedores, iniciarFornecedores } from './telas/fornecedores.js';
import { carregarClientes, iniciarClientes } from './telas/clientes.js';
import { carregarInicio, iniciarInicio } from './telas/inicio.js';

/** id da <section> → função que carrega a tela (recebe os filtros do form[data-load]). */
const TELAS = {
  'inicio':           carregarInicio,
  'vendas':           carregarVendas,
  'mais-vendidos':    carregarMaisVendidos,
  'lucro':            carregarLucro,
  'vendedores':       carregarVendedores,
  'estoque':          carregarEstoque,
  'cad-produtos':     carregarProdutos,
  'cad-fornecedores': carregarFornecedores,
  'registrar-venda':  carregarRegistroVenda,
  'agenda':           recarregarAgenda,
  'cad-clientes':     carregarClientes,
  'cad-funcionarios': carregarFuncionarios,
  'cad-veiculos':     carregarVeiculos,
};
const TELA_INICIAL = 'inicio';

/** Usuário logado (null = tela de login). */
export const sessao = { usuario: null };
let categoriasCarregadas = false;

export function recarregar(id) {
  const sec = document.getElementById(id);
  const form = $(`form[data-load="${id}"]`, sec);
  if (form && !form.reportValidity()) return;
  const filtros = form ? formData(form) : {};
  if (filtros.mes) Object.assign(filtros, intervaloMes(filtros.mes));   // mês → de/até
  return comCarregamento(sec, () => TELAS[id](filtros));
}

// ─────────────── navegação ───────────────

function show(id) {
  if (!sessao.usuario) return;
  if (!TELAS[id]) id = TELA_INICIAL;
  $$('main > section').forEach(s => s.classList.toggle('active', s.id === id));
  $$('.menu a[data-section]').forEach(a => a.classList.toggle('active', a.dataset.section === id));
  $$('.menu .menu-grupo').forEach(g => g.classList.toggle('ativo', !!$(`a[data-section="${id}"]`, g)));
  const titulo = $(`#${id} h1`)?.textContent;
  document.title = titulo ? `${titulo} · Ateliê da Casa` : 'Ateliê da Casa';
  fecharMenus();
  window.scrollTo(0, 0);
  recarregar(id);   // recarrega sempre: cadastros feitos em outra tela já aparecem
}

function fecharMenus(exceto = null) {
  $$('.menu-grupo.aberto').forEach(g => {
    if (g === exceto) return;
    g.classList.remove('aberto');
    $('button[aria-expanded]', g)?.setAttribute('aria-expanded', 'false');
  });
}

function ligarMenu() {
  $$('.menu-grupo').forEach(g => {
    const btn = $(':scope > button', g);
    if (!btn) return;   // item simples (sem submenu), ex.: Início
    btn.addEventListener('click', e => {
      e.stopPropagation();
      // se o mouse acabou de abrir o menu, o clique mantém aberto em vez de fechar
      const abrir = g.dataset.hover === '1' || !g.classList.contains('aberto');
      delete g.dataset.hover;
      fecharMenus(g);
      g.classList.toggle('aberto', abrir);
      btn.setAttribute('aria-expanded', String(abrir));
    });
  });
  // no desktop também abre ao passar o mouse
  const desktop = matchMedia('(min-width: 1021px) and (hover: hover)');
  $$('.menu .menu-grupo:not(.menu-simples)').forEach(g => {
    let t;
    g.addEventListener('mouseenter', () => {
      if (!desktop.matches) return;
      clearTimeout(t); fecharMenus(g);
      if (!g.classList.contains('aberto')) g.dataset.hover = '1';
      g.classList.add('aberto');
    });
    g.addEventListener('mouseleave', () => {
      if (!desktop.matches) return;
      delete g.dataset.hover;
      t = setTimeout(() => g.classList.remove('aberto'), 120);
    });
  });

  const toggle = $('#menu-toggle');
  toggle.addEventListener('click', e => {
    e.stopPropagation();
    const aberto = $('#menu').classList.toggle('aberto');
    toggle.setAttribute('aria-expanded', String(aberto));
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.menu-grupo')) fecharMenus();
    if (!e.target.closest('#menu, #menu-toggle')) { $('#menu').classList.remove('aberto'); toggle.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { fecharMenus(); $('#menu').classList.remove('aberto'); } });
  $$('.menu a').forEach(a => a.addEventListener('click', () => $('#menu').classList.remove('aberto')));
}

function ligarFiltros() {
  $$('form[data-load]').forEach(form => {
    form.addEventListener('submit', e => { e.preventDefault(); recarregar(form.dataset.load); });
    if (form.hasAttribute('data-auto')) {
      let t;
      form.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => recarregar(form.dataset.load), 250); });
    }
  });
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
}

function mostrarConexao() {
  const live = conexao.usandoServidor;
  $('#conn').hidden = live;   // no topo, o aviso só aparece quando os dados são simulados
  const dica = live ? (conexao.banco || '') : (conexao.erro ? `Servidor indisponível: ${conexao.erro}` : 'Modo de demonstração (dados em memória)');
  $('#conn-dot').classList.toggle('live', live);
  $('#conn-label').textContent = live ? 'Conectado ao servidor' : 'Dados simulados';
  $('#conn').title = dica;
}

// ─────────────── login ───────────────

function mostrarLogin(mensagem = '') {
  sessao.usuario = null;
  $('#app').hidden = true;
  $('#tela-login').hidden = false;
  document.title = 'Entrar · Ateliê da Casa';
  const erro = $('#login-erro');
  erro.textContent = mensagem;
  erro.hidden = !mensagem;
  $('#login-senha').value = '';
  ($('#login-usuario').value ? $('#login-senha') : $('#login-usuario')).focus();
}

async function entrar(usuario) {
  sessao.usuario = usuario;
  $('#tela-login').hidden = true;
  $('#app').hidden = false;
  $('#usuario-avatar').textContent = iniciais(usuario.nome);
  $('#usuario-nome').textContent = usuario.nome;
  $('#usuario-cargo').textContent = usuario.cargo;
  $('#usuario-login').innerHTML = `Conectado como <b>${esc(usuario.login)}</b>`;

  if (!categoriasCarregadas) {
    try {
      const { categorias } = await api.categorias();
      definirCategorias(categorias);
      const opts = categorias.map(c => `<option>${esc(c)}</option>`).join('');
      $$('.sel-categoria').forEach(s => s.insertAdjacentHTML('beforeend', opts));
      $$('.sel-categoria-f').forEach(s => s.innerHTML = `<option value="">Selecione…</option>` + opts);
      categoriasCarregadas = true;
    } catch (e) { toast('Não foi possível carregar as categorias: ' + e.message, true); }
  }
  show(location.hash.slice(1) || TELA_INICIAL);
}

function ligarLogin() {
  const form = $('#login-form');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const d = formData(form);
    if (!d.login.trim() || !d.senha) return mostrarLogin('Informe usuário e senha.');
    const btn = $('#login-entrar');
    btn.disabled = true; btn.textContent = 'Entrando…';
    try {
      const { usuario } = await api.login({ login: d.login.trim(), senha: d.senha });
      await entrar(usuario);
      toast(`Bem-vindo(a), ${usuario.nome.split(' ')[0]}!`);
    } catch (err) {
      mostrarLogin(err.message);
    } finally {
      btn.disabled = false; btn.textContent = 'Entrar';
    }
  });
  $('#login-ver-senha').addEventListener('click', e => {
    const campo = $('#login-senha');
    const mostrar = campo.type === 'password';
    campo.type = mostrar ? 'text' : 'password';
    e.currentTarget.textContent = mostrar ? 'Ocultar' : 'Mostrar';
    e.currentTarget.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
  });
  $('#btn-sair').addEventListener('click', async () => {
    fecharMenus();
    try { await api.logout(); } catch { /* sai mesmo se o servidor não responder */ }
    mostrarLogin();
    toast('Você saiu do sistema.');
  });
  window.addEventListener('sessao-expirada', () => { if (sessao.usuario) mostrarLogin('Sua sessão expirou. Entre novamente.'); });
}

// ─────────────── início ───────────────

async function init() {
  // filtros por mês: últimos 24 meses, o atual selecionado
  const opcoesMes = ultimosMeses(24).map(m => {
    const n = nomeMes(m);
    return `<option value="${m}">${n.charAt(0).toUpperCase() + n.slice(1)}</option>`;
  }).join('');
  $$('.f-mes').forEach(s => { s.innerHTML = opcoesMes; s.value = MES_ATUAL; });

  ligarMenu();
  ligarFiltros();
  ligarLogin();
  iniciarEstoque(recarregar);
  iniciarAgenda();
  iniciarRegistroVenda(sessao);
  iniciarProdutos();
  iniciarFuncionarios(sessao);
  iniciarVeiculos();
  iniciarFornecedores();
  iniciarClientes();
  iniciarInicio(sessao);

  try {
    await conectar();
  } catch (e) {
    mostrarConexao();
    mostrarLogin(e.message);
    return;
  }
  mostrarConexao();

  try {
    const { usuario } = await api.sessao();
    if (usuario) await entrar(usuario);
    else mostrarLogin();
  } catch (e) {
    mostrarLogin(e.message);
  }
}

init();
