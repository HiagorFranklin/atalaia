// Contas sobre os casos, sem tocar na tela.

export const contar = (casos, campo) => {
  const m = new Map();
  for (const c of casos) if (c[campo]) m.set(c[campo], (m.get(c[campo]) ?? 0) + 1);
  return m;
};

export const inicioDoDia = (t) => new Date(t).setHours(0, 0, 0, 0);

/** Os últimos `n` dias no fuso de quem vê, do mais antigo ao mais novo. */
export function ultimosDias(agora, n = 30) {
  const d = new Date(inicioDoDia(agora));
  return Array.from({ length: n }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - (n - 1 - i)).getTime());
}

export const filtrar = (casos, { pais, grupo, setor, dia, ate }) => casos.filter((c) =>
  (!pais || c.pais === pais) && (!grupo || c.grupo === grupo) && (!setor || c.setor === setor)
  && (!dia || inicioDoDia(c.t) === dia) && (!ate || c.t <= ate));

/** Pares de vítimas seguidas do mesmo grupo em países diferentes, em ordem de tempo. */
export function saltos(casos) {
  const ultimo = new Map();
  const pares = [];
  for (const c of [...casos].sort((a, b) => a.t - b.t)) {
    if (!c.pais) continue;
    const antes = ultimo.get(c.grupo);
    if (antes && antes !== c.pais) pares.push({ t: c.t, de: antes, para: c.pais, grupo: c.grupo });
    ultimo.set(c.grupo, c.pais);
  }
  return pares;
}

/** Identifica um caso mesmo quando o nome não vem na versão pública. */
export const chaveCaso = (c) => `${c.grupo}|${c.t}`;

/**
 * Fila do "agora" no mapa: os casos das últimas 24 horas em ordem de chegada.
 * Com menos de 5, usa os 20 mais recentes. `de` é o país da vítima anterior do mesmo grupo.
 */
export function filaRecente(casos, agora) {
  const ordem = casos.filter((c) => c.pais && c.t <= agora).sort((a, b) => a.t - b.t);
  const ultimo = new Map();
  const comOrigem = ordem.map((c) => {
    const de = ultimo.get(c.grupo); ultimo.set(c.grupo, c.pais);
    return { ...c, de: de && de !== c.pais ? de : null };
  });
  const doDia = comOrigem.filter((c) => c.t > agora - 86_400_000);
  return doDia.length >= 5 ? { doDia: true, casos: doDia } : { doDia: false, casos: comOrigem.slice(-20) };
}

/* ---------- Análises ---------- */

const DIA_MS = 86_400_000;
export const SEMANA = 7 * DIA_MS;

/** Casos de um período de 7 dias: 0 é o que termina agora, 1 é o anterior, e assim por diante. */
export const periodo = (casos, agora, n = 0) =>
  casos.filter((c) => c.t > agora - (n + 1) * SEMANA && c.t <= agora - n * SEMANA);

/** Total acumulado ao longo de um período de 7 dias, em passos iguais, começando do zero. */
export function acumulado(casos, agora, n = 0, passos = 56) {
  const inicio = agora - (n + 1) * SEMANA;
  const r = Array(passos + 1).fill(0);
  for (const c of periodo(casos, agora, n)) r[Math.max(1, Math.ceil(((c.t - inicio) / SEMANA) * passos))]++;
  for (let i = 1; i <= passos; i++) r[i] += r[i - 1];
  return r;
}

/** Quem mais subiu entre os 7 dias anteriores e os últimos 7. `estreia`: nenhum caso antes disso nos dados. */
export function altas(casos, agora, campo, quantos = 6) {
  const antes = contar(periodo(casos, agora, 1), campo);
  const antigos = contar(casos.filter((c) => c.t <= agora - SEMANA), campo);
  return [...contar(periodo(casos, agora), campo)]
    .map(([chave, n]) => ({ chave, agora: n, antes: antes.get(chave) ?? 0, estreia: !antigos.has(chave) }))
    .filter((x) => x.agora > x.antes)
    .sort((a, b) => (b.agora - b.antes) - (a.agora - a.antes) || b.agora - a.agora)
    .slice(0, quantos);
}

/** Casos por dia da semana (0 é domingo) e hora, em 4 semanas exatas, com o grupo que mais pesou em cada célula. */
export function calor(casos, agora) {
  const celulas = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => []));
  for (const c of casos) {
    if (c.t <= agora - 4 * SEMANA || c.t > agora) continue;
    const d = new Date(c.t);
    celulas[d.getDay()][d.getHours()].push(c);
  }
  return celulas.map((linha) => linha.map((l) => {
    const [grupo, n] = [...contar(l, 'grupo')].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    return { n: l.length, grupo, doGrupo: n };
  }));
}

/** Que setores cada grupo atinge, em porcentagem dos casos dele com setor informado. */
export function perfil(casos, nGrupos = 8, nSetores = 8) {
  const topo = (campo, l, n) => [...contar(l, campo)].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  const comSetor = casos.filter((c) => c.setor);
  const setores = topo('setor', comSetor, nSetores);
  const grupos = topo('grupo', comSetor, nGrupos).map((grupo) => {
    const dele = comSetor.filter((c) => c.grupo === grupo);
    const por = contar(dele, 'setor');
    return { grupo, total: dele.length, celulas: setores.map((setor) => ({ setor, n: por.get(setor) ?? 0, parte: (por.get(setor) ?? 0) / dele.length })) };
  });
  return { setores, grupos };
}

/** Ponto da Terra com o Sol a pino, em graus. Precisão de cerca de 1 grau, suficiente para a sombra da noite. */
export function solAPino(t) {
  const rad = Math.PI / 180;
  const n = t / DIA_MS - 10957.5; // dias desde 1/1/2000 ao meio-dia UTC
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = (357.528 + 0.9856003 * n) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = 23.439 * rad;
  const lat = Math.asin(Math.sin(eps) * Math.sin(lambda)) / rad;
  const ar = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / rad;
  const sideral = (280.46062 + 360.98564737 * n) % 360;
  return [((ar - sideral + 540) % 360 + 360) % 360 - 180, lat];
}
