import { useRef } from 'react';
import { cx } from '../../utils/cx.js';
import styles from './Tabs.module.css';

/**
 * Tab list (the panels are rendered by the caller).
 * tabs: [{ key, label, icon?, description?, badge? }]
 * orientation: 'vertical' (side navigation) or 'horizontal'. A vertical list
 * turns horizontal and scrolls on narrow screens.
 * Arrow keys move between tabs, as in the WAI-ARIA tabs pattern.
 */
export default function Tabs({ tabs, value, onChange, orientation = 'horizontal', label, idPrefix = 'tab', className }) {
  const refs = useRef({});

  function onKeyDown(e) {
    const keys = orientation === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    const i = tabs.findIndex((t) => t.key === value);
    let next = null;
    if (e.key === keys[0] || e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + tabs.length) % tabs.length;
    if (e.key === keys[1] || e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    onChange(tabs[next].key);
    refs.current[tabs[next].key]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      aria-orientation={orientation}
      className={cx(styles.list, styles[orientation], className)}
      onKeyDown={onKeyDown}
    >
      {tabs.map(({ key, label: text, icon: Icon, description, badge }) => {
        const selected = key === value;
        return (
          <button
            key={key}
            ref={(el) => (refs.current[key] = el)}
            type="button"
            role="tab"
            id={`${idPrefix}-${key}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-${key}-panel`}
            tabIndex={selected ? 0 : -1}
            className={cx(styles.tab, selected && styles.selected)}
            onClick={() => onChange(key)}
          >
            {Icon && <Icon size={17} className={styles.icon} aria-hidden="true" />}
            <span className={styles.text}>
              <span className={styles.label}>{text}</span>
              {description && <span className={styles.description}>{description}</span>}
            </span>
            {badge && <span className={styles.badge}>{badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
