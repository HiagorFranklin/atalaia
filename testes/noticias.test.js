import test from 'node:test';
import assert from 'node:assert/strict';
import { juntarNoticias, lerFeed } from '../coletor/noticias.js';

const AGORA = Date.parse('2026-12-30T12:00:00Z');
const item = ({ titulo = 'T', link = 'https://x.com/a', data = 'Tue, 29 Dec 2026 10:00:00 GMT', cat = '' } = {}) =>
  `<item><title>${titulo}</title><link>${link}</link><pubDate>${data}</pubDate>${cat && `<category><![CDATA[${cat}]]></category>`}<description>corpo</description></item>`;
const ler = (itens, feed = {}) => lerFeed(`<rss><channel><title>Canal</title>${itens.join('')}</channel></rss>`, { fonte: 'F', idioma: 'pt', ...feed }, AGORA);

test('decodifica CDATA e entidades, tira tags e parâmetros de rastreio', () => {
  const [a, b] = ler([
    item({ titulo: '<![CDATA[Ação &amp; <b>reação</b>]]>', link: '<![CDATA[https://x.com/a?utm_source=rss&id=1]]>' }),
    item({ titulo: 'It&amp;#8217;s', link: 'https://x.com/b' }),
  ]);
  assert.equal(a.titulo, 'Ação & reação');
  assert.equal(a.link, 'https://x.com/a?id=1');
  assert.equal(b.titulo, 'It’s');
  assert.deepEqual(Object.keys(a).sort(), ['fonte', 'idioma', 'link', 't', 'titulo']);
});

test('descarta links perigosos, datas inválidas, antigas e futuras', () => {
  assert.equal(ler([
    item({ link: 'javascript:alert(1)' }), item({ link: 'http://x.com/a' }), item({ data: 'ontem' }),
    item({ data: 'Tue, 01 Dec 2026 10:00:00 GMT' }), item({ data: 'Fri, 01 Jan 2027 10:00:00 GMT' }),
  ]).length, 0);
});

test('filtra por categoria ou por assunto do título', () => {
  const itens = [
    item({ titulo: 'Ar-condicionado em oferta', cat: 'Casa' }),
    item({ titulo: 'Novo app', link: 'https://x.com/b', cat: 'Segurança e Privacidade' }),
    item({ titulo: 'Hackers invadem banco', link: 'https://x.com/c', cat: 'IA' }),
  ];
  assert.deepEqual(ler(itens, { categoria: /^Segurança/i }).map((n) => n.titulo), ['Novo app']);
  assert.deepEqual(ler(itens, { categoria: /^Segurança/i, porAssunto: true }).map((n) => n.titulo).sort(), ['Hackers invadem banco', 'Novo app']);
});

test('vazamento só conta como segurança quando é de dados', () => {
  const r = ler([
    item({ titulo: 'Novo fone da Samsung vaza em imagens' }),
    item({ titulo: 'Loja vaza dados de clientes', link: 'https://x.com/b' }),
    item({ titulo: 'Dados de 2 milhões de pessoas vazam', link: 'https://x.com/c' }),
  ], { porAssunto: true });
  assert.equal(r.length, 2);
});

test('feed sem itens gera erro, e a fonte que falhou mantém as notícias anteriores', () => {
  assert.throws(() => lerFeed('<html></html>', { fonte: 'F' }, AGORA));
  const n = (fonte, link, t) => ({ fonte, link, t, titulo: link });
  const r = juntarNoticias(
    [{ feed: { fonte: 'A' }, noticias: [n('A', '1', AGORA - 5), n('A', '1', AGORA - 9)] }, { feed: { fonte: 'B' }, noticias: null }],
    [n('A', 'velha', AGORA - 1), n('B', '2', AGORA - 2)], AGORA);
  assert.deepEqual(r.map((x) => x.link), ['2', '1']);
});
