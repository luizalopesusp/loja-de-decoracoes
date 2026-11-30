-- 01. Consultar volume de vendas por período e categoria.
WITH categorias AS (
    SELECT tipo
    FROM (VALUES ('Sob medida'), ('Pronta-entrega')) AS c(tipo)
    WHERE (%(tipo)s::VARCHAR IS NULL OR tipo = %(tipo)s)
),
vendas_periodo AS (
    SELECT v.id_venda, p.tipo, i.id_item, i.quantidade,
           i.metragem, i.preco_unitario_pago
    FROM venda v
    JOIN item_venda i ON i.id_venda = v.id_venda
    JOIN produto p ON p.id_produto = i.id_produto
    WHERE v.data_transacao >= %(data_inicio)s
      AND v.data_transacao < %(data_fim)s
    AND (%(categoria)s::VARCHAR IS NULL OR p.categoria = %(categoria)s)
)
SELECT c.tipo,
       COUNT(DISTINCT v.id_venda) AS total_vendas,
       COALESCE(SUM(v.quantidade), 0) AS quantidade_vendida,
       CASE WHEN c.tipo = 'Sob medida'
             AND COUNT(v.id_item) FILTER (WHERE v.metragem IS NULL) = 0
            THEN COALESCE(SUM(v.quantidade * v.metragem), 0)
       END AS metragem_total,
       CASE WHEN COUNT(v.id_item) FILTER (
                    WHERE c.tipo = 'Sob medida' AND v.metragem IS NULL) = 0
            THEN COALESCE(SUM(CASE WHEN c.tipo = 'Sob medida'
                     THEN v.quantidade * v.metragem * v.preco_unitario_pago
                     ELSE v.quantidade * v.preco_unitario_pago END), 0)
       END AS valor_total,
       COUNT(v.id_item) FILTER (
           WHERE c.tipo = 'Sob medida' AND v.metragem IS NULL
       ) AS itens_sem_metragem
FROM categorias c
LEFT JOIN vendas_periodo v ON v.tipo = c.tipo
GROUP BY c.tipo
ORDER BY c.tipo;

-- 02. Consultar os X produtos mais vendidos por categoria
WITH ranking AS (
    SELECT p.id_produto, p.nome, p.tipo, p.categoria,
           SUM(i.quantidade) AS quantidade_vendida,
           ROW_NUMBER() OVER (
               PARTITION BY p.categoria
               ORDER BY SUM(i.quantidade) DESC, p.id_produto ASC
           ) AS posicao
    FROM produto p
    JOIN item_venda i ON i.id_produto = p.id_produto
    WHERE (%(tipo)s::VARCHAR IS NULL OR p.tipo = %(tipo)s)
      AND (%(categoria)s::VARCHAR IS NULL OR p.categoria = %(categoria)s)
    GROUP BY p.id_produto, p.nome, p.tipo, p.categoria
)
SELECT id_produto, nome, tipo, categoria, quantidade_vendida, posicao
FROM ranking
WHERE posicao <= %(limite)s
ORDER BY categoria, posicao;

