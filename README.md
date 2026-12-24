# Gestão de equipe

Gestão de equipe por linha de produção: quem está em cada linha, histórico, calendário semanal e mensal, e produtividade por colaborador.

## Telas

- **Equipe**: um quadro com as linhas. Arraste o cartão do colaborador para mudar de linha (no celular, segure e arraste). Depois de mover, dá para desfazer ou marcar "Só hoje". As linhas sem ninguém ficam recolhidas em "Ver mais" e aparecem durante o arrasto.
- **Calendário**: gráfico com os dias de cada colaborador em cada linha, na semana ou no mês, e a escala por dia, onde se troca a linha, e as férias do ano, com aviso quando duas pessoas da mesma linha saem juntas (a partir do início da contagem).
- **Produtividade**: lançamento da quantidade por colaborador e dia, com a média do período e a meta da linha.
- **Pedidos**: o que foi pedido ao almoxarifado, com o dia. Cada um tem um título curto. Cole a lista com um item por linha. Alterar ou cancelar exige um motivo e guarda a versão anterior. O recebimento pode ser parcial e fica com o dia e quem recebeu. Excluir tira o pedido das listas, da planilha e do resumo, mas ele fica em "Excluídos" e pode ser restaurado. Dá para buscar e baixar em planilha (CSV).
- **Explorar**: abre em cartões, e cada um leva à sua área: linhas (unidade e meta), colaboradores (cargo e foto), férias, faltas e atestados (com quem pode cobrir), quem sabe operar cada linha, pedidos, resumo do mês em PDF, gestora e o dia em que o histórico começa a contar.

Desativar uma linha ou colaborador mantém o histórico.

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
| `CLOCK_URL` | Opcional. Endereço do site de ponto. Com ele, o botão "Bater ponto" aparece no topo de todas as telas e abre o site em outra aba. |
| `APP_TZ` | Fuso horário. Padrão: `America/Fortaleza`. |

## Railway

O serviço precisa de um volume (por exemplo em `/data`), senão os dados se perdem a cada publicação. Verificação de saúde: `/health`.

Este repositório é público: nomes, fotos e senhas ficam só no banco e nas variáveis, nunca no código.
