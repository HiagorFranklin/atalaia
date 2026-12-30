// Funções puras: transformam as respostas das fontes no formato que a página usa.

export const DIAS = 30;
const DIA_MS = 86_400_000;

const SETORES = {
  Healthcare: 'Saúde',
  'Professional Services': 'Serviços profissionais',
  Manufacturing: 'Indústria',
  Technology: 'Tecnologia',
  'Retail & E-Commerce': 'Varejo',
  'Financial Services': 'Finanças',
  'Government & Defense': 'Governo e defesa',
  Transportation: 'Transporte',
  Education: 'Educação',
  'Energy & Utilities': 'Energia e saneamento',
  Hospitality: 'Hotelaria e turismo',
  'Agriculture and Food Production': 'Agro e alimentos',
  Construction: 'Construção',
  Telecommunication: 'Telecomunicações',
};

const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const CODIGO = /[([]?\s*\b(?:(?:access|download|unlock)[ _-]?(?:code|key)|pass(?:word|code|key)?|senha)\s*[-:=#]\s*[\w-]{4,}\s*[)\]]?/gi;
const HOSTS_DE_VAZAMENTO = /(?:^|\.)(?:onion|t\.me|telegram\.\w+|x\.com|twitter\.com|temp\.sh|gofile\.io|mega\.nz|mega\.io|anonfiles\.com|pastebin\.com|file\.io|dropmefiles\.com|transfer\.sh)$/i;

/**
 * Os grupos às vezes põem no nome da vítima o código de acesso ao vazamento ou
 * links para arquivos e canais deles. Sobra só o nome ou o domínio da empresa.
 */
export const limparNome = (bruto) => texto(
  String(bruto ?? '')
    .replace(/(?:sample|proof)?\s*:?\s*https?:\/\/([^\s/:)]+)[^\s)]*/gi, (_, host) => (HOSTS_DE_VAZAMENTO.test(host) ? ' ' : ` ${host} `))
    .replace(/\b[a-z2-7.-]+\.onion\b\S*/gi, ' ')
    .replace(/\b(?:t\.me|temp\.sh|gofile\.io|mega\.nz)\/\S+/gi, ' ')
    .replace(CODIGO, ' ')
    .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\(\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s/\\|,;:-]+|[\s/\\|,;:-]+$/g, ''),
  120,
);

/**
 * Casos de ransomware dos últimos 30 dias, do mais novo para o mais antigo.
 * De propósito, a descrição escrita pelos criminosos e o link para o site
 * deles ficam de fora.
 */
export function normalizarCasos(lista, agora = Date.now()) {
  if (!Array.isArray(lista)) throw new Error('formato inesperado: esperava uma lista de vítimas');
  const inicio = agora - DIAS * DIA_MS;
  const vistos = new Set();
  const casos = [];
  for (const v of lista) {
    const t = Date.parse(v?.discovered);
    if (!Number.isFinite(t) || t < inicio || t > agora) continue;
    const nome = limparNome(v.post_title);
    const grupo = texto(v.group_name, 60);
    if (!nome || !grupo) continue;
    const chave = `${grupo}|${nome}`.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const pais = /^[A-Za-z]{2}$/.test(v.country ?? '') ? v.country.toUpperCase() : null;
    casos.push({ t, nome, grupo, pais, setor: SETORES[v.activity] ?? null });
  }
  return casos.sort((a, b) => b.t - a.t);
}

/** Anos (UTC) cobertos pela janela de 30 dias: em janeiro são dois. */
export const anosDaJanela = (agora = Date.now()) =>
  [...new Set([agora - DIAS * DIA_MS, agora].map((t) => new Date(t).getUTCFullYear()))];

/** Junta os arquivos anuais, tira o que saiu da janela e os repetidos. */
export function juntarCasos(partes, agora = Date.now()) {
  const vistos = new Set();
  return partes.flat()
    .filter((c) => c.t >= agora - DIAS * DIA_MS && c.t <= agora)
    .sort((a, b) => b.t - a.t)
    .filter((c) => { const k = `${c.grupo}|${c.nome}`.toLowerCase(); return !vistos.has(k) && vistos.add(k); });
}

/**
 * O ransomware.live permite exibir os dados com crédito, mas não republicar a
 * base em arquivo. O site público leva o nome só dos casos mais recentes e dos
 * brasileiros; os outros entram sem nome, para o mapa e os gráficos.
 */
export const NOMES_RECENTES = 100;
export const versaoPublica = (casos) =>
  casos.map((c, i) => (i < NOMES_RECENTES || c.pais === 'BR' ? c : { ...c, nome: null }));

/** Falhas que a CISA confirmou como exploradas, adicionadas nos últimos `dias`. */
export function normalizarFalhas(catalogo, agora = Date.now(), dias = 60) {
  const lista = catalogo?.vulnerabilities;
  if (!Array.isArray(lista)) throw new Error('formato inesperado: catálogo da CISA sem vulnerabilidades');
  const corte = new Date(agora - dias * DIA_MS).toISOString().slice(0, 10);
  return lista
    .filter((v) => /^CVE-\d{4}-\d{4,}$/.test(v.cveID) && v.dateAdded >= corte)
    .map((v) => ({
      id: v.cveID,
      produto: produto(texto(v.vendorProject, 60), texto(v.product, 80)),
      resumo: texto(v.vulnerabilityName, 200),
      adicionada: v.dateAdded,
      prazo: v.dueDate ?? null,
      ransomware: v.knownRansomwareCampaignUse === 'Known',
      nota: null,
    }))
    .sort((a, b) => b.adicionada.localeCompare(a.adicionada) || b.id.localeCompare(a.id));
}

const produto = (marca, nome) =>
  nome.toLowerCase().startsWith(marca.toLowerCase()) ? nome : `${marca} ${nome}`.trim();

/** Maior nota CVSS publicada no registro da CVE, ou null se ainda não houver. */
export function notaCvss(registro) {
  const c = registro?.containers ?? {};
  const notas = [c.cna, ...(c.adp ?? [])]
    .flatMap((x) => x?.metrics ?? [])
    .flatMap((m) => [m.cvssV4_0, m.cvssV3_1, m.cvssV3_0])
    .map((m) => m?.baseScore)
    .filter((n) => typeof n === 'number' && n >= 0 && n <= 10);
  return notas.length ? Math.max(...notas) : null;
}
