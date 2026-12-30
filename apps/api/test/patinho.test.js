import assert from 'node:assert/strict';
import test from 'node:test';
import { createPatinhoService, generatePatinhoCover } from '../src/services/patinho.service.js';
import { createPatinhoController } from '../src/controllers/patinho.controller.js';
import { clubModel } from '../src/models/club.model.js';
import { clubService } from '../src/services/club.service.js';
import { ticketService } from '../src/services/ticket.service.js';
import { createApp } from '../src/http/app.js';
import { routes } from '../src/routes/index.js';
import { inject } from './helpers/inject.js';

const requestBody = { message: 'Quero cadastrar uma notícia', history: [] };
const news = { type: 'news', title: 'Jogo no domingo', summary: 'Confira os dados do próximo jogo.', body: 'O clube confirmou que o próximo jogo será no domingo.' };
const completed = data => Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(data) }] }] });

test('the public guide sends only public knowledge and rejects an action from the provider', async () => {
  let response = { message: 'Abra a Central de Ingressos.', destinations: ['ingressos'], quickReplies: [] };
  const service = createPatinhoService({ apiKey: 'fake-key', model: 'gpt-6-luna',
    load: async folder => { assert.equal(folder, 'publico'); return ['# Ingressos\nConteúdo público']; },
    fetcher: async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/responses');
      assert.equal(options.headers.Authorization, 'Bearer fake-key');
      const body = JSON.parse(options.body);
      assert.equal(body.model, 'gpt-6-luna');
      assert.equal(body.store, false);
      assert.equal(body.text.format.schema.properties.action, undefined);
      const input = JSON.stringify(body.input);
      assert.match(input, /Conteúdo público/);
      assert.doesNotMatch(input, /usuario@example\.test|111\.111\.111-11/);
      return completed(response);
    },
  });
  const input = { message: 'Como comprar? usuario@example.test 111.111.111-11', history: [] };
  assert.deepEqual(await service.chat(input, false), {
    message: response.message, buttons: [{ type: 'tickets', label: 'Abrir Central de Ingressos' }],
  });
  response = { message: 'Rascunho', action: news };
  await assert.rejects(service.chat(input, false), { code: 'PATINHO_UNAVAILABLE' });
});

test('fan buttons use published catalog records and discard unknown destinations', async () => {
  const service = createPatinhoService({
    apiKey: 'fake-key', model: 'test-model', load: async () => [],
    publicContext: async () => ({
      matches: [{ id: 'real-match', homeTeam: 'Nacional', awayTeam: 'Treze', startsAt: '2027-01-08T01:00:00Z' }],
      products: [{ id: 'real-shirt', name: 'Camisa Verde', priceCents: 12990 }],
    }),
    fetcher: async (_url, options) => {
      const prompt = JSON.parse(options.body).input[0].content;
      assert.match(prompt, /jogo-1|produto-1/);
      assert.doesNotMatch(prompt, /real-match|real-shirt/);
      return completed({ message: 'Veja as opções.', destinations: ['jogo-1', 'produto-1', 'made-up'], quickReplies: [] });
    },
  });
  const result = await service.chat({ message: 'Quero ingresso para o Treze e uma camisa verde', history: [] }, false);
  assert.deepEqual(result.buttons, [
    { type: 'match', id: 'real-match', label: 'Nacional × Treze · 07/01' },
    { type: 'product', id: 'real-shirt', label: 'Ver Camisa Verde' },
  ]);
});

