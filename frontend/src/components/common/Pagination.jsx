import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumber } from '../../utils/format.js';
import Button from './Button.jsx';
import styles from './Pagination.module.css';

/** "1–25 of 132" with previous / next buttons. Hidden when everything fits on one page. */
export default function Pagination({ page, pageSize, total, onChange }) {
  if (!total || total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className={styles.pager} aria-label="Pages">
      <span className={styles.range}>
        {formatNumber(from)}–{formatNumber(to)} of {formatNumber(total)}
      </span>
      <div className={styles.buttons}>
        <Button size="sm" icon={ChevronLeft} disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button>
        <Button size="sm" iconRight={ChevronRight} disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</Button>
      </div>
    </nav>
  );
}
