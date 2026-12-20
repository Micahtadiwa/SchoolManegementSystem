import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Search, X } from 'lucide-react';
import { useDismiss } from '../../hooks/useDismiss.js';
import { getIcon } from '../../utils/icons.js';
import { cx } from '../../utils/cx.js';
import styles from './SearchBox.module.css';

/**
 * Quick search over `items` (the modules the user can open); when record
 * search exists in the API, add those results here. Shortcut: "/" or Ctrl/⌘+K.
 */
export default function SearchBox({ items, expanded, onCollapse }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef(null);
  const input = useRef(null);
  const listId = useId();

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return items.filter(
      (m) => m.name.toLowerCase().includes(q) || m.title.toLowerCase().includes(q) || m.description.toLowerCase().includes(q),
    );
  }, [query, items]);

  const close = useCallback(() => {
    setOpen(false);
    onCollapse?.();
  }, [onCollapse]);
  useDismiss(wrap, close, open || expanded);

  // Keyboard shortcut to focus search.
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(input|textarea|select)$/i.test(e.target.tagName) || e.target.isContentEditable;
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (expanded) input.current?.focus();
  }, [expanded]);

  const go = (mod) => {
    navigate(mod.path);
    setQuery('');
    close();
    input.current?.blur();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    if (e.key === 'Enter' && results[active]) { e.preventDefault(); go(results[active]); }
    if (e.key === 'Escape') { setQuery(''); close(); input.current?.blur(); }
  };

  const showPanel = open && query.trim().length > 0;

  return (
    <div ref={wrap} className={cx(styles.wrap, expanded && styles.expanded)} role="search">
      <Search size={17} className={styles.icon} aria-hidden="true" />
      <input
        ref={input}
        type="search"
        className={styles.input}
        placeholder="Search modules…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showPanel && results[active] ? `${listId}-${results[active].key}` : undefined}
        aria-label="Search"
      />
      <kbd className={styles.kbd} aria-hidden="true">/</kbd>
      {expanded && (
        <button type="button" className={styles.closeMobile} onClick={close} aria-label="Close search">
          <X size={18} />
        </button>
      )}

      {showPanel && (
        <ul id={listId} role="listbox" className={styles.panel}>
          {results.length === 0 ? (
            <li className={styles.empty}>No modules match “{query.trim()}”.</li>
          ) : (
            results.map((m, i) => {
              const Icon = getIcon(m.icon);
              return (
                <li
                  key={m.key}
                  id={`${listId}-${m.key}`}
                  role="option"
                  aria-selected={i === active}
                  className={cx(styles.option, i === active && styles.optionActive)}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    go(m);
                  }}
                >
                  <span className={styles.optionIcon}><Icon size={16} aria-hidden="true" /></span>
                  <span className={styles.optionText}>
                    <span className={styles.optionName}>{m.title}</span>
                    <span className={styles.optionDesc}>{m.description}</span>
                  </span>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
