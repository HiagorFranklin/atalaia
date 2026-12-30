// Seção de análises: resumo da semana, comparação, altas, horários e perfil dos grupos.
import { acumulado, altas, calor, filtrar, perfil, periodo } from './dados.js';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const TONS = 5;
const tom = (valor, max) => (valor ? Math.max(1, Math.ceil((valor / max) * TONS)) : 0);

export function criarAnalises({ $, el, num, nomePais, mudar, escolherPais }) {
  let campo = 'grupo';
  let ultimo = null;
  const casosTexto = (n) => `${num(n)} ${n === 1 ? 'caso' : 'casos'}`;

  /* Dica que segue o ponteiro; um toque também abre. */
  const dica = $('dica');
  const area = $('analises');
  const mostrarDica = (e) => {
    const alvo = e.target.closest?.('[data-dica]');
    if (!alvo) { dica.hidden = true; return; }
    dica.textContent = alvo.dataset.dica;
    dica.hidden = false;
    const r = alvo.getBoundingClientRect(); const d = dica.getBoundingClientRect();
    const x = Math.min(innerWidth - d.width - 8, Math.max(8, r.left + r.width / 2 - d.width / 2));
    const y = r.top - d.height - 8 < 8 ? r.bottom + 8 : r.top - d.height - 8;
    dica.style.transform = `translate(${x}px, ${y}px)`;
  };
  area.addEventListener('pointerover', mostrarDica);
  area.addEventListener('focusin', mostrarDica);
  area.addEventListener('pointerleave', () => { dica.hidden = true; });
  area.addEventListener('focusout', () => { dica.hidden = true; });
  addEventListener('scroll', () => { dica.hidden = true; }, { passive: true, capture: true });

  const variacao = (agora, antes) => {
    if (!antes) return agora ? 'depois de uma semana sem nenhum' : 'como na semana anterior';
    const p = Math.round(((agora - antes) / antes) * 100);
    return p === 0 ? 'no mesmo ritmo dos 7 dias anteriores' : `${Math.abs(p)}% a ${p > 0 ? 'mais' : 'menos'} que nos 7 anteriores`;
  };

  function resumo(estado, casos, agora) {
    const esta = periodo(casos, agora).length; const antes = periodo(casos, agora, 1).length;
    const frases = [`${esta === 1 ? 'Foi 1 caso' : `Foram ${casosTexto(esta)}`} nos últimos 7 dias, ${variacao(esta, antes)}.`];
    if (!estado.grupo) {
      const [g] = altas(casos, agora, 'grupo', 1);
      if (g && g.agora - g.antes >= 3) frases.push(g.estreia ? `O grupo que mais subiu foi ${g.chave}, que não aparecia nas semanas anteriores e já soma ${num(g.agora)}.` : `O grupo que mais subiu foi ${g.chave}, de ${num(g.antes)} para ${num(g.agora)}.`);
    }
    if (!estado.pais) {
      const br = periodo(casos, agora).filter((c) => c.pais === 'BR').length;
      const brAntes = periodo(casos, agora, 1).filter((c) => c.pais === 'BR').length;
      frases.push(br || brAntes ? `No Brasil, ${br === 1 ? 'foi' : 'foram'} ${num(br)}, contra ${num(brAntes)} na semana anterior.` : 'No Brasil, nenhum caso nas duas últimas semanas.');
    }
    $('resumo-semana').textContent = frases.join(' ');
    const filtros = [estado.pais && nomePais(estado.pais), estado.grupo && `grupo ${estado.grupo}`, estado.setor && `setor ${estado.setor.toLowerCase()}`].filter(Boolean);
    $('filtro-analises').hidden = !filtros.length;
    $('filtro-analises').replaceChildren(`Só com os filtros do painel: ${filtros.join(', ')}. `,
      el('button', { type: 'button', textContent: 'Tirar filtros', onclick: () => { if (estado.pais) escolherPais(estado.pais); mudar({ grupo: null, setor: null, dia: null }); } }));
  }

  function comparacao(casos, agora) {
    const series = [acumulado(casos, agora, 1), acumulado(casos, agora, 0)];
    const max = Math.max(1, ...series.flat());
    const passos = series[0].length - 1;
    const traco = (s) => `M${s.map((v, i) => `${(i / passos) * 300},${100 - (v / max) * 96}`).join('L')}`;
    $('linha-antes').setAttribute('d', traco(series[0]));
    $('linha-agora').setAttribute('d', traco(series[1]));
    // Rótulos no fim de cada linha, afastados quando os totais são parecidos
    const fim = series.map((s) => s.at(-1));
    const topo = fim.map((v) => 100 - (v / max) * 96);
    if (Math.abs(topo[0] - topo[1]) < 20) { const meio = Math.min(86, Math.max(14, (topo[0] + topo[1]) / 2)); const s = topo[0] <= topo[1] ? -10 : 10; topo[0] = meio + s; topo[1] = meio - s; }
    ['fim-antes', 'fim-agora'].forEach((id, i) => {
      $(id).style.top = `${topo[i]}%`;
      $(id).replaceChildren(el('b', { textContent: num(fim[i]) }), i ? 'últimos 7 dias' : '7 anteriores');
    });
    $('faixas-comparar').replaceChildren(...Array.from({ length: 7 }, (_, i) => {
      const f = el('span', { tabIndex: 0 }); const ate = ((i + 1) * passos) / 7;
      f.dataset.dica = `Até o ${i + 1}º dia: ${num(series[1][ate])} agora, ${num(series[0][ate])} no período anterior`;
      f.setAttribute('role', 'img'); f.setAttribute('aria-label', f.dataset.dica);
      f.append(el('small', { textContent: `${i + 1}º dia` }));
      return f;
    }));
  }

  function subidas(estado, agora) {
    const lista = altas(filtrar(estado.casos, { ...estado, dia: null, ate: null, [campo]: null }), agora, campo);
    const max = Math.max(1, ...lista.map((x) => x.agora));
    const nome = campo === 'pais' ? nomePais : (x) => x;
    $('altas').replaceChildren(...lista.map((x) => {
      const trilho = el('span', { className: 'trilho' });
      const de = (x.antes / max) * 100; const para = (x.agora / max) * 100;
      const fio = el('i', { className: 'fio' }); fio.style.left = `${de}%`; fio.style.width = `${para - de}%`;
      const a = el('i', { className: 'antes' }); a.style.left = `${de}%`;
      const b = el('i', { className: 'agora' }); b.style.left = `${para}%`;
      trilho.append(fio, a, b);
      const linha = el('button', { type: 'button', onclick: () => {
        if (campo === 'pais') { if (estado.pais !== x.chave) escolherPais(x.chave); } else mudar({ [campo]: x.chave });
        irAoPainel();
      } }, el('span', { className: 'quem', textContent: nome(x.chave) }), trilho,
      el('span', { className: 'quanto', textContent: x.estreia ? `estreia com ${num(x.agora)}` : `de ${num(x.antes)} para ${num(x.agora)}` }));
      linha.dataset.dica = `Ver ${nome(x.chave)} no painel`;
      return el('li', {}, linha);
    }));
    if (!lista.length) $('altas').replaceChildren(el('li', { className: 'vazio', textContent: 'Nenhuma alta nesta semana.' }));
  }

  function horarios(casos, agora) {
    const m = calor(casos, agora);
    const max = Math.max(1, ...m.flat().map((c) => c.n));
    const cabeca = el('tr', {}, el('td'), ...Array.from({ length: 24 }, (_, h) => {
      const th = el('th', { scope: 'col' }); th.append(el('span', { className: h % 6 ? h % 3 ? 'oculto' : 'extra' : '', textContent: `${h}h` })); return th;
    }));
    const ordem = [1, 2, 3, 4, 5, 6, 0];
    $('calor').replaceChildren(el('thead', {}, cabeca), el('tbody', {}, ...ordem.map((d) => el('tr', {},
      el('th', { scope: 'row', textContent: DIAS[d].slice(0, 3), title: DIAS[d] }),
      ...m[d].map((c, h) => {
        const td = el('td', { className: `tom${tom(Math.sqrt(c.n), Math.sqrt(max))}` }, el('span', { className: 'oculto', textContent: c.n }));
        const lote = c.n >= 5 && c.doGrupo / c.n >= 0.5 ? `, ${num(c.doGrupo)} deles de ${c.grupo}` : '';
        td.dataset.dica = `${DIAS[d]}, das ${h}h às ${h + 1}h: ${c.n ? casosTexto(c.n) : 'nenhum caso'}${lote}`;
        return td;
      })))));
    // Escala em raiz quadrada: sem isso, um único lote grande apagaria todo o resto.
    const limites = Array.from({ length: TONS }, (_, i) => Math.floor(max * ((i + 1) / TONS) ** 2 + 1e-9));
    $('escala-tons').replaceChildren(...[0, ...limites].map((ate, i) => {
      const de = i ? limites[i - 2] + 1 || 1 : 0;
      return el('span', {}, el('i', { className: `tom${i}` }), de >= ate ? num(ate) : `${num(de)} a ${num(ate)}`);
    }));
    const lotes = m.flatMap((linha, d) => linha.map((c, h) => ({ ...c, d, h }))).sort((a, b) => b.n - a.n)[0];
    $('nota-calor').textContent = lotes.n >= 10 && lotes.doGrupo / lotes.n >= 0.5
      ? `O horário é o de quando o caso foi encontrado, não o do ataque. Os picos costumam ser listas publicadas de uma vez: no maior deles, ${lotes.grupo} respondeu por ${num(lotes.doGrupo)} dos ${casosTexto(lotes.n)}.`
      : 'O horário é o de quando o caso foi encontrado, não o do ataque.';
  }

  function perfis(estado) {
    const { setores, grupos } = perfil(filtrar(estado.casos, { pais: estado.pais }));
    const max = Math.max(0.01, ...grupos.flatMap((g) => g.celulas.map((c) => c.parte)));
    $('perfil').replaceChildren(
      el('thead', {}, el('tr', {}, el('th', { scope: 'col', textContent: 'Grupo' }), ...setores.map((s) => el('th', { scope: 'col', textContent: s })))),
      el('tbody', {}, ...grupos.map((g) => el('tr', {},
        el('th', { scope: 'row' }, g.grupo, el('small', { textContent: casosTexto(g.total) })),
        ...g.celulas.map((c) => {
          const td = el('td', { className: `tom${tom(c.parte, max)}` });
          if (!c.n) { td.append(el('span', { className: 'zero', textContent: '0' })); return td; }
          const b = el('button', { type: 'button', textContent: `${Math.round(c.parte * 100)}%`, onclick: () => { mudar({ grupo: g.grupo, setor: c.setor, dia: null }); irAoPainel(); } });
          b.dataset.dica = `${g.grupo} em ${c.setor.toLowerCase()}: ${casosTexto(c.n)}`;
          td.append(b);
          return td;
        })))));
    $('sem-perfil').hidden = grupos.length > 0;
  }

  const irAoPainel = () => { dica.hidden = true; document.querySelector('.sala').scrollIntoView(); };

  document.querySelectorAll('[data-campo]').forEach((b, _, todos) => {
    b.onclick = () => {
      campo = b.dataset.campo;
      todos.forEach((x) => x.setAttribute('aria-pressed', x === b));
      if (ultimo) subidas(ultimo, ultimo.verificadoEm);
    };
  });

  return {
    desenhar(estado) {
      ultimo = estado;
      if (!estado.casos.length) return;
      const agora = estado.verificadoEm;
      const casos = filtrar(estado.casos, { pais: estado.pais, grupo: estado.grupo, setor: estado.setor });
      resumo(estado, casos, agora);
      comparacao(casos, agora);
      subidas(estado, agora);
      horarios(casos, agora);
      perfis(estado);
    },
  };
}
