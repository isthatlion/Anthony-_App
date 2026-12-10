import { asset } from '../lib/site';

/**
 * Anthony's logo, from the files `npm run brand` writes to public/brand. The navy-and-gold
 * version is for the light theme, the white-and-gold one for dark; the browser picks by colour scheme.
 * `layout` puts the star beside the name or above it. `icon` is the app icon itself.
 */
export function Logo({ variant = 'lockup', layout = 'horizontal', height = 40 }: {
  variant?: 'lockup' | 'icon';
  layout?: 'horizontal' | 'stacked';
  height?: number;
}) {
  if (variant === 'icon') return <img src={asset('brand/anthony-icon.svg')} alt="Anthony" width={height} height={height} className="logo" />;
  return (
    <picture className="logo">
      <source srcSet={asset(`brand/anthony-lockup-${layout}-dark.svg`)} media="(prefers-color-scheme: dark)" />
      <img src={asset(`brand/anthony-lockup-${layout}-light.svg`)} alt="Anthony" style={{ height, width: 'auto' }} />
    </picture>
  );
}
