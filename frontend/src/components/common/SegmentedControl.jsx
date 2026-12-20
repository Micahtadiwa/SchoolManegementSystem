import { useId } from 'react';
import { cx } from '../../utils/cx.js';
import styles from './SegmentedControl.module.css';

/**
 * A row of mutually exclusive options (a radio group styled as buttons).
 * options: [{ value, label, icon? }]
 */
export default function SegmentedControl({ label, hideLabel = false, options, value, onChange, size = 'md', className }) {
  const id = useId();
  return (
    <div className={cx(styles.field, className)}>
      {label && <span id={`${id}-label`} className={cx(styles.label, hideLabel && 'sr-only')}>{label}</span>}
      <div role="radiogroup" aria-labelledby={label ? `${id}-label` : undefined} className={cx(styles.group, size === 'sm' && styles.sm)}>
        {options.map(({ value: v, label: text, icon: Icon }) => (
          <label key={v} className={cx(styles.option, v === value && styles.selected)}>
            <input
              type="radio"
              name={id}
              value={v}
              checked={v === value}
              onChange={() => onChange(v)}
              className={styles.input}
            />
            {Icon && <Icon size={size === 'sm' ? 14 : 16} aria-hidden="true" />}
            <span>{text}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
