// Modo TV: tela cheia, sem controles, alternando sozinho entre o mundo, países e grupos.
import { contar } from './dados.js';

const POR_CENA = 12_000;

export function criarTv({ $, estado, nomePais, mudar, focar, recentrar, aoSair }) {
  let relogio = 0; let i = 0; let trava = null; let ligado = false;
  const topo = (campo, n) => [...contar(estado.casos, campo)].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  const cenas = () => {
    const paises = topo('pais', 5).filter((p) => p !== 'BR').slice(0, 3);
    const grupos = topo('grupo', 3);
    return [
      { titulo: 'Mundo', filtro: {} }, { titulo: 'Brasil', filtro: { pais: 'BR' } },
      ...paises.flatMap((p, n) => [{ titulo: nomePais(p), filtro: { pais: p } }, grupos[n] && { titulo: `Grupo ${grupos[n]}`, filtro: { grupo: grupos[n] } }]).filter(Boolean),
    ];
  };
  const cena = () => {
    const lista = cenas(); const c = lista[i++ % lista.length];
    mudar({ pais: null, grupo: null, setor: null, dia: null, ...c.filtro });
    if (c.filtro.pais) focar(c.filtro.pais); else recentrar();
    $('cena-nome').textContent = c.titulo;
    const barra = $('cena-barra');
    barra.style.animation = 'none'; void barra.offsetWidth; barra.style.animation = '';
  };
  const acender = async () => { try { trava = await navigator.wakeLock?.request('screen'); } catch { /* sem trava, a TV usa o próprio descanso de tela */ } };

  async function entrar() {
    if (ligado) return;
    ligado = true;
    document.body.classList.add('tv');
    $('cena').hidden = false;
    scrollTo(0, 0);
    i = 0; cena();
    relogio = setInterval(cena, POR_CENA);
    $('sair-tv').focus({ preventScroll: true });
    acender();
    try { await document.documentElement.requestFullscreen(); } catch { /* sem permissão, segue na janela */ }
  }
  function sair() {
    if (!ligado) return;
    ligado = false;
    clearInterval(relogio);
    trava?.release(); trava = null;
    document.body.classList.remove('tv');
    $('cena').hidden = true;
    if (document.fullscreenElement) document.exitFullscreen();
    mudar({ pais: null, grupo: null, setor: null, dia: null });
    recentrar();
    aoSair();
  }
  addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) sair(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') sair(); });
  document.addEventListener('visibilitychange', () => { if (ligado && !document.hidden) acender(); });
  $('sair-tv').onclick = sair;
  return { entrar, get ligado() { return ligado; } };
}
