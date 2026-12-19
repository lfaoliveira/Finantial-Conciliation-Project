# Conciliação de recebíveis — ponta a ponta

Projeto pessoal de Engenharia, Análise e Ciência de Dados voltado à conciliação financeira. Uma conciliadora recebe
de cada cliente (tenant) as **vendas**, os **recebíveis** (parcelas) e os **ajustes** (estornos, cancelamentos e
contestações). Depois, um pipeline de dados aponta onde o dinheiro esperado e o dinheiro recebido não batem.

Esta é a **Parte 1**: a API de ingestão, o script de carga e a documentação do contrato.

```text
Dados-LinkedIn/
├─ backend/      API Express + TypeScript (Postgres, Redis); camadas Model → Repository → Service → Controller
├─ carga/        script Python que popula a API via POST
├─ docs/         openapi.json (gerado) e coleção Bruno
└─ docker-compose.yml
```

## Como rodar

```bash
cp .env.example .env
docker compose up -d --build --wait          # postgres, redis e api em http://localhost:3040
```

- Swagger: <http://localhost:3040/docs>. O JSON do OpenAPI fica em `/openapi.json` e também em `docs/openapi.json`.
- Carga de exemplo: `cd carga && API_KEY=chave-dev-a uv run carga.py exemplos/carga.json`. Pode rodar de novo
  sem medo: os itens repetidos voltam como `duplicates`.
- Bruno: abra a pasta `docs/bruno` no app, escolha o ambiente `Local` e preencha o segredo `apiKey` com
  `chave-dev-a`.

Desenvolvimento, dentro de `backend/`:

```bash
pnpm install
docker compose up -d --wait postgres redis   # os testes usam o banco e o cache de verdade
pnpm test          # testes de integração (node:test)
pnpm typecheck && pnpm check
pnpm openapi       # regenera docs/openapi.json; um teste falha se ele ficar desatualizado
pnpm dev           # API com --watch
```

## Contrato

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /v1/sales` | array (1 a 500) de `Sale` | `BatchResult` |
| `POST /v1/receivables` | array (1 a 500) de `Receivable` | `BatchResult` |
| `POST /v1/adjustments` | array (1 a 500) de `Adjustment` | `BatchResult` (422 se houver `REFUND` inelegível) |
| `GET /v1/sales/{saleId}` | — | `SaleDetail` com o header `X-Cache: HIT\|MISS` |
| `GET /health` | — | `{postgres, redis}` (503 se o Postgres cair) |

Regras gerais:

- **Autenticação:** header `X-API-Key`, que identifica o tenant. Será trocado por OAuth2 client credentials.
- **Contrato estrito:** campo desconhecido, tipo errado ou regra quebrada dá 400 em `application/problem+json`, com
  `errors` por campo (ex.: `3.grossAmountCents`). Um item inválido rejeita o lote inteiro.
- **Formatos:** valores em centavos (inteiros). Datas no formato `AAAA-MM-DD`. `saleDate` vem em ISO 8601 com fuso e
  é devolvido em UTC.
- **Idempotência:** id novo vai para `inserted`; mesmo id com o mesmo conteúdo vai para `duplicates`; mesmo id com
  conteúdo diferente vai para `conflicts`, e a primeira versão é mantida.
- **Sem integridade referencial, de propósito:** recebível ou ajuste de venda inexistente é aceito, porque essa
  divergência é justamente o que a conciliação aponta.

Tipos de ajuste:

- `REFUND`: estorno ao portador. Só é aceito se a venda existir, tiver `antifraudScore <= REFUND_MAX_ANTIFRAUD_SCORE`
  e, quando for cartão, tiver 3DS.
- `CANCELLATION`: as parcelas remanescentes voltam ao estabelecimento.
- `CONTESTATION`: exige `contestedBy`.

**Cache:** `GET /v1/sales/{id}` fica no Redis com TTL (`CACHE_TTL_SECONDS`). O cache é invalidado quando chega um
recebível ou ajuste novo da venda. Se o Redis cair, a API continua respondendo direto do Postgres.

## Roadmap

1. ~~API de ingestão, Swagger, Bruno e carga~~
2. Autenticação OAuth2 (client credentials)
3. Extração Postgres → S3 (bronze)
4. Databricks/Delta: bronze → silver → gold e regras de conciliação
5. Análise e dashboard público
6. Modelo de ML (MLflow)
7. Terraform (AWS) e GitHub Actions
