/* ═══════════════════════════════════════════════════════════════════════════
   MOCK — simula o backend em memória enquanto o servidor/banco não estão prontos.
   Cada coleção abaixo corresponde a uma tabela de database/schema.sql.
   Só é carregado (import dinâmico em api.js) quando o servidor não responde
   ou quando a página é aberta com ?modo=mock.
   ═══════════════════════════════════════════════════════════════════════════ */
import { HOJE, addDays, parseISO, periodoAnterior } from './utils.js';

const STATUS_VALIDOS = ['pendente', 'confirmado', 'concluido', 'cancelado'];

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
    { id: 1, nome: 'Madeireira Alfa' },
    { id: 2, nome: 'Cerâmica Horizonte' },
    { id: 3, nome: 'LumiTech' },
    { id: 4, nome: 'Casa & Arte' },
    { id: 5, nome: 'Tecelagem Sul' },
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
  const funcionarios = [
    { id: 1, nome: 'Carlos Almeida', cargo: 'Vendedor',   equipe: 'Loja',      vendedor: true,  funcoes: ['visita'] },
    { id: 2, nome: 'Marina Ramos',   cargo: 'Vendedora',  equipe: 'Campo',     vendedor: true,  funcoes: ['visita'] },
    { id: 3, nome: 'João Ferreira',  cargo: 'Vendedor',   equipe: 'Loja',      vendedor: true,  funcoes: ['visita'] },
    { id: 4, nome: 'Patrícia Silva', cargo: 'Vendedora',  equipe: 'Online',    vendedor: true,  funcoes: [] },
    { id: 5, nome: 'Lucas Martins',  cargo: 'Vendedor',   equipe: 'Campo',     vendedor: true,  funcoes: ['visita'] },
    { id: 6, nome: 'Ana Oliveira',   cargo: 'Vendedora',  equipe: 'Loja',      vendedor: true,  funcoes: ['visita'] },
    { id: 7, nome: 'Rafael Costa',   cargo: 'Motorista',  equipe: 'Logística', vendedor: false, funcoes: ['entrega'] },
    { id: 8, nome: 'Beatriz Nunes',  cargo: 'Montadora',  equipe: 'Logística', vendedor: false, funcoes: ['entrega', 'visita'] },
    { id: 9, nome: 'Diego Souza',    cargo: 'Motorista',  equipe: 'Logística', vendedor: false, funcoes: ['entrega'] },
  ];

  const veiculos = [
    { id: 1, modelo: 'Fiorino',  placa: 'ABC-1D23', capacidade: '650 kg',  status: 'ativo' },
    { id: 2, modelo: 'Sprinter', placa: 'DEF-4G56', capacidade: '1.500 kg', status: 'ativo' },
    { id: 3, modelo: 'Fiorino',  placa: 'GHI-7J89', capacidade: '650 kg',  status: 'manutencao' },
    { id: 4, modelo: 'HR',       placa: 'KLM-0N12', capacidade: '1.800 kg', status: 'ativo' },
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
      vendas.push({ id: vendaId++, data, vendedor_id: pickW(vendedores, 'peso').id, itens });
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
        funcionario_id: pick(f).id, veiculo_id: tipo === 'entrega' ? pick(v).id : null });
    }
  }

  // ── auxiliares de consulta ──
  const prodById = Object.fromEntries(produtos.map(p => [p.id, p]));
  const fornById = Object.fromEntries(fornecedores.map(f => [f.id, f]));
  const funcById = Object.fromEntries(funcionarios.map(f => [f.id, f]));
  const veicById = Object.fromEntries(veiculos.map(v => [v.id, v]));
  const veicNome = v => `${v.modelo} · ${v.placa}`;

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
        return { id: v.id, nome: veicNome(v), detalhe: `Capacidade ${v.capacidade}`, status: v.status,
                 disponivel: v.status === 'ativo' && !c,
                 motivo: v.status !== 'ativo' ? 'em manutenção' : c ? `${c.tipo} ${c.inicio}–${c.fim}` : '' };
      }),
    };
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
      const r = vendedores.filter(v => !q.equipe || v.equipe === q.equipe)
        .map(v => ({ id: v.id, nome: v.nome, equipe: v.equipe, num_vendas: 0, total: 0 }));
      const byId = Object.fromEntries(r.map(x => [x.id, x]));
      for (const v of vendas) {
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

    'GET /funcionarios': () => ({ funcionarios }),
    'GET /veiculos': () => ({ veiculos }),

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
