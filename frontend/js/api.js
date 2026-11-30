/* ═══════════════════════════════════════════════════════════════════════════
   CAMADA DE API — o ÚNICO lugar do frontend que sabe de onde vêm os dados.
   As telas chamam apenas as funções do objeto `api`.

   CONTRATO (implementado em backend/rotas/ e simulado em js/mock.js)
   Query string em GET, JSON no corpo em POST/PUT/PATCH. Datas 'AAAA-MM-DD',
   horários 'HH:MM'. Erros: status != 2xx com corpo { "erro": "mensagem" }.
   Toda rota exige login (cookie de sessão), exceto saude/login/logout/sessao;
   sem login a resposta é 401 e o frontend volta para a tela de login.

   INFRA E LOGIN
     GET   /saude                  → { ok, banco }
     POST  /login                  {login, senha} → { usuario }
     POST  /logout
     GET   /sessao                 → { usuario | null }
   CONTROLE FINANCEIRO
     GET   /categorias
     GET   /vendas/volume          ?de&ate&tipo(estoque|medida)&categoria
     GET   /vendas/mais-vendidos   ?de&ate&top&categoria      (itens com qtd_anterior)
     GET   /financeiro/lucro       ?de&ate&tipo&categoria
     GET   /vendedores/desempenho  ?de&ate&equipe             (vendedores com total_anterior)
     Quando de/ate cobrem um mês inteiro, a comparação ("anterior") é o mês anterior.
   CONTROLE DE ESTOQUE
     GET   /estoque                ?busca&tipo&categoria&nivel(normal|baixo|critico)
     GET   /estoque/movimentacoes  ?limite
     POST  /estoque/movimentacoes  {produto_id, tipo, qtd, motivo}
           tipo: entrada | saida | ajuste | producao_inicio | producao_fim
     GET   /fornecedores                                       → com contagem de produtos
     POST  /fornecedores           {nome, cnpj, telefone}
     PUT   /fornecedores/:id
     POST  /produtos               {nome, categoria, fornecedor_id, tipo, unidade, custo, preco,
                                    qtd, qtd_min, qtd_max}
     PUT   /produtos/:id           (mesmos campos, sem qtd — saldo só muda por movimentação)
   VENDAS E AGENDA
     GET   /vendas                 ?limite                    → vendas recentes com itens e visitas
     GET   /visitas/sem-venda      ?ate                       → visitas ainda não ligadas a uma venda
     POST  /vendas                 {data, vendedor_id, cliente (CPF; vazio = balcão),
                                    itens:[{produto_id, qtd, preco_unit}], visitas:[id]}
     GET   /agendamentos           ?de&ate
     GET   /disponibilidade        ?tipo(visita|entrega)&data&inicio&fim
     POST  /agendamentos           {tipo, data, inicio, fim, cliente (CPF), endereco,
                                    funcionario_id, veiculo_id|null, obs}
     PATCH /agendamentos/:id       {status}
   CADASTROS
     GET   /funcionarios
     POST  /funcionarios           {nome, cpf, cnh, salario, equipe(Vendedor|Costureiro|Instalador|Gestor),
                                    escala:[{dia 1-7, inicio, fim}], login, senha}
     PUT   /funcionarios/:id       (CPF não muda; salário/senha vazios mantêm os atuais;
                                    login vazio remove o acesso)
     GET   /veiculos
     POST  /veiculos               {status(Ativo|Inativo|Em manutenção), modelo, marca, placa,
                                    ano_fabricacao, capacidade_passageiros, data_ultima_revisao}
     PUT   /veiculos/:id           (placa não muda; só veículos Ativo entram na agenda)
     GET   /clientes               ?busca
     POST  /clientes               {nome, cpf, telefone, endereco}
     PUT   /clientes/:id           (CPF não muda)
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
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Sem resposta do servidor. Ele está rodando?');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') window.dispatchEvent(new CustomEvent('sessao-expirada'));
  if (!res.ok) throw new Error(data.erro || `Erro ${res.status}`);
  return data;
}

function http(method, path, params = {}, body = null) {
  return conexao.usandoServidor
    ? requisicao(method, path, params, body)
    : mock.handle(method, path, params, body);
}

export const api = {
  // login
  sessao:            ()  => http('GET',   '/sessao'),
  login:             b   => http('POST',  '/login', {}, b),
  logout:            ()  => http('POST',  '/logout'),
  // controle financeiro
  categorias:        ()  => http('GET',   '/categorias'),
  volumeVendas:      q   => http('GET',   '/vendas/volume', q),
  maisVendidos:      q   => http('GET',   '/vendas/mais-vendidos', q),
  lucro:             q   => http('GET',   '/financeiro/lucro', q),
  vendedores:        q   => http('GET',   '/vendedores/desempenho', q),
  // controle de estoque
  estoque:           q   => http('GET',   '/estoque', q),
  movimentacoes:     q   => http('GET',   '/estoque/movimentacoes', q),
  movimentar:        b   => http('POST',  '/estoque/movimentacoes', {}, b),
  fornecedores:      ()  => http('GET',   '/fornecedores'),
  criarFornecedor:   b   => http('POST',  '/fornecedores', {}, b),
  editarFornecedor:  (id, b) => http('PUT', `/fornecedores/${id}`, {}, b),
  criarProduto:      b   => http('POST',  '/produtos', {}, b),
  editarProduto:     (id, b) => http('PUT', `/produtos/${id}`, {}, b),
  // vendas e agenda
  vendas:            q   => http('GET',   '/vendas', q),
  visitasSemVenda:   q   => http('GET',   '/visitas/sem-venda', q),
  registrarVenda:    b   => http('POST',  '/vendas', {}, b),
  agendamentos:      q   => http('GET',   '/agendamentos', q),
  disponibilidade:   q   => http('GET',   '/disponibilidade', q),
  agendar:           b   => http('POST',  '/agendamentos', {}, b),
  precosVisita:      ()  => http('GET',   '/agendamentos/precos'),
  alterarAgendamento:(id, b) => http('PATCH', `/agendamentos/${id}`, {}, b),
  // cadastros
  funcionarios:      ()  => http('GET',   '/funcionarios'),
  criarFuncionario:  b   => http('POST',  '/funcionarios', {}, b),
  editarFuncionario: (id, b) => http('PUT', `/funcionarios/${id}`, {}, b),
  clientes:          q   => http('GET',   '/clientes', q),
  criarCliente:      b   => http('POST',  '/clientes', {}, b),
  editarCliente:     (id, b) => http('PUT', `/clientes/${id}`, {}, b),
  veiculos:          ()  => http('GET',   '/veiculos'),
  criarVeiculo:      b   => http('POST',  '/veiculos', {}, b),
  editarVeiculo:     (id, b) => http('PUT', `/veiculos/${id}`, {}, b),
};
