const test = require('node:test');
const assert = require('node:assert/strict');
const { main, calcularRisco, calcularOportunidade } = require('../src/acao-hubspot.js');

const agora = Date.parse('2030-06-30T12:00:00Z');
const ha = (dias, base = agora) => new Date(base - dias * 86400000).toISOString();
const ticket = (tipo, dias) => ({ etapa: `demo_${tipo}`, criadoEm: ha(dias) });
const risco = (dias, ...tickets) => calcularRisco({ ultimoContato: dias === null ? null : ha(dias), tickets }, agora).risco;

test('classifica pelos dias sem contato, inclusive nos limites', () => {
  assert.deepEqual([0, 14, 15, 30, 31].map((d) => risco(d)), ['baixo', 'baixo', 'medio', 'medio', 'alto']);
});

test('sem data de contato, o resultado é sem_dados', () => assert.equal(risco(null), 'sem_dados'));

test('um pedido sem desfecho eleva o risco até o prazo definido', () => {
  assert.equal(risco(1, ticket('pedido', 14)), 'alto');
  assert.equal(risco(1, ticket('pedido', 15)), 'baixo');
});

test('a saída ou a retenção encerra o pedido', () => {
  assert.equal(risco(1, ticket('pedido', 3), ticket('saida', 2)), 'saida_confirmada');
  assert.equal(risco(1, ticket('pedido', 3), ticket('retencao', 2)), 'baixo');
});

test('quem saiu e voltou é reavaliado, e quem saiu de novo, não', () => {
  assert.equal(risco(1, ticket('saida', 100), ticket('retorno', 50)), 'baixo');
  assert.equal(risco(1, ticket('saida', 100), ticket('retorno', 50), ticket('saida', 5)), 'saida_confirmada');
});

test('a oportunidade respeita o risco e os dados que faltam', () => {
  const empresa = { ativo: true, modulos: ['Agenda'] };
  const nivel = (e, r) => calcularOportunidade(e, r).oportunidade;
  assert.equal(nivel(empresa, 'baixo'), 'alta');
  assert.equal(nivel(empresa, 'medio'), 'media');
  assert.equal(nivel(empresa, 'alto'), 'baixa');
  assert.equal(nivel(empresa, 'saida_confirmada'), 'sem_dados');
  assert.equal(nivel({ ...empresa, modulos: null }, 'baixo'), 'sem_dados');
  assert.equal(nivel({ ...empresa, ativo: false }, 'baixo'), 'baixa');
  assert.equal(nivel({ ativo: true, modulos: ['Relatórios', 'Agenda', 'Estoque'] }, 'baixo'), 'baixa');
});

async function executar(t, { modo, ids = [1], lote, status = 200, paginaSemFim = false } = {}) {
  const chamadas = [];
  process.env.CRM_TOKEN = 'token-de-teste';
  t.mock.method(globalThis, 'fetch', async (url, opcoes = {}) => {
    chamadas.push({ url, metodo: opcoes.method || 'GET', corpo: opcoes.body && JSON.parse(opcoes.body) });
    let json = { properties: { notes_last_updated: ha(1, Date.now()), demo_ativo: 'true', demo_modulos: 'Agenda' } };
    if (url.includes('/associations/')) {
      json = { results: ids.map((toObjectId) => ({ toObjectId })), ...(paginaSemFim && { paging: { next: { after: 'x' } } }) };
    }
    if (url.includes('/batch/read')) {
      json = { results: lote ?? ids.map(() => ({ properties: { hs_pipeline_stage: 'outra', createdate: ha(1, Date.now()) } })) };
    }
    return { ok: status === 200, status, json: async () => json };
  });
  const promessa = main({ object: { objectId: 123 }, inputFields: { modo } });
  return { chamadas, promessa };
}
const gravacoes = (chamadas) => chamadas.filter((c) => c.metodo === 'PATCH');

test('por padrão, só simula', async (t) => {
  const { chamadas, promessa } = await executar(t);
  assert.equal((await promessa).outputFields.modo, 'simular');
  assert.equal(gravacoes(chamadas).length, 0);
});

test('no modo gravar, altera só as propriedades demo_*', async (t) => {
  const { chamadas, promessa } = await executar(t, { modo: 'gravar' });
  await promessa;
  assert.equal(gravacoes(chamadas).length, 1);
  const { properties } = gravacoes(chamadas)[0].corpo;
  assert.ok(Object.keys(properties).every((nome) => nome.startsWith('demo_')));
  assert.equal(properties.demo_risco, 'baixo');
});

test('empresa sem tickets não faz leitura em lote', async (t) => {
  const { chamadas, promessa } = await executar(t, { ids: [] });
  await promessa;
  assert.ok(!chamadas.some((c) => c.url.includes('/batch/read')));
});

for (const [nome, opcoes, erro] of [
  ['erro da API', { status: 401 }, /401/],
  ['leitura incompleta', { lote: [] }, /incompleta/],
  ['tickets acima do limite', { ids: Array.from({ length: 101 }, (_, i) => i + 1) }, /limite/],
  ['páginas acima do limite', { paginaSemFim: true }, /limite/],
]) {
  test(`não grava quando há ${nome}`, async (t) => {
    const { chamadas, promessa } = await executar(t, { modo: 'gravar', ...opcoes });
    await assert.rejects(promessa, erro);
    assert.equal(gravacoes(chamadas).length, 0);
  });
}
