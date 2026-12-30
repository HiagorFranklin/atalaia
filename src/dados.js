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
