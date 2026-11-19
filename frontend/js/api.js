/* ═══════════════════════════════════════════════════════════════════════════
   CAMADA DE API — o ÚNICO lugar do frontend que sabe de onde vêm os dados.
   As telas chamam apenas as funções do objeto `api`.

   CONTRATO (implementado em backend/rotas/ e simulado em js/mock.js)
   Query string em GET, JSON no corpo em POST/PATCH. Datas 'AAAA-MM-DD',
   horários 'HH:MM'. Erros: status != 2xx com corpo { "erro": "mensagem" }.

   INFRA
     GET   /saude                  → { ok, banco }
   DADOS FINANCEIROS
     GET   /categorias
     GET   /vendas/volume          ?de&ate&tipo(estoque|medida)&categoria
     GET   /vendas/mais-vendidos   ?de&ate&top&categoria
     GET   /financeiro/lucro       ?de&ate&tipo&categoria
     GET   /vendedores/desempenho  ?de&ate&equipe
   CONTROLE DE ESTOQUE
     GET   /estoque                ?busca&tipo&categoria&nivel(normal|baixo|critico)
     GET   /estoque/movimentacoes  ?limite
     POST  /estoque/movimentacoes  {produto_id, tipo, qtd, motivo}
           tipo: entrada | saida | ajuste | producao_inicio | producao_fim
   GESTÃO DE FUNCIONÁRIOS E VEÍCULOS
     GET   /funcionarios
     GET   /veiculos
     GET   /agendamentos           ?de&ate
     GET   /disponibilidade        ?tipo(visita|entrega)&data&inicio&fim
     POST  /agendamentos           {tipo, data, inicio, fim, cliente, endereco,
                                    funcionario_id, veiculo_id|null, obs}
     PATCH /agendamentos/:id       {status}
   ═══════════════════════════════════════════════════════════════════════════ */
import { API_BASE, MODO } from './config.js';

/** Estado da conexão, preenchido por conectar(). */
export const conexao = { usandoServidor: false, banco: null, erro: null };
let mock = null;

/** Decide entre servidor e mock (ver MODO em config.js). Chamar uma vez no início. */
export async function conectar() {
  if (MODO !== 'mock') {
    try {
      const r = await requisicao('GET', '/saude');
      Object.assign(conexao, { usandoServidor: true, banco: r.banco, erro: null });
      return conexao;
    } catch (e) {
      conexao.erro = e.message;
      if (MODO === 'servidor') throw new Error(`Servidor indisponível: ${e.message}`);
      console.warn('[api] servidor indisponível, usando dados simulados:', e.message);
    }
  }
  mock = (await import('./mock.js')).MOCK;   // só baixa o mock quando precisa
  conexao.usandoServidor = false;
  return conexao;
}

/** Faz a requisição HTTP real ao backend. */
async function requisicao(method, path, params = {}, body = null) {
  const url = new URL(API_BASE + path, location.href);
  Object.entries(params).forEach(([k, v]) => { if (v !== '' && v != null) url.searchParams.set(k, v); });
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Sem resposta do servidor. Ele está rodando?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.erro || `Erro ${res.status}`);
  return data;
}

function http(method, path, params = {}, body = null) {
  return conexao.usandoServidor
    ? requisicao(method, path, params, body)
    : mock.handle(method, path, params, body);
}

export const api = {
  categorias:        ()  => http('GET',   '/categorias'),
  volumeVendas:      q   => http('GET',   '/vendas/volume', q),
  maisVendidos:      q   => http('GET',   '/vendas/mais-vendidos', q),
  lucro:             q   => http('GET',   '/financeiro/lucro', q),
  vendedores:        q   => http('GET',   '/vendedores/desempenho', q),
  estoque:           q   => http('GET',   '/estoque', q),
  movimentacoes:     q   => http('GET',   '/estoque/movimentacoes', q),
  movimentar:        b   => http('POST',  '/estoque/movimentacoes', {}, b),
  funcionarios:      ()  => http('GET',   '/funcionarios'),
  veiculos:          ()  => http('GET',   '/veiculos'),
  agendamentos:      q   => http('GET',   '/agendamentos', q),
  disponibilidade:   q   => http('GET',   '/disponibilidade', q),
  agendar:           b   => http('POST',  '/agendamentos', {}, b),
  alterarAgendamento:(id, b) => http('PATCH', `/agendamentos/${id}`, {}, b),
};
