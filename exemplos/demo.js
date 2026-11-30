// Mostra o cálculo com empresas inventadas, sem acessar nenhuma API.
const { calcularRisco, calcularOportunidade } = require('../src/acao-hubspot.js');

const agora = Date.parse('2030-06-30T12:00:00Z');
const ha = (dias) => new Date(agora - dias * 86400000).toISOString();
const empresas = [
  { nome: 'Padaria Exemplo', ativo: true, modulos: ['Agenda'], ultimoContato: ha(5), tickets: [] },
  { nome: 'Café Fictício', ativo: true, modulos: ['Agenda'], ultimoContato: ha(2), tickets: [{ etapa: 'demo_pedido', criadoEm: ha(3) }] },
  { nome: 'Pizzaria Teste', ativo: false, modulos: [], ultimoContato: ha(40), tickets: [{ etapa: 'demo_saida', criadoEm: ha(10) }] },
  { nome: 'Mercado Demo', ativo: true, modulos: null, ultimoContato: null, tickets: [] },
];

console.table(empresas.map((e) => {
  const r = calcularRisco(e, agora);
  return { empresa: e.nome, ...r, ...calcularOportunidade(e, r.risco) };
}));
