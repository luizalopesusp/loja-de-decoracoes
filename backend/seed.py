"""Dados de exemplo — os mesmos cadastros do mock do frontend e ~400 dias de
vendas geradas com semente fixa (resultado reprodutível). Chamado por init_db.py."""
import random
from datetime import date, timedelta

from werkzeug.security import generate_password_hash

CATEGORIAS = ["Móveis", "Acabamentos", "Iluminação", "Decoração"]

# nome, cnpj, telefone, e-mail
FORNECEDORES = [
    ("Madeireira Alfa",    "12.345.678/0001-95", "(11) 3456-7890", "vendas@madeireiraalfa.com.br"),
    ("Cerâmica Horizonte", "23.456.781/0001-29", "(19) 3322-1100", "comercial@ceramicahorizonte.com.br"),
    ("LumiTech",           "34.567.891/0001-84", "(11) 4002-8922", "pedidos@lumitech.com.br"),
    ("Casa & Arte",        "45.678.912/0001-55", "(11) 2233-4455", "contato@casaearte.com.br"),
    ("Tecelagem Sul",      "56.789.123/0001-08", "(47) 3333-2020", "vendas@tecelagemsul.com.br"),
]

# nome, categoria(1..), tipo, unidade, fornecedor(1..), custo, preco, qtd, qtd_min, qtd_max, em_producao, peso*
# (*peso: só para o gerador de vendas — não vai para o banco)
PRODUTOS = [
    ("Sofá Retrátil 3 Lugares",       1, "estoque", "un.",   1, 360, 600,  42, 10,  50,  0,  9),
    ("Estante Modular",               1, "estoque", "un.",   1, 240, 400,  18,  8,  30,  0,  5),
    ("Cadeira Estofada",              1, "estoque", "un.",   1, 110, 190,  64, 24,  80,  0,  8),
    ("Armário Planejado Quarto",      1, "medida",  "peças", 1, 440, 800,   3,  0,  20, 12,  6),
    ("Mesa de Jantar Madeira Maciça", 1, "medida",  "peças", 1, 580, 900,   1,  0,  20, 18,  4),
    ("Painel TV Suspenso",            1, "medida",  "peças", 1, 300, 500,   2,  0,  20,  8,  5),
    ("Revestimento Cerâmico 60x60",   2, "estoque", "cx.",   2,  98, 120, 240, 60, 300,  0, 10),
    ("Porcelanato Polido 90x90",      2, "estoque", "cx.",   2, 140, 180,  45, 50, 200,  0,  7),
    ("Piso Vinílico Click",           2, "estoque", "cx.",   2, 122, 150, 130, 40, 180,  0,  6),
    ("Tinta Acrílica Premium 18L",    2, "estoque", "lata",  2,  95, 120,  22, 15,  60,  0,  4),
    ("Bancada de Granito",            2, "medida",  "peças", 2, 520, 780,   0,  0,  15,  5,  3),
    ("Luminária Pendente Industrial", 3, "estoque", "un.",   3, 130, 200,   8, 15,  30,  0,  9),
    ("Fita LED 5m RGB",               3, "estoque", "un.",   3,  62, 100,  87, 30, 120,  0,  7),
    ("Spot Embutir LED 7W",           3, "estoque", "un.",   3,  35,  60, 150, 50, 200,  0,  7),
    ("Arandela Parede Externa",       3, "estoque", "un.",   3,  80, 120,  12, 10,  40,  0,  4),
    ("Vaso Decorativo Cerâmica",      4, "estoque", "un.",   4,  26,  50,   3, 20,  50,  0, 10),
    ("Quadro Abstrato 80x60",         4, "estoque", "un.",   4,  90, 150,  25, 10,  40,  0,  5),
    ("Tapete Sala 2x3m",              4, "estoque", "un.",   5, 120, 200,  14,  6,  25,  0,  4),
    ("Espelho Redondo 70cm",          4, "estoque", "un.",   4, 110, 200,   9,  8,  20,  0,  4),
    ("Cortina Sob Medida",            4, "medida",  "peças", 5,  70, 130,   4,  0,  25,  6,  5),
]

