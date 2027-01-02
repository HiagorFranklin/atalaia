import test from 'node:test';
import assert from 'node:assert/strict';
import { acumulado, altas, calor, filaRecente, contar, filtrar, perfil, solAPino, inicioDoDia, saltos, ultimosDias } from '../src/dados.js';

const c = (t, grupo, pais) => ({ t, grupo, pais, nome: `${grupo}${t}` });

test('saltos ligam só vítimas seguidas do mesmo grupo em países diferentes', () => {
  const r = saltos([c(4, 'a', 'FR'), c(1, 'a', 'BR'), c(2, 'b', 'US'), c(3, 'a', 'BR'), c(5, 'a', null), c(6, 'a', 'IT')]);
  assert.deepEqual(r.map((s) => [s.de, s.para]), [['BR', 'FR'], ['FR', 'IT']]);
});

test('últimos dias: 30 dias seguidos terminando hoje', () => {
  const agora = new Date(2026, 11, 30, 15).getTime();
  const d = ultimosDias(agora);
  assert.equal(d.length, 30);
  assert.equal(d.at(-1), inicioDoDia(agora));
  assert.equal(new Date(d[0]).getDate(), 1);
});

test('filtros se somam e contagem ignora país vazio', () => {
  const l = [c(1, 'a', 'BR'), c(2, 'a', 'US'), c(3, 'b', 'BR'), c(4, 'b', null)];
  assert.equal(filtrar(l, { pais: 'BR', grupo: 'a' }).length, 1);
  assert.equal(filtrar(l, { ate: 2 }).length, 2);
  assert.deepEqual([...contar(l, 'pais')], [['BR', 2], ['US', 1]]);
});

const DIA = 86_400_000;
const AGORA = new Date(2026, 11, 30, 15, 30).getTime();
const v = (diasAtras, grupo, setor = null, pais = 'US') => ({ t: AGORA - diasAtras * DIA, grupo, setor, pais });

test('acumulado soma só o período e termina no total', () => {
  const l = [v(0, 'a'), v(3, 'a'), v(6.9, 'a'), v(7, 'a'), v(8, 'b'), v(20, 'b')];
  const agora = acumulado(l, AGORA); const antes = acumulado(l, AGORA, 1);
  assert.equal(agora.length, 57);
  assert.equal(agora[0], 0);
  assert.equal(agora.at(-1), 3);
  assert.equal(antes.at(-1), 2);
  assert.ok(agora.every((n, i) => !i || n >= agora[i - 1]));
});

test('altas: só quem subiu, com estreia para quem não tinha nenhum caso antes', () => {
  const l = [v(1, 'novo'), v(2, 'novo'), v(1, 'volta'), v(20, 'volta'), v(1, 'cai'), v(8, 'cai'), v(9, 'cai'), v(1, 'igual'), v(8, 'igual')];
  const r = altas(l, AGORA, 'grupo');
  assert.deepEqual(r.map((x) => [x.chave, x.antes, x.agora, x.estreia]), [['novo', 0, 2, true], ['volta', 0, 1, false]]);
});

test('calor: 4 semanas exatas, com o grupo que mais pesou', () => {
  const l = [v(0, 'a'), v(7, 'a'), v(14, 'b'), v(28, 'c'), v(29, 'c')];
  const m = calor(l, AGORA);
  assert.deepEqual(m[new Date(AGORA).getDay()][15], { n: 3, grupo: 'a', doGrupo: 2 });
  assert.equal(m.flat().reduce((s, c) => s + c.n, 0), 3);
});

test('perfil: porcentagem sobre os casos com setor informado', () => {
  const r = perfil([v(1, 'a', 'Saúde'), v(1, 'a', 'Saúde'), v(1, 'a', 'Varejo'), v(1, 'a'), v(1, 'b')]);
  assert.deepEqual(r.setores, ['Saúde', 'Varejo']);
  assert.equal(r.grupos.length, 1);
  assert.equal(r.grupos[0].total, 3);
  assert.equal(r.grupos[0].celulas[1].parte, 1 / 3);
});

test('Sol a pino: solstícios, equinócio e meio-dia em Greenwich', () => {
  const [lon, lat] = solAPino(Date.parse('2026-06-21T12:00:00Z'));
  assert.ok(Math.abs(lat - 23.4) < 0.3 && Math.abs(lon) < 1.5, `${lon} ${lat}`);
  assert.ok(Math.abs(solAPino(Date.parse('2026-12-21T12:00:00Z'))[1] + 23.4) < 0.3);
  const [l2, a2] = solAPino(Date.parse('2026-03-20T18:00:00Z'));
  assert.ok(Math.abs(a2) < 0.6 && Math.abs(l2 + 90) < 3, `${l2} ${a2}`);
});

test('fila recente: último dia em ordem, com a origem do mesmo grupo', () => {
  const l = [v(0.1, 'a', null, 'FR'), v(0.2, 'b', null, 'US'), v(0.3, 'a', null, 'BR'), v(0.4, 'b', null, 'US'), v(0.5, 'c', null, 'IT'), v(3, 'a', null, 'JP'), v(0.6, 'd', null, null)];
  const r = filaRecente(l, AGORA);
  assert.equal(r.doDia, true);
  assert.deepEqual(r.casos.map((c) => [c.pais, c.de]), [['IT', null], ['US', null], ['BR', 'JP'], ['US', null], ['FR', 'BR']]);
  const pouco = filaRecente(l.slice(4), AGORA);
  assert.equal(pouco.doDia, false);
  assert.deepEqual(pouco.casos.map((c) => c.pais), ['JP', 'IT']);
});
