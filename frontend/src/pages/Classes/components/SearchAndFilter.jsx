import { FilterX, Search } from 'lucide-react';
import Button from '../../../components/common/Button.jsx';
import Input from '../../../components/common/Input.jsx';
import styles from './SearchAndFilter.module.css';

/**
 * A search box plus any filter controls (children) and a "Clear" button that
 * appears when something is filtered. Used by every list in the module.
 */
export default function SearchAndFilter({ value, onChange, placeholder = 'Search…', label = 'Search', active, onClear, children, actions }) {
  return (
    <div className={styles.bar} role="search">
      <Input
        label={label}
        className={styles.search}
        icon={Search}
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {children}
      {active && onClear && <Button variant="ghost" icon={FilterX} onClick={onClear} className={styles.clear}>Clear</Button>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