# nome, cargo, equipe, vendedor, funções, peso nas vendas
FUNCIONARIOS = [
    ("Carlos Almeida", "Vendedor",    "Venda",      True,  ["visita"],            10),
    ("Marina Ramos",   "Vendedora",   "Venda",      True,  ["visita"],             9),
    ("João Ferreira",  "Vendedor",    "Venda",      True,  ["visita"],             8),
    ("Patrícia Silva", "Vendedora",   "Venda",      True,  [],                     7),
    ("Lucas Martins",  "Vendedor",    "Venda",      True,  ["visita"],             6),
    ("Ana Oliveira",   "Vendedora",   "Venda",      True,  ["visita"],             5),
    ("Rafael Costa",   "Motorista",   "Instalação", False, ["entrega"],            0),
    ("Beatriz Nunes",  "Montadora",   "Instalação", False, ["entrega", "visita"],  0),
    ("Diego Souza",    "Motorista",   "Instalação", False, ["entrega"],            0),
    ("Helena Castro",  "Gerente",     "Gestão",     False, [],                     0),
    ("Sônia Pereira",  "Costureira",  "Costura",    False, ["visita"],             0),
]

# acesso ao sistema: (índice em FUNCIONARIOS, começando em 1), login, senha
USUARIOS = [
    (10, "admin",  "admin123"),
    (1,  "carlos", "carlos123"),
]

VEICULOS = [
    ("Fiorino",  "ABC-1D23",  650, "ativo"),
    ("Sprinter", "DEF-4G56", 1500, "ativo"),
    ("Fiorino",  "GHI-7J89",  650, "manutencao"),
    ("HR",       "KLM-0N12", 1800, "ativo"),
]

CLIENTES = [
    ("Residencial Ipê", "Rua das Flores, 142 — São Paulo"), ("Clínica Bem Viver", "Av. Paulista, 900 — São Paulo"),
    ("Fernanda Lima", "Rua XV de Novembro, 55 — Campinas"), ("Escritório Nogueira", "Rua da Consolação, 300 — São Paulo"),
    ("Roberto Dias", "Av. Brasil, 1200 — Santo André"), ("Café Aroma", "Rua Augusta, 1500 — São Paulo"),
    ("Juliana Prado", "Rua Harmonia, 88 — São Paulo"), ("Hotel Vista Verde", "Av. Kennedy, 410 — São Bernardo"),
    ("Marcos Teixeira", "Rua Tuiuti, 21 — São Paulo"), ("Studio Linha", "Al. Santos, 77 — São Paulo"),
]
SLOTS = [("08:00", "10:00"), ("10:00", "12:00"), ("13:00", "15:00"), ("15:00", "17:00")]