-- 03. Estimar lucro por produto e total do período usando compras recentes.
WITH vendas_periodo AS (
    SELECT p.id_produto, p.nome, p.tipo, p.categoria,
           COUNT(*) FILTER (WHERE p.tipo = 'Sob medida' AND i.metragem IS NULL) AS itens_sem_metragem,
           SUM(CASE WHEN p.tipo = 'Sob medida'
                    THEN i.quantidade * i.metragem ELSE i.quantidade END) AS quantidade_vendida,
           SUM(CASE WHEN p.tipo = 'Sob medida'
                    THEN i.quantidade * i.metragem * i.preco_unitario_pago
                    ELSE i.quantidade * i.preco_unitario_pago END) AS receita_total
    FROM venda v
    JOIN item_venda i ON i.id_venda = v.id_venda
    JOIN produto p ON p.id_produto = i.id_produto
    WHERE v.data_transacao >= %(data_inicio)s
      AND v.data_transacao < %(data_fim)s
      AND (%(tipo)s::VARCHAR IS NULL OR p.tipo = %(tipo)s)
      AND (%(categoria)s::VARCHAR IS NULL OR p.categoria = %(categoria)s)
    GROUP BY p.id_produto, p.nome, p.tipo, p.categoria
), compras_ordenadas AS (
    SELECT c.id_produto, c.quantidade,
           c.valor_total_pago / c.quantidade AS custo_unitario,
           COALESCE(SUM(c.quantidade) OVER (
               PARTITION BY c.id_produto
               ORDER BY c.data_transacao DESC, c.id_compra DESC
               ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
           ), 0) AS quantidade_acumulada
    FROM compra c
    JOIN vendas_periodo v ON v.id_produto = c.id_produto
    WHERE c.data_transacao < %(data_fim)s
), compras_consideradas AS (
    SELECT c.id_produto, c.custo_unitario,
           LEAST(c.quantidade, v.quantidade_vendida - c.quantidade_acumulada) AS quantidade_utilizada
    FROM compras_ordenadas c
    JOIN vendas_periodo v ON v.id_produto = c.id_produto
    WHERE c.quantidade_acumulada < v.quantidade_vendida
      AND v.itens_sem_metragem = 0
), custos AS (
    SELECT id_produto, SUM(quantidade_utilizada) AS quantidade_atendida,
           SUM(quantidade_utilizada * custo_unitario) AS custo_total
    FROM compras_consideradas
    GROUP BY id_produto
), resultados AS (
    SELECT v.id_produto, v.nome, v.tipo, v.categoria, v.itens_sem_metragem,
           CASE WHEN v.itens_sem_metragem = 0 THEN v.quantidade_vendida END AS quantidade_vendida,
           CASE WHEN v.itens_sem_metragem = 0 THEN v.receita_total END AS receita_total,
           CASE WHEN v.itens_sem_metragem = 0
                  AND c.quantidade_atendida = v.quantidade_vendida THEN c.custo_total END AS custo_total
    FROM vendas_periodo v
    LEFT JOIN custos c ON c.id_produto = v.id_produto
)
SELECT CASE WHEN GROUPING(categoria) = 1 THEN 'Total'
            WHEN GROUPING(id_produto) = 1 THEN 'Categoria'
            ELSE 'Produto' END AS nivel,
       id_produto, nome, tipo, categoria,
       SUM(CASE WHEN tipo = 'Pronta-entrega' THEN quantidade_vendida END) AS unidades_vendidas,
       CASE WHEN COALESCE(SUM(itens_sem_metragem), 0) = 0
            THEN SUM(CASE WHEN tipo = 'Sob medida' THEN quantidade_vendida END) END AS metros_vendidos,
       CASE WHEN COUNT(receita_total) = COUNT(*) THEN ROUND(COALESCE(SUM(receita_total), 0), 2) END AS receita_total,
       CASE WHEN COUNT(custo_total) = COUNT(*) THEN ROUND(COALESCE(SUM(custo_total), 0), 2) END AS custo_total,
       CASE WHEN COUNT(custo_total) = COUNT(*) AND COUNT(receita_total) = COUNT(*)
            THEN ROUND(COALESCE(SUM(receita_total - custo_total), 0), 2) END AS lucro_total,
       CASE WHEN COUNT(custo_total) = COUNT(*) AND COUNT(receita_total) = COUNT(*)
            THEN ROUND(100 * SUM(receita_total - custo_total) / NULLIF(SUM(receita_total), 0), 2) END AS lucro_percentual,
       COALESCE(SUM(itens_sem_metragem), 0) AS itens_sem_metragem
FROM resultados
GROUP BY GROUPING SETS ((id_produto, nome, tipo, categoria), (categoria), ())
ORDER BY GROUPING(categoria) DESC, GROUPING(id_produto) DESC, receita_total DESC NULLS LAST, id_produto;

-- 04. Consultar desempenho dos vendedores por período.
SELECT f.cpf, f.nome_completo AS vendedor,
       COUNT(v.id_venda) AS total_vendas,
       COALESCE(SUM(v.valor_total_produtos), 0) AS receita_produtos,
       COALESCE(SUM(v.valor_total_servicos), 0) AS receita_servicos,
       COALESCE(SUM(v.valor_final), 0) AS receita_total,
       COALESCE(ROUND(AVG(v.valor_final), 2), 0) AS ticket_medio
