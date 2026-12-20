import { useEffect, useId, useState } from 'react';
import { HEX_COLOR_PATTERN } from '@smc/shared';
import { cx } from '../../utils/cx.js';
import styles from './ColorInput.module.css';

/**
 * Colour picker: a swatch (the browser's colour picker) plus a hex text box.
 * `value` is '#rrggbb' or '' (only when `allowEmpty`, meaning "default").
 * `onChange(value)` gets a lower-case hex colour, or '' for the default.
 */
export default function ColorInput({ label, hint, error, value, onChange, allowEmpty = false, emptyLabel = 'Default', className, id }) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const msgId = `${inputId}-msg`;
  const [text, setText] = useState(value ?? '');

  // Follow outside changes (presets, reset).
  useEffect(() => setText(value ?? ''), [value]);

  function onText(e) {
    let v = e.target.value.trim();
    if (v && !v.startsWith('#')) v = `#${v}`;
    setText(e.target.value);
    if (HEX_COLOR_PATTERN.test(v)) onChange(v.toLowerCase());
    else if (!v && allowEmpty) onChange('');
  }

  const isEmpty = !value;
  return (
    <div className={cx(styles.field, error && styles.hasError, className)}>
      {label && <label htmlFor={inputId} className={styles.label}>{label}</label>}
      <div className={styles.control}>
        <span className={cx(styles.swatch, isEmpty && styles.emptySwatch)} style={isEmpty ? undefined : { background: value }}>
          <input
            type="color"
            className={styles.picker}
            value={value || '#ffffff'}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            aria-label={`${label ?? 'Colour'}: pick a colour`}
          />
        </span>
        <input
          id={inputId}
          className={styles.hex}
          value={text}
          placeholder={allowEmpty ? emptyLabel : '#475BFF'}
          maxLength={7}
          spellCheck={false}
          autoCapitalize="none"
          onChange={onText}
          onBlur={() => setText(value ?? '')}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
        />
        {allowEmpty && !isEmpty && (
          <button type="button" className={styles.clear} onClick={() => onChange('')}>
            Use default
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
}
