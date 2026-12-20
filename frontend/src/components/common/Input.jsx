import { forwardRef, useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cx } from '../../utils/cx.js';
import styles from './Input.module.css';

/**
 * Labelled input with an error (or hint) underneath.
 * - as="textarea" for multi-line text
 * - icon: Lucide icon shown inside on the left
 * - type="password" adds a show/hide button
 * - required shows a red asterisk
 */
const Input = forwardRef(function Input(
  { label, error, hint, as = 'input', icon: Icon, type = 'text', className, id, required, disabled, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const msgId = `${inputId}-msg`;
  const [reveal, setReveal] = useState(false);
  const isPassword = type === 'password' && as === 'input';
  const Element = as;

  return (
    <div className={cx(styles.field, error && styles.hasError, disabled && styles.disabled, className)}>
      {label && (
        <label htmlFor={inputId} className={styles.label}>
          {label}
          {required && <span className={styles.required} aria-hidden="true"> *</span>}
        </label>
      )}
      <div className={styles.control}>
        {Icon && <Icon size={17} className={styles.leadingIcon} aria-hidden="true" />}
        <Element
          ref={ref}
          id={inputId}
          type={as === 'input' ? (isPassword && reveal ? 'text' : type) : undefined}
          className={cx(styles.input, Icon && styles.withIcon, isPassword && styles.withToggle)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          required={required}
          disabled={disabled}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            className={styles.toggle}
            onClick={() => setReveal((r) => !r)}
            aria-label={reveal ? 'Hide password' : 'Show password'}
            aria-pressed={reveal}
            disabled={disabled}
          >
            {reveal ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {error ? (
        <span id={msgId} className={styles.error}>{error}</span>
      ) : hint ? (
        <span id={msgId} className={styles.hint}>{hint}</span>
      ) : null}
    </div>
  );
});

export default Input;