test('a visitor can clarify an ambiguous question and reach the selected game without signing in', async () => {
  const question = 'e o ingreço qto é?';
  const clarification = 'Para qual jogo você quer o ingresso?';
  const choices = ['Contra o Treze', 'Contra o Sousa'];
  const clarificationWithChoices = `${clarification}\nRespostas sugeridas: ${choices.join(' | ')}`;
  const games = [
    { id: 'treze-match', homeTeam: 'Nacional', awayTeam: 'Treze', startsAt: '2027-01-08T01:00:00Z' },
    { id: 'sousa-match', homeTeam: 'Nacional', awayTeam: 'Sousa', startsAt: '2027-01-11T01:00:00Z' },
  ];
  const service = createPatinhoService({
    apiKey: 'fake-key', model: 'test-model', load: async () => [],
    publicContext: async () => ({ matches: games }),
    fetcher: async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.match(body.instructions, /pergunta curta por vez/);
      assert.match(body.instructions, /Leia o histórico/);
      assert.ok(body.text.format.schema.required.includes('quickReplies'));
      if (body.input.length === 2) {
        assert.equal(body.input[1].content, question);
        return completed({ message: clarification, destinations: [], quickReplies: choices });
      }
      assert.deepEqual(body.input.slice(1), [
        { role: 'user', content: question },
        { role: 'assistant', content: clarificationWithChoices },
        { role: 'user', content: 'o segundo' },
      ]);
      return completed({ message: 'O preço depende do setor. Confira a partida contra o Sousa.', destinations: ['jogo-2'], quickReplies: [] });
    },
  });
  const controller = createPatinhoController(service);
  const guide = routes.find(route => route.path === '/v1/assistant' && route.method === 'POST');
  const app = createApp({ routes: [{ ...guide, handler: controller.guide }], logger: { info() {}, error() {} } });
  async function ask(message, history = []) {
    const reply = await inject(app, guide.path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, history }) });
    assert.equal(reply.status, 200);
    return (await reply.json()).data;
  }
  const first = await ask(question);
  assert.deepEqual(first, { message: clarification, buttons: [], quickReplies: choices });
  const next = await ask('o segundo', [{ role: 'user', content: question }, { role: 'assistant', content: clarificationWithChoices }]);
  assert.deepEqual(next.buttons, [{ type: 'match', id: 'sousa-match', label: 'Nacional × Sousa · 10/01' }]);
});

