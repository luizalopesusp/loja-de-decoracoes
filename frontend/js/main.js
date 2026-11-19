/* ═══════════════════════════════════════════════════════════════════════════
   PONTO DE ENTRADA — navegação entre telas e inicialização.
   Para criar uma tela nova: crie js/telas/<nome>.js exportando
   `carregar<Nome>(filtros)`, adicione a <section id="..."> no index.html e
   registre a função em TELAS abaixo.
   ═══════════════════════════════════════════════════════════════════════════ */
import { api, conectar, conexao } from './api.js';
import { $, $$, esc, iso, HOJE, formData, toast, comCarregamento, definirCategorias } from './utils.js';
import { carregarVendas, carregarMaisVendidos, carregarLucro, carregarVendedores } from './telas/financeiro.js';
import { carregarEstoque, iniciarEstoque } from './telas/estoque.js';
import { recarregarAgenda, iniciarAgenda } from './telas/agenda.js';

/** id da <section> → função que carrega a tela (recebe os filtros do form[data-load]). */
const TELAS = {
  'vendas':        carregarVendas,
  'mais-vendidos': carregarMaisVendidos,
  'lucro':         carregarLucro,
  'vendedores':    carregarVendedores,
  'estoque':       carregarEstoque,
  'agenda':        recarregarAgenda,
};
const carregadas = new Set();

export function recarregar(id) {
  const sec = document.getElementById(id);
  const form = $(`form[data-load="${id}"]`, sec);
  if (form && !form.reportValidity()) return;
  return comCarregamento(sec, () => TELAS[id](form ? formData(form) : {}));
}

function show(id) {
  if (!TELAS[id]) id = 'vendas';
  $$('main > section').forEach(s => s.classList.toggle('active', s.id === id));
  $$('nav a').forEach(a => a.classList.toggle('active', a.dataset.section === id));
  window.scrollTo(0, 0);
  if (!carregadas.has(id)) { carregadas.add(id); recarregar(id); }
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
  $('#conn-dot').classList.toggle('live', conexao.usandoServidor);
  $('#conn-label').textContent = conexao.usandoServidor ? 'Conectado ao servidor' : 'Dados simulados';
  $('#conn-label').title = conexao.usandoServidor ? (conexao.banco || '') : (conexao.erro || 'modo mock');
}

async function init() {
  // período padrão: do início do mês até hoje
  const hoje = new Date();
  $$('.f-de').forEach(i => i.value = iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)));
  $$('.f-ate').forEach(i => i.value = HOJE);

  ligarFiltros();
  iniciarEstoque(recarregar);
  iniciarAgenda();

  try {
    await conectar();
  } catch (e) {
    toast(e.message, true);
    return;
  } finally {
    mostrarConexao();
  }

  try {
    const { categorias } = await api.categorias();
    definirCategorias(categorias);
    $$('.sel-categoria').forEach(s => s.insertAdjacentHTML('beforeend', categorias.map(c => `<option>${esc(c)}</option>`).join('')));
  } catch (e) { toast('Não foi possível carregar as categorias: ' + e.message, true); }

  show(location.hash.slice(1) || 'vendas');
}

init();
