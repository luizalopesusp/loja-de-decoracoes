/* ═══════════════════════════════════════════════════════════════════════════
   UTILITÁRIOS compartilhados pelas telas: DOM, formatação, datas, componentes
   HTML pequenos e avisos (toast). Nenhuma função aqui conversa com a API.
   ═══════════════════════════════════════════════════════════════════════════ */
export const $  = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const fmtBRL  = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const fmtBRL2 = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtInt = v => v.toLocaleString('pt-BR');
export const fmtPct = v => isFinite(v) ? (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%' : '—';

export const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
export const fmtDia = s => { const [y, m, d] = s.split('-'); return `${d}/${m}`; };
export const fmtData = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
export const fmtDataLonga = s => parseISO(s).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
export const HOJE = iso(new Date());

export const formData = form => Object.fromEntries(new FormData(form).entries());

export const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
/** 'AAAA-MM' → { de: primeiro dia, ate: último dia } */
export function intervaloMes(mes) {
  const [y, m] = mes.split('-').map(Number);
  return { de: iso(new Date(y, m - 1, 1)), ate: iso(new Date(y, m, 0)) };
}
export const nomeMes = mes => { const [y, m] = mes.split('-').map(Number); return `${MESES[m - 1]} de ${y}`; };
export const MES_ATUAL = HOJE.slice(0, 7);
/** Os últimos `n` meses (o atual primeiro), como 'AAAA-MM'. */
export function ultimosMeses(n = 24) {
  const d = new Date(); d.setDate(1);
  return Array.from({ length: n }, (_, i) => iso(new Date(d.getFullYear(), d.getMonth() - i, 1)).slice(0, 7));
}

/** Período de comparação: o mês anterior, se [de, ate] for um mês inteiro;
 *  senão, o período de mesmo tamanho imediatamente antes. */
export function periodoAnterior(de, ate) {
  const d0 = parseISO(de);
  if (d0.getDate() === 1 && ate === intervaloMes(de.slice(0, 7)).ate) {
    const fim = addDays(de, -1);
    return { de: fim.slice(0, 8) + '01', ate: fim };
  }
  const len = diffDays(de, ate) + 1;
  const pAte = addDays(de, -1);
  return { de: addDays(pAte, -(len - 1)), ate: pAte };
}

export function deltaHTML(cur, prev, sufixo = 'vs mês anterior') {
  if (!prev) return `<div class="stat-delta delta-flat">sem vendas no mês anterior</div>`;
  const p = (cur - prev) / prev;
  const cls = p > 0.005 ? 'delta-up' : p < -0.005 ? 'delta-down' : 'delta-flat';
  const sinal = p > 0 ? '+' : '';
  return `<div class="stat-delta ${cls}">${sinal}${fmtPct(p)} ${sufixo}</div>`;
}

export const stat = (valor, label, extra = '', cls = '') =>
  `<div class="stat"><div class="stat-value ${cls}">${valor}</div><div class="stat-label">${label}</div>${extra}</div>`;

export const tipoTag = t => t === 'medida' ? '<span class="tipo-medida">Sob medida</span>' : '<span class="tipo-estoque">Pronta entrega</span>';
export const emptyRow = (cols, msg = 'Nenhum resultado para os filtros selecionados') => `<tr><td colspan="${cols}" class="empty-cell">${msg}</td></tr>`;
export const margemCls = m => m >= 0.30 ? 'positive' : m >= 0.20 ? '' : m >= 0 ? 'warning' : 'negative';
// cores das categorias (ordem em que a API devolve as categorias)
export const PALETA = ['#2F6F9F', '#C98A2B', '#3E8E6A', '#8A5BA8', '#C45A5A', '#4F7A8A'];
let CATEGORIAS = [];
/** Guarda a ordem das categorias (define a cor de cada uma). */
export function definirCategorias(lista) { CATEGORIAS = lista; }
export const catCor = c => PALETA[Math.max(0, CATEGORIAS.indexOf(c)) % PALETA.length];
export const catDot = c => `<span class="cat-dot" style="background:${catCor(c)}"></span>`;
/** Formata enquanto digita: 12345678901 → 123.456.789-01 */
export function mascaraCpf(v) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
}
export const fmtCpf = cpf => mascaraCpf(String(cpf ?? '').padStart(11, '0'));
export const iniciais = nome => nome.split(' ').filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase();

/** Preenche os campos de um formulário a partir de um objeto (checkbox/radio inclusos). */
export function preencherForm(form, dados) {
  for (const el of form.elements) {
    if (!el.name || !(el.name in dados)) continue;
    const v = dados[el.name];
    if (el.type === 'checkbox') el.checked = Array.isArray(v) ? v.includes(el.value) : Boolean(v);
    else if (el.type === 'radio') el.checked = String(v) === el.value;
    else el.value = v ?? '';
  }
}

/** Mensagem de validação nativa do navegador para o primeiro campo inválido. */
export function validarForm(form) {
  const invalido = [...form.elements].find(el => el.willValidate && !el.checkValidity());
  if (invalido) { invalido.reportValidity(); invalido.focus(); return false; }
  return true;
}

let toastTimer;
export function toast(msg, erro = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show' + (erro ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.className = '', 3200);
}

export async function comCarregamento(el, fn) {
  el?.classList.add('loading');
  try { await fn(); }
  catch (e) { console.error(e); toast(e.message || 'Falha ao carregar dados', true); }
  finally { el?.classList.remove('loading'); }
}