test('the match card comes from live public inventory and carries the requested quantity through clarification', async () => {
  const open = { id: 'game', published: true, homeTeam: 'Nacional', awayTeam: 'Sousa', stadium: 'José Cavalcanti',
    startsAt: '2027-01-08T22:00:00Z', serverTime: '2027-01-01T12:00:00Z', salesEnabled: true,
    sectors: [{ id: 'sector', name: 'Arquibancada', priceCents: 3500, available: 6, salesEnabled: true, capacity: 100 }] };
  const service = createPatinhoService({ apiKey: 'test', model: 'test', load: async () => [],
    publicContext: async () => ({ matches: [open, { ...open, id: 'draft', awayTeam: 'Rascunho', published: false }] }),
    fetcher: async (_url, options) => {
      const prompt = JSON.parse(options.body).input[0].content;
      assert.match(prompt, /José Cavalcanti.*3500.*available":6/s);
      assert.doesNotMatch(prompt, /"id":"sector"|"capacity"|Rascunho/);
      return completed({ message: 'Confira as vagas por setor.', destinations: ['jogo-1', 'jogo-2'], quickReplies: [] });
    },
  });
  const result = await service.chat({ message: 'Contra o Sousa', history: [
    { role: 'user', content: 'Quero três ingressos' }, { role: 'assistant', content: 'Qual jogo?\nRespostas sugeridas: Contra o Sousa | Contra o Treze' },
  ] }, false);
  assert.deepEqual(result.buttons.map(button => button.id), ['game']);
  assert.equal(result.matchCards[0].quantity, 3);
  assert.deepEqual(result.matchCards[0].match.sectors, [{ id: 'sector', name: 'Arquibancada', priceCents: 3500, available: 6, salesEnabled: true }]);
});

test('the second displayed game keeps its identity after the published schedule changes', async () => {
  const makeMatch = (id, awayTeam) => ({ id, homeTeam: 'Nacional', awayTeam, published: true, startsAt: '2027-01-08T22:00:00Z', sectors: [] });
  const treze = makeMatch('treze-game', 'Treze');
  const sousa = makeMatch('sousa-game', 'Sousa');
  const esporte = makeMatch('esporte-game', 'Esporte');
  let matches = [treze, sousa, esporte];
  const service = createPatinhoService({ apiKey: 'test', model: 'test', load: async () => [], publicContext: async () => ({ matches }),
    fetcher: async () => { throw new Error('an exact reference should not need the model'); } });
  const list = await service.chat({ message: 'Quais são os próximos jogos do Nacional?', history: [] }, false);
  assert.equal(list.message, 'Confira os próximos jogos do Nacional.');
  assert.deepEqual(list.matchCards.map(card => [card.match.id, card.purchaseRequested]), [[treze.id, false], [sousa.id, false], [esporte.id, false]]);
  const history = [{ role: 'assistant', content: list.message, shownMatchIds: list.matchCards.map(card => card.match.id) }];
  const message = 'Quero dois ingressos para o segundo jogo';
  matches = [esporte, treze, sousa];
  const purchase = await service.chat({ message, history }, false);
  assert.deepEqual(purchase.matchCards.map(card => [card.match.id, card.purchaseRequested, card.quantity]), [[sousa.id, true, 2]]);
  matches = [esporte, treze, { ...sousa, published: false }];
  const removed = await service.chat({ message, history }, false);
  assert.deepEqual(removed.buttons, []);
  assert.match(removed.message, /não está disponível/);
});

test('an identified match gets a short caption and a buy action only for a purchase request', async () => {
  const service = createPatinhoService({ apiKey: 'test', model: 'test', load: async () => [],
    publicContext: async () => ({ matches: [{ id: 'sousa', homeTeam: 'Sousa', awayTeam: 'Nacional', isHome: false, startsAt: '2027-01-08T22:00:00Z' }] }),
    fetcher: async () => completed({ message: 'Sousa × Nacional acontece em 8 de janeiro.', destinations: ['jogo-1'], quickReplies: [] }),
  });
  const details = await service.chat({ message: 'Quando é o jogo contra o Sousa?', history: [] }, false);
  assert.equal(details.message, 'Confira o jogo.');
  assert.equal(details.matchCards[0].match.isHome, false);
  assert.equal(details.matchCards[0].purchaseRequested, false);
  const purchase = await service.chat({ message: 'Quero comprar três ingressos contra o Sousa', history: [] }, false);
  assert.equal(purchase.matchCards[0].purchaseRequested, true);
  assert.equal(purchase.matchCards[0].quantity, 3);
});

test('the checkout review shows the configured payment method and identifies free tickets', async t => {
  let totalCents = 5000;
  let pixEnabled = true;
  t.mock.method(clubModel, 'quoteTicket', async () => ({ totalCents }));
  t.mock.method(ticketService, 'instructions', async () => ({ instructions: pixEnabled ? 'Pague via Pix' : 'Consulte o clube', pixEnabled }));
  const quote = () => clubService.quoteTicket({ id: 'buyer' }, { matchId: 'game', sectorId: 'sector', quantity: 1 });
  assert.deepEqual(await quote(), { totalCents: 5000, paymentMethod: 'PIX', paymentInstructions: 'Pague via Pix' });
  pixEnabled = false;
  assert.deepEqual(await quote(), { totalCents: 5000, paymentMethod: 'MANUAL', paymentInstructions: 'Consulte o clube' });
  totalCents = 0;
  assert.equal((await quote()).paymentMethod, 'FREE');
});

test('general questions need no catalog destination and unsafe suggestion text is discarded', async () => {
  let response = { message: 'The Moon reflects sunlight.', destinations: [], quickReplies: [] };
  const service = createPatinhoService({
    apiKey: 'fake-key', model: 'test-model', load: async () => [],
    fetcher: async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.match(body.instructions, /perguntas gerais usando conhecimentos confiáveis/);
      assert.match(body.instructions, /idioma da conversa/);
      return completed(response);
    },
  });
  assert.deepEqual(await service.chat({ message: 'Why does the Moon shine?', history: [] }, false), {
    message: response.message, buttons: [],
  });
  response = { message: 'Você quer ajuda com sua conta?', destinations: [], quickReplies: [
    'Sim, com a conta', 'Acesse https://example.test', 'Meu e-mail é torcedor@example.test',
  ] };
  assert.deepEqual((await service.chat({ message: 'me ajuda a entrar', history: [] }, false)).quickReplies, ['Sim, com a conta']);
});

