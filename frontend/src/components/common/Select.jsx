import { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from '../../utils/cx.js';
import styles from './Select.module.css';

/**
 * Labelled native <select> with an error (or hint) underneath, styled like Input.
 * options: [{ value, label, group? }]. Options with a `group` are shown under
 * that heading (<optgroup>). Pass `placeholder` to add an empty first option.
 */
function groupOptions(options) {
  const out = [];
  for (const o of options) {
    const last = out[out.length - 1];
    if (last && last[0] === (o.group ?? null)) last[1].push(o);
    else out.push([o.group ?? null, [o]]);
  }
  return out;
}

const Select = forwardRef(function Select(
  { label, error, hint, options = [], placeholder, className, id, required, disabled, hideLabel = false, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const msgId = `${selectId}-msg`;
  return (
    <div className={cx(styles.field, error && styles.hasError, disabled && styles.disabled, className)}>
      {label && (
        <label htmlFor={selectId} className={cx(styles.label, hideLabel && 'sr-only')}>
          {label}
          {required && <span className={styles.required} aria-hidden="true"> *</span>}
        </label>
      )}
      <div className={styles.control}>
        <select
          ref={ref}
          id={selectId}
          className={styles.select}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          required={required}
          disabled={disabled}
          {...rest}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {groupOptions(options).map(([group, opts]) =>
            group ? (
              <optgroup key={group} label={group}>
                {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </optgroup>
            ) : (
              opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
            ),
          )}
        </select>
        <ChevronDown size={16} className={styles.chevron} aria-hidden="true" />
      </div>
      {error ? (
        <span id={msgId} className={styles.error}>{error}</span>
      ) : hint ? (
        <span id={msgId} className={styles.hint}>{hint}</span>
      ) : null}
    </div>
  );
});

export default Select;
