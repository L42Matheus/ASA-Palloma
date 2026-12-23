# ASA-Palloma

Gestão de equipe por linha de produção: quem está em cada linha, histórico, calendário semanal e mensal, e produtividade por operador.

## Telas

- **Equipe**: um quadro com as linhas. Arraste o cartão do operador para mudar de linha (no celular, segure e arraste). Depois de mover, dá para desfazer ou marcar "Só hoje".
- **Calendário**: semana ou mês, com a linha de cada operador por dia. Toque em um dia para trocar.
- **Produtividade**: lançamento da quantidade por operador e dia, com a média do período e a meta da linha.
- **Cadastros**: linhas (unidade e meta) e operadores (cargo e foto) e gestão da equipe.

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
