// Deixa o Atalaia abrir sem internet. O build troca VERSAO e ARQUIVOS (veja vite.config.js).
const VERSAO = '__VERSAO__';
const ARQUIVOS = ['__ARQUIVOS__'];
const PREFIXO = 'atalaia-'; // outros sites do mesmo endereço (github.io) guardam os próprios caches: não mexer neles
const CASCA = `${PREFIXO}casca-${VERSAO}`;
const DADOS = `${PREFIXO}dados`;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    await (await caches.open(CASCA)).addAll(ARQUIVOS);
    // Já guarda os dados na primeira visita. Se falhar, eles entram na próxima consulta da página.
    await (await caches.open(DADOS)).addAll(['casos', 'falhas', 'noticias'].map((n) => `dados/${n}.json`)).catch(() => {});
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome.startsWith(PREFIXO) && nome !== CASCA && nome !== DADOS) await caches.delete(nome);
    await self.clients.claim();
  })());
});

/** Internet primeiro; sem ela, a última cópia guardada. */
async function redePrimeiro(pedido, cache, chave) {
  const c = await caches.open(cache);
  try {
    const r = await fetch(pedido);
    if (r.ok) await c.put(chave, r.clone());
    return r;
  } catch (erro) {
    const guardado = await c.match(chave);
    if (guardado) return guardado;
    throw erro;
  }
}

/** Arquivos com código no nome nunca mudam: a cópia guardada vale sempre. */
async function copiaPrimeiro(pedido) {
  const c = await caches.open(CASCA);
  const guardado = await c.match(pedido);
  if (guardado) return guardado;
  const r = await fetch(pedido);
  if (r.ok) await c.put(pedido, r.clone());
  return r;
}

self.addEventListener('fetch', (e) => {
  const { request: pedido } = e;
  const url = new URL(pedido.url);
  const raiz = new URL(self.registration.scope);
  if (pedido.method !== 'GET' || url.origin !== raiz.origin || !url.pathname.startsWith(raiz.pathname)) return;
  const caminho = url.pathname.slice(raiz.pathname.length);
  if (pedido.mode === 'navigate') e.respondWith(redePrimeiro(pedido, CASCA, raiz.href));
  else if (caminho.startsWith('dados/')) e.respondWith(redePrimeiro(pedido, DADOS, raiz.href + caminho));
  else if (caminho.startsWith('assets/')) e.respondWith(copiaPrimeiro(pedido));
});
