// Mapa plano: cada ponto é um caso, sorteado dentro do país (as fontes só informam o país).
import { geoCircle, geoGraticule, geoMercator, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom as criarZoom, zoomIdentity } from 'd3-zoom';
import { solAPino } from './dados.js';
import { calorDoPais, COR, costa, divisas, FAROL, formaPorIso, porIso, terras } from './geo.js';

const DIA_MS = 86_400_000;
const LARGURA = 1000; // mundo em coordenadas de base; o zoom cuida da escala
const projecao = geoMercator().scale(LARGURA / (2 * Math.PI)).translate([LARGURA / 2, LARGURA / 2]).clipExtent([[0, 0], [LARGURA, LARGURA]]);
const caminho = geoPath(projecao);
const p2d = (forma) => new Path2D(caminho(forma) ?? '');
const TERRA = p2d({ type: 'FeatureCollection', features: terras });
const DIVISAS = p2d(divisas);
const COSTA = p2d(costa);
const GRADE = p2d(geoGraticule().step([15, 15]).extent([[-180, -75], [180, 80]])());
const formas = new Map([...formaPorIso].map(([iso, f]) => [iso, p2d(f)]));
const centro = (iso) => { const p = porIso.get(iso); return p ? projecao([p.lon, p.lat]) : null; };

/** Lado noturno da Terra agora, em três faixas: pôr do sol, crepúsculo e noite fechada. */
const noite = (t) => {
  const [lon, lat] = solAPino(t);
  return [90, 84, 78].map((raio) => p2d(geoCircle().center([lon + 180, -lat]).radius(raio)()));
};

const testador = document.createElement('canvas').getContext('2d');

/** Maior pedaço do país: evita espalhar casos dos EUA pelo Havaí ou da França pela Guiana. */
const principais = new Map();
function principal(iso) {
  if (!principais.has(iso)) {
    const g = formaPorIso.get(iso)?.geometry;
    let maior = null;
    for (const c of g?.type === 'MultiPolygon' ? g.coordinates : g ? [g.coordinates] : []) {
      const forma = { type: 'Polygon', coordinates: c };
      const area = caminho.area(forma);
      if (!maior || area > maior.area) maior = { area, caixa: caminho.bounds(forma), traco: p2d(forma) };
    }
    principais.set(iso, maior);
  }
  return principais.get(iso);
}

const TORRE = projecao([FAROL.lon, FAROL.lat]);
const VOLTA = 2 * Math.PI;
const RASTRO_LUZ = 1.05; // abertura da luz do farol, em radianos

/** Sorteio fixo: o mesmo caso cai sempre no mesmo lugar. */
const lugares = new Map();
function lugar(caso) {
  const chave = `${caso.pais}|${caso.grupo}|${caso.t}`;
  if (lugares.has(chave)) return lugares.get(chave);
  let h = 2166136261;
  for (let i = 0; i < chave.length; i++) h = Math.imul(h ^ chave.charCodeAt(i), 16777619);
  const sorteio = () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let ponto = centro(caso.pais);
  const alvo = principal(caso.pais);
  if (alvo) {
    const [[x0, y0], [x1, y1]] = alvo.caixa;
    for (let i = 0; i < 40; i++) {
      const x = x0 + sorteio() * (x1 - x0); const y = y0 + sorteio() * (y1 - y0);
      if (testador.isPointInPath(alvo.traco, x, y)) { ponto = [x, y]; break; }
    }
  }
  lugares.set(chave, ponto);
  return ponto;
}

/** O mesmo lugar em longitude e latitude, para o globo. */
export const lugarGeo = (caso) => { const p = caso.pais && lugar(caso); return p ? projecao.invert(p) : null; };

function brilho(cor, raio) {
  const c = document.createElement('canvas');
  c.width = c.height = raio * 2;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(raio, raio, 0, raio, raio, raio);
  g.addColorStop(0, '#fff3d0'); g.addColorStop(0.16, cor); g.addColorStop(0.38, `${cor}66`); g.addColorStop(1, `${cor}00`);
  x.fillStyle = g; x.fillRect(0, 0, raio * 2, raio * 2);
  return c;
}

