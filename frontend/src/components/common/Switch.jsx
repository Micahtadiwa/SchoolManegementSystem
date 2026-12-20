import { useId } from 'react';
import { cx } from '../../utils/cx.js';
import styles from './Switch.module.css';

/** On/off toggle with a label and optional hint. `onChange(checked)`. */
export default function Switch({ label, hint, checked, onChange, disabled, className, id }) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <label htmlFor={inputId} className={cx(styles.wrap, disabled && styles.disabled, className)}>
      <span className={styles.text}>
        <span className={styles.label}>{label}</span>
        {hint && <span className={styles.hint}>{hint}</span>}
      </span>
      <input
        id={inputId}
        type="checkbox"
        role="switch"
        className={styles.input}
        checked={Boolean(checked)}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
      />
      <span className={styles.track} aria-hidden="true"><span className={styles.thumb} /></span>
    </label>
  );
}
