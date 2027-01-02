'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RiLoader4Line, RiZoomInLine, RiZoomOutLine } from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';

/**
 * Ajuste da foto de capa antes de salvar: arrastar para enquadrar e zoom.
 *
 * Pedido do cliente: "quando coloco a foto de capa, seria legal ter a opção de
 * ajustar a foto, pois ele coloca e não podemos mudar nada".
 *
 * O recorte vira um arquivo novo (JPEG) e o original fica intacto. Assim o
 * banco não muda: a capa continua sendo um `fotoCapaFileId`, e o hero, a lista
 * de obras e o link público mostram o mesmo enquadramento sem saber de recorte.
 *
 * A proporção é a do preview da capa (16:7). O hero do console é um pouco mais
 * largo em telas grandes; como ele usa `object-cover` centralizado, o centro do
 * enquadramento escolhido é o que fica.
 */

export const PROPORCAO_CAPA = 16 / 7;
const SAIDA_LARGURA = 1920;
const SAIDA_ALTURA = Math.round(SAIDA_LARGURA / PROPORCAO_CAPA);
const ZOOM_MAX = 3;
const PASSO_TECLADO = 12;

type Ponto = { x: number; y: number };

/**
 * Prende o deslocamento para a imagem sempre cobrir o quadro: nunca aparece
 * faixa vazia nas bordas, em nenhum zoom.
 */
export function prenderDeslocamento(
  desloc: Ponto,
  imagem: { largura: number; altura: number },
  quadro: { largura: number; altura: number },
): Ponto {
  const minX = Math.min(0, quadro.largura - imagem.largura);
  const minY = Math.min(0, quadro.altura - imagem.altura);
  return {
    x: Math.min(0, Math.max(minX, desloc.x)),
    y: Math.min(0, Math.max(minY, desloc.y)),
  };
}

/** Escala mínima para a imagem cobrir o quadro inteiro (o "zoom 1"). */
export function escalaCobrir(
  natural: { largura: number; altura: number },
  quadro: { largura: number; altura: number },
): number {
  return Math.max(quadro.largura / natural.largura, quadro.altura / natural.altura);
}

/** Retângulo da imagem original que corresponde ao que está visível no quadro. */
export function areaDeRecorte(
  desloc: Ponto,
  escala: number,
  quadro: { largura: number; altura: number },
) {
  return {
    sx: -desloc.x / escala,
    sy: -desloc.y / escala,
    sw: quadro.largura / escala,
    sh: quadro.altura / escala,
  };
}

