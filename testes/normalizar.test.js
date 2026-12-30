import test from 'node:test';
import assert from 'node:assert/strict';
import { anosDaJanela, juntarCasos, limparNome, normalizarCasos, normalizarFalhas, notaCvss, versaoPublica } from '../coletor/normalizar.js';

const AGORA = Date.parse('2026-12-30T12:00:00Z');
const v = (o) => ({ post_title: 'Empresa', group_name: 'g', discovered: '2026-12-29T10:00:00+00:00', country: 'BR', activity: 'Education', ...o });

test('mantém só casos dos últimos 30 dias, do mais novo ao mais antigo', () => {
  const r = normalizarCasos([
    v({ post_title: 'A', discovered: '2026-12-10T00:00:00+00:00' }),
    v({ post_title: 'B' }),
    v({ post_title: 'velho', discovered: '2026-11-01T00:00:00+00:00' }),
    v({ post_title: 'futuro', discovered: '2027-01-02T00:00:00+00:00' }),
    v({ post_title: 'sem data', discovered: null }),
  ], AGORA);
  assert.deepEqual(r.map((c) => c.nome), ['B', 'A']);
});

test('país vazio ou inválido vira null e setor é traduzido', () => {
  const [a, b] = normalizarCasos([v({ post_title: 'A', country: '' }), v({ post_title: 'B', country: 'br', activity: 'Not Found' })], AGORA);
  assert.deepEqual([a.pais, a.setor], [null, 'Educação']);
  assert.deepEqual([b.pais, b.setor], ['BR', null]);
});

test('remove repetidos e não vaza descrição nem link do grupo', () => {
  const r = normalizarCasos([v({ description: 'x', post_url: 'http://x.onion' }), v({ post_title: 'EMPRESA' })], AGORA);
  assert.equal(r.length, 1);
  assert.deepEqual(Object.keys(r[0]).sort(), ['grupo', 'nome', 'pais', 'setor', 't']);
});

test('na virada do ano a janela cobre dois arquivos, sem repetir casos', () => {
  const janeiro = Date.parse('2027-01-10T12:00:00Z');
  assert.deepEqual(anosDaJanela(janeiro), [2026, 2027]);
  assert.deepEqual(anosDaJanela(AGORA), [2026]);
  const c = (nome, t) => ({ nome, grupo: 'g', t: Date.parse(t) });
  const r = juntarCasos([[c('A', '2026-12-20T00:00:00Z'), c('velho', '2026-12-01T00:00:00Z')], [c('B', '2027-01-05T00:00:00Z'), c('a', '2027-01-06T00:00:00Z')]], janeiro);
  assert.deepEqual(r.map((x) => x.nome), ['a', 'B']);
});

test('nome da vítima sai sem código de acesso nem link dos criminosos', () => {
  const casos = {
    'ACME Texas USA ( Access Code-ABC123 )': 'ACME Texas USA',
    'ACME [password: hunter22]': 'ACME',
    'dmf.med.sa / sample:https://temp.sh/abc/prova.rar': 'dmf.med.sa',
    'https://www.esmt.com.tw/en': 'www.esmt.com.tw',
    'ESMT (https://www.esmt.com.tw/en)': 'ESMT (www.esmt.com.tw)',
    'https://t.me/grupo': '',
    'ACME abcdefgh234567.onion/x': 'ACME',
    'Access Health Louisiana': 'Access Health Louisiana',
    'Full Access: Jerusalem': 'Full Access: Jerusalem',
    'Black & Decker (UK)': 'Black & Decker (UK)',
  };
  for (const [antes, depois] of Object.entries(casos)) assert.equal(limparNome(antes), depois);
});

test('versão pública só mantém nomes recentes e brasileiros', () => {
  const casos = Array.from({ length: 150 }, (_, i) => ({ nome: `n${i}`, pais: i === 140 ? 'BR' : 'US', grupo: 'g', t: -i }));
  const r = versaoPublica(casos);
  assert.equal(r.length, 150);
  assert.equal(r.filter((c) => c.nome).length, 101);
  assert.equal(r[140].nome, 'n140');
  assert.equal(casos[120].nome, 'n120');
});

test('resposta em formato errado gera erro em vez de lista vazia', () => {
  assert.throws(() => normalizarCasos({ erro: 1 }, AGORA));
  assert.throws(() => normalizarFalhas({}, AGORA));
});

test('falhas: corta as antigas e não repete a marca no produto', () => {
  const f = (o) => ({ cveID: 'CVE-2026-0001', vendorProject: 'Cisco', product: 'Cisco IOS', dateAdded: '2026-12-20', knownRansomwareCampaignUse: 'Known', ...o });
  const r = normalizarFalhas({ vulnerabilities: [f(), f({ cveID: 'CVE-2020-0002', dateAdded: '2026-01-01' })] }, AGORA);
  assert.equal(r.length, 1);
  assert.equal(r[0].produto, 'Cisco IOS');
  assert.equal(r[0].ransomware, true);
});

test('nota CVSS: pega a maior entre as publicadas', () => {
  const r = { containers: { cna: { metrics: [{ cvssV3_1: { baseScore: 7.5 } }] }, adp: [{ metrics: [{ cvssV3_1: { baseScore: 9.8 } }, { other: {} }] }] } };
  assert.equal(notaCvss(r), 9.8);
  assert.equal(notaCvss({}), null);
});
