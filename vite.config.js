import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'vite';
import { coletar } from './coletor/index.js';

const MEIA_HORA = 30 * 60_000;

// No desenvolvimento, o próprio servidor mantém os dados em dia.
const coletaAutomatica = {
  name: 'coleta-automatica',
  apply: 'serve',
  configureServer(servidor) {
    coletar();
    const relogio = setInterval(coletar, MEIA_HORA);
    servidor.httpServer?.on('close', () => clearInterval(relogio));
  },
};

// Só na versão final: o navegador recusa qualquer script, estilo ou conexão de fora do site.
const politica = ["default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self' data:", "img-src 'self' data: blob:", "connect-src 'self'", "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'"].join('; ');
const seguranca = {
  name: 'seguranca',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: politica }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'referrer', content: 'strict-origin-when-cross-origin' }, injectTo: 'head' },
  ],
};

// Gera o sw.js com a lista dos arquivos desta versão. Das fontes, entra só o alfabeto latino.
const semInternet = {
  name: 'sem-internet',
  apply: 'build',
  async writeBundle(opcoes, pacote) {
    const arquivos = ['./', ...Object.keys(pacote).filter((f) => /\.(js|css)$|-latin-wght.*\.woff2$/.test(f)).sort()];
    const pagina = await readFile(`${opcoes.dir}/index.html`);
    const versao = createHash('sha256').update(arquivos.join()).update(pagina).digest('hex').slice(0, 10);
    const modelo = await readFile(new URL('./src/sw.js', import.meta.url), 'utf8');
    await writeFile(`${opcoes.dir}/sw.js`, modelo.replace('__VERSAO__', versao).replace("['__ARQUIVOS__']", JSON.stringify(arquivos)));
  },
};

export default defineConfig({
  base: './',
  plugins: [coletaAutomatica, seguranca, semInternet],
  server: { host: '127.0.0.1', port: 5190, strictPort: true, watch: { ignored: ['**/public/dados/**', '**/.cache/**'] } },
  build: { chunkSizeWarningLimit: 900 },
});
