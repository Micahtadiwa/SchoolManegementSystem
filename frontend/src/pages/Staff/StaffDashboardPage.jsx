import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Building2, CalendarClock, ChartColumn, Contact, GraduationCap, History, RotateCcw, UserCheck, UserMinus, UserPlus, Users } from 'lucide-react';
import { STAFF_TYPE_LABELS } from '@smc/shared';
import { staffService } from '../../services/staffService.js';
import { formatDate, formatNumber, timeAgo } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import EmploymentStatusBadge from './components/EmploymentStatusBadge.jsx';
import StaffPageFrame from './components/StaffPageFrame.jsx';
import { StaffPerson } from './components/StaffTable.jsx';
import styles from './StaffDashboardPage.module.css';

/** A labelled share bar: one row of a distribution. */
function ShareRow({ label, count, total, to }) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  const text = <span className={styles.shareLabel}>{label}</span>;
  return (
    <li className={styles.share}>
      <div className={styles.shareTop}>
        {to ? <Link to={to}>{text}</Link> : text}
        <span className={styles.shareValue}>{formatNumber(count)} <span className={styles.muted}>· {pct}%</span></span>
      </div>
      <div className={styles.track} role="presentation"><div className={styles.fill} style={{ width: `${pct}%` }} /></div>
    </li>
  );
}

export default function StaffDashboardPage() {
  const [state, setState] = useState({ data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, error: null }));
    staffService.overview().then(
      (data) => !cancelled && setState({ data, error: null }),
      (error) => !cancelled && setState({ data: null, error }),
    );
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const { data, error } = state;
  const s = data?.stats;
  const loading = !data && !error;
  const v = (n) => (error ? '—' : formatNumber(n ?? 0));

  return (
    <StaffPageFrame>
      <section className={styles.stats} aria-label="Staff figures">
        <DashboardCard icon={Users} label="Total staff" value={v(s?.total)} note={s ? `${formatNumber(s.left)} former staff on record` : ' '} to="/teachers/directory" loading={loading} />
        <DashboardCard icon={GraduationCap} label="Teachers" value={v(s?.teaching)} note="Teaching staff" to="/teachers/teaching" loading={loading} />
        <DashboardCard icon={Contact} tone="neutral" label="Support staff" value={v(s?.support)} note="Non-teaching employees" to="/teachers/support" loading={loading} />
        <DashboardCard icon={UserCheck} tone="success" label="Active employees" value={v(s?.active)} note="Working now" to="/teachers/directory?status=active" loading={loading} />
        <DashboardCard icon={UserMinus} tone="accent" label="Inactive employees" value={v(s?.inactive)} note={s ? `${s.onLeave} on leave · ${s.suspended} suspended` : ' '} loading={loading} />
      </section>

      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load the staff overview">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
        </div>
      )}
      {loading && <LoadingSpinner block label="Loading…" />}

      {data && (
        <>
          {s.contractsEndingSoon > 0 && (
            <Notification type="warning" title="Contracts ending soon">
              {s.contractsEndingSoon} contract{s.contractsEndingSoon === 1 ? ' ends' : 's end'} within 60 days. <Link to="/teachers/directory?employmentType=contract">See contract staff</Link>
            </Notification>
          )}
          <div className={styles.grid}>
            <Card title="Recently registered" icon={UserPlus} className={styles.wide} actions={<Button size="sm" variant="ghost" to="/teachers/directory?sort=recent">See all</Button>}>
              {data.recent.length ? (
                <ul className={styles.list}>
                  {data.recent.map((p) => (
                    <li key={p.id} className={styles.row}>
                      <StaffPerson staff={p} meta={`${p.jobTitle}${p.department ? ` · ${p.department.name}` : ''}`} />
                      <span className={styles.rowEnd}>
                        <EmploymentStatusBadge status={p.status} />
                        <span className={styles.muted}>{formatDate(p.employmentDate)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState compact icon={Users} title="No staff yet" actions={<Button variant="primary" icon={UserPlus} to="/teachers/new">Register the first staff member</Button>}>
                  Start by adding your teachers and support staff.
                </EmptyState>
              )}
            </Card>

            <Card title="Staff distribution" icon={ChartColumn}>
              {s.total ? (
                <div className={styles.dist}>
                  <ul className={styles.shares} aria-label="By employee type">
                    {data.distribution.byType.map((r) => <ShareRow key={r.key} label={r.label} count={r.count} total={s.total} />)}
                  </ul>
                  <h3 className={styles.subhead}>By employment type</h3>
                  <ul className={styles.shares}>
                    {data.distribution.byEmploymentType.map((r) => <ShareRow key={r.key} label={r.label} count={r.count} total={s.total} to={`/teachers/directory?employmentType=${r.key}`} />)}
                  </ul>
                  <h3 className={styles.subhead}>By gender</h3>
                  <ul className={styles.shares}>
                    {data.distribution.byGender.map((r) => <ShareRow key={r.key} label={r.label} count={r.count} total={s.total} />)}
                  </ul>
                </div>
              ) : (
                <p className={styles.muted}>Figures appear once staff are registered.</p>
              )}
            </Card>

            <Card title="Departments" icon={Building2} actions={<Button size="sm" variant="ghost" to="/teachers/departments">Manage</Button>}>
              {data.departments.length ? (
                <ul className={styles.shares}>
                  {data.departments.filter((d) => d.isActive).map((d) => (
                    <ShareRow key={d.id} label={d.name} count={d.staffCount} total={s.total} to={`/teachers/directory?departmentId=${d.id}`} />
                  ))}
                  {data.noDepartment > 0 && <ShareRow label="No department" count={data.noDepartment} total={s.total} to="/teachers/directory?departmentId=none" />}
                </ul>
              ) : (
                <EmptyState compact icon={Building2} title="No departments yet" actions={<Button to="/teachers/departments">Set up departments</Button>}>
                  Group staff into departments such as Sciences or Finance.
                </EmptyState>
              )}
            </Card>

            <Card title="Recent employment activity" icon={History}>
              {data.activity.length ? (
                <ol className={styles.timeline}>
                  {data.activity.map((a) => (
                    <li key={a.id}>
                      <span className={styles.dot} aria-hidden="true"><CalendarClock size={12} /></span>
                      <div>
                        <p><Link to={`/teachers/${a.staff.id}`} className={styles.name}>{a.staff.name}</Link> · {a.summary}</p>
                        <p className={styles.muted}>{formatDate(a.effectiveDate)} · recorded {timeAgo(a.createdAt)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={styles.muted}>Hires, job changes and departures appear here.</p>
              )}
            </Card>
          </div>
          <p className={styles.muted}>
            {STAFF_TYPE_LABELS.teaching} and support numbers count current staff only. Former staff are in the directory under “Former”.
          </p>
        </>
      )}
    </StaffPageFrame>
  );
}
