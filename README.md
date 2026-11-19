# Ateliê da Casa: gestão da loja

Frontend em HTML/JS (módulos ES), servidor Flask e banco PostgreSQL.

```
frontend/                 o que roda no navegador
  index.html              só a marcação das telas
  css/style.css
  js/config.js            API_BASE e MODO (auto | servidor | mock)
  js/api.js               ÚNICA camada que busca dados (contrato da API documentado aqui)
  js/mock.js              backend simulado em memória (fallback)
  js/utils.js             formatação, datas, DOM, toast
  js/main.js              navegação entre telas + inicialização
  js/telas/*.js           uma tela (ou grupo de telas) por arquivo
backend/
  app.py                  servidor: entrega o frontend e a API em /api
  config.py               lê backend/.env (host, porta, credenciais do banco)
  db.py                   conexão com o PostgreSQL (pool + consultar/transacao)
  erros.py                ErroAPI e validação de parâmetros
  rotas/*.py              endpoints, um Blueprint por área (SQL fica aqui)
  init_db.py, seed.py     cria as tabelas e insere os dados de exemplo
database/
  schema.sql              tabelas, restrições, índices e a view vw_estoque
```

## Como rodar

```bash
pip install -r backend/requirements.txt        # flask e psycopg2 (já instalados nesta máquina)
cp backend/.env.example backend/.env           # ajuste DB_USER / DB_PASSWORD
python3 backend/init_db.py                     # cria o banco 'atelie', as tabelas e os dados
python3 backend/app.py                         # http://localhost:8000
```

Se o PostgreSQL ainda não tiver um usuário para você, uma opção é:

```bash
sudo -u postgres createuser --superuser $USER  # depois use DB_USER=<seu usuário> no .env
```

`init_db.py --reset` apaga e recria tudo. `--sem-dados` cria só as tabelas.

## Fonte dos dados

O canto inferior da barra lateral mostra de onde vêm os dados:

- **Conectado ao servidor**: o frontend respondeu a `GET /api/saude`, e todas as chamadas vão para o banco.
- **Dados simulados**: o servidor ou o banco não respondeu, então o `js/mock.js` atende as chamadas.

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

**No frontend**: acrescente a função em `api` (`js/api.js`) e, se quiser que funcione sem servidor, a rota
equivalente em `js/mock.js`. Uma tela nova é uma `<section id="...">` no `index.html`, um arquivo em
`js/telas/` e uma entrada em `TELAS` no `js/main.js`.

**Mudou o esquema?** Edite `database/schema.sql` (e `seed.py`, se for preciso) e rode `init_db.py --reset`.