export function criarMapa(palco, { aoEscolherPais, reduzido, livre }) {
  const camadas = ['base', 'pontos', 'anima'].map(() => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    palco.append(c);
    return c.getContext('2d');
  });
  const [base, pontos, anima] = camadas;
  const tela = anima.canvas;
  const halo = brilho(COR.caso, 32);
  const haloRecente = brilho(COR.recente, 32);
  const haloFarol = brilho(COR.destaque, 32);

  let w = 0; let h = 0; let dpr = 1;
  let t = zoomIdentity;
  let casos = []; let agora = Date.now();
  let contagens = new Map(); let nomear = (x) => x;
  let sombra = noite(Date.now());
  let destaque = null; // caso anunciado agora: anel no ponto e nome ao lado
  let selecionado = null; let rastro = []; let vivos = []; let ondas = [];
  let parado = false;
  // Casos em ordem de ângulo a partir da torre: a luz acende cada um quando passa por ele
  let noCirculo = []; let circuloVelho = true; let anguloAntes = null; let acesos = [];
  let quentes = []; // países com mais casos, que respiram como brasa
  const arrumarCirculo = () => {
    circuloVelho = false;
    noCirculo = casos.filter((c) => c.pais && lugar(c)).map((c) => {
      const p = lugar(c);
      return { p, novo: agora - c.t < DIA_MS, ang: (Math.atan2(p[1] - TORRE[1], p[0] - TORRE[0]) + VOLTA) % VOLTA };
    }).sort((a, b) => a.ang - b.ang);
  };
  let baseAgendada = 0;
  const agendarBase = () => { baseAgendada ||= setTimeout(() => { baseAgendada = 0; desenharBase(); }, 180); };
  const paraTela = ([x, y]) => [t.applyX(x), t.applyY(y)];

  const desenharBase = () => {
    base.setTransform(1, 0, 0, 1, 0, 0);
    base.fillStyle = COR.mar;
    base.fillRect(0, 0, base.canvas.width, base.canvas.height);
    base.setTransform(dpr * t.k, 0, 0, dpr * t.k, dpr * t.x, dpr * t.y);
    const px = 1 / t.k;
    base.strokeStyle = COR.grade; base.lineWidth = px; base.stroke(GRADE);
    base.fillStyle = COR.terra; base.fill(TERRA);
    const maisCasos = Math.max(1, ...contagens.values());
    for (const [iso, n] of contagens) { const f = formas.get(iso); if (f) { base.fillStyle = calorDoPais(n, maisCasos); base.fill(f); } }
    const sel = formas.get(selecionado);
    if (sel) { base.fillStyle = COR.escolhido; base.fill(sel); }
    base.fillStyle = COR.noite;
    for (const faixa of sombra) base.fill(faixa);
    base.strokeStyle = COR.divisa; base.lineWidth = 0.7 * px; base.stroke(DIVISAS);
    base.strokeStyle = COR.aura; for (const larga of [9, 4.5]) { base.lineWidth = larga * px; base.stroke(COSTA); }
    base.strokeStyle = COR.costa; base.lineWidth = 0.9 * px; base.stroke(COSTA);
    base.strokeStyle = COR.destaque;
    base.lineWidth = 1.3 * px; base.stroke(formas.get('BR'));
    if (sel) { base.lineWidth = 1.8 * px; base.stroke(sel); }
  };

  const curva = (a, b) => {
    const [x0, y0] = paraTela(a); const [x1, y1] = paraTela(b);
    const d = Math.hypot(x1 - x0, y1 - y0);
    return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 - d * 0.28 };
  };

  const desenharPontos = () => {
    const c = pontos;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    if (rastro.length) {
      c.strokeStyle = COR.traco; c.globalAlpha = 0.5; c.lineWidth = 1; c.setLineDash([2, 3]);
      for (const [de, para] of rastro) {
        const k = curva(centro(de), centro(para));
        c.beginPath(); c.moveTo(k.x0, k.y0); c.quadraticCurveTo(k.cx, k.cy, k.x1, k.y1); c.stroke();
      }
      c.setLineDash([]);
    }
    // Clarão do país, proporcional ao número de casos
    const max = Math.max(1, ...contagens.values());
    const zoomSuave = (t.k * LARGURA / 1650) ** 0.45;
    for (const [iso, n] of contagens) {
      const p = centro(iso); if (!p) continue;
      const [x, y] = paraTela(p); const r = (7 + 44 * Math.sqrt(n / max)) * zoomSuave;
      c.globalAlpha = 0.6; c.drawImage(halo, x - r, y - r, r * 2, r * 2);
    }
    c.globalAlpha = 0.85;
    const r = 5.2 * zoomSuave;
    for (const caso of casos) {
      const p = caso.pais && lugar(caso); if (!p) continue;
      const [x, y] = paraTela(p);
      if (x < -r || y < -r || x > w + r || y > h + r) continue;
      const novo = agora - caso.t < DIA_MS; const q = novo ? r * 1.7 : r;
      c.drawImage(novo ? haloRecente : halo, x - q, y - q, q * 2, q * 2);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    desenharNomes(c);
  };

  const desenharNomes = (c) => {
    const area = livre();
    const ordem = [...new Set([selecionado, 'BR', ...[...contagens].sort((a, b) => b[1] - a[1]).map(([iso]) => iso)])].filter((iso) => contagens.has(iso)).slice(0, t.k > 3 ? 40 : 18);
    const usados = [];
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (const iso of ordem) {
      const p = centro(iso); if (!p) continue;
      const forte = iso === 'BR' || iso === selecionado;
      const [x, y0] = paraTela(p); const y = y0 + 22;
      c.font = `${forte ? 700 : 600} ${forte ? 17 : 14}px "Sofia Sans Condensed Variable", sans-serif`;
      const texto = `${nomear(iso)} ${contagens.get(iso).toLocaleString('pt-BR')}`;
      const m = c.measureText(texto).width / 2 + 5;
      if (x - m < area.x || x + m > area.x + area.w || y < area.y + 14 || y > area.y + area.h) continue;
      if (usados.some((u) => Math.abs(u.x - x) < u.m + m && Math.abs(u.y - y) < 17)) continue;
      usados.push({ x, y, m });
      c.strokeStyle = COR.mar; c.lineWidth = 4; c.strokeText(texto, x, y);
      c.fillStyle = forte ? COR.destaque : COR.papel; c.fillText(texto, x, y);
    }
  };

  const desenharTudo = () => { desenharBase(); desenharPontos(); };

  const desenharDestaque = (c, hora) => {
    const { p, texto, inicio, dura, cor, area, nova } = destaque;
    const f = (hora - inicio) / dura; if (f >= 1) return false;
    const [x, y] = paraTela(p);
    if (x < area.x || x > area.x + area.w || y < area.y - 20 || y > area.y + area.h + 30) return true;
    const some = Math.min(1, f / 0.06, (1 - f) / 0.12);
    // Coluna de luz que sobe do ponto
    const alto = (nova ? 230 : 130) * (1 - (1 - Math.min(1, f / 0.12)) ** 3);
    const luz = c.createLinearGradient(0, y, 0, y - alto);
    luz.addColorStop(0, cor); luz.addColorStop(1, `${cor}00`);
    c.globalCompositeOperation = 'lighter'; c.fillStyle = luz;
    for (const [larga, forca] of [[nova ? 30 : 18, 0.16], [nova ? 10 : 6, 0.35], [2, 0.95]]) { c.globalAlpha = some * forca; c.fillRect(x - larga / 2, y - alto, larga, alto); }
    const clarao = (nova ? 62 : 38) * (1 + 0.14 * Math.sin(hora / 170));
    c.globalAlpha = some * 0.9; c.drawImage(nova ? haloFarol : haloRecente, x - clarao, y - clarao, clarao * 2, clarao * 2);
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = cor; c.fillStyle = cor;
    for (const atraso of nova ? [0, 0.12, 0.24, 0.36] : [0, 0.14]) {
      const g = (f - atraso) / 0.5; if (g <= 0 || g >= 1) continue;
      c.globalAlpha = 1 - g; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 5 + (nova ? 110 : 48) * (1 - (1 - g) ** 3), 0, 7); c.stroke();
    }
    c.globalAlpha = some; c.lineWidth = 1.5;
    c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill();
    c.beginPath(); c.arc(x, y, 7.5, 0, 7); c.stroke();
    if (texto) {
      c.font = '650 15px "Sofia Sans Condensed Variable", sans-serif'; c.textAlign = 'left';
      const m = c.measureText(texto).width + 16;
      const tx = Math.max(area.x, Math.min(area.x + area.w - m, x - m / 2)); const ty = y - 44 < area.y - 40 ? y + 16 : y - 42;
      c.beginPath(); c.moveTo(x, ty > y ? y + 8 : y - 8); c.lineTo(x, ty > y ? ty : ty + 24); c.stroke();
      c.fillRect(tx, ty, m, 24); c.fillStyle = COR.fundo; c.fillText(texto, tx + 8, ty + 17);
    }
    c.globalAlpha = 1;
    return true;
  };

  /** A luz do farol e os casos que ela acende. É só efeito: não traz dado novo. */
  const desenharFarol = (c, hora) => {
    if (circuloVelho) arrumarCirculo();
    const ang = ((hora % FAROL.volta) / FAROL.volta) * VOLTA;
    const [x, y] = paraTela(TORRE);
    const longe = Math.hypot(Math.max(Math.abs(x), Math.abs(w - x)), Math.max(Math.abs(y), Math.abs(h - y)));
    const luz = c.createConicGradient(ang - RASTRO_LUZ, x, y);
    const fim = RASTRO_LUZ / VOLTA;
    luz.addColorStop(0, 'rgba(70,214,238,0)'); luz.addColorStop(fim * 0.6, 'rgba(70,214,238,.045)'); luz.addColorStop(fim * 0.95, 'rgba(110,230,250,.17)'); luz.addColorStop(fim, 'rgba(190,246,255,.3)'); luz.addColorStop(Math.min(1, fim + 0.004), 'rgba(70,214,238,0)');
    c.globalAlpha = 1; c.fillStyle = luz;
    c.beginPath(); c.moveTo(x, y); c.arc(x, y, longe, ang - RASTRO_LUZ, ang + 0.02); c.closePath(); c.fill();
    if (anguloAntes != null) {
      const passou = (a) => (ang >= anguloAntes ? a > anguloAntes && a <= ang : a > anguloAntes || a <= ang);
      // Depois de uma pausa o salto é grande: não acende tudo de uma vez
      if ((ang - anguloAntes + VOLTA) % VOLTA < 0.3) for (const q of noCirculo) if (passou(q.ang)) acesos.push({ p: q.p, novo: q.novo, inicio: hora });
    }
    anguloAntes = ang;
    const r = 11 * (t.k * LARGURA / 1650) ** 0.45;
    acesos = acesos.filter((q) => {
      const f = (hora - q.inicio) / (q.novo ? 1900 : 1100); if (f >= 1) return false;
      const [px, py] = paraTela(q.p);
      if (px < -r || py < -r || px > w + r || py > h + r) return true;
      const m = r * (q.novo ? 2 : 1.15) * (1 - 0.35 * f);
      c.globalAlpha = (1 - f) ** 1.6; c.drawImage(q.novo ? haloRecente : halo, px - m, py - m, m * 2, m * 2);
      return true;
    });
    // A lâmpada da torre
    const pulso = 15 + 3 * Math.sin(hora / 300);
    c.globalAlpha = 0.95; c.drawImage(haloFarol, x - pulso, y - pulso, pulso * 2, pulso * 2);
  };
  const desenharBrasas = (c, hora) => {
    const zoomSuave = (t.k * LARGURA / 1650) ** 0.45;
    quentes.forEach(([p, peso], i) => {
      const [x, y] = paraTela(p); const r = (16 + 74 * peso) * zoomSuave;
      c.globalAlpha = 0.2 + 0.2 * Math.sin(hora / 620 + i * 1.7); c.drawImage(halo, x - r, y - r, r * 2, r * 2);
    });
  };

  // Traços e ondas em movimento
  let quadro = 0; let visivel = false;
  const animar = () => {
    quadro = 0;
    const c = anima; const hora = performance.now();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    const comFarol = !parado && !reduzido;
    if (comFarol) { desenharBrasas(c, hora); desenharFarol(c, hora); } else acesos = [];
    vivos = vivos.filter((v) => {
      const f = (hora - v.inicio) / v.dura;
      if (f >= 1 && !v.chegou) { v.chegou = true; pulsar(v.para); }
      if (f > 1.8) return false;
      const k = curva(v.a, v.b);
      const em = (s) => [(1 - s) ** 2 * k.x0 + 2 * (1 - s) * s * k.cx + s * s * k.x1, (1 - s) ** 2 * k.y0 + 2 * (1 - s) * s * k.cy + s * s * k.y1];
      const cabeca = Math.min(1, f); const some = f > 1 ? 1 - (f - 1) / 0.8 : 1;
      c.strokeStyle = COR.traco; c.lineCap = 'round';
      for (let i = 0; i < 24; i++) {
        const s0 = cabeca * (i / 24); const s1 = cabeca * ((i + 1) / 24); const q = (i / 24) ** 2;
        c.beginPath(); c.moveTo(...em(s0)); c.lineTo(...em(s1));
        c.lineWidth = 1 + 1.6 * q; c.globalAlpha = some * (0.12 + 0.8 * q); c.stroke();
        if (i > 9) { c.lineWidth = 3 + 7 * q; c.globalAlpha = some * 0.2 * q; c.stroke(); }
      }
      c.lineCap = 'butt';
      if (f < 1) { const [x, y] = em(cabeca); c.globalAlpha = 1; c.drawImage(haloRecente, x - 15, y - 15, 30, 30); }
      return true;
    });
    c.strokeStyle = COR.recente; c.lineWidth = 1.5;
    ondas = ondas.filter((o) => {
      const f = (hora - o.inicio) / 1100; if (f >= 1) return false;
      const [x, y] = paraTela(o.p); const abre = 1 - (1 - f) ** 3; const r = 12 + 26 * abre;
      c.globalAlpha = 0.75 * (1 - f) ** 2; c.drawImage(haloRecente, x - r, y - r, r * 2, r * 2);
      c.globalAlpha = 1 - f; c.beginPath(); c.arc(x, y, 3 + 30 * abre, 0, 7); c.stroke();
      c.globalAlpha = (1 - f) * 0.5; c.beginPath(); c.arc(x, y, 2 + 17 * abre, 0, 7); c.stroke();
      return true;
    });
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    if (destaque && !desenharDestaque(c, hora)) destaque = null;
    if (visivel && (comFarol || vivos.length || ondas.length || destaque)) quadro = requestAnimationFrame(animar);
  };
  const acordar = () => { if (!quadro && visivel) quadro = requestAnimationFrame(animar); };
  const pulsar = (iso) => {
    const p = centro(iso);
    if (!p || reduzido || ondas.length > 60) return;
    ondas.push({ p, inicio: performance.now() }); acordar();
  };

  // Enquadramento e zoom
  const enquadrar = () => {
    const a = livre();
    const k = Math.min((a.w * 360) / 165, (a.h * 360) / 130) / LARGURA; // das Américas à Europa na área livre
    const [cx, cy] = projecao([-35, 14]);
    return zoomIdentity.translate(a.x + a.w / 2 - cx * k, a.y + a.h / 2 - cy * k).scale(k);
  };
  let mexeu = false;
  const zoom = criarZoom()
    .filter((e) => (e.type === 'wheel' ? e.ctrlKey : e.type.startsWith('touch') ? e.touches.length > 1 : !e.button))
    .clickDistance(5)
    .on('zoom', (e) => { t = e.transform; if (e.sourceEvent) mexeu = true; desenharTudo(); if (reduzido || !quadro) animar(); });
  const alvo = select(tela).call(zoom).on('dblclick.zoom', null);
  tela.style.touchAction = 'pan-y';
  let viagem = 0;
  const deslizar = (fim) => {
    cancelAnimationFrame(viagem);
    const de = t; const inicio = performance.now();
    const passo = () => {
      const f = Math.min(1, (performance.now() - inicio) / 650); const s = f * f * (3 - 2 * f);
      const mix = (a, b) => a + (b - a) * s;
      alvo.call(zoom.transform, zoomIdentity.translate(mix(de.x, fim.x), mix(de.y, fim.y)).scale(mix(de.k, fim.k)));
      if (f < 1) viagem = requestAnimationFrame(passo);
    };
    passo();
  };
  tela.addEventListener('pointerdown', () => cancelAnimationFrame(viagem));
  tela.addEventListener('click', (e) => {
    const r = tela.getBoundingClientRect();
    const [x, y] = t.invert([e.clientX - r.left, e.clientY - r.top]);
    const f = [...formas].find(([, forma]) => testador.isPointInPath(forma, x, y));
    if (f?.[0]) aoEscolherPais(f[0]);
  });

  const medir = () => {
    const { clientWidth, clientHeight } = palco;
    if (!clientWidth || !clientHeight) return;
    w = clientWidth; h = clientHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of camadas) { c.canvas.width = w * dpr; c.canvas.height = h * dpr; }
    const inicial = enquadrar();
    zoom.scaleExtent([inicial.k * 0.55, inicial.k * 12]).extent([[0, 0], [w, h]]);
    if (!mexeu && !selecionado) alvo.call(zoom.transform, inicial); else desenharTudo();
  };
  new ResizeObserver(medir).observe(palco);
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; if (visivel) acordar(); }).observe(palco);
  document.fonts.load('600 14px "Sofia Sans Condensed Variable"', 'A').then(() => w && desenharPontos(), () => {});
  medir();
  setInterval(() => { sombra = noite(Date.now()); if (visivel && !document.hidden) desenharBase(); }, 60_000);

  return {
    mostrar(novos, novasContagens, nome, quando) {
      casos = novos; contagens = novasContagens; nomear = nome; agora = quando;
      circuloVelho = true;
      const ordem = [...contagens].sort((a, b) => b[1] - a[1]).slice(0, 14);
      quentes = ordem.filter(([iso]) => centro(iso)).map(([iso, n]) => [centro(iso), Math.sqrt(n / ordem[0][1])]);
      agendarBase(); desenharPontos(); acordar();
    },
    mostrarRastro(pares) { rastro = pares.filter(([a, b]) => centro(a) && centro(b)); desenharPontos(); },
    disparar(de, para) {
      const a = centro(de); const b = centro(para);
      if (!a || !b || reduzido || vivos.length >= 40) return;
      vivos.push({ a, b, para, inicio: performance.now(), dura: 700 + Math.hypot(a[0] - b[0], a[1] - b[1]) * 2.2 });
      acordar();
    },
    pulsar,
    anunciar(caso, texto, dura, nova) {
      const p = caso.pais && lugar(caso);
      if (!p || reduzido) return;
      const curto = texto && texto.length > 34 ? `${texto.slice(0, 33).trimEnd()}…` : texto;
      destaque = { p, texto: curto, dura, nova, inicio: performance.now(), cor: nova ? COR.destaque : COR.recente, area: livre() };
      acordar();
    },
    pausar(sim) { parado = sim; anguloAntes = null; acordar(); },
    focar(iso) {
      const p = centro(iso); if (!p) return;
      const a = livre(); const forma = principal(iso); const k0 = enquadrar().k;
      let [x, y] = p; let k = k0 * 6;
      if (forma) {
        const [[x0, y0], [x1, y1]] = forma.caixa;
        x = (x0 + x1) / 2; y = (y0 + y1) / 2;
        k = Math.min(k0 * 6, Math.max(k0 * 0.9, 0.62 * Math.min(a.w / (x1 - x0), a.h / (y1 - y0))));
      }
      deslizarOuPular(zoomIdentity.translate(a.x + a.w / 2 - x * k, a.y + a.h / 2 - y * k).scale(k));
    },
    recentrar() { mexeu = false; deslizarOuPular(enquadrar()); },
    aproximar(fator) {
      const a = livre(); const k = Math.min(zoom.scaleExtent()[1], Math.max(zoom.scaleExtent()[0], t.k / fator));
      const c = [a.x + a.w / 2, a.y + a.h / 2]; const [x, y] = t.invert(c);
      mexeu = true;
      deslizarOuPular(zoomIdentity.translate(c[0] - x * k, c[1] - y * k).scale(k));
    },
    selecionar(iso) { if (iso !== selecionado) { selecionado = iso; desenharTudo(); } },
    get visivel() { return visivel && !document.hidden; },
  };

  function deslizarOuPular(fim) { if (reduzido || !visivel) alvo.call(zoom.transform, fim); else deslizar(fim); }
}
