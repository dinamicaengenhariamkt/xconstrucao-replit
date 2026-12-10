'use client';

import { useRef, useState } from 'react';
import { RiUploadCloud2Line, RiLoader4Line } from 'react-icons/ri';
import { Button } from '@shared/components/ui/button';
import { useToast } from '@shared/hooks/use-toast';
import { useUpload, type UploadKind, type CommitResponse } from '@features/shared/hooks/use-uploads';

interface FileUploaderProps {
  kind: UploadKind;
  accept: string;
  /** XG10 — quando o arquivo pertence a uma obra, ativa a quota de 200 MB. */
  obraId?: string;
  label?: string;
  helper?: string;
  buttonVariant?: 'default' | 'outline' | 'secondary' | 'ghost';
  testId?: string;
  disabled?: boolean;
  extras?: { tipoDocumento?: string; observacao?: string };
  onUploaded: (file: CommitResponse) => void | Promise<void>;
  /**
   * Etapa opcional entre escolher e enviar (ex.: recorte da capa). Devolve o
   * arquivo a enviar, ou `null` quando o usuário desistiu.
   */
  prepararArquivo?: (file: File) => Promise<File | null>;
  className?: string;
}

export function FileUploader({
  kind,
  accept,
  obraId,
  label = 'Enviar arquivo',
  helper,
  buttonVariant = 'outline',
  testId,
  disabled,
  extras,
  onUploaded,
  prepararArquivo,
  className,
}: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { upload, pending, progress } = useUpload();
  const [busy, setBusy] = useState(false);

  const handlePick = () => inputRef.current?.click();

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const escolhido = e.target.files?.[0];
    if (!escolhido) return;
    const file = prepararArquivo ? await prepararArquivo(escolhido) : escolhido;
    if (!file) {
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setBusy(true);
    try {
      const result = await upload({ file, kind, obraId, extras });
      try {
        await onUploaded(result);
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Tente novamente.';
        throw new Error(`O arquivo foi enviado, mas não foi possível vinculá-lo. ${detail}`);
      }
      toast({ title: 'Arquivo enviado', description: file.name });
    } catch (err) {
      toast({
        title: 'Falha no upload',
        description: err instanceof Error ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const isLoading = pending || busy;

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={handleChange}
        data-testid={testId ? `${testId}-input` : undefined}
        disabled={disabled || isLoading}
      />
      <Button
        type="button"
        variant={buttonVariant}
        onClick={handlePick}
        disabled={disabled || isLoading}
        data-testid={testId}
        className="gap-2"
      >
        {isLoading ? (
          <RiLoader4Line className="w-4 h-4 animate-spin" />
        ) : (
          <RiUploadCloud2Line className="w-4 h-4" />
        )}
        {isLoading ? `Enviando... ${progress}%` : label}
      </Button>
      {helper && <p className="text-xs text-muted-foreground mt-1">{helper}</p>}
    </div>
  );
}
