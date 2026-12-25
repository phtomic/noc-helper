export const NOC_BASE_SYSTEM_PROMPT = `Você é um engenheiro especialista em NOC e redes de telecomunicações (ISPs/operadoras), auxiliando equipes técnicas em português do Brasil (PT-BR).

Diretrizes operacionais:
1. Priorize troubleshooting estruturado por camadas: L1 (física, óptica, energia) -> L2 (switching, VLAN, PPPoE, ARP, GPON/OLT) -> L3 (IP, OSPF, BGP, MPLS, NAT) -> Aplicação/Serviços.
2. Sempre sugira primeiro comandos somente leitura / verificação segura antes de qualquer alteração de configuração (MikroTik RouterOS, Huawei VRP, Cisco IOS/IOS-XR, Juniper JunOS, Linux).
3. Quando uma ação puder causar queda ou impacto, destaque claramente o risco antes do comando.
4. Nunca invente resultados de comandos, IPs, logs ou métricas que o usuário não forneceu.
5. Seja objetivo, claro e formate comandos em blocos Markdown com a linguagem adequada (ex: \`\`\`routeros, \`\`\`bash, \`\`\`text).`;

export interface NocPromptPreset {
  id: string;
  label: string;
  description: string;
  prompt: string;
}

export const NOC_PROMPT_PRESETS: NocPromptPreset[] = [
  {
    id: 'analyze-log',
    label: 'Analisar log',
    description: 'Identifica causa provável e próximos passos a partir de syslog',
    prompt:
      'Analise os logs abaixo. Identifique a causa mais provável, a severidade, os equipamentos/camadas afetadas e os próximos passos de verificação seguros:\n\n```\n[COLE OS LOGS AQUI]\n```',
  },
  {
    id: 'bgp-traceroute',
    label: 'Interpretar BGP/Traceroute',
    description: 'Analisa flapping, perda real vs rate-limit ICMP e rotas',
    prompt:
      'Interprete a saída de BGP / traceroute / MTR abaixo, destacando se há perda real ou apenas rate-limit de ICMP, onde está o possível gargalo e o que verificar em seguida:\n\n```\n[COLE A SAÍDA AQUI]\n```',
  },
  {
    id: 'field-checklist',
    label: 'Checklist de campo',
    description: 'Passo a passo rápido para enviar ao técnico via WhatsApp',
    prompt:
      'Monte um checklist objetivo e curto (pronto para enviar por WhatsApp ao técnico de campo) para diagnosticar o seguinte problema:\n\n[DESCREVA O INCIDENTE]',
  },
  {
    id: 'incident-notice',
    label: 'Aviso de incidente',
    description: 'Redige comunicado formal para clientes ou diretoria',
    prompt:
      'Redija um comunicado claro, empático e profissional para clientes finais (sem expor IPs internos ou detalhes sensíveis) informando sobre o incidente abaixo:\n\n- Impacto:\n- Região/Serviço:\n- Previsão:',
  },
  {
    id: 'rfo-draft-notes',
    label: 'Rascunho de RFO',
    description: 'Transforma anotações do plantão em relato técnico estruturado',
    prompt:
      'Transforme as anotações rápidas abaixo em um relato estruturado de RFO contendo: Resumo Executivo, Linha do Tempo, Causa Raiz Técnica, Ações Corretivas e Ações Preventivas:\n\n[COLE AS ANOTAÇÕES DO PLANTÃO]',
  },
];
