import type { ActivityKind } from '@parish/shared/community';
import { useRef, useState } from 'react';
import { supabase } from '../lib/db';
import { GroupBadge } from './GroupSymbol';

/** Logos and banners both live here, in a folder per group (see migration 20261211000003). */
export const LOGO_BUCKET = 'group-logos';
const MAX_UPLOAD_BYTES = 1024 * 1024;

/**
 * logo: the whole picture fitted into a 512 px square (nothing cut off), shown instead of the symbol.
 * banner: the picture cropped to fill 1500×500 (3:1) from its middle, across the top of the group page.
 */
type ImageKind = 'logo' | 'banner';
const SIZES: Record<ImageKind, { w: number; h: number; fit: 'contain' | 'cover'; column: 'logo_path' | 'banner_path' }> = {
  logo: { w: 512, h: 512, fit: 'contain', column: 'logo_path' },
  banner: { w: 1500, h: 500, fit: 'cover', column: 'banner_path' },
};

export function logoUrl(path: string): string {
  return supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Deletes a group's image files (before removing the group, or when replacing one). */
export async function removeLogoFile(...paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p);
  if (list.length) await supabase.storage.from(LOGO_BUCKET).remove(list);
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
  return new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
}

/** Resizes (and crops, for banners) in the browser. WebP keeps transparency and is small; else PNG. */
async function prepare(file: File, kind: ImageKind): Promise<Blob> {
  const { w: W, h: H, fit } = SIZES[kind];
  const img = await loadImage(file);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const scale = (fit === 'contain' ? Math.min : Math.max)(W / img.naturalWidth, H / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  URL.revokeObjectURL(img.src);
  const webp = await toBlob(canvas, 'image/webp');
  const blob = webp?.type === 'image/webp' ? webp : await toBlob(canvas, kind === 'banner' ? 'image/jpeg' : 'image/png');
  if (!blob) throw new Error('The picture couldn’t be prepared. Try a different file.');
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error('That picture is too detailed. Try a simpler or smaller image.');
  return blob;
}

/** Upload, replace or remove one of a group's pictures. Changes save straight away. */
function GroupImage({ groupId, kind, path, onChange, preview, label, hint, removeLabel }: {
  groupId: string; kind: ImageKind; path: string | null; onChange: (path: string | null) => void;
  preview: React.ReactNode; label: string; hint: string; removeLabel: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await work();
      const { error: e } = await supabase.from('parish_group').update({ [SIZES[kind].column]: next }).eq('id', groupId);
      if (e) throw e;
      await removeLogoFile(path);
      onChange(next);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const upload = (file: File) =>
    run(async () => {
      const blob = await prepare(file, kind);
      const ext = blob.type.split('/')[1];
      const next = `${groupId}/${kind}-${Date.now()}.${ext}`;
      const { error: e } = await supabase.storage.from(LOGO_BUCKET).upload(next, blob, { contentType: blob.type, cacheControl: '31536000' });
      if (e) throw e;
      return next;
    });

  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="small" style={{ fontWeight: 600 }}>{label} <span className="hint">{hint}</span></span>
      {preview}
      <div className="row" style={{ alignItems: 'center', gap: 12 }}>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <button type="button" className="secondary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Saving…' : path ? `Replace ${kind}` : `Upload a ${kind}`}
        </button>
        {path && <button type="button" className="quiet" disabled={busy} onClick={() => void run(async () => null)}>{removeLabel}</button>}
      </div>
      {error && <div className="banner error" role="alert">{error}</div>}
    </div>
  );
}

/** The group's logo, shown in the app instead of its type's symbol. */
export function GroupLogo({ groupId, kind, path, onChange }: {
  groupId: string; kind: ActivityKind; path: string | null; onChange: (path: string | null) => void;
}) {
  return (
    <GroupImage
      groupId={groupId} kind="logo" path={path} onChange={onChange}
      label="Logo" hint="Optional. Shown in the app instead of the symbol. PNG, JPG or WebP; it’s fitted into a square."
      removeLabel="Use the symbol instead"
      preview={path ? <img src={logoUrl(path)} alt="Your group’s logo" className="group-logo" width={64} height={64} /> : <GroupBadge kind={kind} size={64} />}
    />
  );
}

/** The group's banner, across the top of its page in the app. */
export function GroupBanner({ groupId, path, onChange }: {
  groupId: string; path: string | null; onChange: (path: string | null) => void;
}) {
  return (
    <GroupImage
      groupId={groupId} kind="banner" path={path} onChange={onChange}
      label="Banner" hint="Optional. A wide picture across the top of the group’s page. It’s cropped to 3:1 from the middle, so keep faces and words near the centre."
      removeLabel="Remove banner"
      preview={path ? <img src={logoUrl(path)} alt="Your group’s banner" className="group-banner" /> : null}
    />
  );
}
