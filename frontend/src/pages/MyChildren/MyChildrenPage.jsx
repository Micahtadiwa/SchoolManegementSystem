import { useEffect, useState } from 'react';
import { CalendarDays, ClipboardCheck, GraduationCap, HeartPulse, RotateCcw, School, UserRound, Users, Wallet } from 'lucide-react';
import { GENDER_LABELS } from '@smc/shared';
import { myChildrenService } from '../../services/myChildrenService.js';
import { formatDate } from '../../utils/format.js';
import { STUDENT_STATUS } from '../../utils/status.js';
import Avatar from '../../components/common/Avatar.jsx';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import styles from './MyChildrenPage.module.css';

const COMING = [
  { icon: GraduationCap, label: 'Exam results and report cards' },
  { icon: Wallet, label: 'Fees and payments' },
];

function ChildCard({ child: c }) {
  const medical = [c.medical.medicalConditions, c.medical.allergies, c.medical.medication].some(Boolean);
  return (
    <Card className={styles.child}>
      <header className={styles.head}>
        <Avatar person={c} src={c.photoUrl} size={64} />
        <div className={styles.headText}>
          <h2 className={styles.name}>{c.name}</h2>
          <p className={styles.meta}>
            <span>{c.admissionNumber}</span>
            <span><School size={14} aria-hidden="true" /> {c.currentClass ? `${c.currentClass.name} · ${c.currentClass.academicYear}` : 'No class this year'}</span>
          </p>
          <div className={styles.badges}>
            <StatusBadge map={STUDENT_STATUS} value={c.status} />
            <Badge tone="neutral">You: {c.myRelationship}</Badge>
            {c.iAmPrimary && <Badge tone="primary">Primary contact</Badge>}
            {c.iAmEmergencyContact && <Badge tone="accent">Emergency contact</Badge>}
          </div>
        </div>
      </header>

      <div className={styles.sections}>
        <section>
          <h3 className={styles.subhead}><UserRound size={14} aria-hidden="true" /> Details</h3>
          <DetailList
            columns={2}
            items={[
              { label: 'Class teacher', value: c.classTeacher ?? 'Not assigned yet' },
              { label: 'Gender', value: GENDER_LABELS[c.gender] },
              { label: 'Date of birth', value: c.dateOfBirth && formatDate(c.dateOfBirth) },
              { label: 'Admitted', value: c.admissionDate && formatDate(c.admissionDate) },
            ]}
          />
        </section>
        <section>
          <h3 className={styles.subhead}><Users size={14} aria-hidden="true" /> Other parents & guardians</h3>
          {c.guardians.length ? (
            <ul className={styles.list}>
              {c.guardians.map((g) => (
                <li key={`${g.name}-${g.relationship}`}>
                  <strong>{g.name}</strong> <span className={styles.muted}>· {g.relationship}{g.isPrimary ? ' · primary contact' : ''}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>No other guardians on record.</p>
          )}
        </section>
        <section>
          <h3 className={styles.subhead}><ClipboardCheck size={14} aria-hidden="true" /> Attendance{c.attendance?.year ? ` · ${c.attendance.year}` : ''}</h3>
          {c.attendance?.total ? (
            <DetailList
              columns={2}
              items={[
                { label: 'Attendance', value: `${c.attendance.rate}%` },
                { label: 'Days recorded', value: c.attendance.total },
                { label: 'Absent', value: c.attendance.absent },
                { label: 'Late', value: c.attendance.late },
              ]}
            />
          ) : (
            <p className={styles.muted}>No attendance recorded this year yet.</p>
          )}
          <Button size="sm" variant="ghost" to={`/attendance/students/${c.id}`}>Attendance history</Button>
        </section>
        <section>
          <h3 className={styles.subhead}><HeartPulse size={14} aria-hidden="true" /> Medical notes on record</h3>
          {medical ? (
            <DetailList
              items={[
                { label: 'Conditions', value: c.medical.medicalConditions },
                { label: 'Allergies', value: c.medical.allergies },
                { label: 'Medication', value: c.medical.medication },
              ]}
            />
          ) : (
            <p className={styles.muted}>None recorded. Tell the school office if something should be added.</p>
          )}
        </section>
      </div>
    </Card>
  );
}

/** A parent's (or a staff member who is also a parent) view of their own children. */
export default function MyChildrenPage() {
  const [state, setState] = useState({ data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ data: null, error: null });
    myChildrenService.get().then(
      (data) => !cancelled && setState({ data, error: null }),
      (error) => !cancelled && setState({ data: null, error }),
    );
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const { data, error } = state;
  return (
    <div className={styles.page}>
      <PageHeader icon={GraduationCap} title="My Children" description="Your children at this school, as the school has them on record." />
      {error ? (
        <div className={styles.state}>
          <Notification type="error" title="Could not load your children">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
        </div>
      ) : !data ? (
        <LoadingSpinner block label="Loading…" />
      ) : !data.guardian ? (
        <EmptyState icon={Users} title="Your account isn't linked to a parent or guardian">
          Ask the school office to link your account to your guardian record (Parents & Guardians → your profile → Parent account).
        </EmptyState>
      ) : !data.children.length ? (
        <EmptyState icon={GraduationCap} title="No children linked yet">
          The school hasn't linked any students to you yet. Ask the school office to link your children.
        </EmptyState>
      ) : (
        <>
          <div className={styles.grid}>
            {data.children.map((c) => <ChildCard key={c.id} child={c} />)}
          </div>
          <Card title="Coming to this page" icon={CalendarDays}>
            <ul className={styles.coming}>
              {COMING.map(({ icon: Icon, label }) => (
                <li key={label}><Icon size={16} aria-hidden="true" /> {label}</li>
              ))}
            </ul>
            <p className={styles.muted}>These appear here as the school starts using those modules.</p>
          </Card>
        </>
      )}
    </div>
  );
}
