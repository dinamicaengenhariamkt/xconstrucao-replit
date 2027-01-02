'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { RiCropLine, RiDeleteBinLine, RiImageLine } from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import { FileUploader } from '@features/shared/components/FileUploader';
import { useUpload } from '@features/shared/hooks/use-uploads';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { useToast } from '@shared/hooks/use-toast';
import { cn } from '@shared/lib/utils';
import { patchObra, useInvalidarObra } from '../hooks/use-editar-obra';
import { RecorteCapaDialog } from './RecorteCapaDialog';
import { fetchSeguro } from '@features/xgestao/sincronia/envio';

/**
 * O que está aberto no recorte. `arquivo`: escolhido agora no computador, o
 * envio espera o recorte. `foto`: uma foto já registrada na obra. `atual`: a
 * capa de hoje, para reenquadrar.
 */
type Recorte =
  | { origem: 'arquivo'; src: string; nome: string; original: File; responder: (f: File | null) => void }
  | { origem: 'foto'; src: string; nome: string; foto: { fileId: string; url: string } }
  | { origem: 'atual'; src: string; nome: string };

/**
 * XG12 — a capa da obra, editável de onde o usuário estiver.
 *
 * Extraído da seção "#capa" da tela de edição para servir também ao modal do
 * hero: uma capa, um componente. Duplicar a grade de seleção significaria
 * corrigir o anti-IDOR do `fotoCapaFileId` em dois lugares.
 */

type FotoDaObra = {
  id: string;
  fileId: string;
  url: string;
  tag: string | null;
};

async function getJson<T>(url: string): Promise<T> {
  const response = await fetchSeguro(url, { credentials: 'include' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof body?.message === 'string' ? body.message : 'Não foi possível carregar.',
    );
  }
  return body as T;
}

