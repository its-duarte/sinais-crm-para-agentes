# Sinais de CRM para agentes de IA

Um **Custom Code em Node.js** para workflows do **HubSpot**. Ele calcula sinais de risco e de oportunidade antes da conversa, e um agente no **n8n** pode ler só o resultado.

## O problema

Um agente que lê centenas de registros para responder uma pergunta fica lento e pode sobrecarregar o n8n. Com o cálculo feito antes, basta uma busca pequena e filtrada.

## Como funciona

```mermaid
flowchart LR
    A[Workflow do HubSpot] --> B[Ler empresa e tickets]
    B --> C[Calcular sinais]
    C --> D{Modo}
    D -- simular --> E[Mostrar resultado]
    D -- gravar --> F[Gravar propriedades demo]
    F --> G[Agente lê só o resultado]
```

Este repositório contém o Custom Code. O workflow do HubSpot e o agente não estão incluídos.

## Decisões

| Decisão | Motivo |
| --- | --- |
| Considerar a sequência dos tickets | Um pedido pode já estar fechado; importa se houve um desfecho depois dele |
| Reavaliar quem saiu e voltou | O cliente não fica marcado como perdido para sempre |
| Campo vazio vira `sem_dados` | A falta de informação não é tratada como zero |
| Leitura em lote, com limite | Menos chamadas à API por empresa |
| Parar se a leitura vier incompleta | Evita gravar um sinal errado |
| Simular por padrão | Só o modo `gravar` altera o CRM |

## Testes e demonstração

Requer Node.js 20 ou mais recente e não tem dependências para instalar. Nenhum dos comandos acessa o HubSpot.

```bash
npm test
npm run demo
```

## Como usar no HubSpot

Use uma conta de teste.

1. Crie estas propriedades de empresa:

   | Propriedade | Tipo | Valores internos |
   | --- | --- | --- |
   | `demo_ativo` | Caixa de seleção única | `true`, `false` |
   | `demo_modulos` | Várias caixas de seleção | `Relatórios`, `Agenda`, `Estoque` |
   | `demo_risco` | Seleção | `baixo`, `medio`, `alto`, `saida_confirmada`, `sem_dados` |
   | `demo_oportunidade` | Seleção | `alta`, `media`, `baixa`, `sem_dados` |
   | `demo_risco_motivo` e `demo_sugestao` | Texto | livre |

2. Em `REGRAS`, troque as etapas de exemplo pelos IDs das etapas de ticket da sua conta.
3. Crie o secret `CRM_TOKEN` com leitura de empresas e tickets. Para gravar, inclua a escrita de empresas.
4. Em um workflow de empresas **desligado**, cole `src/acao-hubspot.js` em uma ação de Custom Code.
5. Se quiser ver o resultado no workflow, crie as saídas de texto `modo`, `risco`, `motivo`, `oportunidade` e `sugestao`.
6. Teste sem definir `modo`. Quando o resultado estiver certo, envie `modo` com o valor `gravar`.

## Limites

- Regras, prazos, etapas e módulos são **fictícios**. Este projeto não é um modelo validado de previsão de churn.
- Empresas com mais de 100 tickets geram um erro, em vez de um resultado parcial.
- O código usa a data de **criação** dos tickets. Se a sua conta reaproveita tickets, use a data de entrada em cada etapa.
- Os testes usam respostas simuladas. Esta demonstração ainda não foi executada no HubSpot.

## Origem

Demonstração recriada do zero, com desenvolvimento assistido por IA e inspirada em um projeto interno. **Na última verificação, o projeto original estava desligado e ainda não havia sido validado em produção.** Não há código, regras ou dados da empresa aqui.
