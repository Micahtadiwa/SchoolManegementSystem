import { useCallback, useId, useRef, useState } from 'react';
import { useDismiss } from '../../hooks/useDismiss.js';
import { cx } from '../../utils/cx.js';
import styles from './Dropdown.module.css';

/**
 * A button that opens a floating panel.
 *
 *   <Dropdown trigger={({ open, ...props }) => <button {...props}>Menu</button>}>
 *     {({ close }) => <DropdownItem onClick={close}>Item</DropdownItem>}
 *   </Dropdown>
 *
 * - `trigger` receives props to spread on the trigger button (onClick, aria-*).
 * - `children` may be a node or a function receiving { close }.
 * - `role="menu"` (default) enables arrow-key navigation between DropdownItems.
 */
export default function Dropdown({ trigger, children, align = 'end', width, role = 'menu', label, className, panelClassName }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const panelId = useId();

  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrap, close, open);

  const focusItem = (dir) => {
    const panel = document.getElementById(panelId);
    const items = [...(panel?.querySelectorAll('[role="menuitem"]:not([disabled])') ?? [])];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    const next = dir === 'first' ? 0 : dir === 'last' ? items.length - 1 : (i + dir + items.length) % items.length;
    items[next].focus();
  };

  const onPanelKey = (e) => {
    if (role !== 'menu') return;
    if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(-1); }
    if (e.key === 'Home') { e.preventDefault(); focusItem('first'); }
    if (e.key === 'End') { e.preventDefault(); focusItem('last'); }
    if (e.key === 'Tab') close();
  };

  const triggerProps = {
    onClick: () => setOpen((o) => !o),
    onKeyDown: (e) => {
      if (role === 'menu' && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') && !open) {
        e.preventDefault();
        setOpen(true);
        requestAnimationFrame(() => focusItem('first'));
      }
    },
    'aria-haspopup': role === 'menu' ? 'menu' : 'dialog',
    'aria-expanded': open,
    'aria-controls': open ? panelId : undefined,
  };

  return (
    <div ref={wrap} className={cx(styles.wrap, className)}>
      {trigger({ open, ...triggerProps })}
      {open && (
        <div
          id={panelId}
          role={role}
          aria-label={label}
          className={cx(styles.panel, styles[align], panelClassName)}
          style={width ? { width } : undefined}
          onKeyDown={onPanelKey}
        >
          {typeof children === 'function' ? children({ close }) : children}
        </div>
      )}
    </div>
  );
}

/** A row in a Dropdown menu. Use `icon` for a leading Lucide icon and `tone="danger"` for destructive items. */
export function DropdownItem({ icon: Icon, tone, children, className, ...rest }) {
  return (
    <button type="button" role="menuitem" className={cx(styles.item, tone === 'danger' && styles.danger, className)} {...rest}>
      {Icon && <Icon size={16} aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}

export function DropdownDivider() {
  return <div className={styles.divider} role="separator" />;
}
