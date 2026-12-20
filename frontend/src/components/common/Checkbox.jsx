import { useId } from 'react';
import { Check } from 'lucide-react';
import { cx } from '../../utils/cx.js';
import styles from './Checkbox.module.css';

export default function Checkbox({ label, className, id, ...rest }) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <label htmlFor={inputId} className={cx(styles.wrap, className)}>
      <input id={inputId} type="checkbox" className={styles.input} {...rest} />
      <span className={styles.box} aria-hidden="true">
        <Check size={13} strokeWidth={3} />
      </span>
      <span className={styles.label}>{label}</span>
    </label>
  );
}