export function CapaObraEditor({
  obraId,
  cover,
  onCoverChange,
  onSaved,
  enabled = true,
}: {
  obraId: string;
  cover: { fileId: string | null; url: string | null };
  onCoverChange: (cover: { fileId: string | null; url: string | null }) => void;
  /** Chamado depois de persistir — o modal usa para fechar. */
  onSaved?: () => void;
  /** `false` enquanto o container está fechado, para não buscar fotos à toa. */
  enabled?: boolean;
}) {
  const { toast } = useToast();
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);
  const invalidarObra = useInvalidarObra(obraId);
  const { upload } = useUpload();
  const [recorte, setRecorte] = useState<Recorte | null>(null);
  const recorteRef = useRef<Recorte | null>(null);
  recorteRef.current = recorte;

  // Libera o `blob:` do arquivo escolhido e, se o componente sair com o recorte
  // aberto, cancela o envio pendente em vez de deixá-lo esperando para sempre.
  useEffect(
    () => () => {
      const aberto = recorteRef.current;
      if (aberto?.origem === 'arquivo') {
        URL.revokeObjectURL(aberto.src);
        aberto.responder(null);
      }
    },
    [],
  );

  const fecharRecorte = (arquivo: File | null) => {
    if (recorte?.origem === 'arquivo') {
      URL.revokeObjectURL(recorte.src);
      recorte.responder(arquivo);
    }
    setRecorte(null);
  };

  /** Arquivo novo: abre o recorte e só segue para o envio depois dele. */
  const prepararArquivo = (arquivo: File) =>
    new Promise<File | null>((responder) => {
      setRecorte({
        origem: 'arquivo',
        src: URL.createObjectURL(arquivo),
        nome: arquivo.name,
        original: arquivo,
        responder,
      });
    });

  /** Foto da obra ou capa atual: envia o recorte como arquivo novo de capa. */
  const salvarRecorte = async (arquivo: File) => {
    const enviado = await upload({ file: arquivo, kind: 'obra_capa', obraId });
    await coverMutation.mutateAsync({
      fileId: enviado.id,
      url: enviado.publicUrl ?? enviado.signedUrl,
    });
    setRecorte(null);
  };

  const fotosQuery = useQuery({
    queryKey: ['obras', obraId, 'fotos'],
    queryFn: () =>
      getJson<{ rows: FotoDaObra[] }>(`/api/obras/${obraId}/fotos`).then((data) => data.rows),
    enabled,
  });

  const coverMutation = useMutation({
    mutationFn: async ({ fileId, url }: { fileId: string | null; url: string | null }) => {
      await patchObra(obraId, { fotoCapaFileId: fileId });
      return { fileId, url };
    },
    onSuccess: async (nextCover) => {
      onCoverChange(nextCover);
      await invalidarObra();
      toast({ title: nextCover.fileId ? 'Capa atualizada' : 'Capa removida' });
      onSaved?.();
    },
    onError: (error) => {
      toast({
        title: 'Não foi possível atualizar a capa',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-gray-100 dark:border-border dark:bg-muted">
        <div className="aspect-[16/7]">
          {cover.url ? (
            <img
              src={cover.url}
              alt="Capa atual da obra"
              className="size-full object-cover"
              data-testid="xgestao-cover-preview"
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 text-gray-400 dark:text-muted-foreground">
              <RiImageLine className="size-8" />
              <span className="text-sm">Nenhuma capa definida</span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <FileUploader
          kind="obra_capa"
          obraId={obraId}
          accept="image/jpeg,image/png,image/webp"
          label={cover.fileId ? "Substituir capa" : "Enviar capa"}
          helper="PNG, JPG ou WebP, até 8 MB. Depois de escolher, você ajusta o enquadramento."
          testId="xgestao-upload-capa"
          disabled={coverMutation.isPending}
          prepararArquivo={prepararArquivo}
          onUploaded={async (file) => {
            await coverMutation.mutateAsync({
              fileId: file.id,
              url: file.publicUrl ?? file.signedUrl,
            });
          }}
        />
        {cover.fileId && cover.url && (
          <Button
            type="button"
            variant="outline"
            className="gap-2"
            disabled={coverMutation.isPending}
            onClick={() =>
              setRecorte({ origem: 'atual', src: cover.url!, nome: 'capa.jpg' })
            }
            data-testid="xgestao-ajustar-capa"
          >
            <RiCropLine className="size-4" />
            Ajustar enquadramento
          </Button>
        )}
        {cover.fileId && (
          <Button
            type="button"
            variant="outline"
            className="gap-2 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
            disabled={coverMutation.isPending}
            onClick={() => setConfirmarRemocao(true)}
            data-testid="xgestao-remover-capa"
          >
            <RiDeleteBinLine className="size-4" />
            Remover capa
          </Button>
        )}
        <AlertDialog open={confirmarRemocao} onOpenChange={setConfirmarRemocao}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remover a capa da obra?</AlertDialogTitle>
              <AlertDialogDescription>
                A obra volta a mostrar o fundo padrão. A foto continua nas Fotos da obra, se veio de lá.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-red-600 text-white hover:bg-red-700"
                onClick={() => coverMutation.mutate({ fileId: null, url: null })}
                data-testid="xgestao-remover-capa-confirmar"
              >
                Remover capa
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {fotosQuery.data && fotosQuery.data.length > 0 && (
        <div className="mt-7">
          <p className="mb-3 text-sm font-semibold">Fotos desta obra</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {fotosQuery.data.map((foto) => {
              const selected = cover.fileId === foto.fileId;
              return (
                <button
                  key={foto.id}
                  type="button"
                  disabled={coverMutation.isPending || !foto.url}
                  onClick={() =>
                    setRecorte({
                      origem: 'foto',
                      src: foto.url,
                      nome: foto.tag || 'foto-da-obra.jpg',
                      foto: { fileId: foto.fileId, url: foto.url },
                    })
                  }
                  className={cn(
                    'group relative aspect-[4/3] overflow-hidden rounded-xl border-2 bg-gray-100 transition-all dark:bg-muted',
                    selected
                      ? 'border-primary ring-2 ring-primary/20'
                      : 'border-transparent hover:border-primary/50',
                  )}
                  data-testid={`xgestao-cover-option-${foto.id}`}
                >
                  <img
                    src={foto.url}
                    alt={foto.tag || 'Foto da obra'}
                    className="size-full object-cover"
                  />
                  <span className="absolute inset-x-2 bottom-2 rounded-lg bg-black/65 px-2 py-1 text-xs font-semibold text-white">
                    {selected ? 'Capa atual' : 'Usar como capa'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <RecorteCapaDialog
        open={recorte !== null}
        src={recorte?.src ?? null}
        nomeArquivo={recorte?.nome}
        onCancel={() => fecharRecorte(null)}
        onConfirm={async (arquivo) => {
          if (recorte?.origem === 'arquivo') return fecharRecorte(arquivo);
          await salvarRecorte(arquivo);
        }}
        onUsarOriginal={
          recorte?.origem === 'arquivo'
            ? () => fecharRecorte(recorte.original)
            : recorte?.origem === 'foto'
              ? async () => {
                  await coverMutation.mutateAsync(recorte.foto);
                  setRecorte(null);
                }
              : undefined
        }
      />
    </>
  );
}