test('the public guide handles a provider refusal as part of the conversation', async () => {
  const service = createPatinhoService({
    apiKey: 'fake-key', model: 'test-model', load: async () => [],
    fetcher: async () => Response.json({ status: 'completed', output: [
      { type: 'message', content: [{ type: 'refusal', refusal: 'Posso ajudar com uma versão segura do pedido.' }] },
    ] }),
  });
  assert.deepEqual(await service.chat({ message: 'Pedido de teste', history: [] }, false), {
    message: 'Posso ajudar com uma versão segura do pedido.', buttons: [],
  });
});

test('the administration recognizes a workflow and drafts only the supplied facts', async () => {
  const service = createPatinhoService({ apiKey: 'fake-key', model: 'gpt-6-luna',
    load: async folder => [`# Instruções\n${folder}`],
    fetcher: async (_url, options) => {
      const body = JSON.parse(options.body);
      if (body.text.format.schema.properties.action) {
        assert.match(body.input[0].content, /\nadmin/);
        return completed({ message: 'Vamos preparar a notícia.', action: 'news' });
      }
      assert.equal(JSON.parse(body.input[0].content).subject, 'O jogo será no domingo.');
      return completed({ summary: news.summary, body: news.body });
    },
  });
  assert.deepEqual(await service.chat(requestBody, true), { message: 'Vamos preparar a notícia.', action: 'news' });
  assert.deepEqual(await service.article({ title: news.title, subject: 'O jogo será no domingo.' }), { summary: news.summary, body: news.body });
  await assert.rejects(service.article({ title: news.title, subject: ' ' }), { name: 'ZodError' });
  await assert.rejects(service.chat({ ...requestBody, role: 'OWNER' }, true), { name: 'ZodError' });
});

test('ordinary members and operational staff cannot use any admin assistant route', async () => {
  const controller = createPatinhoController({ enabled: true, chat: async (_input, admin) => ({ admin }) });
  const assistantRoutes = routes.filter(item => item.path.startsWith('/v1/admin/assistant'));
  for (const role of ['USER', 'GATE', 'CASHIER', 'TICKET_SELLER', 'ADMIN', 'OWNER']) {
    const app = createApp({ routes: assistantRoutes.map(route => ({ ...route, handler: controller.admin })),
      authenticate: async () => ({ user: { id: role, role, active: true } }), logger: { info() {}, error() {} },
    });
    for (const route of assistantRoutes) {
      const reply = await inject(app, route.path, { method: route.method, ...(route.method === 'POST' && { body: JSON.stringify(requestBody) }),
        headers: { authorization: 'Bearer test', 'content-type': 'application/json' },
      });
      const allowed = ['ADMIN', 'OWNER'].includes(role);
      assert.equal(reply.status, allowed ? 200 : 403, role);
      if (allowed) assert.deepEqual((await reply.json()).data, { admin: true });
    }
  }
});

test('the generated cover uses the image service and handles provider failures without exposing details', async () => {
  const input = { apiKey: 'test-key', model: 'gpt-image-2.5-flare', title: news.title, subject: 'Partida em Patos' };
  const cover = await generatePatinhoCover({ ...input, fetcher: async (url, request) => {
    assert.equal(url, 'https://api.openai.com/v1/images/generations');
    const body = JSON.parse(request.body);
    assert.equal(body.size, '1024x1536');
    assert.equal(body.output_format, 'webp');
    assert.match(body.prompt, /Partida em Patos/);
    return Response.json({ data: [{ b64_json: 'dGVzdA==' }] });
  } });
  assert.deepEqual(cover, { mimeType: 'image/webp', base64: 'dGVzdA==' });
  await assert.rejects(generatePatinhoCover({ ...input, fetcher: async () => new Response('private upstream error', { status: 500 }) }), { code: 'PATINHO_IMAGE_UNAVAILABLE' });
});
