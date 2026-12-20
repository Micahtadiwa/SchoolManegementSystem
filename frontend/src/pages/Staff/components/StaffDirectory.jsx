import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { RotateCcw, UserPlus, Users } from 'lucide-react';
import { staffFullName } from '@smc/shared';
import { staffService } from '../../../services/staffService.js';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import { formatNumber } from '../../../utils/format.js';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import EmptyState from '../../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../../components/common/LoadingSpinner.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Pagination from '../../../components/common/Pagination.jsx';
import ArchiveStaffModal from './ArchiveStaffModal.jsx';
import StaffFilters from './StaffFilters.jsx';
import StaffTable from './StaffTable.jsx';
import { useStaffOptions } from '../useStaffOptions.js';
import styles from './StaffDirectory.module.css';

const PAGE_SIZE = 20;
const KEYS = ['q', 'staffType', 'departmentId', 'status', 'employmentType', 'archived', 'sort', 'page'];
const DEFAULTS = { archived: 'false', sort: 'name', page: '1' };

/** Filters in the address bar, so Back and shared links keep them. */
function useStaffFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => {
    const f = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? DEFAULTS[k] ?? '']));
    f.page = Math.max(1, Number(f.page) || 1);
    return f;
  }, [params]);
  const setFilters = useCallback(
    (changes) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries({ page: 1, ...changes })) {
            if (v === '' || v == null || String(v) === DEFAULTS[k]) next.delete(k);
            else next.set(k, String(v));
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [filters, setFilters];
}

/**
 * Searchable, filterable, paginated staff list with archive / restore.
 * `fixed`: filters always applied (e.g. { staffType: 'non_teaching' });
 * those filters are hidden. `onChanged` runs after an archive or restore.
 */
export default function StaffDirectory({ fixed = {}, hideColumns = [], onChanged, emptyTitle = 'No staff yet' }) {
  const { options } = useStaffOptions();
  const [filters, setFilters] = useStaffFilters();
  const [search, setSearch] = useState(filters.q);
  const debounced = useDebouncedValue(search.trim(), 350);
  useEffect(() => {
    if (debounced !== filters.q) setFilters({ q: debounced });
  }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const [result, setResult] = useState({ data: null, loading: true, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState(null);
  const [archiving, setArchiving] = useState(null);
  const fixedKey = JSON.stringify(fixed);

  useEffect(() => {
    let cancelled = false;
    setResult((r) => ({ ...r, loading: true, error: null }));
    const query = { ...filters, ...JSON.parse(fixedKey), pageSize: PAGE_SIZE };
    for (const k of Object.keys(query)) if (query[k] === '') delete query[k];
    staffService.list(query).then(
      (data) => !cancelled && setResult({ data, loading: false, error: null }),
      (error) => !cancelled && setResult((r) => ({ ...r, loading: false, error })),
    );
    return () => {
      cancelled = true;
    };
  }, [filters, fixedKey, reloadKey]);

  const changed = (text, type = 'success') => {
    setNotice({ type, text });
    setReloadKey((k) => k + 1);
    onChanged?.();
  };

  async function restore(s) {
    try {
      await staffService.restore(s.id);
      changed(`${staffFullName(s)} has been restored. Switch their sign-in account back on if they need it.`);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  }

  const clear = () => {
    setSearch('');
    setFilters({ q: '', staffType: '', departmentId: '', status: '', employmentType: '', archived: 'false' });
  };

  const { data, loading, error } = result;
  const total = data?.total ?? 0;
  const filtered = filters.q || filters.staffType || filters.departmentId || filters.status || filters.employmentType || filters.archived !== 'false';

  return (
    <>
      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}
      <Card padded={false} className={styles.card}>
        <StaffFilters
          filters={filters}
          onChange={setFilters}
          search={search}
          onSearch={setSearch}
          options={options}
          hide={Object.keys(fixed)}
          onClear={clear}
        />
        <div className={styles.results} aria-busy={loading}>
          {error ? (
            <div className={styles.state}>
              <Notification type="error" title="Could not load staff">{error.message}</Notification>
              <Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
            </div>
          ) : !data ? (
            <LoadingSpinner block label="Loading staff…" />
          ) : total === 0 && !filtered ? (
            <EmptyState icon={Users} title={emptyTitle} actions={<Button variant="primary" icon={UserPlus} to="/teachers/new">Register staff member</Button>}>
              Registered employees appear here with their department, job title and status.
            </EmptyState>
          ) : (
            <>
              <p className={styles.count} aria-live="polite">{loading ? 'Updating…' : `${formatNumber(total)} staff member${total === 1 ? '' : 's'}`}</p>
              <div className={loading ? styles.dim : undefined}>
                <StaffTable rows={data.staff} hideColumns={hideColumns} onArchive={setArchiving} onRestore={restore} />
              </div>
              <div className={styles.pager}>
                <Pagination page={data.page} pageSize={data.pageSize} total={total} onChange={(page) => setFilters({ page })} />
              </div>
            </>
          )}
        </div>
      </Card>
      <ArchiveStaffModal
        staff={archiving}
        open={Boolean(archiving)}
        onClose={() => setArchiving(null)}
        onDone={(s) => {
          setArchiving(null);
          changed(`${staffFullName(s)} has been archived.`);
        }}
      />
    </>
  );
}