export function RecorteCapaDialog({
  open,
  src,
  nomeArquivo = 'capa.jpg',
  onCancel,
  onConfirm,
  onUsarOriginal,
}: {
  open: boolean;
  /** URL da imagem: `blob:` do arquivo escolhido ou a URL de uma foto da obra. */
  src: string | null;
  nomeArquivo?: string;
  onCancel: () => void;
  /** Recebe o recorte já pronto para enviar. */
  onConfirm: (arquivo: File) => void | Promise<void>;
  /** Usar a imagem como veio, sem recorte. Some quando ausente. */
  onUsarOriginal?: () => void | Promise<void>;
}) {
  // Callback ref em estado: o Dialog monta o conteúdo um instante depois de
  // `open` virar true. Um `useRef` + efeito em `[open]` media antes de o quadro
  // existir, a largura ficava 0 e o recorte não salvava (bug pego no E2E).
  const [quadroEl, setQuadroEl] = useState<HTMLDivElement | null>(null);
  const imagemRef = useRef<HTMLImageElement>(null);
  const arrasteRef = useRef<{ inicio: Ponto; desloc: Ponto } | null>(null);

  const [quadro, setQuadro] = useState({ largura: 0, altura: 0 });
  const [natural, setNatural] = useState<{ largura: number; altura: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [desloc, setDesloc] = useState<Ponto>({ x: 0, y: 0 });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // XG60 — foto que já está no site (capa atual, foto da obra) é baixada numa
  // requisição própria, sem cache. Antes a tag <img crossOrigin> reaproveitava a
  // cópia que a página carregou sem CORS e o navegador recusava: "Não foi
  // possível abrir esta foto". Com o blob local, o canvas recorta sem restrição.
  const [srcLocal, setSrcLocal] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !src) { setSrcLocal(null); return; }
    if (src.startsWith('blob:') || src.startsWith('data:')) { setSrcLocal(src); return; }
    let cancelado = false;
    let criado: string | null = null;
    setSrcLocal(null);
    fetch(src, { mode: 'cors', cache: 'no-store', credentials: 'omit' })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
      .then((blob) => {
        if (cancelado) return;
        criado = URL.createObjectURL(blob);
        setSrcLocal(criado);
      })
      .catch(() => { if (!cancelado) setErro('Não foi possível abrir esta foto. Tente outra ou envie do computador.'); });
    return () => { cancelado = true; if (criado) URL.revokeObjectURL(criado); };
  }, [open, src]);

  // Cada imagem nova começa centralizada e sem zoom.
  useEffect(() => {
    if (!open) return;
    setNatural(null);
    setZoom(1);
    setErro(null);
    setSalvando(false);
  }, [open, src]);

  // O quadro acompanha a largura do modal (celular x computador).
  useLayoutEffect(() => {
    const el = quadroEl;
    if (!el) return;
    const medir = () =>
      setQuadro((atual) =>
        atual.largura === el.clientWidth && atual.altura === el.clientHeight
          ? atual
          : { largura: el.clientWidth, altura: el.clientHeight },
      );
    medir();
    const observer = new ResizeObserver(medir);
    observer.observe(el);
    return () => observer.disconnect();
  }, [quadroEl]);

  const escala =
    natural && quadro.largura ? escalaCobrir(natural, quadro) * zoom : 0;
  const tamanho = natural
    ? { largura: natural.largura * escala, altura: natural.altura * escala }
    : { largura: 0, altura: 0 };

  // Centraliza quando a imagem carrega ou o quadro muda de tamanho.
  useEffect(() => {
    if (!natural || !quadro.largura) return;
    const base = escalaCobrir(natural, quadro);
    setZoom(1);
    setDesloc({
      x: (quadro.largura - natural.largura * base) / 2,
      y: (quadro.altura - natural.altura * base) / 2,
    });
  }, [natural, quadro]);

  /** Zoom em torno do centro do quadro, para a parte do meio não "fugir". */
  const aplicarZoom = useCallback(
    (novo: number) => {
      if (!natural || !quadro.largura) return;
      const limitado = Math.min(ZOOM_MAX, Math.max(1, novo));
      const base = escalaCobrir(natural, quadro);
      const antes = base * zoom;
      const depois = base * limitado;
      const cx = quadro.largura / 2;
      const cy = quadro.altura / 2;
      const proximo = {
        x: cx - ((cx - desloc.x) / antes) * depois,
        y: cy - ((cy - desloc.y) / antes) * depois,
      };
      setZoom(limitado);
      setDesloc(
        prenderDeslocamento(
          proximo,
          { largura: natural.largura * depois, altura: natural.altura * depois },
          quadro,
        ),
      );
    },
    [natural, quadro, zoom, desloc],
  );

  const mover = useCallback(
    (proximo: Ponto) => setDesloc(prenderDeslocamento(proximo, tamanho, quadro)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tamanho.largura, tamanho.altura, quadro],
  );

  const aoPressionar = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!natural) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    arrasteRef.current = { inicio: { x: event.clientX, y: event.clientY }, desloc };
  };
  const aoArrastar = (event: React.PointerEvent<HTMLDivElement>) => {
    const arraste = arrasteRef.current;
    if (!arraste) return;
    mover({
      x: arraste.desloc.x + event.clientX - arraste.inicio.x,
      y: arraste.desloc.y + event.clientY - arraste.inicio.y,
    });
  };
  const aoSoltar = () => {
    arrasteRef.current = null;
  };

  const aoTeclar = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const passos: Record<string, Ponto> = {
      ArrowLeft: { x: PASSO_TECLADO, y: 0 },
      ArrowRight: { x: -PASSO_TECLADO, y: 0 },
      ArrowUp: { x: 0, y: PASSO_TECLADO },
      ArrowDown: { x: 0, y: -PASSO_TECLADO },
    };
    const passo = passos[event.key];
    if (passo) {
      event.preventDefault();
      mover({ x: desloc.x + passo.x, y: desloc.y + passo.y });
    }
    if (event.key === '+' || event.key === '=') aplicarZoom(zoom + 0.2);
    if (event.key === '-') aplicarZoom(zoom - 0.2);
  };

  const confirmar = async () => {
    const img = imagemRef.current;
    if (!img || !natural || !escala) {
      setErro('A foto ainda está carregando. Tente de novo em instantes.');
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = SAIDA_LARGURA;
      canvas.height = SAIDA_ALTURA;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Seu navegador não conseguiu preparar a imagem.');
      ctx.imageSmoothingQuality = 'high';
      const { sx, sy, sw, sh } = areaDeRecorte(desloc, escala, quadro);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      // `toBlob` lança SecurityError quando a foto veio de outro domínio sem
      // permissão (CORS): tratado abaixo com a opção de usar a foto inteira.
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.9),
      );
      if (!blob) throw new Error('Não foi possível gerar o recorte.');
      const nome = nomeArquivo.replace(/\.[^.]+$/, '') + '-capa.jpg';
      await onConfirm(new File([blob], nome, { type: 'image/jpeg' }));
    } catch (error) {
      setErro(
        error instanceof DOMException && error.name === 'SecurityError'
          ? 'Não deu para ajustar esta foto aqui. Use a foto inteira ou envie o arquivo do seu computador.'
          : error instanceof Error
            ? error.message
            : 'Não foi possível salvar o recorte.',
      );
    } finally {
      setSalvando(false);
    }
  };

  const usarOriginal = async () => {
    if (!onUsarOriginal) return;
    setSalvando(true);
    try {
      await onUsarOriginal();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(aberto) => !aberto && !salvando && onCancel()}>
      <DialogContent
        className="w-[calc(100%-2rem)] max-w-2xl sm:w-full"
        data-testid="xgestao-recorte-capa"
      >
        <DialogHeader>
          <DialogTitle>Ajustar a capa</DialogTitle>
          <DialogDescription>
            Arraste a foto para escolher o enquadramento e use o zoom para aproximar.
          </DialogDescription>
        </DialogHeader>

        <div
          ref={setQuadroEl}
          role="application"
          aria-label="Área de enquadramento da capa. Use as setas para mover e + ou - para o zoom."
          tabIndex={0}
          className="relative w-full touch-none select-none overflow-hidden rounded-2xl bg-gray-100 outline-none ring-primary/40 focus-visible:ring-4 dark:bg-muted"
          style={{ aspectRatio: `${PROPORCAO_CAPA}`, cursor: natural ? 'grab' : 'default' }}
          onPointerDown={aoPressionar}
          onPointerMove={aoArrastar}
          onPointerUp={aoSoltar}
          onPointerCancel={aoSoltar}
          onKeyDown={aoTeclar}
          onWheel={(event) => aplicarZoom(zoom + (event.deltaY < 0 ? 0.1 : -0.1))}
          data-testid="xgestao-recorte-quadro"
        >
          {src && !srcLocal && !erro && (
            <div className="absolute inset-0 animate-pulse bg-muted" aria-label="Carregando a foto" />
          )}
          {srcLocal && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imagemRef}
              key={srcLocal}
              src={srcLocal}
              alt="Foto da capa sendo ajustada"
              draggable={false}
              onLoad={(event) =>
                setNatural({
                  largura: event.currentTarget.naturalWidth,
                  altura: event.currentTarget.naturalHeight,
                })
              }
              onError={() =>
                setErro('Não foi possível abrir esta foto. Tente outra ou envie do computador.')
              }
              className="pointer-events-none absolute left-0 top-0 max-w-none"
              style={{
                width: tamanho.largura || '100%',
                height: tamanho.altura || '100%',
                transform: `translate(${desloc.x}px, ${desloc.y}px)`,
                // Sem escala ainda (quadro não medido) a foto ficaria esticada.
                visibility: natural && escala ? 'visible' : 'hidden',
              }}
            />
          )}
          {!natural && !erro && (
            <div className="absolute inset-0 flex items-center justify-center text-gray-400">
              <RiLoader4Line className="size-6 animate-spin" />
            </div>
          )}
          {/* Grade de terços: ajuda a posicionar sem atrapalhar a foto. */}
          {natural && (
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, i) => (
                <span key={i} className="border border-white/25" />
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => aplicarZoom(zoom - 0.2)}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"
            disabled={!natural || zoom <= 1}
            aria-label="Diminuir zoom"
          >
            <RiZoomOutLine className="size-5" />
          </button>
          <input
            type="range"
            min={1}
            max={ZOOM_MAX}
            step={0.01}
            value={zoom}
            disabled={!natural}
            onChange={(event) => aplicarZoom(Number(event.target.value))}
            className="h-2 flex-1 cursor-pointer rounded-full accent-primary disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Zoom da capa"
            data-testid="xgestao-recorte-zoom"
          />
          <button
            type="button"
            onClick={() => aplicarZoom(zoom + 0.2)}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"
            disabled={!natural || zoom >= ZOOM_MAX}
            aria-label="Aumentar zoom"
          >
            <RiZoomInLine className="size-5" />
          </button>
        </div>

        {erro && (
          <p className="text-sm text-destructive" role="alert" data-testid="xgestao-recorte-erro">
            {erro}
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={onCancel} disabled={salvando}>
            Cancelar
          </Button>
          {onUsarOriginal && (
            <Button
              type="button"
              variant="outline"
              onClick={usarOriginal}
              disabled={salvando}
              data-testid="xgestao-recorte-original"
            >
              Usar foto inteira
            </Button>
          )}
          <Button
            type="button"
            onClick={confirmar}
            disabled={!natural || salvando}
            data-testid="xgestao-recorte-aplicar"
            className="gap-2"
          >
            {salvando && <RiLoader4Line className="size-4 animate-spin" />}
            {salvando ? 'Salvando...' : 'Salvar capa'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
