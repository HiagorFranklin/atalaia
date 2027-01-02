# Atalaia

Painel com casos reais de ransomware dos últimos 30 dias num mapa interativo ou globo 3D, notícias de segurança e as falhas que estão sendo exploradas agora.

## Rodar

```powershell
npm install
npm run dev
```

Abre em http://localhost:5190. Com o servidor ligado, os dados são atualizados sozinhos.

| Comando | O que faz |
|---|---|
| `npm run coletar` | Baixa as fontes e grava `public/dados/*.json` |
| `npm run build` | Gera o site estático em `dist/`, com os dados da última coleta |
| `npm test` | Testa a coleta e as contas |

## Como funciona

- `coletor/`: baixa as fontes e reduz tudo a dois arquivos pequenos. Se uma fonte falhar, o último arquivo bom continua valendo.
- `coletor/noticias.js`: lista de feeds e filtros. Para incluir ou tirar uma fonte, edite `FEEDS`.
- `src/dados.js`: filtros, contagens, comparações entre semanas e posição do Sol.
- `src/analises.js`: seção "O que mudou na semana".
- `src/tv.js`: modo TV, em tela cheia, que alterna entre países e grupos.
- `src/geo.js`: países e cores usados pelo mapa e pelo globo.
- `src/mapa.js`: mapa plano em canvas (visão padrão).
- `src/globo.js`: globo em Three.js, carregado só quando alguém abre.
- `src/instalar.js` e `src/sw.js`: botão "Instalar" e uso sem internet, só na versão publicada (`npm run build`).
- `src/main.js`: tela e interações.

## Decisões

- **Os casos e os números são reais.** Nenhuma fonte informa a origem dos ataques, então cada traço liga duas vítimas seguidas do mesmo grupo.
- O horário de um caso é o de quando ele foi encontrado. Grupos costumam publicar listas inteiras de uma vez, e o mapa de calor avisa quando um só grupo domina o pico.
- As fontes só informam o país. A posição do ponto dentro dele é sorteada, sempre a mesma para o mesmo caso, e a legenda avisa isso.
- A descrição escrita pelos criminosos e o link para o site deles nunca são gravados.
- Das notícias, só guardamos título, link, data e fonte. O texto fica no site de origem.
- O ransomware.live limita acessos (erro 429) e só renova os dados a cada 30 minutos. O coletor respeita isso e só baixa de novo o arquivo do ano se ele mudou.
- O Feodo Tracker (abuse.ch) ficou de fora: em 30/12/2026 tinha só 5 servidores, sem atividade desde março.

## Publicação

O arquivo `.github/workflows/publicar.yml` testa, coleta os dados e publica no GitHub Pages a cada 30 minutos, mais ou menos, e a cada envio para a `main`. No repositório, em Settings > Pages, a origem precisa ser "GitHub Actions".

- O agendador do GitHub atrasa horas. Por isso, cada execução agenda a próxima: o job `proxima` espera 30 minutos no ambiente `intervalo` (Settings > Environments, "Wait timer") e chama o fluxo de novo. Para parar, desative o fluxo na aba Actions.
- 30 minutos é o ritmo em que o ransomware.live renova os dados. Não diminua: consultas mais frequentes ferem os termos deles.
- Se uma fonte falhar, o site mantém os últimos dados bons dela. Depois de 2 horas sem atualização, a página avisa.
- O CISO Advisor recusa acessos vindos do GitHub (erro 403), então as notícias dele só aparecem na versão local.
- O GitHub desliga tarefas agendadas de repositórios públicos após 60 dias sem atividade. Ele manda um e-mail antes; basta reativar na aba Actions.

### Regras do ransomware.live

Resumo dos [termos](https://www.ransomware.live/t&c) lidos em 30/12/2026:

- Uso **não comercial** é livre, com crédito e link visíveis. Uso comercial, incluindo anúncios, exige autorização por escrito.
- Não pode republicar os dados brutos. Por isso o site público leva nomes só dos 100 casos mais recentes e dos brasileiros (`versaoPublica`, em `coletor/normalizar.js`).
- Não pode usar os dados para oferecer serviços às vítimas.

## Créditos

- Casos: [Ransomware.live](https://www.ransomware.live).
- Falhas: [CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) e [Programa CVE](https://www.cve.org).
- Contornos dos países: Natural Earth, via [world-atlas](https://github.com/topojson/world-atlas).
- Códigos e centros dos países (`src/paises.json`): [mledoze/countries](https://github.com/mledoze/countries), licença ODbL 1.0.
