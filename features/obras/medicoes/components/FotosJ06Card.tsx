'use client';

// XG20 — mesma data absoluta do diário e das ocorrências. A aba de fotos tinha
// o mesmo `addSuffix`; deixá-la de fora manteria o "em 1 minuto" vivo ao lado.
import { formatDateTime } from '@shared/lib/formatters';
import { Card, CardContent } from '@shared/components/ui/card';
import { Button } from '@shared/components/ui/button';
import { FileUploader } from '@features/shared/components/FileUploader';
import { RiDeleteBinLine } from 'react-icons/ri';
import { useToast } from '@shared/hooks/use-toast';
import { Switch } from '@shared/components/ui/switch';
import { useObraFotos, useCreateFoto, useDeleteFoto, useFotoVisibilidade } from '../hooks/use-obra-j06';
import type { FotoJ06Data, J06DataSource } from './types';
import { emXgestao } from '@features/xgestao/sincronia/envio';

/** Arquivo corrompido ou com a extensão trocada virava um quadro quebrado na galeria. */
async function abreComoImagem(arquivo: File): Promise<boolean> {
  const url = URL.createObjectURL(arquivo);
  try {
    const imagem = new Image();
    imagem.src = url;
    await imagem.decode();
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface Props extends J06DataSource<FotoJ06Data> {
  obraId: string;
  canWrite: boolean;
  currentUserId?: string | null;
  currentUserRole?: string;
}

export function FotosJ06Card({ obraId, canWrite, currentUserId, currentUserRole, data, isLoading: isLoadingProp }: Props) {
  const injected = data !== undefined;
  const query = useObraFotos(obraId, !injected);
  const rows = injected ? data : query.data;
  const isLoading = injected ? (isLoadingProp ?? false) : query.isLoading;
  const createMut = useCreateFoto(obraId);
  const deleteMut = useDeleteFoto(obraId);
  const visibilidadeMut = useFotoVisibilidade(obraId);
  const { toast } = useToast();

  // Espelha o guard de `PATCH /api/obras/[id]/fotos/[fotoId]`: quem executa a
  // obra cura o que vai ao cliente. `canWrite` sozinho incluiria o contratante,
  // que veria — e poderia reverter — a curadoria do empreiteiro.
  const podeCurar =
    canWrite &&
    (currentUserRole === 'empreiteiro' ||
      currentUserRole === 'admin' ||
      currentUserRole === 'superadmin');

  const handleVisibilidade = async (fotoId: string, enviadaAoContratante: boolean) => {
    if (!podeCurar) return;
    try {
      await visibilidadeMut.mutateAsync({ fotoId, enviadaAoContratante });
      toast({
        title: enviadaAoContratante ? 'Foto visível ao cliente' : 'Foto marcada como interna',
      });
    } catch (e) {
      toast({ title: 'Erro', description: e instanceof Error ? e.message : '', variant: 'destructive' });
    }
  };

  const handleUpload = async (fileId: string) => {
    if (!canWrite) return;
    try {
      await createMut.mutateAsync({ fileId });
      toast({ title: 'Foto adicionada' });
    } catch (e) {
      // Engolir o erro aqui fazia o uploader avisar "Arquivo enviado" por cima
      // da falha: no xgestão ele recebe o erro e mostra o que aconteceu.
      if (emXgestao()) throw e;
      toast({ title: 'Erro', description: e instanceof Error ? e.message : '', variant: 'destructive' }); }
  };

  const handleDelete = async (id: string) => {
    if (!canWrite) return;
    if (!confirm('Excluir esta foto?')) return;
    try { await deleteMut.mutateAsync(id); toast({ title: 'Foto removida' }); }
    catch (e) { toast({ title: 'Erro', description: e instanceof Error ? e.message : '', variant: 'destructive' }); }
  };

  const isAdmin = currentUserRole === 'admin' || currentUserRole === 'superadmin';

  return (
    <Card className="rounded-xl border shadow-sm" data-testid="card-fotos-j06">
      <CardContent className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">Fotos da obra</h3>
          {canWrite && (
            <FileUploader
              kind="obra_foto"
              accept="image/jpeg,image/png,image/webp"
              obraId={obraId}
              label="Enviar foto"
              testId="upload-foto-obra"
              prepararArquivo={async (arquivo) => {
                if (!emXgestao() || await abreComoImagem(arquivo)) return arquivo;
                toast({
                  title: 'Foto não enviada',
                  description: 'Este arquivo não abriu como imagem. Escolha outra foto ou tire de novo.',
                  variant: 'destructive',
                });
                return null;
              }}
              onUploaded={(r) => handleUpload(r.id)}
            />
          )}
        </div>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : !rows || rows.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="empty-fotos">Nenhuma foto enviada ainda.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {rows.map((f) => {
               const canDelete = (canWrite && f.autorId === currentUserId) || isAdmin;
              return (
                <div key={f.id} className="relative group border rounded-lg overflow-hidden bg-muted" data-testid={`foto-${f.id}`}>
                  <a href={f.url} target="_blank" rel="noreferrer" className="block aspect-square">
                    <img src={f.url} alt="" className="w-full h-full object-cover hover:opacity-90 transition-opacity" />
                  </a>
                  <div className="p-2 text-xs">
                     <p className="font-medium truncate">{f.autorNome ?? 'Equipe da obra'}</p>
                    <p className="text-muted-foreground">{formatDateTime(f.createdAt)}</p>
                    {/* Só quem executa a obra cura o que vai ao cliente — o
                        mesmo predicado do PATCH. O contratante enxerga as fotos
                        mas não decide quais lhe são mostradas. A checagem de
                        `undefined` mantém chamadores antigos sem o controle. */}
                    {podeCurar && f.enviadaAoContratante !== undefined && (
                      <label className="mt-2 flex cursor-pointer items-center gap-2 border-t pt-2">
                        <Switch
                          checked={f.enviadaAoContratante}
                          // Só o switch em voo trava: desabilitar por
                          // `isPending` global congelaria a grade inteira a
                          // cada clique numa obra com dezenas de fotos.
                          disabled={visibilidadeMut.isPending && visibilidadeMut.variables?.fotoId === f.id}
                          onCheckedChange={(marcado) => handleVisibilidade(f.id, marcado)}
                          data-testid={`foto-visivel-${f.id}`}
                        />
                        <span className="text-muted-foreground">
                          {f.enviadaAoContratante ? 'Visível ao cliente' : 'Só interna'}
                        </span>
                      </label>
                    )}
                  </div>
                  {canDelete && (
                    <Button
                      variant="destructive"
                      size="icon"
                      className="absolute top-2 right-2 h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => handleDelete(f.id)}
                      data-testid={`button-delete-foto-${f.id}`}
                    >
                      <RiDeleteBinLine className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
