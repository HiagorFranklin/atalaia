// Baixa as fontes públicas e grava arquivos pequenos em public/dados.
// Se uma fonte falhar, o último arquivo bom dela continua valendo.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { FEEDS, juntarNoticias, lerFeed } from './noticias.js';
import { anosDaJanela, juntarCasos, normalizarCasos, normalizarFalhas, notaCvss, versaoPublica } from './normalizar.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = path.join(RAIZ, 'public', 'dados');
const CACHE = path.join(RAIZ, '.cache');
const VITIMAS = 'https://data.ransomware.live';
const CISA = 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json';
const MITRE = 'https://cveawg.mitre.org/api/cve/';
const PUBLICO = process.env.ATALAIA_PUBLICO === '1'; // ligado só na publicação
const INTERVALO_MIN = 30 * 60_000; // a fonte só renova os dados a cada 30 minutos
const ESPERA_429 = 5 * 60_000;
const CABECALHOS = { 'user-agent': 'painel-de-ameacas/0.1', accept: 'application/json' };

const lerJson = async (arq, padrao) => {
  try { return JSON.parse(await readFile(arq, 'utf8')); } catch { return padrao; }
};

// Grava num temporário e troca, para a página nunca ler um arquivo pela metade.
const gravarJson = async (arq, dado) => {
  await mkdir(path.dirname(arq), { recursive: true });
  await writeFile(`${arq}.tmp`, JSON.stringify(dado));
  await rename(`${arq}.tmp`, arq);
};

const ausentePermitido = (url) => url.startsWith(VITIMAS);

const baixar = async (url, { etag, limite = 90_000, tipo = 'json' } = {}) => {
  const r = await fetch(url, {
    headers: { ...CABECALHOS, ...(tipo === 'text' && { accept: 'application/rss+xml, application/xml, text/xml' }), ...(etag && { 'if-none-match': etag }) },
    signal: AbortSignal.timeout(limite),
    redirect: ausentePermitido(url) ? 'manual' : 'follow',
  });
  if (r.status === 304) return { igual: true };
  // Na virada do ano, o arquivo novo ainda não existe e a fonte redireciona ou responde 404.
  if (ausentePermitido(url) && (r.status === 302 || r.status === 404)) return { ausente: true };
  if (!r.ok) {
    const erro = new Error(`${new URL(url).host} respondeu ${r.status}`);
    const espera = Number(r.headers.get('retry-after'));
    if (r.status === 429) erro.esperarMs = Math.max(ESPERA_429, (espera || 0) * 1000);
    throw erro;
  }
  return { dado: await r[tipo](), etag: r.headers.get('etag') };
};

// A fonte separa as vítimas por ano. Cada arquivo só é baixado de novo quando mudou na origem.
async function vitimasDoAno(ano, agora) {
  const arq = path.join(CACHE, `vitimas-${ano}.json`);
  const guardado = await lerJson(arq, {});
  if (agora < (guardado.liberadoEm ?? 0)) return guardado.casos ?? null;
  try {
    const r = await baixar(`${VITIMAS}/${ano}-victims.json`, { etag: guardado.casos ? guardado.etag : null });
    const casos = r.ausente ? [] : r.igual ? guardado.casos : normalizarCasos(r.dado, agora);
    await gravarJson(arq, { etag: r.igual ? guardado.etag : r.etag, casos, verificadoEm: agora, liberadoEm: agora + INTERVALO_MIN });
    return casos;
  } catch (erro) {
    if (erro.esperarMs) await gravarJson(arq, { ...guardado, liberadoEm: agora + erro.esperarMs });
    throw erro;
  }
}

async function coletarCasos() {
  const agora = Date.now();
  const partes = [];
  for (const ano of anosDaJanela(agora)) partes.push(await vitimasDoAno(ano, agora));
  if (partes.includes(null)) throw new Error('aguardando o limite de consultas da fonte');
  const casos = juntarCasos(partes, agora);
  if (!casos.length) throw new Error('nenhum caso recente na resposta');
  const { verificadoEm } = await lerJson(path.join(CACHE, `vitimas-${new Date(agora).getUTCFullYear()}.json`), {});
  await gravarJson(path.join(SAIDA, 'casos.json'), { verificadoEm, casos: PUBLICO ? versaoPublica(casos) : casos });
  return `${casos.length} casos${PUBLICO ? ', versão pública' : ''}`;
}

async function coletarFalhas() {
  const { dado } = await baixar(CISA);
  const falhas = normalizarFalhas(dado);
  const arqNotas = path.join(CACHE, 'notas.json');
  const notas = await lerJson(arqNotas, {});
  const fila = falhas.filter((f) => notas[f.id] == null);
  const trabalhar = async () => {
    for (let f = fila.shift(); f; f = fila.shift()) {
      try { notas[f.id] = notaCvss((await baixar(MITRE + f.id, { limite: 15_000 })).dado); }
      catch { /* sem nota por enquanto; tenta na próxima coleta */ }
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabalhar));
  for (const f of falhas) f.nota = notas[f.id] ?? null;
  await gravarJson(path.join(SAIDA, 'falhas.json'), { verificadoEm: Date.now(), falhas });
  await gravarJson(arqNotas, notas);
  return `${falhas.length} falhas`;
}

async function coletarNoticias() {
  const arq = path.join(SAIDA, 'noticias.json');
  const resultados = await Promise.all(FEEDS.map(async (feed) => {
    try {
      const { dado } = await baixar(feed.url, { limite: 25_000, tipo: 'text' });
      return { feed, noticias: lerFeed(dado, feed) };
    } catch (erro) {
      console.error(`[coleta] notícias, ${feed.fonte}: ${erro.message}`);
      return { feed, noticias: null };
    }
  }));
  const ok = resultados.filter((r) => r.noticias).length;
  if (!ok) throw new Error('nenhum feed respondeu');
  const anterior = await lerJson(arq, { noticias: [] });
  const noticias = juntarNoticias(resultados, anterior.noticias);
  await gravarJson(arq, { verificadoEm: Date.now(), noticias });
  return `${noticias.length} notícias de ${ok}/${FEEDS.length} fontes`;
}

export async function coletar() {
  const nomes = ['ransomware.live', 'CISA', 'notícias'];
  const res = await Promise.allSettled([coletarCasos(), coletarFalhas(), coletarNoticias()]);
  res.forEach((r, i) => {
    if (r.status === 'fulfilled') console.log(`[coleta] ${nomes[i]}: ${r.value}`);
    else console.error(`[coleta] ${nomes[i]} falhou: ${r.reason.message}`);
  });
  return res.every((r) => r.status === 'fulfilled');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = (await coletar()) ? 0 : 1;
}
