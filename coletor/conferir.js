// Última barreira antes de publicar: falha se faltar dado ou se nomes demais forem para o site público.
import { readFile } from 'node:fs/promises';
import { NOMES_RECENTES } from './normalizar.js';

const ler = async (nome) => JSON.parse(await readFile(new URL(`../public/dados/${nome}.json`, import.meta.url), 'utf8'));
const erros = [];
const exigir = (certo, texto) => { if (!certo) erros.push(texto); };

try {
  const [{ casos }, { falhas }, { noticias }] = await Promise.all(['casos', 'falhas', 'noticias'].map(ler));
  exigir(casos.length > 0, 'nenhum caso');
  exigir(falhas.length > 0, 'nenhuma falha');
  exigir(noticias.length > 0, 'nenhuma notícia');
  exigir(casos.every((c, i) => c.nome === null || i < NOMES_RECENTES || c.pais === 'BR'), 'há nomes que não deveriam ir para o site público (rode a coleta com VIGILIA_PUBLICO=1)');
  exigir(casos.every((c) => !/access code|\.onion|https?:|t\.me\/|password\s*[:=]/i.test(c.nome ?? '')), 'há nome com link ou código dos criminosos');
  exigir(casos.every((c) => Object.keys(c).every((k) => ['t', 'nome', 'grupo', 'pais', 'setor'].includes(k))), 'há campos inesperados nos casos');
} catch (erro) {
  erros.push(erro.message);
}

if (erros.length) {
  console.error(`Publicação barrada: ${erros.join('; ')}`);
  process.exitCode = 1;
} else console.log('Dados conferidos.');
