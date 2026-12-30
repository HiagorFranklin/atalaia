// Botão "Instalar": usa a janela do navegador quando ela existe e, nos outros, explica o caminho.
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function passos() {
  const ua = navigator.userAgent;
  const ipad = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(ua) || ipad) return ['Toque no botão Compartilhar do navegador.', 'Escolha “Adicionar à Tela de Início”.', 'Toque em “Adicionar”.'];
  if (/Android/.test(ua)) return ['Abra o menu do navegador, no canto da tela.', 'Escolha “Instalar app” ou “Adicionar à tela inicial”.', 'Confirme.'];
  if (/Firefox/.test(ua)) return ['Abra este site no Chrome ou no Edge.', 'Clique em “Instalar” de novo.'];
  if (/Macintosh/.test(ua) && !/Chrome|Edg/.test(ua)) return ['Abra o menu Arquivo do Safari.', 'Escolha “Adicionar ao Dock”.'];
  return ['Abra o menu do navegador, no canto superior direito.', 'Procure a opção de instalar este site como aplicativo.', 'Confirme.'];
}

export function prepararInstalacao({ $, el }) {
  const botao = $('instalar'); const janela = $('como-instalar');
  let convite = null;
  const atualizar = () => { botao.hidden = instalado(); };
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); convite = e; atualizar(); });
  addEventListener('appinstalled', () => { convite = null; botao.hidden = true; janela.close(); });
  matchMedia('(display-mode: standalone)').addEventListener('change', atualizar);
  atualizar();

  botao.onclick = async () => {
    if (convite) {
      const c = convite; convite = null; // cada convite do navegador só vale uma vez
      await c.prompt();
      return;
    }
    $('passos-instalar').replaceChildren(...passos().map((p) => el('li', { textContent: p })));
    janela.showModal();
  };
  janela.onclick = (e) => { if (e.target === janela) janela.close(); };

  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch((erro) => console.warn('Sem uso offline:', erro));
}