FROM funcionario f
LEFT JOIN venda v ON v.cpf_vendedor = f.cpf
    AND v.data_transacao >= %(data_inicio)s
    AND v.data_transacao < %(data_fim)s
WHERE f.funcao = 'Vendedor'
GROUP BY f.cpf, f.nome_completo
ORDER BY receita_total DESC, f.cpf ASC;

-- 05. Consultar estoque.
SELECT id_produto, nome, tipo, categoria, cnpj_fornecedor, fornecedor, unidade,
       preco, quantidade_estoque, tempo_estimado_instalacao
FROM vw_estoque
WHERE (%(tipo)s::VARCHAR IS NULL OR tipo = %(tipo)s)
  AND (%(categoria)s::VARCHAR IS NULL OR categoria = %(categoria)s)
ORDER BY nome ASC, id_produto ASC;

-- 06.1. Consultar funcionários e escalas do dia.
SELECT f.cpf, f.nome_completo, f.funcao, f.cnh, e.hora_inicio, e.hora_fim
FROM funcionario f
JOIN escala_horaria e ON e.cpf_funcionario = f.cpf
WHERE e.dia_semana = EXTRACT(ISODOW FROM %(data_agendamento)s::DATE)
ORDER BY f.nome_completo, e.hora_inicio;

-- 06.2. Consultar compromissos não cancelados do dia.
SELECT id_visita, id_venda, cpf_cliente, tipo, data_hora_agendada, endereco, status,
       cpf_funcionario_designado, cnh_condutor, placa_veiculo, duracao_minutos
FROM visita
WHERE data_hora_agendada >= %(data_agendamento)s::DATE
  AND data_hora_agendada < %(data_agendamento)s::DATE + INTERVAL '1 day'
  AND status <> 'Cancelado'
ORDER BY data_hora_agendada, id_visita;

-- 06.3. Consultar veículos cadastrados.
SELECT placa, status, modelo, marca, ano_fabricacao, capacidade_passageiros, data_ultima_revisao
FROM veiculo ORDER BY placa;

-- 07. Detalhar vendas por produto no período.
SELECT p.id_produto, p.nome, p.tipo, p.categoria,
       COUNT(DISTINCT v.id_venda) AS total_vendas,
       SUM(i.quantidade) AS quantidade_vendida,
       CASE WHEN p.tipo = 'Sob medida' AND COUNT(*) FILTER (WHERE i.metragem IS NULL) = 0
            THEN SUM(i.quantidade * i.metragem) END AS metragem_total,
       CASE WHEN COUNT(*) FILTER (WHERE p.tipo = 'Sob medida' AND i.metragem IS NULL) = 0
            THEN SUM(CASE WHEN p.tipo = 'Sob medida'
                         THEN i.quantidade * i.metragem * i.preco_unitario_pago
                         ELSE i.quantidade * i.preco_unitario_pago END) END AS valor_total,
       COUNT(*) FILTER (WHERE p.tipo = 'Sob medida' AND i.metragem IS NULL) AS itens_sem_metragem
FROM venda v
JOIN item_venda i ON i.id_venda = v.id_venda
JOIN produto p ON p.id_produto = i.id_produto
WHERE v.data_transacao >= %(data_inicio)s
  AND v.data_transacao < %(data_fim)s
  AND (%(tipo)s::VARCHAR IS NULL OR p.tipo = %(tipo)s)
  AND (%(categoria)s::VARCHAR IS NULL OR p.categoria = %(categoria)s)
GROUP BY p.id_produto, p.nome, p.tipo, p.categoria
ORDER BY quantidade_vendida DESC, p.id_produto;

-- 08. Consultar histórico de vendas recentes.
SELECT v.id_venda, v.data_transacao, c.cpf AS cpf_cliente,
       c.nome_completo AS cliente, f.cpf AS cpf_vendedor,
       f.nome_completo AS vendedor,
       (SELECT COUNT(*) FROM item_venda i WHERE i.id_venda = v.id_venda) AS total_itens,
       v.valor_total_produtos, v.valor_total_servicos, v.valor_final,
       (SELECT COUNT(*) FROM visita a WHERE a.id_venda = v.id_venda) AS total_visitas
