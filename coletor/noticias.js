// Lê feeds RSS e guarda só título, link, data e fonte. O texto das matérias fica no site de origem.

const DIA_MS = 86_400_000;
const SEGURANCA = /seguran[çc]a|hacker|ransomware|malware|v[íi]rus|golpe|phishing|vaza.*(?:dados|senhas|informaç|conversas|clientes)|dados.*vaza|vulnerabilidade|falha|brecha|ciber|invas|invad|senha|criptografia|spyware|trojan|botnet|ddos|fraude/i;

/** `categoria`: só entra matéria marcada com ela. `porAssunto`: só entra se o título falar de segurança. */
export const FEEDS = [
  { fonte: 'CISO Advisor', idioma: 'pt', url: 'https://www.cisoadvisor.com.br/feed/' },
  { fonte: 'Tecnoblog', idioma: 'pt', url: 'https://tecnoblog.net/feed/', categoria: /^Segurança/i },
  { fonte: 'Canaltech', idioma: 'pt', url: 'https://canaltech.com.br/rss/', categoria: /^Segurança/i, porAssunto: true },
  { fonte: 'Cybersec Brazil', idioma: 'pt', url: 'https://www.cybersecbrazil.com.br/blog-feed.xml', porAssunto: true },
  { fonte: 'SegInfo', idioma: 'pt', url: 'https://seginfo.com.br/feed/', categoria: /^Notícia/i },
  { fonte: 'Kaspersky Brasil', idioma: 'pt', url: 'https://www.kaspersky.com.br/blog/feed/' },
  { fonte: 'BleepingComputer', idioma: 'en', url: 'https://www.bleepingcomputer.com/feed/', categoria: /^Security/i },
  { fonte: 'The Hacker News', idioma: 'en', url: 'https://feeds.feedburner.com/TheHackersNews' },
  { fonte: 'The Record', idioma: 'en', url: 'https://therecord.media/feed/' },
  { fonte: 'Krebs on Security', idioma: 'en', url: 'https://krebsonsecurity.com/feed/' },
];

const NOMEADAS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
const codigo = (n, original) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : original);
const decodificar = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (tudo, hex, dec, nome) =>
  hex ? codigo(parseInt(hex, 16), tudo) : dec ? codigo(Number(dec), tudo) : NOMEADAS[nome.toLowerCase()] ?? tudo);

const limpar = (bruto) => {
  const cru = bruto.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // Duas passadas: alguns feeds codificam as entidades duas vezes (&amp;#8217;).
  return decodificar(decodificar(cru)).replace(/<\/?[a-z][^>]*>/gi, '').replace(/\s+/g, ' ').trim();
};
const campos = (item, tag) => [...item.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi'))].map((m) => limpar(m[1]));

const linkSeguro = (s) => {
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return null;
    for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k)) u.searchParams.delete(k);
    return u.href;
  } catch { return null; }
};

/** Transforma o XML de um feed na lista de notícias recentes daquela fonte. */
export function lerFeed(xml, feed, agora = Date.now(), { dias = 14, max = 15 } = {}) {
  const itens = String(xml).match(/<item[\s>][\s\S]*?<\/item>/gi);
  if (!itens) throw new Error(`${feed.fonte}: o feed veio sem notícias`);
  return itens.map((item) => {
    const titulo = (campos(item, 'title')[0] ?? '').replace(/\s*\|\s*Blog oficial da Kaspersky$/i, '').slice(0, 220);
    return { t: Date.parse(campos(item, 'pubDate')[0]), titulo, link: linkSeguro(campos(item, 'link')[0]), categorias: campos(item, 'category') };
  }).filter((n) => {
    if (!n.titulo || !n.link || !(n.t <= agora && n.t >= agora - dias * DIA_MS)) return false;
    if (!feed.categoria && !feed.porAssunto) return true;
    return Boolean((feed.categoria && n.categorias.some((c) => feed.categoria.test(c))) || (feed.porAssunto && SEGURANCA.test(n.titulo)));
  }).sort((a, b) => b.t - a.t).slice(0, max)
    .map(({ t, titulo, link }) => ({ t, titulo, link, fonte: feed.fonte, idioma: feed.idioma }));
}

/** Junta as fontes; a que falhou mantém as notícias que já tinha. */
export function juntarNoticias(resultados, anteriores = [], agora = Date.now()) {
  const vistos = new Set();
  return resultados
    .flatMap(({ feed, noticias }) => noticias ?? anteriores.filter((n) => n.fonte === feed.fonte && n.t >= agora - 14 * DIA_MS))
    .sort((a, b) => b.t - a.t)
    .filter((n) => !vistos.has(n.link) && vistos.add(n.link));
}
