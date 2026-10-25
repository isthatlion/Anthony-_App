/**
 * Anthony's logo, from the files `npm run brand` writes to public/brand. The navy wordmark is
 * for the light theme, the light-lettered one for dark; the browser picks by colour scheme.
 * `icon` is the app icon itself (the tile, not a wordmark).
 */
export function Logo({ variant = 'wordmark', height = 40 }: { variant?: 'wordmark' | 'icon'; height?: number }) {
  if (variant === 'icon') return <img src="/brand/anthony-icon.svg" alt="Anthony" width={height} height={height} className="logo" />;
  return (
    <picture className="logo">
      <source srcSet="/brand/anthony-logo-primary.svg" media="(prefers-color-scheme: dark)" />
      <img src="/brand/anthony-logo-light.svg" alt="Anthony" style={{ height, width: 'auto' }} />
    </picture>
  );
}
