/**
 * Convite da equipe pelo WhatsApp.
 *
 * Pedido do cliente: "é possível colocar o WhatsApp para convidar uma pessoa?
 * Muitos hoje nem usam e-mail direito". O convite continua indo por e-mail (o
 * e-mail é o login), e o dono também pode mandar o mesmo link pelo WhatsApp.
 *
 * Sem API paga: o link `wa.me` abre o WhatsApp do próprio dono com a mensagem
 * pronta. Sem número, o WhatsApp abre a lista de contatos para escolher.
 */

/**
 * Normaliza um celular brasileiro para o formato do `wa.me` (55 + DDD + número).
 * Aceita máscara, +55 e zero do DDD. Devolve `null` quando não é um telefone
 * válido, para o formulário avisar em vez de gerar link quebrado.
 */
export function normalizarTelefoneBR(valor: string | null | undefined): string | null {
  if (!valor) return null;
  let digitos = valor.replace(/\D/g, '');
  if (!digitos) return null;
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  if (digitos.length >= 12 && digitos.startsWith('55')) digitos = digitos.slice(2);
  if (digitos.length === 11 && digitos.startsWith('0')) digitos = digitos.slice(1);
  if (digitos.length === 12 && digitos.startsWith('0')) digitos = digitos.slice(1);
  // DDD (2) + número (8 fixo ou 9 celular).
  if (digitos.length !== 10 && digitos.length !== 11) return null;
  const ddd = Number(digitos.slice(0, 2));
  if (ddd < 11 || ddd > 99) return null;
  if (digitos.length === 11 && digitos[2] !== '9') return null;
  return `55${digitos}`;
}

/** (11) 98765-4321, para mostrar na lista da equipe. */
export function formatarTelefoneBR(normalizado: string | null | undefined): string {
  if (!normalizado) return '';
  const local = normalizado.startsWith('55') ? normalizado.slice(2) : normalizado;
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return normalizado;
}

export function mensagemConviteWhatsApp(input: {
  nome: string;
  convidadoPor?: string | null;
  url: string;
}): string {
  const primeiroNome = input.nome.trim().split(/\s+/)[0] || input.nome.trim();
  const quem = input.convidadoPor?.trim() ? `${input.convidadoPor.trim()} convidou você` : 'Você foi convidado';
  return (
    `Olá, ${primeiroNome}! ${quem} para a equipe no xgestão, onde acompanhamos as obras.\n\n` +
    `Crie sua senha por este link (vale uma vez):\n${input.url}`
  );
}

/** Link `wa.me` com a mensagem pronta. Sem telefone válido, abre a lista de contatos. */
export function linkWhatsApp(telefone: string | null | undefined, mensagem: string): string {
  const numero = normalizarTelefoneBR(telefone);
  const texto = encodeURIComponent(mensagem);
  return numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
}
