'use client';

import { useState } from 'react';
import { RiArrowDownSLine, RiComputerLine, RiMoonLine, RiSunLine } from 'react-icons/ri';
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from '@shared/components/ui/dropdown-menu';
import { cn } from '@shared/lib/utils';
import { normalizarPreferencia, OPCOES_TEMA } from './painel-tema';
import { usePreferenciaTema } from './PainelTemaRaiz';

const ICONES = { claro: RiSunLine, escuro: RiMoonLine, automatico: RiComputerLine } as const;

/**
 * Bloco "Tema" do menu da conta do painel (empreiteiro e admin xgestão).
 * Mostra só a opção escolhida; ao tocar nela, abre as três no próprio menu
 * (sem submenu lateral, que no celular sai da tela).
 */
export function SeletorTemaMenu() {
  const painel = usePreferenciaTema();
  const [aberto, setAberto] = useState(false);
  const atual = OPCOES_TEMA.find((o) => o.valor === painel.preferencia) ?? OPCOES_TEMA[0];
  const IconeAtual = ICONES[atual.valor];
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onSelect={(e) => {
          e.preventDefault();
          setAberto((v) => !v);
        }}
        aria-expanded={aberto}
        data-testid="painel-tema-atual"
      >
        <IconeAtual className="mr-2 size-4" />
        <span className="flex-1">Tema: {atual.rotulo}</span>
        <RiArrowDownSLine className={cn('size-4 text-muted-foreground transition-transform', aberto && 'rotate-180')} />
      </DropdownMenuItem>
      {aberto && (
        <DropdownMenuRadioGroup
          value={painel.preferencia}
          onValueChange={(valor) => painel.escolher(normalizarPreferencia(valor))}
          data-testid="painel-tema-opcoes"
        >
          {OPCOES_TEMA.map(({ valor, rotulo }) => {
            const Icone = ICONES[valor];
            return (
              <DropdownMenuRadioItem key={valor} value={valor} data-testid={`painel-tema-${valor}`}>
                <Icone className="mr-2 size-4" />
                {rotulo}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      )}
    </>
  );
}
