import type { ActivityKind } from '@parish/shared/community';
import { useRef, useState } from 'react';
import { supabase } from '../lib/db';
import { GroupBadge } from './GroupSymbol';

export const LOGO_BUCKET = 'group-logos';
/** Logos are stored as squares this many pixels wide: sharp on any phone at tile and page size. */
const LOGO_PX = 512;
const MAX_UPLOAD_BYTES = 1024 * 1024;

export function logoUrl(path: string): string {
  return supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Deletes a group's logo file (before removing the group, or when replacing the logo). */
export async function removeLogoFile(path: string | null | undefined) {
  if (path) await supabase.storage.from(LOGO_BUCKET).remove([path]);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file couldn’t be opened as a picture. Use a PNG, JPG or WebP image.'));
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.9));
}

/**
 * Fits the whole picture inside a square (nothing cut off; a wide logo gets clear space above and
 * below), shrunk to LOGO_PX. WebP keeps transparency and is small; browsers that can't make WebP get PNG.
 */
async function squareLogo(file: File): Promise<Blob> {
  const img = await loadImage(file);
  const canvas = document.createElement('canvas');
  canvas.width = LOGO_PX;
  canvas.height = LOGO_PX;
  const ctx = canvas.getContext('2d')!;
  const scale = Math.min(LOGO_PX / img.naturalWidth, LOGO_PX / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (LOGO_PX - w) / 2, (LOGO_PX - h) / 2, w, h);
  URL.revokeObjectURL(img.src);
  const webp = await toBlob(canvas, 'image/webp');
  const blob = webp?.type === 'image/webp' ? webp : await toBlob(canvas, 'image/png');
  if (!blob) throw new Error('The picture couldn’t be prepared. Try a different file.');
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error('That picture is too detailed to use as a logo. Try a simpler image.');
  return blob;
}

/**
 * The group's logo: upload one to show in the app instead of the type's symbol, replace it, or
 * remove it. Changes save straight away (separately from the rest of the form).
 */
export function GroupLogo({ groupId, kind, path, onChange }: {
  groupId: string; kind: ActivityKind; path: string | null; onChange: (path: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (next: string | null) => {
    const { error: e } = await supabase.from('parish_group').update({ logo_path: next }).eq('id', groupId);
    if (e) throw e;
    await removeLogoFile(path);
    onChange(next);
  };

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const blob = await squareLogo(file);
      const ext = blob.type === 'image/webp' ? 'webp' : 'png';
      const next = `${groupId}/${Date.now()}.${ext}`;
      const { error: e } = await supabase.storage.from(LOGO_BUCKET).upload(next, blob, { contentType: blob.type, cacheControl: '31536000' });
      if (e) throw e;
      await save(next);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await save(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="small" style={{ fontWeight: 600 }}>
        Logo <span className="hint">Optional. Shown in the app instead of the symbol. PNG, JPG or WebP; it’s fitted into a square.</span>
      </span>
      <div className="row" style={{ alignItems: 'center', gap: 12 }}>
        {path ? <img src={logoUrl(path)} alt="Your group’s logo" className="group-logo" width={64} height={64} /> : <GroupBadge kind={kind} size={64} />}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <button type="button" className="secondary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Saving…' : path ? 'Replace logo' : 'Upload a logo'}
        </button>
        {path && <button type="button" className="quiet" disabled={busy} onClick={() => void remove()}>Use the symbol instead</button>}
      </div>
      {error && <div className="banner error" role="alert">{error}</div>}
    </div>
  );
}
