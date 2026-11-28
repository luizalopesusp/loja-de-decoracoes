# Ateliê da Casa: gestão da loja

Frontend em HTML/JS (módulos ES), servidor Flask e banco PostgreSQL.

## Telas

Depois do login abre o **Início**: resumo do mês (vendas, margem, estoque em alerta,
compromissos do dia), atalhos para as outras telas e as próximas visitas agendadas.
O menu fica na barra superior:

| Menu | Telas |
|---|---|
| **Controle financeiro** | Volume de vendas · Produtos mais vendidos · Lucro percentual · Vendedores |
| **Controle de estoque** | Estoque · Cadastro de produtos · Cadastrar fornecedor |
| **Vendas e agenda** | Registrar venda · Visitas e entregas |
| **Cadastros** | Funcionários · Veículos |

Antes de tudo aparece a **tela de login**. Usuários de exemplo criados pelo `init_db.py`:

| Usuário | Senha | Funcionário |
|---|---|---|
| `admin` | `admin123` | Helena Castro (Gerente) |
| `carlos` | `carlos123` | Carlos Almeida (Vendedor) |

Novos acessos são criados em **Cadastros › Funcionários** (campos Usuário e Senha). A senha é
guardada só como hash (`werkzeug.security`); a sessão fica num cookie assinado com `SECRET_KEY`.

As telas do controle financeiro filtram **por mês** e comparam com o **mês anterior**
(o backend reconhece um mês inteiro em `de/ate` e usa o mês anterior como base; ver
`periodo_anterior` em `backend/erros.py`).

Equipes de funcionários: **Venda, Costura, Instalação e Gestão**.

**Registrar venda**: uma venda tem os produtos comprados (`item_venda`) e as visitas feitas ao
cliente antes da compra (`agendamento.venda_id`, relação 1:N). Ao gravar:
produtos de pronta-entrega dão **saída** no estoque (sem passar do saldo), produtos sob medida
**entram em produção**, e as visitas escolhidas passam a "concluído" e ficam ligadas à venda.
Tudo numa única transação.

```
frontend/                 o que roda no navegador
  index.html              só a marcação das telas
  css/style.css
  js/config.js            API_BASE e MODO (auto | servidor | mock)
  js/api.js               ÚNICA camada que busca dados (contrato da API documentado aqui)
  js/mock.js              backend simulado em memória (fallback)
  js/utils.js             formatação, datas, DOM, toast
  js/main.js              login, menu superior, navegação entre telas + inicialização
  js/telas/*.js           uma tela (ou grupo de telas) por arquivo
                          (inicio, financeiro, estoque, produtos, fornecedores, venda, agenda,
                           funcionarios, veiculos)
backend/
  app.py                  servidor: entrega o frontend e a API em /api
  config.py               lê backend/.env (host, porta, credenciais do banco)
  db.py                   conexão com o PostgreSQL (pool + consultar/transacao)
  erros.py                ErroAPI e validação de parâmetros
  rotas/*.py              endpoints, um Blueprint por área (SQL fica aqui):
                          auth, financeiro, estoque, vendas, agenda, cadastros
  init_db.py, seed.py     cria as tabelas e insere os dados de exemplo
database/
  schema.sql              tabelas, restrições, índices e a view vw_estoque
```

## Como rodar

```bash
pip install -r backend/requirements.txt        # flask e psycopg2 (já instalados nesta máquina)
cp backend/.env.example backend/.env           # ajuste DB_USER / DB_PASSWORD e SECRET_KEY
python3 backend/init_db.py --reset             # cria o banco 'atelie', as tabelas e os dados
python3 backend/app.py                         # http://localhost:8000
```

Se o PostgreSQL ainda não tiver um usuário para você, uma opção é:

```bash
sudo -u postgres createuser --superuser $USER  # depois use DB_USER=<seu usuário> no .env
```

`init_db.py --reset` apaga e recria tudo. `--sem-dados` cria só as tabelas (sem nenhum usuário:
nesse caso crie um acesso direto no banco ou rode sem `--sem-dados`).

> **Atualizando de uma versão anterior?** O esquema mudou (login em `funcionario`, `cliente` em
> `venda`, `venda_id` em `agendamento`, CNPJ/telefone/e-mail em `fornecedor`) e as equipes foram
> renomeadas. Rode `python3 backend/init_db.py --reset` uma vez.

Sem `SECRET_KEY` no `.env`, o servidor gera uma chave nova a cada inicialização e todos precisam
entrar de novo. Para gerar uma: `python3 -c "import secrets; print(secrets.token_hex(32))"`.

## Fonte dos dados

O canto inferior da barra lateral mostra de onde vêm os dados:

- **Conectado ao servidor**: o frontend respondeu a `GET /api/saude`, e todas as chamadas vão para o banco.
- **Dados simulados**: o servidor ou o banco não respondeu, então o `js/mock.js` atende as chamadas
  (o login também é simulado, com os mesmos usuários de exemplo).

Para forçar um modo, abra a página com `?modo=mock` ou `?modo=servidor`. Também dá para mudar `MODO` em `js/config.js`.
Os módulos ES não funcionam abrindo o `index.html` direto do disco (`file://`). Abra sempre pelo servidor.

## Adicionando funcionalidades

**Novo endpoint**: crie a função no Blueprint da área em `backend/rotas/` (ou um módulo novo registrado em `rotas/__init__.py`):

```python
@bp.get("/fornecedores")
def fornecedores():
    return {"fornecedores": consultar("SELECT * FROM fornecedor ORDER BY nome")}
```

Use `consultar` / `consultar_um` para SELECT e `with transacao() as cur:` quando várias instruções precisam
ser atômicas. Passe valores sempre como parâmetro (`%s`, `%(nome)s`). Para responder com erro,
use `raise ErroAPI(400, "mensagem")`.

Toda rota em `/api` exige login, exceto as listadas em `ROTAS_PUBLICAS` no `app.py`.

**No frontend**: acrescente a função em `api` (`js/api.js`) e, se quiser que funcione sem servidor, a rota
equivalente em `js/mock.js`. Uma tela nova é uma `<section id="...">` no `index.html`, um link
`<a href="#id" data-section="id">` dentro do grupo certo do menu superior, um arquivo em `js/telas/`
e uma entrada em `TELAS` no `js/main.js`. As telas de cadastro reaproveitam `js/telas/cadastro-base.js`.

**Mudou o esquema?** Edite `database/schema.sql` (e `seed.py`, se for preciso) e rode `init_db.py --reset`.