def popular(cur, hoje: date = None) -> None:
    hoje = hoje or date.today()
    rnd = random.Random(20261118)

    cur.executemany("INSERT INTO categoria (nome) VALUES (%s)", [(c,) for c in CATEGORIAS])
    cur.executemany("INSERT INTO fornecedor (nome, cnpj, telefone, email) VALUES (%s, %s, %s, %s)", FORNECEDORES)
    cur.executemany("""
        INSERT INTO produto (nome, categoria_id, tipo, unidade, fornecedor_id, custo, preco,
                             qtd, qtd_min, qtd_max, em_producao)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    """, [p[:11] for p in PRODUTOS])
    cur.executemany("INSERT INTO funcionario (nome, cargo, equipe, vendedor) VALUES (%s, %s, %s, %s)",
                    [f[:4] for f in FUNCIONARIOS])
    cur.executemany("INSERT INTO funcionario_funcao (funcionario_id, funcao) VALUES (%s, %s)",
                    [(i, fn) for i, f in enumerate(FUNCIONARIOS, 1) for fn in f[4]])
    cur.executemany("UPDATE funcionario SET login = %s, senha_hash = %s WHERE id = %s",
                    [(login, generate_password_hash(senha), fid) for fid, login, senha in USUARIOS])
    cur.executemany("INSERT INTO veiculo (modelo, placa, capacidade_kg, status) VALUES (%s, %s, %s, %s)", VEICULOS)

    # ── vendas ──
    prod_ids = list(range(1, len(PRODUTOS) + 1))
    prod_pesos = [p[11] for p in PRODUTOS]
    vend_ids = [i for i, f in enumerate(FUNCIONARIOS, 1) if f[3]]
    vend_pesos = [FUNCIONARIOS[i - 1][5] for i in vend_ids]
    vendas, itens = [], []
    for i in range(400, -1, -1):
        dia = hoje - timedelta(days=i)
        n = rnd.randint(0, 2) if dia.weekday() == 6 else rnd.randint(3, 8)
        for _ in range(n):
            venda_id = len(vendas) + 1
            vendas.append((venda_id, dia, rnd.choices(vend_ids, vend_pesos)[0]))
            usados = set()
            for _ in range(rnd.randint(1, 3)):
                pid = rnd.choices(prod_ids, prod_pesos)[0]
                if pid in usados:
                    continue
                usados.add(pid)
                p = PRODUTOS[pid - 1]
                qtd = rnd.randint(4, 30) if p[3] == "cx." else 1 if p[2] == "medida" else rnd.randint(1, 4)
                desconto = 0.95 if rnd.random() < 0.2 else 1
                itens.append((venda_id, pid, qtd, round(p[6] * desconto), p[5]))
    cur.executemany("INSERT INTO venda (id, data, vendedor_id) VALUES (%s, %s, %s)", vendas)
    cur.executemany("INSERT INTO item_venda (venda_id, produto_id, qtd, preco_unit, custo_unit) VALUES (%s, %s, %s, %s, %s)", itens)
    cur.execute("SELECT setval('venda_id_seq', (SELECT MAX(id) FROM venda))")

    # ── movimentações recentes ──
    movs = [(16, "saida", 12, "Vendas balcão"), (12, "saida", 7, "Pedido 8812"), (7, "entrada", 80, "NF 45120"),
            (4, "producao_inicio", 3, "Pedidos 8790–8792"), (13, "entrada", 40, "NF 3318"),
            (8, "saida", 25, "Obra Residencial Ipê")]
    cur.executemany("INSERT INTO movimentacao_estoque (data, produto_id, tipo, qtd, motivo, saldo) VALUES (%s, %s, %s, %s, %s, %s)", [
        (hoje - timedelta(days=6 - i), pid, tipo, qtd, motivo,
         PRODUTOS[pid - 1][10] if tipo == "producao_inicio" else PRODUTOS[pid - 1][7])
        for i, (pid, tipo, qtd, motivo) in enumerate(movs)])

    # ── agenda de -20 a +30 dias, sem conflitos ──
    ags = []
    for i in range(-20, 31):
        dia = hoje + timedelta(days=i)
        if dia.weekday() == 6:
            continue
        for _ in range(rnd.randint(0, 3)):
            tipo = "entrega" if rnd.random() < 0.55 else "visita"
            ini, fim = rnd.choice(SLOTS)
            ocupados = [a for a in ags if a["data"] == dia and a["status"] != "cancelado" and a["inicio"] < fim and ini < a["fim"]]
            funcs = [n for n, f in enumerate(FUNCIONARIOS, 1)
                     if tipo in f[4] and all(a["funcionario_id"] != n for a in ocupados)]
            veics = [n for n, v in enumerate(VEICULOS, 1)
                     if v[3] == "ativo" and all(a["veiculo_id"] != n for a in ocupados)]
            if not funcs or (tipo == "entrega" and not veics):
                continue
            cliente, endereco = rnd.choice(CLIENTES)
            status = (("concluido" if rnd.random() < 0.9 else "cancelado") if i < 0
                      else "confirmado" if i <= 2 or rnd.random() < 0.5 else "pendente")
            ags.append({"tipo": tipo, "data": dia, "inicio": ini, "fim": fim, "cliente": cliente, "endereco": endereco,
                        "status": status, "funcionario_id": rnd.choice(funcs),
                        "veiculo_id": rnd.choice(veics) if tipo == "entrega" else None})

    # ── visitas concluídas que viraram venda: liga a uma venda do mesmo dia e
    #    copia o nome do cliente para a venda ──
    vendas_do_dia = {}
    for vid, dia, _ in vendas:
        vendas_do_dia.setdefault(dia, []).append(vid)
    clientes_venda = []
    for a in ags:
        a["venda_id"] = None
        if a["tipo"] == "visita" and a["status"] == "concluido" and rnd.random() < 0.7 and vendas_do_dia.get(a["data"]):
            a["venda_id"] = vendas_do_dia[a["data"]].pop(0)
            clientes_venda.append((a["cliente"], a["venda_id"]))

    cur.executemany("""
        INSERT INTO agendamento (tipo, data, inicio, fim, cliente, endereco, status, funcionario_id, veiculo_id, venda_id)
        VALUES (%(tipo)s, %(data)s, %(inicio)s, %(fim)s, %(cliente)s, %(endereco)s, %(status)s,
                %(funcionario_id)s, %(veiculo_id)s, %(venda_id)s)
    """, ags)
    cur.executemany("UPDATE venda SET cliente = %s WHERE id = %s", clientes_venda)
