/* ═══════════════════════════════════════════════════════════════════════════
   MOCK — simula o backend em memória enquanto o servidor/banco não estão prontos.
   Cada coleção abaixo corresponde a uma tabela de database/schema.sql.
   Só é carregado (import dinâmico em api.js) quando o servidor não responde
   ou quando a página é aberta com ?modo=mock.
   ═══════════════════════════════════════════════════════════════════════════ */
import { HOJE, addDays, parseISO, periodoAnterior } from './utils.js';

const STATUS_VALIDOS = ['pendente', 'confirmado', 'concluido', 'cancelado'];
const EQUIPES = ['Venda', 'Costura', 'Instalação', 'Gestão'];
const PLACA = /^[A-Z]{3}-?\d[A-Z0-9]\d{2}$/;
const LOGIN = /^[a-z0-9._-]{3,40}$/;
const CHAVE_SESSAO = 'atelie-mock-usuario';

export const MOCK = (() => {
  // gerador pseudoaleatório com semente fixa → mesmos dados a cada recarga
  let seed = 20261118;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const pickW = (arr, key) => { let r = rnd() * arr.reduce((s, x) => s + x[key], 0); for (const x of arr) if ((r -= x[key]) < 0) return x; return arr[arr.length - 1]; };

  // ── tabelas ──
  const categorias = ['Móveis', 'Acabamentos', 'Iluminação', 'Decoração'];

  const fornecedores = [
    { id: 1, nome: 'Madeireira Alfa',    cnpj: '12.345.678/0001-95', telefone: '(11) 3456-7890', email: 'vendas@madeireiraalfa.com.br' },
    { id: 2, nome: 'Cerâmica Horizonte', cnpj: '23.456.781/0001-29', telefone: '(19) 3322-1100', email: 'comercial@ceramicahorizonte.com.br' },
    { id: 3, nome: 'LumiTech',           cnpj: '34.567.891/0001-84', telefone: '(11) 4002-8922', email: 'pedidos@lumitech.com.br' },
    { id: 4, nome: 'Casa & Arte',        cnpj: '45.678.912/0001-55', telefone: '(11) 2233-4455', email: 'contato@casaearte.com.br' },
    { id: 5, nome: 'Tecelagem Sul',      cnpj: '56.789.123/0001-08', telefone: '(47) 3333-2020', email: 'vendas@tecelagemsul.com.br' },
  ];

  // tipo: 'estoque' (pronta-entrega) | 'medida' (produzido sob encomenda)
  const P = (id, nome, categoria, tipo, unidade, fornecedor_id, custo, preco, qtd, qtd_min, qtd_max, em_producao, peso) =>
    ({ id, nome, categoria, tipo, unidade, fornecedor_id, custo, preco, qtd, qtd_min, qtd_max, em_producao, peso });
  const produtos = [
    P( 1, 'Sofá Retrátil 3 Lugares',       'Móveis',      'estoque', 'un.',   1, 360, 600,  42, 10,  50, 0, 9),
    P( 2, 'Estante Modular',               'Móveis',      'estoque', 'un.',   1, 240, 400,  18, 8,   30, 0, 5),
    P( 3, 'Cadeira Estofada',              'Móveis',      'estoque', 'un.',   1, 110, 190,  64, 24,  80, 0, 8),
    P( 4, 'Armário Planejado Quarto',      'Móveis',      'medida',  'peças', 1, 440, 800,   3, 0,   20, 12, 6),
    P( 5, 'Mesa de Jantar Madeira Maciça', 'Móveis',      'medida',  'peças', 1, 580, 900,   1, 0,   20, 18, 4),
    P( 6, 'Painel TV Suspenso',            'Móveis',      'medida',  'peças', 1, 300, 500,   2, 0,   20, 8, 5),
    P( 7, 'Revestimento Cerâmico 60x60',   'Acabamentos', 'estoque', 'cx.',   2,  98, 120, 240, 60, 300, 0, 10),
    P( 8, 'Porcelanato Polido 90x90',      'Acabamentos', 'estoque', 'cx.',   2, 140, 180,  45, 50, 200, 0, 7),
    P( 9, 'Piso Vinílico Click',           'Acabamentos', 'estoque', 'cx.',   2, 122, 150, 130, 40, 180, 0, 6),
    P(10, 'Tinta Acrílica Premium 18L',    'Acabamentos', 'estoque', 'lata',  2,  95, 120,  22, 15,  60, 0, 4),
    P(11, 'Bancada de Granito',            'Acabamentos', 'medida',  'peças', 2, 520, 780,   0, 0,   15, 5, 3),
    P(12, 'Luminária Pendente Industrial', 'Iluminação',  'estoque', 'un.',   3, 130, 200,   8, 15,  30, 0, 9),
    P(13, 'Fita LED 5m RGB',               'Iluminação',  'estoque', 'un.',   3,  62, 100,  87, 30, 120, 0, 7),
    P(14, 'Spot Embutir LED 7W',           'Iluminação',  'estoque', 'un.',   3,  35,  60, 150, 50, 200, 0, 7),
    P(15, 'Arandela Parede Externa',       'Iluminação',  'estoque', 'un.',   3,  80, 120,  12, 10,  40, 0, 4),
    P(16, 'Vaso Decorativo Cerâmica',      'Decoração',   'estoque', 'un.',   4,  26,  50,   3, 20,  50, 0, 10),
    P(17, 'Quadro Abstrato 80x60',         'Decoração',   'estoque', 'un.',   4,  90, 150,  25, 10,  40, 0, 5),
    P(18, 'Tapete Sala 2x3m',              'Decoração',   'estoque', 'un.',   5, 120, 200,  14, 6,   25, 0, 4),
    P(19, 'Espelho Redondo 70cm',          'Decoração',   'estoque', 'un.',   4, 110, 200,   9, 8,   20, 0, 4),
    P(20, 'Cortina Sob Medida',            'Decoração',   'medida',  'peças', 5,  70, 130,   4, 0,   25, 6, 5),
  ];

  // funcoes: quais tipos de agendamento o funcionário pode atender
  // login/senha: acesso ao sistema (no mock a senha fica em texto; o backend guarda só o hash)
  const funcionarios = [
    { id: 1, nome: 'Carlos Almeida', cargo: 'Vendedor',   equipe: 'Venda',     vendedor: true,  funcoes: ['visita'], login: 'carlos', senha: 'carlos123' },
    { id: 2, nome: 'Marina Ramos',   cargo: 'Vendedora',  equipe: 'Venda',     vendedor: true,  funcoes: ['visita'] },
    { id: 3, nome: 'João Ferreira',  cargo: 'Vendedor',   equipe: 'Venda',     vendedor: true,  funcoes: ['visita'] },
    { id: 4, nome: 'Patrícia Silva', cargo: 'Vendedora',  equipe: 'Venda',     vendedor: true,  funcoes: [] },
    { id: 5, nome: 'Lucas Martins',  cargo: 'Vendedor',   equipe: 'Venda',     vendedor: true,  funcoes: ['visita'] },
    { id: 6, nome: 'Ana Oliveira',   cargo: 'Vendedora',  equipe: 'Venda',     vendedor: true,  funcoes: ['visita'] },
    { id: 7, nome: 'Rafael Costa',   cargo: 'Motorista',  equipe: 'Instalação', vendedor: false, funcoes: ['entrega'] },
    { id: 8, nome: 'Beatriz Nunes',  cargo: 'Montadora',  equipe: 'Instalação', vendedor: false, funcoes: ['entrega', 'visita'] },
    { id: 9, nome: 'Diego Souza',    cargo: 'Motorista',  equipe: 'Instalação', vendedor: false, funcoes: ['entrega'] },
    { id: 10, nome: 'Helena Castro', cargo: 'Gerente',    equipe: 'Gestão', vendedor: false, funcoes: [], login: 'admin', senha: 'admin123' },
    { id: 11, nome: 'Sônia Pereira', cargo: 'Costureira', equipe: 'Costura', vendedor: false, funcoes: ['visita'] },
  ];

  const veiculos = [
    { id: 1, modelo: 'Fiorino',  placa: 'ABC-1D23', capacidade_kg: 650,  status: 'ativo' },
    { id: 2, modelo: 'Sprinter', placa: 'DEF-4G56', capacidade_kg: 1500, status: 'ativo' },
    { id: 3, modelo: 'Fiorino',  placa: 'GHI-7J89', capacidade_kg: 650,  status: 'manutencao' },
    { id: 4, modelo: 'HR',       placa: 'KLM-0N12', capacidade_kg: 1800, status: 'ativo' },
  ];

  // vendas (cabeçalho) + itens — custo/preço gravados no momento da venda
  const vendas = [];
  const vendedores = funcionarios.filter(f => f.vendedor);
  const pesoVend = { 1: 10, 2: 9, 3: 8, 4: 7, 5: 6, 6: 5 };
  vendedores.forEach(v => v.peso = pesoVend[v.id]);
  let vendaId = 1;
  for (let i = 400; i >= 0; i--) {
    const data = addDays(HOJE, -i);
    const n = parseISO(data).getDay() === 0 ? int(0, 2) : int(3, 8);
    for (let k = 0; k < n; k++) {
      const itens = [];
      const usados = new Set();
      for (let j = int(1, 3); j > 0; j--) {
        const p = pickW(produtos, 'peso');
        if (usados.has(p.id)) continue;
        usados.add(p.id);
        const qtd = p.unidade === 'cx.' ? int(4, 30) : p.tipo === 'medida' ? 1 : int(1, 4);
        const desconto = rnd() < 0.2 ? 0.95 : 1;
        itens.push({ produto_id: p.id, qtd, preco_unit: Math.round(p.preco * desconto), custo_unit: p.custo });
      }
      vendas.push({ id: vendaId++, data, vendedor_id: pickW(vendedores, 'peso').id, cliente: null, itens });
    }
  }

  const movimentacoes = [];
  let movId = 1;
  [[16, 'saida', 12, 'Vendas balcão'], [12, 'saida', 7, 'Pedido 8812'], [7, 'entrada', 80, 'NF 45120'],
   [4, 'producao_inicio', 3, 'Pedidos 8790–8792'], [13, 'entrada', 40, 'NF 3318'], [8, 'saida', 25, 'Obra Residencial Ipê']]
    .forEach(([pid, tipo, qtd, motivo], i) => {
      const p = produtos.find(x => x.id === pid);
      movimentacoes.push({ id: movId++, data: addDays(HOJE, -(6 - i)), produto_id: pid, tipo, qtd, motivo,
                           saldo: tipo === 'producao_inicio' ? p.em_producao : p.qtd });
    });

  const agendamentos = [];
  const clientes = [
    ['Residencial Ipê', 'Rua das Flores, 142 — São Paulo'], ['Clínica Bem Viver', 'Av. Paulista, 900 — São Paulo'],
    ['Fernanda Lima', 'Rua XV de Novembro, 55 — Campinas'], ['Escritório Nogueira', 'Rua da Consolação, 300 — São Paulo'],
    ['Roberto Dias', 'Av. Brasil, 1200 — Santo André'], ['Café Aroma', 'Rua Augusta, 1500 — São Paulo'],
    ['Juliana Prado', 'Rua Harmonia, 88 — São Paulo'], ['Hotel Vista Verde', 'Av. Kennedy, 410 — São Bernardo'],
    ['Marcos Teixeira', 'Rua Tuiuti, 21 — São Paulo'], ['Studio Linha', 'Al. Santos, 77 — São Paulo'],
  ];
  const slots = [['08:00', '10:00'], ['10:00', '12:00'], ['13:00', '15:00'], ['15:00', '17:00']];
  const sobrepoe = (a, data, inicio, fim, ignorarId) =>
    a.id !== ignorarId && a.data === data && a.status !== 'cancelado' && a.inicio < fim && inicio < a.fim;
  let agId = 1;
  for (let i = -20; i <= 30; i++) {
    const data = addDays(HOJE, i);
    if (parseISO(data).getDay() === 0) continue;
    for (let k = int(0, 3); k > 0; k--) {
      const tipo = rnd() < 0.55 ? 'entrega' : 'visita';
      const [inicio, fim] = pick(slots);
      const f = funcionarios.filter(x => x.funcoes.includes(tipo) && !agendamentos.some(a => a.funcionario_id === x.id && sobrepoe(a, data, inicio, fim)));
      const v = veiculos.filter(x => x.status === 'ativo' && !agendamentos.some(a => a.veiculo_id === x.id && sobrepoe(a, data, inicio, fim)));
      if (!f.length || (tipo === 'entrega' && !v.length)) continue;
      const [cliente, endereco] = pick(clientes);
      const status = i < 0 ? (rnd() < 0.9 ? 'concluido' : 'cancelado') : i <= 2 ? 'confirmado' : rnd() < 0.5 ? 'confirmado' : 'pendente';
      agendamentos.push({ id: agId++, tipo, data, inicio, fim, cliente, endereco, obs: '', status,
        funcionario_id: pick(f).id, veiculo_id: tipo === 'entrega' ? pick(v).id : null, venda_id: null });
    }
  }
  // visitas concluídas que viraram venda (liga a uma venda do mesmo dia)
  const usadas = new Set();
  for (const a of agendamentos) {
    if (a.tipo !== 'visita' || a.status !== 'concluido' || rnd() >= 0.7) continue;
    const v = vendas.find(x => x.data === a.data && !usadas.has(x.id));
    if (!v) continue;
    usadas.add(v.id);
    a.venda_id = v.id;
    v.cliente = a.cliente;
  }

  // ── auxiliares de consulta ──
  const prodById = Object.fromEntries(produtos.map(p => [p.id, p]));
  const fornById = Object.fromEntries(fornecedores.map(f => [f.id, f]));
  const funcById = Object.fromEntries(funcionarios.map(f => [f.id, f]));
  const veicById = Object.fromEntries(veiculos.map(v => [v.id, v]));
  const veicNome = v => `${v.modelo} · ${v.placa}`;
  const fmtKg = kg => kg.toLocaleString('pt-BR') + ' kg';
  const veiculoView = v => ({ ...v, capacidade: fmtKg(v.capacidade_kg) });
  // nunca devolve a senha para a tela
  const funcionarioView = f => ({ id: f.id, nome: f.nome, cargo: f.cargo, equipe: f.equipe, vendedor: f.vendedor,
    login: f.login || null, tem_acesso: !!f.login, funcoes: [...f.funcoes].sort() });
  const usuarioView = f => ({ id: f.id, nome: f.nome, cargo: f.cargo, login: f.login, vendedor: f.vendedor });
  const vendaView = v => ({
    id: v.id, data: v.data, cliente: v.cliente, vendedor_id: v.vendedor_id, vendedor: funcById[v.vendedor_id].nome,
    total: v.itens.reduce((s, i) => s + i.qtd * i.preco_unit, 0),
    itens: v.itens.map(i => ({ produto: prodById[i.produto_id].nome, qtd: i.qtd, unidade: prodById[i.produto_id].unidade, preco_unit: i.preco_unit }))
                  .sort((a, b) => a.produto.localeCompare(b.produto)),
    visitas: agendamentos.filter(a => a.venda_id === v.id).sort((a, b) => a.data.localeCompare(b.data))
                  .map(a => ({ id: a.id, data: a.data, funcionario: funcById[a.funcionario_id].nome })),
  });
  const lerSessao = () => { try { return JSON.parse(sessionStorage.getItem(CHAVE_SESSAO)); } catch { return null; } };
  const gravarSessao = u => { try { u ? sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(u)) : sessionStorage.removeItem(CHAVE_SESSAO); } catch { /* sem storage */ } };
  let usuarioLogado = lerSessao();
  const texto = (b, campo, rotulo, max, obrigatorio = true) => {
    const v = typeof b[campo] === 'string' ? b[campo].trim() : '';
    if (!v && obrigatorio) throw erro(400, `Preencha o campo ${rotulo}.`);
    if (v.length > max) throw erro(400, `O campo ${rotulo} aceita no máximo ${max} caracteres.`);
    return v || null;
  };
  const inteiro = (b, campo, rotulo, min = 0) => {
    const v = b[campo];
    if (!Number.isInteger(v)) throw erro(400, `${rotulo}: informe um número inteiro.`);
    if (v < min) throw erro(400, `${rotulo}: o valor mínimo é ${min}.`);
    return v;
  };
  const numero = (b, campo, rotulo) => {
    const v = b[campo];
    if (typeof v !== 'number' || !isFinite(v) || v < 0) throw erro(400, `${rotulo}: informe um número válido.`);
    return Math.round(v * 100) / 100;
  };

  // equivalente a: SELECT ... FROM venda JOIN item_venda JOIN produto WHERE data BETWEEN ...
  function linhas(q) {
    const out = [];
    for (const v of vendas) {
      if (v.data < q.de || v.data > q.ate) continue;
      for (const it of v.itens) {
        const p = prodById[it.produto_id];
        if (q.tipo && p.tipo !== q.tipo) continue;
        if (q.categoria && p.categoria !== q.categoria) continue;
        out.push({ ...it, venda_id: v.id, vendedor_id: v.vendedor_id, p });
      }
    }
    return out;
  }
  function agruparPorProduto(ls) {
    const m = new Map();
    for (const l of ls) {
      const a = m.get(l.p.id) || { produto_id: l.p.id, nome: l.p.nome, tipo: l.p.tipo, categoria: l.p.categoria, unidade: l.p.unidade,
        fornecedor: fornById[l.p.fornecedor_id].nome, qtd: 0, valor: 0, custo: 0 };
      a.qtd += l.qtd; a.valor += l.qtd * l.preco_unit; a.custo += l.qtd * l.custo_unit;
      m.set(l.p.id, a);
    }
    return [...m.values()];
  }
  function resumoVendas(ls) {
    const r = { pedidos: new Set(ls.map(l => l.venda_id)).size, itens: 0, itens_estoque: 0, itens_medida: 0, valor: 0 };
    for (const l of ls) { r.itens += l.qtd; r[l.p.tipo === 'medida' ? 'itens_medida' : 'itens_estoque'] += l.qtd; r.valor += l.qtd * l.preco_unit; }
    return r;
  }
  const nivel = p => p.tipo === 'medida' ? 'normal' : p.qtd <= p.qtd_min * 0.5 ? 'critico' : p.qtd < p.qtd_min ? 'baixo' : 'normal';
  const exigePeriodo = q => { if (!q.de || !q.ate) throw erro(400, 'Informe o período (de / até).'); if (q.de > q.ate) throw erro(400, 'A data inicial é posterior à final.'); };
  const erro = (status, msg) => Object.assign(new Error(msg), { status });

  function disponibilidade(q, ignorarId) {
    const ocupado = (campo, id) => agendamentos.find(a => a[campo] === id && sobrepoe(a, q.data, q.inicio, q.fim, ignorarId));
    return {
      funcionarios: funcionarios.map(f => {
        const apto = f.funcoes.includes(q.tipo);
        const c = apto && ocupado('funcionario_id', f.id);
        return { id: f.id, nome: f.nome, cargo: f.cargo, detalhe: `${f.cargo} · ${f.equipe}`, apto, disponivel: apto && !c,
                 motivo: !apto ? `não realiza ${q.tipo}s` : c ? `${c.tipo} ${c.inicio}–${c.fim}` : '' };
      }),
      veiculos: veiculos.map(v => {
        const c = v.status === 'ativo' && ocupado('veiculo_id', v.id);
        return { id: v.id, nome: veicNome(v), detalhe: `Capacidade ${fmtKg(v.capacidade_kg)}`, status: v.status,
                 disponivel: v.status === 'ativo' && !c,
                 motivo: v.status !== 'ativo' ? 'em manutenção' : c ? `${c.tipo} ${c.inicio}–${c.fim}` : '' };
      }),
    };
  }
  function lerFuncionario(b, atual = null) {
    const d = { nome: texto(b, 'nome', 'Nome', 120), cargo: texto(b, 'cargo', 'Cargo', 60), equipe: b.equipe, vendedor: !!b.vendedor };
    if (!EQUIPES.includes(d.equipe)) throw erro(400, 'Equipe inválida.');
    const funcoes = Array.isArray(b.funcoes) ? b.funcoes : [];
    if (funcoes.some(f => !['visita', 'entrega'].includes(f))) throw erro(400, 'Funções inválidas.');
    d.funcoes = [...new Set(funcoes)].sort();
    const login = (texto(b, 'login', 'Login', 40, false) || '').toLowerCase() || null;
    const senha = b.senha || '';
    if (login && !LOGIN.test(login)) throw erro(400, 'Login: use de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.');
    if (senha && senha.length < 6) throw erro(400, 'A senha precisa ter pelo menos 6 caracteres.');
    if (login && !senha && !atual?.senha) throw erro(400, 'Defina uma senha para o novo acesso.');
    if (login && funcionarios.some(f => f.login === login && f.id !== atual?.id)) throw erro(409, 'Este login já está em uso por outro funcionário.');
    d.login = login;
    d.senha = !login ? null : senha || atual.senha;
    return d;
  }

  function lerVeiculo(b, id = null) {
    let placa = (texto(b, 'placa', 'Placa', 10) || '').toUpperCase().replace(/\s/g, '');
    if (!PLACA.test(placa)) throw erro(400, 'Placa inválida. Use o formato ABC-1234 ou ABC1D23.');
    if (!placa.includes('-')) placa = placa.slice(0, 3) + '-' + placa.slice(3);
    if (veiculos.some(v => v.placa === placa && v.id !== id)) throw erro(409, 'Já existe um veículo com esta placa.');
    const status = b.status;
    if (!['ativo', 'manutencao'].includes(status)) throw erro(400, 'Status inválido.');
    return { modelo: texto(b, 'modelo', 'Modelo', 60), placa, capacidade_kg: inteiro(b, 'capacidade_kg', 'Capacidade (kg)', 1), status };
  }

  const fornecedorView = f => ({ ...f, produtos: produtos.filter(p => p.fornecedor_id === f.id).length });
  function cnpjValido(d) {
    if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    const n = [...d].map(Number);
    const dv = tam => {
      const pesos = tam === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      const r = pesos.reduce((s, p, i) => s + p * n[i], 0) % 11;
      return r < 2 ? 0 : 11 - r;
    };
    return dv(12) === n[12] && dv(13) === n[13];
  }
  function lerFornecedor(b, id = null) {
    const d = { nome: texto(b, 'nome', 'Nome', 120), telefone: texto(b, 'telefone', 'Telefone', 20, false),
                email: (texto(b, 'email', 'E-mail', 120, false) || '').toLowerCase() || null };
    const c = String(b.cnpj || '').replace(/\D/g, '');
    if (c && !cnpjValido(c)) throw erro(400, 'CNPJ inválido. Confira os 14 dígitos.');
    d.cnpj = c ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : null;
    if (d.cnpj && fornecedores.some(f => f.cnpj === d.cnpj && f.id !== id)) throw erro(409, 'Já existe um fornecedor com este CNPJ.');
    if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) throw erro(400, 'E-mail inválido.');
    return d;
  }

  function lerProduto(b) {
    const d = {
      nome: texto(b, 'nome', 'Nome', 120), unidade: texto(b, 'unidade', 'Unidade', 10),
      custo: numero(b, 'custo', 'Custo'), preco: numero(b, 'preco', 'Preço de venda'),
      qtd_min: inteiro(b, 'qtd_min', 'Estoque mínimo'), qtd_max: inteiro(b, 'qtd_max', 'Estoque máximo'),
      tipo: b.tipo, categoria: b.categoria, fornecedor_id: b.fornecedor_id,
    };
    if (!['estoque', 'medida'].includes(d.tipo)) throw erro(400, 'Tipo inválido.');
    if (d.qtd_max < d.qtd_min) throw erro(400, 'O estoque máximo não pode ser menor que o mínimo.');
    if (!categorias.includes(d.categoria)) throw erro(400, 'Categoria inválida.');
    if (!fornById[d.fornecedor_id]) throw erro(400, 'Fornecedor inválido.');
    return d;
  }

  const agendamentoView = a => ({ ...a, funcionario: funcById[a.funcionario_id].nome, veiculo: a.veiculo_id ? veicNome(veicById[a.veiculo_id]) : null });

  // ── rotas (espelham o contrato descrito no topo do arquivo) ──
  const routes = {
    'GET /categorias': () => ({ categorias }),

    'GET /vendas/volume': q => {
      exigePeriodo(q);
      const ant = periodoAnterior(q.de, q.ate);
      const cur = linhas(q);
      return {
        resumo: resumoVendas(cur),
        anterior: resumoVendas(linhas({ ...q, ...ant })),
        produtos: agruparPorProduto(cur).sort((a, b) => b.valor - a.valor),
      };
    },

    'GET /vendas/mais-vendidos': q => {
      exigePeriodo(q);
      const top = Math.max(1, Number(q.top) || 5);
      const grupos = agruparPorProduto(linhas(q));
      const ant = Object.fromEntries(agruparPorProduto(linhas({ ...q, ...periodoAnterior(q.de, q.ate) })).map(g => [g.produto_id, g.qtd]));
      grupos.forEach(g => g.qtd_anterior = ant[g.produto_id] || 0);
      return {
        categorias: categorias.filter(c => !q.categoria || c === q.categoria).map(c => ({
          categoria: c,
          itens: grupos.filter(g => g.categoria === c).sort((a, b) => b.qtd - a.qtd || b.valor - a.valor).slice(0, top),
        })),
      };
    },

    'GET /financeiro/lucro': q => {
      exigePeriodo(q);
      const tot = ls => { const r = { receita: 0, custo: 0 }; ls.forEach(l => { r.receita += l.qtd * l.preco_unit; r.custo += l.qtd * l.custo_unit; }); return r; };
      const cur = linhas(q), t = tot(cur), tp = tot(linhas({ ...q, ...periodoAnterior(q.de, q.ate) }));
      const lucro = t.receita - t.custo;
      const prods = agruparPorProduto(cur).map(g => ({
        nome: g.nome, tipo: g.tipo, categoria: g.categoria, fornecedor: g.fornecedor, qtd: g.qtd,
        receita: g.valor, custo: g.custo, preco_unit: g.valor / g.qtd, custo_unit: g.custo / g.qtd,
        margem: (g.valor - g.custo) / g.valor, markup: (g.valor - g.custo) / g.custo,
      })).sort((a, b) => b.margem - a.margem);
      const porCat = categorias.map(c => {
        const x = tot(cur.filter(l => l.p.categoria === c));
        return { categoria: c, receita: x.receita, custo: x.custo, lucro: x.receita - x.custo, margem: x.receita ? (x.receita - x.custo) / x.receita : 0 };
      }).sort((a, b) => b.margem - a.margem);
      return {
        resumo: { receita: t.receita, custo: t.custo, lucro, margem: t.receita ? lucro / t.receita : 0, markup: t.custo ? lucro / t.custo : 0,
                  margem_anterior: tp.receita ? (tp.receita - tp.custo) / tp.receita : null },
        por_categoria: porCat,
        produtos: prods,
      };
    },

    'GET /vendedores/desempenho': q => {
      exigePeriodo(q);
      const r = funcionarios.filter(v => v.vendedor && (!q.equipe || v.equipe === q.equipe))
        .map(v => ({ id: v.id, nome: v.nome, equipe: v.equipe, num_vendas: 0, total: 0, total_anterior: 0 }));
      const byId = Object.fromEntries(r.map(x => [x.id, x]));
      const ant = periodoAnterior(q.de, q.ate);
      for (const v of vendas) {
        if (v.data >= ant.de && v.data <= ant.ate && byId[v.vendedor_id])
          byId[v.vendedor_id].total_anterior += v.itens.reduce((s, i) => s + i.qtd * i.preco_unit, 0);
        if (v.data < q.de || v.data > q.ate || !byId[v.vendedor_id]) continue;
        byId[v.vendedor_id].num_vendas++;
        byId[v.vendedor_id].total += v.itens.reduce((s, i) => s + i.qtd * i.preco_unit, 0);
      }
      return { vendedores: r.sort((a, b) => b.total - a.total) };
    },

    'GET /estoque': q => {
      const busca = (q.busca || '').trim().toLowerCase();
      const lista = produtos.map(p => ({ ...p, fornecedor: fornById[p.fornecedor_id].nome, nivel: nivel(p) }))
        .filter(p => (!busca || p.nome.toLowerCase().includes(busca)) && (!q.tipo || p.tipo === q.tipo)
                  && (!q.categoria || p.categoria === q.categoria) && (!q.nivel || p.nivel === q.nivel));
      const ordemNivel = { critico: 0, baixo: 1, normal: 2 };
      lista.sort((a, b) => ordemNivel[a.nivel] - ordemNivel[b.nivel] || a.nome.localeCompare(b.nome));
      return {
        resumo: {
          produtos: lista.length,
          unidades: lista.reduce((s, p) => s + p.qtd, 0),
          em_producao: lista.reduce((s, p) => s + p.em_producao, 0),
          baixo: lista.filter(p => p.nivel === 'baixo').length,
          critico: lista.filter(p => p.nivel === 'critico').length,
        },
        produtos: lista,
      };
    },

    'GET /estoque/movimentacoes': q => ({
      movimentacoes: movimentacoes.slice().reverse().slice(0, Number(q.limite) || 20)
        .map(m => ({ ...m, produto: prodById[m.produto_id].nome })),
    }),

    'POST /estoque/movimentacoes': (q, b) => {
      const p = prodById[b.produto_id];
      if (!p) throw erro(404, 'Produto não encontrado.');
      const qtd = Number(b.qtd);
      if (!Number.isInteger(qtd) || qtd < 0 || (qtd === 0 && b.tipo !== 'ajuste')) throw erro(400, 'Quantidade inválida.');
      switch (b.tipo) {
        case 'entrada': p.qtd += qtd; break;
        case 'saida':
          if (qtd > p.qtd) throw erro(409, `Saldo insuficiente (disponível: ${p.qtd} ${p.unidade})`);
          p.qtd -= qtd; break;
        case 'ajuste': p.qtd = qtd; break;
        case 'producao_inicio':
          if (p.tipo !== 'medida') throw erro(400, 'Somente produtos sob medida têm produção.');
          p.em_producao += qtd; break;
        case 'producao_fim':
          if (p.tipo !== 'medida') throw erro(400, 'Somente produtos sob medida têm produção.');
          if (qtd > p.em_producao) throw erro(409, `Há apenas ${p.em_producao} peça(s) em produção.`);
          p.em_producao -= qtd; p.qtd += qtd; break;
        default: throw erro(400, 'Tipo de movimentação inválido.');
      }
      const m = { id: movId++, data: HOJE, produto_id: p.id, tipo: b.tipo, qtd, motivo: b.motivo || '',
                  saldo: b.tipo === 'producao_inicio' ? p.em_producao : p.qtd };
      movimentacoes.push(m);
      return { movimentacao: m, produto: { ...p, nivel: nivel(p) } };
    },


    'GET /agendamentos': q => ({
      agendamentos: agendamentos.filter(a => (!q.de || a.data >= q.de) && (!q.ate || a.data <= q.ate))
        .sort((a, b) => (a.data + a.inicio).localeCompare(b.data + b.inicio)).map(agendamentoView),
    }),

    'GET /disponibilidade': q => {
      if (!q.data || !q.inicio || !q.fim) throw erro(400, 'Informe data, início e fim.');
      return disponibilidade(q);
    },

    'POST /agendamentos': (q, b) => {
      for (const k of ['tipo', 'data', 'inicio', 'fim', 'cliente', 'endereco', 'funcionario_id'])
        if (!b[k]) throw erro(400, `Campo obrigatório: ${k}.`);
      if (b.fim <= b.inicio) throw erro(400, 'O horário final deve ser depois do inicial.');
      if (b.tipo === 'entrega' && !b.veiculo_id) throw erro(400, 'Entregas exigem um veículo.');
      const d = disponibilidade(b);
      const f = d.funcionarios.find(x => x.id === b.funcionario_id);
      if (!f) throw erro(404, 'Funcionário não encontrado.');
      if (!f.disponivel) throw erro(409, `${f.nome} indisponível: ${f.motivo}.`);
      if (b.veiculo_id) {
        const v = d.veiculos.find(x => x.id === b.veiculo_id);
        if (!v) throw erro(404, 'Veículo não encontrado.');
        if (!v.disponivel) throw erro(409, `${v.nome} indisponível: ${v.motivo}.`);
      }
      const a = { id: agId++, tipo: b.tipo, data: b.data, inicio: b.inicio, fim: b.fim, cliente: b.cliente, endereco: b.endereco,
                  obs: b.obs || '', status: 'pendente', funcionario_id: b.funcionario_id, veiculo_id: b.veiculo_id || null };
      agendamentos.push(a);
      return { agendamento: agendamentoView(a) };
    },

    'PATCH /agendamentos/:id': (q, b, params) => {
      const a = agendamentos.find(x => x.id === Number(params.id));
      if (!a) throw erro(404, 'Agendamento não encontrado.');
      if (!STATUS_VALIDOS.includes(b.status)) throw erro(400, 'Status inválido.');
      a.status = b.status;
      return { agendamento: agendamentoView(a) };
    },

    // ── login ──
    'GET /sessao': () => ({ usuario: usuarioLogado }),
    'POST /login': (q, b) => {
      const login = String(b.login || '').trim().toLowerCase();
      if (!login || !b.senha) throw erro(400, 'Informe usuário e senha.');
      const f = funcionarios.find(x => x.login === login);
      if (!f || f.senha !== b.senha) throw erro(401, 'Usuário ou senha incorretos.');
      usuarioLogado = usuarioView(f);
      gravarSessao(usuarioLogado);
      return { usuario: usuarioLogado };
    },
    'POST /logout': () => { usuarioLogado = null; gravarSessao(null); return { ok: true }; },

    // ── cadastros: funcionários ──
    'GET /funcionarios': () => ({ funcionarios: funcionarios.map(funcionarioView).sort((a, b) => a.nome.localeCompare(b.nome)) }),
    'POST /funcionarios': (q, b) => {
      const d = lerFuncionario(b);
      const f = { id: Math.max(...funcionarios.map(x => x.id)) + 1, ...d };
      funcionarios.push(f);
      funcById[f.id] = f;
      return { funcionario: funcionarioView(f) };
    },
    'PUT /funcionarios/:id': (q, b, params) => {
      const f = funcById[Number(params.id)];
      if (!f) throw erro(404, 'Funcionário não encontrado.');
      const d = lerFuncionario(b, f);
      if (f.id === usuarioLogado?.id && !d.login) throw erro(400, 'Você não pode remover o seu próprio acesso ao sistema.');
      Object.assign(f, d);
      if (f.id === usuarioLogado?.id) { usuarioLogado = usuarioView(f); gravarSessao(usuarioLogado); }
      return { funcionario: funcionarioView(f) };
    },

    // ── cadastros: veículos ──
    'GET /veiculos': () => ({ veiculos: veiculos.map(veiculoView).sort((a, b) => a.modelo.localeCompare(b.modelo) || a.placa.localeCompare(b.placa)) }),
    'POST /veiculos': (q, b) => {
      const d = lerVeiculo(b);
      const v = { id: Math.max(...veiculos.map(x => x.id)) + 1, ...d };
      veiculos.push(v);
      veicById[v.id] = v;
      return { veiculo: veiculoView(v) };
    },
    'PUT /veiculos/:id': (q, b, params) => {
      const v = veicById[Number(params.id)];
      if (!v) throw erro(404, 'Veículo não encontrado.');
      Object.assign(v, lerVeiculo(b, v.id));
      return { veiculo: veiculoView(v) };
    },

    // ── cadastros: produtos ──
    'GET /fornecedores': () => ({
      fornecedores: fornecedores.map(fornecedorView).sort((a, b) => a.nome.localeCompare(b.nome)),
    }),
    'POST /fornecedores': (q, b) => {
      const f = { id: Math.max(...fornecedores.map(x => x.id)) + 1, ...lerFornecedor(b) };
      fornecedores.push(f);
      fornById[f.id] = f;
      return { fornecedor: fornecedorView(f) };
    },
    'PUT /fornecedores/:id': (q, b, params) => {
      const f = fornById[Number(params.id)];
      if (!f) throw erro(404, 'Fornecedor não encontrado.');
      Object.assign(f, lerFornecedor(b, f.id));
      return { fornecedor: fornecedorView(f) };
    },
    'POST /produtos': (q, b) => {
      const qtd = inteiro(b, 'qtd', 'Quantidade inicial');
      const p = { id: Math.max(...produtos.map(x => x.id)) + 1, ...lerProduto(b), qtd, em_producao: 0, peso: 0 };
      produtos.push(p);
      prodById[p.id] = p;
      if (qtd > 0) movimentacoes.push({ id: movId++, data: HOJE, produto_id: p.id, tipo: 'entrada', qtd, motivo: 'Estoque inicial (cadastro)', saldo: qtd });
      return { produto: { ...p, fornecedor: fornById[p.fornecedor_id].nome, nivel: nivel(p) } };
    },
    'PUT /produtos/:id': (q, b, params) => {
      const p = prodById[Number(params.id)];
      if (!p) throw erro(404, 'Produto não encontrado.');
      const d = lerProduto(b);
      if (d.tipo !== p.tipo && p.em_producao > 0) throw erro(409, 'Há peças em produção: conclua a produção antes de mudar o tipo.');
      Object.assign(p, d);
      return { produto: { ...p, fornecedor: fornById[p.fornecedor_id].nome, nivel: nivel(p) } };
    },

    // ── registrar venda ──
    'GET /vendas': q => ({
      vendas: vendas.slice().sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id)
        .slice(0, Math.min(100, Number(q.limite) || 15)).map(vendaView),
    }),
    'GET /visitas/sem-venda': q => {
      const ate = q.ate || HOJE, de = addDays(ate, -90);
      return {
        visitas: agendamentos
          .filter(a => a.tipo === 'visita' && a.venda_id == null && a.status !== 'cancelado' && a.data >= de && a.data <= ate)
          .sort((a, b) => (b.data + b.inicio).localeCompare(a.data + a.inicio))
          .map(a => ({ id: a.id, data: a.data, inicio: a.inicio, fim: a.fim, cliente: a.cliente, endereco: a.endereco,
                       status: a.status, funcionario: funcById[a.funcionario_id].nome })),
      };
    },
    'POST /vendas': (q, b) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.data || '')) throw erro(400, 'Data da venda: use o formato AAAA-MM-DD.');
      if (b.data > HOJE) throw erro(400, 'A data da venda não pode estar no futuro.');
      const vend = funcById[b.vendedor_id];
      if (!vend || !vend.vendedor) throw erro(400, 'Selecione um vendedor válido.');
      const itens = Array.isArray(b.itens) ? b.itens : [];
      if (!itens.length) throw erro(400, 'Adicione pelo menos um produto à venda.');
      const vistos = new Set();
      for (const it of itens) {
        const p = prodById[it.produto_id];
        if (!p || vistos.has(it.produto_id)) throw erro(400, 'Lista de produtos inválida (produto repetido ou sem código).');
        vistos.add(it.produto_id);
        if (!Number.isInteger(it.qtd) || it.qtd <= 0) throw erro(400, 'Cada produto precisa de uma quantidade inteira maior que zero.');
        if (typeof it.preco_unit !== 'number' || !(it.preco_unit >= 0)) throw erro(400, 'Preço unitário inválido.');
        if (p.tipo === 'estoque' && it.qtd > p.qtd) throw erro(409, `Saldo insuficiente de ${p.nome} (disponível: ${p.qtd} ${p.unidade})`);
      }
      const ids = [...new Set(b.visitas || [])];
      const visitas = ids.map(id => agendamentos.find(a => a.id === id));
      for (const a of visitas) {
        if (!a) throw erro(404, 'Alguma das visitas selecionadas não existe mais.');
        if (a.tipo !== 'visita' || a.status === 'cancelado') throw erro(400, `O agendamento #${a.id} não é uma visita válida.`);
        if (a.venda_id != null) throw erro(409, `A visita de ${a.cliente} já está ligada à venda #${a.venda_id}.`);
        if (a.data > b.data) throw erro(400, `A visita de ${a.cliente} é posterior à data da venda.`);
      }
      const cliente = (typeof b.cliente === 'string' && b.cliente.trim()) || visitas.sort((x, y) => x.id - y.id)[0]?.cliente || null;
      const v = { id: Math.max(...vendas.map(x => x.id)) + 1, data: b.data, vendedor_id: vend.id, cliente, itens: [] };
      const motivo = `Venda #${v.id}` + (cliente ? ` · ${cliente}` : '');
      for (const it of itens) {
        const p = prodById[it.produto_id];
        v.itens.push({ produto_id: p.id, qtd: it.qtd, preco_unit: Math.round(it.preco_unit * 100) / 100, custo_unit: p.custo });
        if (p.tipo === 'estoque') p.qtd -= it.qtd; else p.em_producao += it.qtd;
        movimentacoes.push({ id: movId++, data: HOJE, produto_id: p.id, tipo: p.tipo === 'estoque' ? 'saida' : 'producao_inicio',
                             qtd: it.qtd, motivo, saldo: p.tipo === 'estoque' ? p.qtd : p.em_producao });
      }
      vendas.push(v);
      visitas.forEach(a => { a.venda_id = v.id; a.status = 'concluido'; });
      return { venda: vendaView(v) };
    },
  };

  async function handle(method, path, query, body) {
    await new Promise(r => setTimeout(r, 120)); // latência simulada
    const seg = path.split('/').filter(Boolean);
    for (const [key, fn] of Object.entries(routes)) {
      const [m, p] = key.split(' ');
      const rseg = p.split('/').filter(Boolean);
      if (m !== method || rseg.length !== seg.length) continue;
      const params = {};
      if (rseg.every((s, i) => s.startsWith(':') ? (params[s.slice(1)] = seg[i], true) : s === seg[i]))
        return structuredClone(fn(query || {}, body || {}, params));
    }
    throw erro(404, `Rota não encontrada: ${method} ${path}`);
  }

  return { handle };
})();