FROM venda v
LEFT JOIN cliente c ON c.cpf = v.cpf_cliente   -- NULL = venda de balcão
JOIN funcionario f ON f.cpf = v.cpf_vendedor
ORDER BY v.data_transacao DESC, v.id_venda DESC
LIMIT %(limite)s;

-- 08.1. Consultar itens de uma venda específica.
SELECT i.id_item, i.id_venda, p.id_produto, p.nome, p.tipo, p.categoria,
       i.quantidade, i.metragem, i.preco_unitario_pago,
       CASE WHEN p.tipo = 'Sob medida'
            THEN i.quantidade * i.metragem * i.preco_unitario_pago
            ELSE i.quantidade * i.preco_unitario_pago END AS valor_item
FROM item_venda i
JOIN produto p ON p.id_produto = i.id_produto
WHERE i.id_venda = %(id_venda)s
ORDER BY i.id_item;

-- 09. Consultar histórico de compras por período e produto opcional
SELECT c.id_compra, c.data_transacao, p.id_produto, p.nome AS produto,
       p.tipo, p.categoria, f.cnpj, f.nome AS fornecedor, c.quantidade,
       CASE WHEN p.tipo = 'Sob medida' THEN 'metro' ELSE 'unidade' END AS unidade,
       c.valor_total_pago, ROUND(c.valor_total_pago / NULLIF(c.quantidade, 0), 4) AS custo_unitario
FROM compra c
JOIN produto p ON p.id_produto = c.id_produto
JOIN fornecedor f ON f.cnpj = c.cnpj_fornecedor
WHERE c.data_transacao >= %(data_inicio)s
  AND c.data_transacao < %(data_fim)s
  AND (%(id_produto)s::INTEGER IS NULL OR c.id_produto = %(id_produto)s)
ORDER BY c.data_transacao DESC, c.id_compra DESC;

-- 10. Consultar agenda por período com cancelados
SELECT a.id_visita, a.id_venda, a.tipo, a.data_hora_agendada, a.endereco,
       a.status, c.cpf AS cpf_cliente, c.nome_completo AS cliente,
       a.cpf_funcionario_designado, f.nome_completo AS funcionario_designado,
       a.cnh_condutor, d.nome_completo AS condutor, a.placa_veiculo,
       a.duracao_minutos, a.preco_por_hora, a.distancia_km, a.preco_por_km
FROM visita a
JOIN cliente c ON c.cpf = a.cpf_cliente
JOIN funcionario f ON f.cpf = a.cpf_funcionario_designado
JOIN funcionario d ON d.cnh = a.cnh_condutor
WHERE a.data_hora_agendada >= %(data_inicio)s
  AND a.data_hora_agendada < %(data_fim)s
ORDER BY a.data_hora_agendada, a.id_visita;

-- 11. Consultar fornecedores e quantidade de produtos cadastrados.
SELECT f.cnpj, f.nome, f.telefone, COUNT(p.id_produto) AS total_produtos
FROM fornecedor f
LEFT JOIN produto p ON p.cnpj_fornecedor = f.cnpj
GROUP BY f.cnpj, f.nome, f.telefone
ORDER BY f.nome;

-- 12. Listar funcionários
SELECT cpf, nome_completo, salario, funcao, cnh, login,
       login IS NOT NULL AS possui_acesso
FROM funcionario
ORDER BY nome_completo, cpf;

-- 13. Listar clientes cadastrados.
SELECT cpf, nome_completo, telefone, endereco_completo
FROM cliente
ORDER BY nome_completo, cpf;

-- 14. Contar pedidos distintos e recuperar totais financeiros do período.
SELECT COUNT(*) AS total_vendas,
       COALESCE(SUM(valor_total_produtos), 0) AS receita_produtos,
       COALESCE(SUM(valor_total_servicos), 0) AS receita_servicos,
       COALESCE(SUM(valor_final), 0) AS receita_total
FROM venda
WHERE data_transacao >= %(data_inicio)s
  AND data_transacao < %(data_fim)s;
