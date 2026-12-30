const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const ignored = new Set('qual quais quanto quantos gostaria queria quero comprar compra onde como voces voce posso tem temos para pela pelo esta esse essa isso tambem nacional ingresso ingressos produto produtos omitido documento chave encontre encontro procurar procura procure mostre mostra mostrar loja catalogo tamanho tamanhos numero opcao opcoes vendem vende disponivel disponiveis mais versus contra jogo jogos alguma algum alguma suas seus tem tenho sob uma sao feito feita estoque voces fazem'.split(' '));
const sizeLabel = /^(?:xxg|xgg|xg|egg|ggg|gg|pp|g|m|p|s|xs|xl|xxl|l|\d{2})$/i;
const namedSize = /\b(?:tamanhos?|n[uú]mero|veste)\s*(?:(?:é|e|de)\s+)?[:=-]?\s*(xxg|xgg|xg|egg|ggg|gg|pp|g|m|p|xs|s|xxl|xl|l|\d{2})\b/gi;
const standaloneSize = /\b(PP|GGG|GG|XGG|XXG|EGG|XG|XS|XXL|XL|M|G|P|S|L)\b/g;

const contains = value => ({ contains: value, mode: 'insensitive' });

function variantSize(size) {
  return { OR: [
    { label: { equals: size, mode: 'insensitive' } },
    ...[' ', '-', '/', '·'].flatMap(separator => [
      { label: { startsWith: `${size}${separator}`, mode: 'insensitive' } },
      { label: { endsWith: `${separator}${size}`, mode: 'insensitive' } },
    ]),
    { label: contains(` ${size} `) },
  ] };
}

function productFields(search, admin = false) {
  const filter = contains(search);
  return [{ name: filter }, { category: filter }, { description: filter },
    { variants: { some: { ...(admin ? {} : { active: true }), OR: [{ sku: filter }, { label: filter }] } } }];
}

const inSize = size => ({ variants: { some: { active: true, ...variantSize(size) } } });

export function catalogSearch(search, admin) {
  if (admin) return { OR: productFields(search, true) };
  if (sizeLabel.test(search)) return inSize(search);
  const size = [...search.matchAll(namedSize)].at(-1)?.[1];
  if (!size) return { OR: productFields(search) };
  const term = search.replace(namedSize, '').replace(/\s+no\s*$/i, '').trim();
  return { ...inSize(size), ...(term && { OR: productFields(term) }) };
}

export async function assistantProducts(client, messages) {
  const settings = await client.shopSettings.findUnique({ where: { id: 'main' }, select: { enabled: true, mode: true } });
  if (!settings?.enabled || settings.mode !== 'INTERNAL') return [];
  const questions = messages.filter(row => row.role === 'user').slice(-3).reverse().map(row => row.content);
  const latest = questions[0] || '';
  const sizeMatches = value => [...value.matchAll(namedSize), ...value.matchAll(standaloneSize)].map(match => match[1].toUpperCase());
  const words = value => [...new Set((value.toLowerCase().match(/\p{L}{3,}/gu) || [])
    .map(word => /^(camisas|camisetas)$/.test(word) ? word.slice(0, -1) : word)
    .filter(word => !ignored.has(normalize(word)) && !sizeLabel.test(word)))];
  const currentTerms = words(latest.replace(namedSize, ''));
  const sizes = [...new Set(sizeMatches(latest))];
  const terms = (currentTerms.length ? currentTerms : sizes.length ? questions.slice(1).flatMap(words) : []).slice(0, 12);
  const catalog = { active: true, archivedAt: null, variants: { some: { active: true } } };
  const select = { id: true, name: true, category: true, priceCents: true, description: true,
    variants: { where: { active: true }, select: { label: true }, take: 30 } };
  const matchingTerms = terms.map(term => ({ OR: productFields(term) }));
  const sizeFilter = sizes.map(inSize);
  const products = await client.product.findMany({
    where: { ...catalog, AND: [...matchingTerms, ...(sizeFilter.length ? [{ OR: sizeFilter }] : [])] },
    orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }], select, take: matchingTerms.length ? 40 : 8,
  });
  function score(product) {
    const title = normalize(`${product.name} ${product.category}`);
    const description = normalize(product.description);
    return terms.reduce((total, term) => total + (title.includes(normalize(term)) ? 2 : Number(description.includes(normalize(term)))), 0);
  }
  return products.sort((a, b) => score(b) - score(a)).slice(0, 10)
    .map(({ variants, ...product }) => ({ ...product, description: product.description.slice(0, 180), sizes: variants.map(variant => variant.label) }));
}
