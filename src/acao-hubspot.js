// Custom Code para um workflow de empresas no HubSpot.
// As regras, as etapas e as propriedades demo_* são fictícias.
//
// Secret:  CRM_TOKEN (lê empresas e tickets; só precisa gravar empresas no modo "gravar").
// Entrada: modo. Só o valor "gravar" altera o CRM; qualquer outro apenas simula.
// Saída:   modo, risco, motivo, oportunidade, sugestao.
// Erro:    qualquer falha da API interrompe a ação antes da gravação.

const API = 'https://api.hubapi.com';
const DIA = 24 * 60 * 60 * 1000;
const MAX_TICKETS = 100; // limite da leitura em lote
const MAX_PAGINAS = 4; // até 2.000 associações por empresa

const REGRAS = {
  etapas: { pedido: 'demo_pedido', saida: 'demo_saida', retencao: 'demo_retencao', retorno: 'demo_retorno' },
  diasPedidoPendente: 14,
  diasSemContato: { medio: 15, alto: 30 },
  modulos: ['Relatórios', 'Agenda', 'Estoque'],
};

function data(valor) {
  const tempo = valor ? Date.parse(valor) : NaN;
  return Number.isNaN(tempo) ? null : tempo;
}

function calcularRisco({ ultimoContato, tickets }, agora, regras = REGRAS) {
  const datas = (etapa) => tickets
    .filter((t) => t.etapa === etapa)
    .map((t) => data(t.criadoEm))
    .filter((t) => t !== null && t <= agora);
  const ultima = (etapa) => Math.max(-Infinity, ...datas(etapa));

  const saida = ultima(regras.etapas.saida);
  const retencao = ultima(regras.etapas.retencao);
  const retorno = ultima(regras.etapas.retorno);
  if (saida > Math.max(retencao, retorno)) {
    return { risco: 'saida_confirmada', motivo: 'Saída sem retenção ou retorno depois' };
  }

  // O pedido pode já estar fechado: o que importa é se houve um desfecho depois dele.
  const desfecho = Math.max(saida, retencao);
  const pendentes = datas(regras.etapas.pedido)
    .filter((t) => t > desfecho && agora - t <= regras.diasPedidoPendente * DIA);
  if (pendentes.length > 0) {
    return { risco: 'alto', motivo: `Pedidos de cancelamento sem desfecho: ${pendentes.length}` };
  }

  const contato = data(ultimoContato);
  // Campo vazio não é zero: sem data, não há como classificar.
  if (contato === null) return { risco: 'sem_dados', motivo: 'Sem data de último contato' };
  const dias = Math.max(0, Math.floor((agora - contato) / DIA));
  const risco = dias > regras.diasSemContato.alto ? 'alto' : dias >= regras.diasSemContato.medio ? 'medio' : 'baixo';
  return { risco, motivo: `Dias sem contato: ${dias}` };
}

function calcularOportunidade({ ativo, modulos }, risco, regras = REGRAS) {
  if (risco === 'saida_confirmada' || risco === 'sem_dados' || modulos === null) {
    return { oportunidade: 'sem_dados', sugestao: '' };
  }
  if (!ativo) return { oportunidade: 'baixa', sugestao: 'A empresa não está ativa' };
  if (risco === 'alto') return { oportunidade: 'baixa', sugestao: 'Priorizar a retenção' };
  const faltam = regras.modulos.filter((m) => !modulos.includes(m));
  if (faltam.length === 0) return { oportunidade: 'baixa', sugestao: 'Já usa todos os módulos avaliados' };
  return { oportunidade: risco === 'baixo' ? 'alta' : 'media', sugestao: `Avaliar: ${faltam.join(', ')}` };
}

function criarCliente(token) {
  return async (caminho, opcoes = {}) => {
    const resposta = await fetch(API + caminho, {
      ...opcoes,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    if (!resposta.ok) throw new Error(`O HubSpot respondeu ${resposta.status} em ${caminho.split('?')[0]}`);
    return resposta.json();
  };
}

async function lerTickets(api, empresaId) {
  const ids = new Set();
  let depois;
  let pagina = 0;
  do {
    const cursor = depois ? `&after=${encodeURIComponent(depois)}` : '';
    const r = await api(`/crm/v4/objects/companies/${empresaId}/associations/tickets?limit=500${cursor}`);
    for (const item of r.results || []) ids.add(String(item.toObjectId));
    depois = r.paging?.next?.after;
    pagina += 1;
  } while (depois && pagina < MAX_PAGINAS);

  // Sem o histórico completo, o risco poderia sair errado.
  if (depois || ids.size > MAX_TICKETS) throw new Error(`A empresa passa do limite de ${MAX_TICKETS} tickets`);
  if (ids.size === 0) return [];

  const lote = await api('/crm/v3/objects/tickets/batch/read', {
    method: 'POST',
    body: JSON.stringify({
      inputs: [...ids].map((id) => ({ id })),
      properties: ['hs_pipeline_stage', 'createdate'],
    }),
  });
  // A leitura em lote pode devolver só parte dos registros.
  if ((lote.results || []).length !== ids.size) throw new Error('A leitura dos tickets veio incompleta');
  return lote.results.map((t) => ({ etapa: t.properties.hs_pipeline_stage, criadoEm: t.properties.createdate }));
}

exports.main = async (event) => {
  const token = process.env.CRM_TOKEN;
  if (!token) throw new Error('Configure o secret CRM_TOKEN');
  const empresaId = String(event.object?.objectId ?? '');
  if (!/^\d+$/.test(empresaId)) throw new Error('ID da empresa inválido');

  const api = criarCliente(token);
  const gravar = event.inputFields?.modo === 'gravar';
  const empresa = await api(
    `/crm/v3/objects/companies/${empresaId}?properties=notes_last_updated,demo_ativo,demo_modulos`,
  );
  const p = empresa.properties || {};
  const tickets = await lerTickets(api, empresaId);

  const risco = calcularRisco({ ultimoContato: p.notes_last_updated, tickets }, Date.now());
  const modulos = p.demo_modulos ? p.demo_modulos.split(';').map((m) => m.trim()).filter(Boolean) : null;
  const oportunidade = calcularOportunidade({ ativo: p.demo_ativo === 'true', modulos }, risco.risco);

  if (gravar) {
    await api(`/crm/v3/objects/companies/${empresaId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        properties: {
          demo_risco: risco.risco,
          demo_risco_motivo: risco.motivo,
          demo_oportunidade: oportunidade.oportunidade,
          demo_sugestao: oportunidade.sugestao,
        },
      }),
    });
  }
  return { outputFields: { modo: gravar ? 'gravar' : 'simular', ...risco, ...oportunidade } };
};

exports.calcularRisco = calcularRisco;
exports.calcularOportunidade = calcularOportunidade;
