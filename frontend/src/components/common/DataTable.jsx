import { cx } from '../../utils/cx.js';
import styles from './DataTable.module.css';

/**
 * Simple responsive table. On phones each row becomes a stacked card.
 *
 * columns: [{ key, header, render?: (row) => node, align?: 'left' | 'right', primary?: true }]
 * rows:    array of objects with an `id`
 */
export default function DataTable({ columns, rows, caption, empty = 'Nothing to show yet.', className }) {
  if (!rows?.length) return <p className={styles.empty}>{empty}</p>;
  return (
    <div className={cx(styles.wrap, className)}>
      <table className={styles.table}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.align === 'right' ? styles.right : undefined}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((c) => (
                <td
                  key={c.key}
                  data-label={c.header}
                  className={cx(c.align === 'right' && styles.right, c.primary && styles.primary)}
                >
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
