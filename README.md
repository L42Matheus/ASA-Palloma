# ASA-Palloma

Gestão de equipe por linha de produção: quem está em cada linha, histórico, calendário semanal e mensal, e produtividade por operador.

## Telas

- **Equipe**: um quadro com as linhas. Arraste o cartão do operador para mudar de linha (no celular, segure e arraste). Depois de mover, dá para desfazer ou marcar "Só hoje". As linhas sem ninguém ficam recolhidas em "Ver mais" e aparecem durante o arrasto.
- **Calendário**: gráfico com os dias de cada operador em cada linha, na semana ou no mês, e a escala por dia, onde se troca a linha, e as férias do ano, com aviso quando duas pessoas da mesma linha saem juntas.
- **Produtividade**: lançamento da quantidade por operador e dia, com a média do período e a meta da linha.
- **Pedidos**: o que foi pedido ao almoxarifado, com o dia. Cole a lista com um item por linha. Alterar ou cancelar exige um motivo e guarda a versão anterior. Dá para buscar e baixar em planilha (CSV).
- **Cadastros**: linhas (unidade e meta) e operadores (cargo e foto) gestão da equipe e o dia em que o histórico começa a contar.

Desativar uma linha ou operador mantém o histórico.

## Rodar no computador

Precisa do Node 22.

```
npm install
npm run dev     # http://localhost:3000, senha "dev"
npm test
```

## Variáveis

| Variável | Uso |
|---|---|
| `APP_PASSWORD` | Obrigatória. Senha de acesso. Trocar a senha encerra as sessões abertas. |
| `DATA_DIR` | Pasta do banco SQLite. No Railway, o caminho do volume é usado automaticamente. |
| `SEED_JSON` | Opcional. Cadastro inicial, usado só com o banco vazio: `[{"name":"Linha","unit":"kg","operators":[{"name":"Nome"}]}]` |
| `APP_TZ` | Fuso horário. Padrão: `America/Fortaleza`. |

## Railway

O serviço precisa de um volume (por exemplo em `/data`), senão os dados se perdem a cada publicação. Verificação de saúde: `/health`.

Este repositório é público: nomes, fotos e senhas ficam só no banco e nas variáveis, nunca no código.
