import { forwardRef } from 'react';
import { Link } from 'react-router';
import { cx } from '../../utils/cx.js';
import LoadingSpinner from './LoadingSpinner.jsx';
import styles from './Button.module.css';

/**
 * variant: 'primary' | 'secondary' | 'ghost' | 'danger'
 * size: 'md' | 'sm'
 * Pass `to` to render a router link styled as a button.
 * `loading` shows a spinner, disables the button and shows `loadingText` if given.
 * `icon` / `iconRight` take a Lucide icon component.
 */
const Button = forwardRef(function Button(
  {
    variant = 'secondary',
    size = 'md',
    block = false,
    loading = false,
    loadingText,
    icon: Icon,
    iconRight: IconRight,
    iconOnly = false,
    to,
    type = 'button',
    className,
    disabled,
    children,
    ...rest
  },
  ref,
) {
  const classes = cx(
    styles.button,
    styles[variant],
    size === 'sm' && styles.sm,
    block && styles.block,
    iconOnly && styles.iconOnly,
    className,
  );
  const iconSize = size === 'sm' ? 15 : 16;
  const content = (
    <>
      {loading ? <LoadingSpinner size={iconSize} /> : Icon ? <Icon size={iconSize} aria-hidden="true" /> : null}
      {!iconOnly && <span>{loading && loadingText ? loadingText : children}</span>}
      {iconOnly && <span className="sr-only">{children}</span>}
      {IconRight && !loading && <IconRight size={iconSize} aria-hidden="true" />}
    </>
  );

  if (to) {
    return (
      <Link ref={ref} to={to} className={classes} {...rest}>
        {content}
      </Link>
    );
  }
  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {content}
    </button>
  );
});

export default Button;
