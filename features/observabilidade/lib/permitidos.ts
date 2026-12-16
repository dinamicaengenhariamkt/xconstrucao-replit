/**
 * Tudo que pode sair para o PostHog. Lista do que é permitido, e não do que é
 * proibido: um campo novo da biblioteca (título da página, endereço completo,
 * texto do botão) fica de fora até alguém decidir o contrário.
 */
const PERMITIDOS = new Set([
  'token', 'distinct_id', '$device_id', '$anon_distinct_id', '$session_id', '$window_id', '$insert_id', '$time',
  '$is_identified', '$process_person_profile', '$lib', '$lib_version',
  '$browser', '$browser_version', '$os', '$os_version', '$device_type',
  '$screen_width', '$screen_height', '$viewport_width', '$viewport_height',
  '$referring_domain', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'fluxo', 'passo', 'status', 'codigo', 'segundos', 'erros', 'espera_ms', 'campo_invalido', 'botao',
]);

export function soPermitidos(propriedades: Record<string, unknown>, origem: string, rota: string): Record<string, unknown> {
  const limpas = Object.fromEntries(Object.entries(propriedades).filter(([chave, v]) => v !== undefined && PERMITIDOS.has(chave)));
  return { ...limpas, $host: new URL(origem).host, $pathname: rota, $current_url: `${origem}${rota}` };
}
