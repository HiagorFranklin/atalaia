import test from 'node:test';
import assert from 'node:assert/strict';
import { contar, filtrar, inicioDoDia, saltos, ultimosDias } from '../src/dados.js';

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
