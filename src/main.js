import { criarAnalises } from './analises.js';
import { prepararInstalacao } from './instalar.js';
import { criarTv } from './tv.js';
import { chaveCaso, contar, filaRecente, filtrar, inicioDoDia, saltos, ultimosDias } from './dados.js';

const $ = (id) => document.getElementById(id);
const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
const nomes = new Intl.DisplayNames('pt-BR', { type: 'region' });
const nomePais = (iso) => { try { return nomes.of(iso); } catch { return iso; } };
const num = (n) => n.toLocaleString('pt-BR');
const dataCurta = (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
const dataLonga = (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
const dataIso = (s) => new Date(`${s}T12:00:00`);
const relativo = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
const haQuanto = (t) => {
  const min = Math.round((t - Date.now()) / 60_000);
  if (min > -60) return relativo.format(min, 'minute');
  if (min > -1440) return relativo.format(Math.round(min / 60), 'hour');
  return relativo.format(Math.round((inicioDoDia(t) - inicioDoDia(Date.now())) / 86_400_000), 'day');
};
const el = (tag, props = {}, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
};

const DURACAO_REPLAY = 60_000;
const estado = { casos: [], dias: [], falhas: [], noticias: [], idioma: 'pt', qtdNoticias: 12, verificadoEm: 0, pais: null, grupo: null, setor: null, dia: null, ate: null, qtdCasos: 25, todasFalhas: false };
const vistas = {};
let vista = null; // o mapa ou o globo, o que estiver na tela
let filaSaltos = [];
let novos = new Set(); // casos que entraram com a página aberta
let abertura = null; // quadro da animação de entrada, enquanto ela roda

/* ---------- Desenho ---------- */

// Números rolam do valor anterior até o novo
const rolando = {};
function fixar(id, n) { cancelAnimationFrame(rolando[id]); $(id).textContent = num(n); }
function rolar(id, n) {
  cancelAnimationFrame(rolando[id]);
  const de = Number($(id).textContent.replace(/\D/g, ''));
  if (reduzido || replay || de === n || document.hidden) { fixar(id, n); return; }
  const inicio = performance.now();
  const passo = () => {
    const f = Math.min(1, (performance.now() - inicio) / 900);
    $(id).textContent = num(Math.round(de + (n - de) * (1 - (1 - f) ** 4)));
    if (f < 1) rolando[id] = requestAnimationFrame(passo);
  };
  passo();
}
/** Quantos casos da lista entraram nas últimas 24 horas. Some quando há um dia escolhido. */
function variacao(id, lista) {
  const n = estado.dia || estado.ate ? 0 : lista.filter((c) => Date.now() - c.t < 86_400_000).length;
  $(id).textContent = n ? `+${num(n)} em 24 h` : '';
}

function desenhar() {
  const visiveis = filtrar(estado.casos, estado);
  const quando = estado.dia ? `em ${dataLonga(estado.dia)}` : estado.ate ? `até ${dataLonga(estado.ate)}` : 'em 30 dias';
  $('rotulo-total').textContent = `Casos ${quando}`;
  const doBrasil = filtrar(estado.casos, { ...estado, pais: 'BR' });
  rolar('numero', visiveis.length); variacao('delta-total', visiveis);
  rolar('num-brasil', doBrasil.length); variacao('delta-brasil', doBrasil);
  $('so-brasil').setAttribute('aria-pressed', estado.pais === 'BR');
  $('pais').value = estado.pais ?? '';
  const chips = [];
  if (estado.grupo) chips.push([`Grupo ${estado.grupo}`, { grupo: null }]);
  if (estado.setor) chips.push([estado.setor, { setor: null }]);
  if (estado.dia) chips.push([dataLonga(estado.dia), { dia: null }]);
  $('ativos').replaceChildren(...chips.map(([t, novo]) => {
    const b = el('button', { type: 'button', textContent: `${t} ×`, onclick: () => mudar(novo) });
    b.setAttribute('aria-label', `Remover filtro: ${t}`);
    return b;
  }));
  desenharCasos(visiveis);
  desenharSetores();
  desenharColunas();
  desenharDias();
  desenharVista();
  if (!estado.ate && !tv.ligado) analises.desenhar(estado);
}

const horaCurta = (t) => {
  if (inicioDoDia(t) === inicioDoDia(Date.now())) return new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return dataCurta(t).replace(' de ', ' ');
};

function desenharCasos(visiveis) {
  $('titulo-casos').textContent = estado.dia ? `Casos de ${dataLonga(estado.dia)}` : estado.ate ? `Casos até ${dataLonga(estado.ate)}` : 'Casos mais recentes';
  const comNome = visiveis.filter((c) => c.nome);
  const linhas = comNome.slice(0, estado.ate ? 25 : estado.qtdCasos).map((c) => el('tr', { className: `${c.pais === 'BR' ? 'br' : ''} ${novos.has(chaveCaso(c)) ? 'novo' : ''}` },
    el('td', { textContent: horaCurta(c.t), title: new Date(c.t).toLocaleString('pt-BR') }),
    el('td', {}, el('strong', { textContent: c.nome }), el('small', { textContent: c.setor ?? '' })),
    el('td', { textContent: c.pais ? nomePais(c.pais) : 'Não informado' }),
    el('td', {}, el('button', { type: 'button', textContent: c.grupo, title: `Ver o caminho de ${c.grupo}`, onclick: () => mudar({ grupo: c.grupo }) }))));
  const acabou = comNome.length <= (estado.ate ? 25 : estado.qtdCasos);
  if (!visiveis.length) linhas.push(avisoTabela(4, 'Nenhum caso com estes filtros. Remova um deles para ver mais.'));
  else if (acabou && comNome.length < visiveis.length) {
    const resto = visiveis.length - comNome.length;
    const aviso = avisoTabela(4, `${comNome.length ? 'Mais ' : ''}${num(resto)} ${resto === 1 ? 'caso entra' : 'casos entram'} só no mapa e nos gráficos. Veja os nomes no `);
    aviso.firstChild.append(el('a', { href: 'https://www.ransomware.live', target: '_blank', rel: 'noopener', textContent: 'ransomware.live' }), '.');
    linhas.push(aviso);
  }
  $('lista-casos').replaceChildren(...linhas);
  $('mais-casos').hidden = Boolean(estado.ate) || acabou;
}
const avisoTabela = (colunas, texto) => el('tr', {}, el('td', { colSpan: colunas, className: 'vazio', textContent: texto }));

const CORES_SETOR = ['#22c8ef', '#3f8ae0', '#7a6cf0', '#ff6a45', '#ffb52e'];
function desenharSetores() {
  const base = filtrar(estado.casos, { ...estado, setor: null });
  const ordem = [...contar(base, 'setor')].sort((a, b) => b[1] - a[1]);
  const fatias = ordem.slice(0, 5).map(([nome, n], i) => ({ nome, n, cor: CORES_SETOR[i], filtra: true }));
  const outros = ordem.slice(5).reduce((s, [, n]) => s + n, 0);
  const sem = base.length - ordem.reduce((s, [, n]) => s + n, 0);
  if (outros) fatias.push({ nome: 'Outros', n: outros, cor: '#5d7a84' });
  if (sem) fatias.push({ nome: 'Não informado', n: sem, cor: '#2b3d45' });
  const NS = 'http://www.w3.org/2000/svg';
  let soma = 0;
  $('rosca').replaceChildren(...fatias.map((f) => {
    const c = document.createElementNS(NS, 'circle');
    const parte = (f.n / base.length) * 100;
    // raio 15,915 dá circunferência 100: cada unidade é 1%
    Object.entries({ cx: 21, cy: 21, r: 15.915, fill: 'none', stroke: f.cor, 'stroke-width': estado.setor === f.nome ? 9 : 6.5, 'stroke-dasharray': `${Math.max(0.1, parte - 0.7)} ${100 - Math.max(0.1, parte - 0.7)}`, 'stroke-dashoffset': 25 - soma }).forEach(([k, v]) => c.setAttribute(k, v));
    soma += parte;
    return c;
  }));
  $('setores').replaceChildren(...fatias.map((f) => {
    const marca = el('i'); marca.style.background = f.cor;
    const conteudo = [marca, el('span', { textContent: f.nome }), el('b', { textContent: `${Math.round((f.n / base.length) * 100)}%` })];
    if (!f.filtra) return el('li', {}, el('div', {}, ...conteudo));
    const b = el('button', { type: 'button', title: `${f.nome}: ${num(f.n)} casos`, onclick: () => mudar({ setor: estado.setor === f.nome ? null : f.nome }) }, ...conteudo);
    b.setAttribute('aria-pressed', estado.setor === f.nome);
    return el('li', {}, b);
  }));
}

const alturas = new Map(); // altura anterior de cada barra, para ela crescer a partir dali
function colunas(id, contagens, { nome, ativo, aoClicar, classe }) {
  const top = [...contagens].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const max = top[0]?.[1] ?? 1;
  const foco = document.activeElement?.closest(`#${id}`) ? document.activeElement.dataset.chave : null;
  $(id).replaceChildren(...top.map(([chave, n]) => {
    const barra = el('i'); const altura = `${(n / max) * 100}%`; const memoria = `${id}|${chave}`;
    barra.style.height = reduzido ? altura : alturas.get(memoria) ?? '0%';
    alturas.set(memoria, altura);
    requestAnimationFrame(() => requestAnimationFrame(() => { barra.style.height = altura; }));
    const b = el('button', { type: 'button', className: classe?.(chave) ?? '', title: nome(chave), onclick: () => aoClicar(chave) },
      el('span', { className: 'haste' }, el('b', { textContent: num(n) }), barra), el('span', { className: 'nome', textContent: nome(chave) }));
    b.dataset.chave = chave;
    b.setAttribute('aria-pressed', ativo === chave);
    return b;
  }));
  if (!top.length) $(id).replaceChildren(el('p', { className: 'vazio', textContent: 'Nenhum caso com estes filtros.' }));
  if (foco) [...$(id).children].find((b) => b.dataset.chave === foco)?.focus();
}
function desenharColunas() {
  colunas('rank-grupos', contar(filtrar(estado.casos, { ...estado, grupo: null }), 'grupo'), {
    nome: (g) => g, ativo: estado.grupo, aoClicar: (g) => mudar({ grupo: estado.grupo === g ? null : g }),
  });
  colunas('rank-paises', contar(filtrar(estado.casos, { ...estado, pais: null }), 'pais'), {
    nome: nomePais, ativo: estado.pais, classe: (p) => (p === 'BR' ? 'br' : ''), aoClicar: escolherPais,
  });
}

function desenharDias() {
  const base = filtrar(estado.casos, { pais: estado.pais, grupo: estado.grupo, setor: estado.setor });
  const porDia = new Map();
  for (const c of base) { const d = inicioDoDia(c.t); porDia.set(d, (porDia.get(d) ?? 0) + 1); }
  const max = Math.max(1, ...porDia.values());
  if ($('dias').dataset.fim !== String(estado.dias.at(-1))) {
    $('dias').dataset.fim = estado.dias.at(-1);
    $('dias').replaceChildren(...estado.dias.map((d, i) => {
      const b = el('button', { type: 'button', onclick: () => { parar(); mudar({ dia: estado.dia === d ? null : d }); } });
      if ((i % 14 === 0 && i < 22) || i === estado.dias.length - 1) b.append(el('small', { textContent: dataCurta(d).replace(' de ', ' ') }));
      return b;
    }));
  }
  const pontos = estado.dias.map((d, i) => `${(i + 0.5) * (300 / estado.dias.length)},${98 - ((porDia.get(d) ?? 0) / max) * 92}`);
  $('area-linha').setAttribute('d', `M${pontos.join('L')}`);
  $('area-cheia').setAttribute('d', `M${pontos[0].split(',')[0]},100L${pontos.join('L')}L${pontos.at(-1).split(',')[0]},100Z`);
  $('dia-max').textContent = `máx. ${num(max)}`;
  estado.dias.forEach((d, i) => {
    const b = $('dias').children[i]; const n = porDia.get(d) ?? 0;
    b.title = `${dataLonga(d)}: ${num(n)} ${n === 1 ? 'caso' : 'casos'}`;
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', estado.dia === d);
    b.classList.toggle('futuro', Boolean(estado.ate) && d > estado.ate);
  });
}

function desenharVista() {
  if (!vista) return;
  if (abertura) { cancelAnimationFrame(abertura); abertura = null; rolar('numero', filtrar(estado.casos, estado).length); }
  // O país escolhido fica destacado, mas os outros continuam no mapa para comparar.
  const noMapa = filtrar(estado.casos, { ...estado, pais: null });
  vista.selecionar(estado.pais);
  vista.mostrar(noMapa, contar(noMapa, 'pais'), nomePais, estado.ate ?? Date.now());
  if (estado.ate) return;
  const pares = saltos(noMapa).filter((s) => !estado.pais || s.de === estado.pais || s.para === estado.pais);
  const chave = [estado.grupo, estado.setor, estado.pais, estado.dia].join('|');
  if (vista.chaveRastro !== chave) {
    const unicos = [...new Map(pares.map((s) => [`${s.de}${s.para}`, [s.de, s.para]])).values()];
    vista.mostrarRastro(estado.grupo ? unicos.slice(-60) : []);
    vista.chaveRastro = chave;
  }
  filaSaltos = pares.slice(-80);
  prepararFila();
}

function desenharFalhas() {
  const lista = estado.falhas.filter((f) => !$('so-ransom').checked || f.ransomware);
  const visiveis = estado.todasFalhas ? lista : lista.slice(0, 10);
  $('lista-falhas').replaceChildren(...visiveis.map((f) => {
    const nivel = f.nota == null ? '' : f.nota >= 9 ? 'crítica' : f.nota >= 7 ? 'alta' : f.nota >= 4 ? 'média' : 'baixa';
    const td = (rotulo, ...x) => { const c = el('td', {}, ...x); if (rotulo) c.dataset.rotulo = rotulo; return c; };
    return el('tr', {},
      td('', el('strong', { textContent: f.produto }), el('small', { textContent: f.resumo, lang: 'en' }), ...(f.ransomware ? [el('em', { textContent: 'Usada em ataques de ransomware' })] : [])),
      td('Gravidade', ...(f.nota == null ? ['Sem nota ainda'] : [el('span', { className: `gravidade ${f.nota >= 9 ? 'critica' : ''}`, textContent: f.nota.toLocaleString('pt-BR', { minimumFractionDigits: 1 }) }), el('span', { textContent: nivel })])),
      td('Entrou em', dataCurta(dataIso(f.adicionada))),
      td('Prazo', f.prazo ? dataCurta(dataIso(f.prazo)) : 'Sem prazo'),
      td('', el('a', { href: `https://nvd.nist.gov/vuln/detail/${f.id}`, target: '_blank', rel: 'noopener', textContent: f.id })));
  }));
  if (!lista.length) $('lista-falhas').replaceChildren(avisoTabela(5, 'Nenhuma falha com este filtro nos últimos 60 dias.'));
  $('mais-falhas').hidden = estado.todasFalhas || lista.length <= 10;
  $('mais-falhas').textContent = `Mostrar todas as ${lista.length}`;
}

function desenharCriticas() {
  const criticas = estado.falhas.filter((f) => f.nota >= 9);
  const novas = criticas.filter((f) => Date.now() - dataIso(f.adicionada) < 7 * 86_400_000).length;
  rolar('num-criticas', criticas.length);
  $('delta-criticas').textContent = novas ? `+${num(novas)} em 7 dias` : '';
}

function desenharNoticias() {
  const lista = estado.noticias.filter((n) => n.idioma === estado.idioma);
  $('lista-noticias').replaceChildren(...lista.slice(0, estado.qtdNoticias).map((n) => el('li', {},
    el('a', { href: n.link, target: '_blank', rel: 'noopener', textContent: n.titulo, lang: n.idioma === 'en' ? 'en' : 'pt-BR' }),
    el('p', { textContent: `${n.fonte}, ${haQuanto(n.t)}` }))));
  if (!lista.length) $('lista-noticias').replaceChildren(el('li', { className: 'vazio', textContent: 'Nenhuma notícia neste idioma nos últimos 14 dias.' }));
  $('mais-noticias').hidden = lista.length <= estado.qtdNoticias;
}

/* ---------- Ações ---------- */

function mudar(novo) {
  Object.assign(estado, novo, { qtdCasos: 25 });
  desenhar();
}
function escolherPais(iso) {
  const novo = estado.pais === iso ? null : iso;
  mudar({ pais: novo });
  if (novo) vista?.focar(novo); else vista?.recentrar();
}

let replay = null;
function parar() {
  if (!replay) return;
  cancelAnimationFrame(replay.quadro);
  replay = null;
  estado.ate = null;
  $('tocar').textContent = 'Reproduzir';
}
function tocar() {
  if (replay) { parar(); desenhar(); return; }
  mudar({ dia: null });
  const inicio = estado.dias[0];
  const fim = Math.max(estado.verificadoEm, estado.casos[0]?.t ?? 0);
  const fila = filtrar(estado.casos, { pais: estado.pais, grupo: estado.grupo, setor: estado.setor }).filter((c) => c.pais && c.t >= inicio).reverse();
  const pares = saltos(fila);
  replay = { antes: performance.now(), t: inicio, iCaso: 0, iSalto: 0, desenhado: 0 };
  $('tocar').textContent = 'Parar';
  const passo = (agora) => {
    if (!replay) return;
    const dt = Math.min(1000, agora - replay.antes); // se a aba dormir, continua de onde estava
    replay.antes = agora;
    replay.t += ((fim - inicio) / DURACAO_REPLAY) * dt;
    for (; fila[replay.iCaso]?.t <= replay.t; replay.iCaso++) vista?.pulsar(fila[replay.iCaso].pais);
    for (; pares[replay.iSalto]?.t <= replay.t; replay.iSalto++) vista?.disparar(pares[replay.iSalto].de, pares[replay.iSalto].para);
    if (replay.t >= fim) { parar(); desenhar(); return; }
    if (agora - replay.desenhado > 500) { replay.desenhado = agora; estado.ate = replay.t; desenhar(); }
    replay.quadro = requestAnimationFrame(passo);
  };
  replay.quadro = requestAnimationFrame(passo);
}

const irPara = (iso) => { if (estado.pais !== iso) escolherPais(iso); };
const analises = criarAnalises({ $, el, num, nomePais, mudar, escolherPais });
const tv = criarTv({
  $, estado, nomePais, mudar, focar: (iso) => vista?.focar(iso), recentrar: () => vista?.recentrar(),
  aoSair: () => $('modo-tv').focus({ preventScroll: true }),
});
$('modo-tv').onclick = () => { parar(); tv.entrar(); };

/* Faixa com os últimos casos */
function desenharFaixa() {
  const lista = estado.casos.filter((c) => c.nome && c.pais).slice(0, 20);
  const chave = lista.map((c) => c.t).join();
  if ($('faixa').dataset.chave === chave) return;
  $('faixa').dataset.chave = chave;
  $('faixa').hidden = !lista.length;
  const montar = (copia) => {
    const ul = el('ul', {}, ...lista.map((c) => {
      const b = el('button', { type: 'button', title: `Ver ${nomePais(c.pais)} no mapa`, onclick: () => irPara(c.pais) },
        el('time', { textContent: horaCurta(c.t), dateTime: new Date(c.t).toISOString() }), el('strong', { textContent: c.nome }),
        el('span', { textContent: nomePais(c.pais) }), el('em', { textContent: c.grupo }));
      if (copia) b.tabIndex = -1;
      return el('li', { className: c.pais === 'BR' ? 'br' : '' }, b);
    }));
    if (copia) ul.setAttribute('aria-hidden', 'true');
    return ul;
  };
  // A segunda cópia emenda no fim da primeira, para a faixa não ter começo nem fim.
  const trilho = el('div', { className: 'trem' }, montar(false), ...(reduzido ? [] : [montar(true)]));
  $('faixa-janela').replaceChildren(trilho);
  trilho.style.animationDuration = `${Math.round(trilho.firstChild.scrollWidth / 45)}s`;
}

/* Agora: o mapa repete os casos do último dia, um a um, e interrompe quando chega caso novo */
const PASSO = 2600; const PASSO_NOVO = 5000;
let fila = { doDia: true, casos: [] }; let iFila = 0; let chegadas = []; let parado = false;
function prepararFila() {
  const antes = fila.casos[0];
  fila = filaRecente(filtrar(estado.casos, { pais: estado.pais, grupo: estado.grupo, setor: estado.setor }), estado.verificadoEm);
  if (!antes || !fila.casos[0] || chaveCaso(antes) !== chaveCaso(fila.casos[0])) iFila = 0;
  $('agora').hidden = !fila.casos.length;
  if ((reduzido || !$('agora-titulo').textContent) && fila.casos.length) cartao(fila.casos.at(-1), 'Caso mais recente');
}
function cartao(c, titulo, nova = false) {
  $('agora').classList.toggle('nova', nova);
  $('agora-titulo').textContent = titulo;
  $('agora-hora').textContent = inicioDoDia(c.t) === inicioDoDia(Date.now()) ? horaCurta(c.t) : `${horaCurta(c.t)}, ${new Date(c.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  $('agora-nome').textContent = c.nome ?? 'Empresa não listada aqui';
  $('agora-onde').textContent = `${nomePais(c.pais)}, grupo ${c.grupo}`;
}
/** Clarão na borda do mapa quando entra caso novo. */
function alertar() {
  const s = $('sala');
  s.classList.remove('alerta'); void s.offsetWidth; s.classList.add('alerta');
}
function avisar(texto) {
  $('agora-aviso').textContent = texto;
  clearTimeout(avisar.fim);
  avisar.fim = setTimeout(() => { $('agora-aviso').textContent = ''; }, 20_000);
}
function anunciarProximo() {
  let espera = PASSO;
  if (!parado && !replay && !abertura && vista?.visivel && fila.casos.length) {
    // Com filtro ligado, só anuncia as chegadas que passam por ele
    chegadas = filtrar(chegadas, { pais: estado.pais, grupo: estado.grupo, setor: estado.setor });
    const nova = chegadas.shift();
    // Na fila, o caso novo já vem com o país da vítima anterior do grupo
    const c = nova ? fila.casos.find((x) => chaveCaso(x) === chaveCaso(nova)) ?? nova : fila.casos[iFila++ % fila.casos.length];
    if (nova) espera = PASSO_NOVO;
    cartao(c, nova ? 'Acabou de entrar' : fila.doDia ? 'Últimas 24 horas, em ordem' : 'Casos mais recentes, em ordem', Boolean(nova));
    vista.anunciar(c, c.nome, espera, Boolean(nova));
    if (nova) alertar();
    if (c.de) vista.disparar(c.de, c.pais);
  }
  setTimeout(anunciarProximo, espera);
}
/** Compara com o que já estava na tela e põe os casos novos na frente da fila. */
function receberNovos(antigos) {
  const entrou = estado.casos.filter((c) => !antigos.has(chaveCaso(c)));
  novos = new Set(entrou.map(chaveCaso));
  if (!entrou.length) return;
  const comPais = entrou.filter((c) => c.pais).slice(0, 12).reverse();
  chegadas.push(...comPais);
  avisar(entrou.length === 1 ? '1 caso novo no mundo agora' : `${num(entrou.length)} casos novos no mundo agora`);
}
function desdeUltimaVisita() {
  const maisNovo = estado.casos[0]?.t; if (!maisNovo) return;
  try {
    const visto = Number(localStorage.getItem('atalaia-visto'));
    const n = visto ? estado.casos.filter((c) => c.t > visto).length : 0;
    if (n) avisar(n === 1 ? '1 caso novo desde a sua última visita' : `${num(n)} casos novos desde a sua última visita`);
    localStorage.setItem('atalaia-visto', maisNovo);
  } catch { /* navegador sem armazenamento: segue sem o aviso */ }
}

$('faixa-pausa').hidden = reduzido;
$('faixa-pausa').onclick = () => {
  parado = $('faixa').classList.toggle('parada');
  $('agora').classList.toggle('parada', parado);
  $('faixa-pausa').textContent = parado ? 'Continuar' : 'Pausar';
  document.body.classList.toggle('parado', parado);
  for (const v of Object.values(vistas)) v.pausar(parado);
};

/** Entrada: os 30 dias acendem no mapa em ordem, uma vez por visita. Qualquer ação interrompe. */
function abrir() {
  const fila = estado.casos.toReversed();
  if (!fila.length || !vista) return;
  const inicio = performance.now();
  const passo = () => {
    const f = Math.min(1, (performance.now() - inicio) / 2800);
    if (f === 1) { abertura = null; fixar('numero', fila.length); desenharVista(); return; }
    const ate = estado.dias[0] + (estado.verificadoEm - estado.dias[0]) * (1 - (1 - f) ** 2);
    const n = fila.findIndex((c) => c.t > ate); const acesos = fila.slice(0, n < 0 ? fila.length : n);
    vista.mostrar(acesos, contar(acesos, 'pais'), nomePais, ate);
    fixar('numero', acesos.length);
    abertura = requestAnimationFrame(passo);
  };
  passo();
}
const primeiraVisita = () => {
  if (reduzido || document.hidden) return false;
  try { const viu = sessionStorage.getItem('abertura'); sessionStorage.setItem('abertura', '1'); return !viu; } catch { return false; }
};

$('so-brasil').onclick = () => escolherPais('BR');
$('pais').onchange = (e) => { estado.pais = null; if (e.target.value) escolherPais(e.target.value); else { mudar({}); vista?.recentrar(); } };
$('tocar').onclick = tocar;
$('mais').onclick = () => vista?.aproximar(0.82);
$('menos').onclick = () => vista?.aproximar(1.22);
$('mais-casos').onclick = () => { estado.qtdCasos += 50; desenharCasos(filtrar(estado.casos, estado)); };
document.querySelectorAll('[data-idioma]').forEach((b, _, todos) => {
  b.onclick = () => {
    Object.assign(estado, { idioma: b.dataset.idioma, qtdNoticias: 12 });
    todos.forEach((x) => x.setAttribute('aria-pressed', x === b));
    desenharNoticias();
  };
});
$('mais-noticias').onclick = () => {
  const primeira = estado.qtdNoticias;
  estado.qtdNoticias += 12;
  desenharNoticias();
  $('lista-noticias').children[primeira]?.querySelector('a').focus(); // quem usa teclado continua de onde parou
};
$('so-ransom').onchange = desenharFalhas;
$('mais-falhas').onclick = () => { estado.todasFalhas = true; desenharFalhas(); };

/* ---------- Dados ---------- */

// Devolve null quando o arquivo não mudou desde a última consulta.
const textos = new Map();
const buscar = async (arq) => {
  const r = await fetch(`./dados/${arq}`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${arq}: ${r.status}`);
  const texto = await r.text();
  if (textos.get(arq) === texto) return null;
  const dado = JSON.parse(texto);
  textos.set(arq, texto);
  return dado;
};

let ultimaBusca = 0;
async function carregar() {
  ultimaBusca = Date.now();
  const [casos, falhas, noticias] = await Promise.allSettled(['casos.json', 'falhas.json', 'noticias.json'].map(buscar));
  if (casos.status === 'fulfilled' && casos.value) {
    const novo = casos.value;
    const antigos = estado.casos.length ? new Set(estado.casos.map(chaveCaso)) : null;
    estado.dias = ultimosDias(Date.now());
    estado.verificadoEm = novo.verificadoEm;
    estado.casos = novo.casos.filter((c) => c.t >= estado.dias[0]);
    if (antigos) receberNovos(antigos);
    desdeUltimaVisita.feita ??= desdeUltimaVisita() ?? true;
    if (estado.dia && !estado.dias.includes(estado.dia)) estado.dia = null;
    const lista = [...contar(estado.casos, 'pais').keys()].map((iso) => [iso, nomePais(iso)]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
    $('pais').replaceChildren(new Option('Todos os países', ''), ...lista.map(([iso, n]) => new Option(n, iso)));
    if (!replay) desenhar();
    desenharFaixa();
  } else if (casos.status === 'rejected' && !estado.casos.length) {
    $('numero').textContent = '–';
    $('lista-casos').replaceChildren(avisoTabela(4, 'Os casos não carregaram. Recarregue a página em alguns minutos.'));
  }
  if (falhas.status === 'fulfilled') { if (falhas.value) { estado.falhas = falhas.value.falhas; desenharCriticas(); desenharFalhas(); } }
  else if (!estado.falhas.length) $('lista-falhas').replaceChildren(avisoTabela(5, 'As falhas não carregaram. Recarregue a página em alguns minutos.'));
  if (noticias.status === 'fulfilled') { if (noticias.value) { estado.noticias = noticias.value.noticias; desenharNoticias();
    const fontes = [...new Set(estado.noticias.map((n) => n.fonte))].sort((a, b) => a.localeCompare(b, 'pt'));
    $('fontes-noticias').textContent = fontes.length ? `: ${new Intl.ListFormat('pt-BR').format(fontes)}` : '';
  } }
  else if (!estado.noticias.length) $('lista-noticias').replaceChildren(el('li', { className: 'vazio', textContent: 'As notícias não carregaram. Recarregue a página em alguns minutos.' }));
  situar();
}
function situar() {
  if (!estado.verificadoEm) return;
  const velho = Date.now() - estado.verificadoEm > 2 * 3_600_000;
  const proxima = estado.verificadoEm + 32 * 60_000; // 30 de espera e cerca de 2 para coletar e publicar
  const aviso = proxima > Date.now() && navigator.onLine ? `, próxima por volta das ${new Date(proxima).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '';
  $('situacao').replaceChildren(`${navigator.onLine ? '' : 'Sem internet. '}${velho ? 'Dados antigos, verificados' : 'Atualizado'} ${haQuanto(estado.verificadoEm)}`, el('span', { className: 'proxima' }, aviso));
  $('situacao').title = aviso && `Próxima atualização${aviso.replace(', próxima', '')}`;
}

prepararInstalacao({ $, el });
await carregar();
setInterval(() => { if (!document.hidden) carregar(); }, 60_000);
setInterval(situar, 30_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - ultimaBusca > 60_000) carregar(); });
addEventListener('online', carregar);
addEventListener('offline', situar);

/* ---------- Mapa e globo ---------- */

// Área do palco que os painéis não cobrem.
const livre = () => {
  const p = $('palco').getBoundingClientRect();
  const c = document.querySelector('.centro').getBoundingClientRect();
  const sobre = c.top < p.bottom - 40 && c.bottom > p.top + 40 && c.width > 0 && c.height > 160;
  return sobre ? { x: c.left - p.left, y: c.top - p.top + 50, w: c.width, h: c.height - 50 - 66 } : { x: 0, y: 0, w: p.width, h: p.height };
};
const LEGENDAS = {
  mapa: 'Cada ponto é um caso, sorteado dentro do país. Em amarelo, os das últimas 24 horas. Quanto mais vermelho o país, mais casos. A luz do farol é só efeito. Os traços ligam vítimas seguidas do mesmo grupo, não a origem do ataque.',
  globo: 'Cada ponto é um caso, sorteado dentro do país, e cada coluna é o total do país. A luz do farol é só efeito. Os traços ligam vítimas seguidas do mesmo grupo, não a origem do ataque.',
};
const CARREGAR = {
  mapa: async () => (await import('./mapa.js')).criarMapa,
  globo: async () => (await import('./globo.js')).criarGlobo,
};

async function trocarVista(nome) {
  for (const n of Object.keys(CARREGAR)) $(`vista-${n}`).hidden = n !== nome;
  document.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.vista === nome));
  $('legenda').textContent = LEGENDAS[nome];
  trocarVista.pedida = nome;
  try {
    vistas[nome] ??= (await CARREGAR[nome]())($(`vista-${nome}`), { aoEscolherPais: escolherPais, reduzido, livre });
    if (trocarVista.pedida !== nome) return;
    vista = vistas[nome];
    vista.pausar(parado);
    desenharVista();
    if (estado.pais) vista.focar(estado.pais);
  } catch (erro) {
    console.error(erro);
    if (nome === 'globo') {
      await trocarVista('mapa');
      $('legenda').textContent = 'O globo precisa de WebGL, que está desligado neste navegador. Voltamos para o mapa.';
    }
  }
}
document.querySelectorAll('[data-vista]').forEach((b) => { b.onclick = () => trocarVista(b.dataset.vista); });
await trocarVista('mapa');
if (primeiraVisita()) abrir();
if (!reduzido) anunciarProximo();

let proximo = 0;
setInterval(() => {
  if (replay || abertura || parado || !filaSaltos.length || !vista?.visivel) return;
  const s = filaSaltos[proximo++ % filaSaltos.length];
  vista.disparar(s.de, s.para);
}, 750);
