import { mixColors, readableOn, rgba } from '@smc/shared';

/**
 * Inline style for a sign-in brand panel with the school's own background
 * colour or image: text colours that read on it. (School data, so computed
 * here rather than written in CSS; the image shade and on-image colours come
 * from theme.css.) Returns undefined for the default panel.
 */
export function loginPanelStyle(color, image) {
  if (!color && !image) return undefined;
  if (image) {
    return {
      ...(color ? { backgroundColor: color } : {}),
      backgroundImage: `linear-gradient(var(--login-image-shade), var(--login-image-shade)), url(${JSON.stringify(image)})`,
    };
  }
  const text = readableOn(color);
  return {
    backgroundColor: color,
    '--color-text': text,
    '--color-text-secondary': mixColors(text, color, 0.3),
    '--color-border': rgba(text, 0.16),
    '--color-raised': rgba(text, 0.1),
  };
}
