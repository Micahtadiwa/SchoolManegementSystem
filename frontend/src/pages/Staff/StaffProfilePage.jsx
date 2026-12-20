import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarDays,
  FileText,
  GraduationCap,
  History,
  IdCard,
  LayoutGrid,
  Mail,
  Pencil,
  Phone,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  EMPLOYMENT_TYPE_LABELS,
  GENDER_LABELS,
  ROLE_LABELS,
  STAFF_DOCUMENT_MAX_BYTES,
  STAFF_DOCUMENT_MIME_TYPES,
  STAFF_DOCUMENT_TYPES,
  STAFF_TYPE_LABELS,
  contractEndsSoon,
  staffDocumentSchema,
  staffFullName,
} from '@smc/shared';
import { staffService } from '../../services/staffService.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import Avatar from '../../components/common/Avatar.jsx';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import DocumentsCard from '../../components/common/DocumentsCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import ArchiveStaffModal from './components/ArchiveStaffModal.jsx';
import EmploymentStatusBadge from './components/EmploymentStatusBadge.jsx';
import StaffAccountForm from './components/StaffAccountForm.jsx';
import TeacherAssignmentForm, { WorkloadSummary } from './components/TeacherAssignmentForm.jsx';
import styles from './StaffProfilePage.module.css';

function yearsOfService(from, to = new Date()) {
  if (!from) return null;
  const start = new Date(`${from}T00:00:00`);
  const months = (to.getFullYear() - start.getFullYear()) * 12 + to.getMonth() - start.getMonth();
  if (months < 1) return 'Less than a month';
  if (months < 12) return `${months} month${months === 1 ? '' : 's'}`;
  const y = Math.floor(months / 12);
  return `${y} year${y === 1 ? '' : 's'}`;
}

function HistoryTimeline({ history }) {
  if (!history.length) return <p className={styles.muted}>No employment history yet.</p>;
  return (
    <ol className={styles.timeline}>
      {history.map((h) => (
        <li key={h.id}>
          <span className={styles.dot} aria-hidden="true" />
          <div>
            <p className={styles.event}>{h.summary}</p>
            <p className={styles.eventMeta}>{formatDate(h.effectiveDate)}{h.by ? ` · recorded by ${h.by}` : ''}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** StaffProfile: one employee with tabs for their details, teaching, documents and account. */
export default function StaffProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [staff, setStaff] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(location.state?.tab ?? 'overview');
  const [notice, setNotice] = useState(location.state?.notice ? { type: 'success', text: location.state.notice } : null);
  const [archiving, setArchiving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    setError(null);
    staffService.get(id).then(
      (s) => !cancelled && setStaff(s),
      (err) => !cancelled && setError(err),
    );
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  async function restore() {
    setBusy(true);
    try {
      setStaff(await staffService.restore(id));
      setNotice({ type: 'success', text: 'Restored. Switch their sign-in account back on if they need it.' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const back = <Link to="/teachers/directory" className={styles.back}><ArrowLeft size={14} aria-hidden="true" /> Staff directory</Link>;
  if (error) {
    return (
      <div className={styles.page}>
        {back}
        {error.status === 404 ? (
          <EmptyState icon={UserRound} title="Staff member not found" actions={<Button to="/teachers/directory">Back to the directory</Button>}>
            This record doesn't exist or isn't in your school.
          </EmptyState>
        ) : (
          <>
            <Notification type="error" title="Could not load the staff member">{error.message}</Notification>
            <div><Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button></div>
          </>
        )}
      </div>
    );
  }
  if (!staff) return <LoadingSpinner block label="Loading staff member…" />;

  const s = staff;
  const archived = Boolean(s.archivedAt);
  const teaching = s.staffType === 'teaching';
  const endingSoon = !archived && contractEndsSoon(s.contractEnd);
  const name = [s.title, staffFullName(s)].filter(Boolean).join(' ');

  const tabs = [
    { key: 'overview', label: 'Overview', icon: LayoutGrid },
    { key: 'personal', label: 'Personal information', icon: IdCard },
    { key: 'employment', label: 'Employment details', icon: Briefcase },
    ...(teaching ? [{ key: 'teaching', label: 'Subjects & classes', icon: GraduationCap }] : []),
    { key: 'documents', label: 'Documents', icon: FileText, badge: s.documents.length ? String(s.documents.length) : null },
    { key: 'account', label: 'Account information', icon: ShieldCheck, badge: s.account ? null : '!' },
  ];

  const personal = [
    { label: 'Title', value: s.title },
    { label: 'First name', value: s.firstName },
    { label: 'Middle name', value: s.middleName },
    { label: 'Surname', value: s.lastName },
    { label: 'Gender', value: GENDER_LABELS[s.gender] },
    { label: 'Date of birth', value: s.dateOfBirth && formatDate(s.dateOfBirth) },
    { label: 'National ID', value: s.nationalId },
    { label: 'Phone', value: s.phone && <a href={`tel:${s.phone}`}>{s.phone}</a> },
    { label: 'Alternative phone', value: s.altPhone && <a href={`tel:${s.altPhone}`}>{s.altPhone}</a> },
    { label: 'Email', value: s.email && <a href={`mailto:${s.email}`}>{s.email}</a> },
    { label: 'Residential address', value: s.address, wide: true },
  ];
  const emergency = [
    { label: 'Name', value: s.emergencyContactName },
    { label: 'Relationship', value: s.emergencyContactRelationship },
    { label: 'Phone', value: s.emergencyContactPhone && <a href={`tel:${s.emergencyContactPhone}`}>{s.emergencyContactPhone}</a> },
  ];
  const employment = [
    { label: 'Staff number', value: s.staffNumber },
    { label: 'Employee type', value: STAFF_TYPE_LABELS[s.staffType] },
    { label: 'Department', value: s.department && `${s.department.name}${s.department.isActive ? '' : ' (inactive)'}` },
    { label: 'Job title', value: s.jobTitle },
    { label: 'Head of', value: s.departmentsHeaded.map((d) => d.name).join(', ') },
    { label: 'Employment status', value: <EmploymentStatusBadge status={s.status} /> },
    { label: 'Employment date', value: s.employmentDate && `${formatDate(s.employmentDate)} (${yearsOfService(s.employmentDate)})` },
    { label: 'Employment type', value: EMPLOYMENT_TYPE_LABELS[s.employmentType] },
    ...(s.employmentType !== 'permanent'
      ? [
          { label: 'Contract start', value: s.contractStart && formatDate(s.contractStart) },
          { label: 'Contract end', value: s.contractEnd && formatDate(s.contractEnd) },
        ]
      : []),
    { label: 'Qualifications', value: s.qualifications, wide: true },
    ...(archived ? [{ label: 'Left', value: `${formatDate(s.archivedAt)} · ${s.archiveReason ?? ''}`, wide: true }] : []),
  ];

  return (
    <div className={styles.page}>
      {back}
      <header className={styles.hero}>
        <Avatar person={s} src={s.photoUrl} size={88} />
        <div className={styles.heroText}>
          <div className={styles.nameRow}>
            <h1 className={styles.name}>{name}</h1>
            <EmploymentStatusBadge status={s.status} />
          </div>
          <p className={styles.meta}>
            <span><IdCard size={14} aria-hidden="true" /> {s.staffNumber}</span>
            <span><Briefcase size={14} aria-hidden="true" /> {s.jobTitle}</span>
            {s.department && <span><Building2 size={14} aria-hidden="true" /> {s.department.name}</span>}
            <span><Badge tone={teaching ? 'primary' : 'neutral'}>{STAFF_TYPE_LABELS[s.staffType]}</Badge></span>
          </p>
        </div>
        <div className={styles.heroActions}>
          <Button icon={Pencil} to={`/teachers/${s.id}/edit`}>Edit</Button>
          {archived ? (
            <Button icon={ArchiveRestore} loading={busy} onClick={restore}>Restore</Button>
          ) : (
            !s.isSelf && <Button variant="ghost" icon={Archive} onClick={() => setArchiving(true)}>Archive</Button>
          )}
        </div>
      </header>

      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}
      {archived && <Notification type="info" title="Former staff member">Left on {formatDate(s.archivedAt)}: {s.archiveReason}. The record and history are kept.</Notification>}
      {endingSoon && <Notification type="warning" title="Contract ending soon">The contract ends on {formatDate(s.contractEnd)}.</Notification>}

      <Tabs label="Staff profile" idPrefix="staff-tab" tabs={tabs} value={tab} onChange={setTab} />

      <div role="tabpanel" id={`staff-tab-${tab}-panel`} aria-labelledby={`staff-tab-${tab}`} className={styles.panel}>
        {tab === 'overview' && (
          <div className={styles.overview}>
            <div className={styles.stack}>
              <Card title="Employment" icon={Briefcase}>
                <DetailList columns={2} items={employment.slice(0, 8)} />
              </Card>
              {teaching && s.teaching && (
                <Card title={`Teaching in ${s.teaching.academicYear}`} icon={GraduationCap} actions={<Button size="sm" variant="ghost" onClick={() => setTab('teaching')}>Manage</Button>}>
                  <div className={styles.stack}>
                    <WorkloadSummary workload={s.teaching.workload} />
                    {s.teaching.subjects.length || s.teaching.classTeacherOf.length ? (
                      <p className={styles.muted}>
                        {s.teaching.classTeacherOf.length > 0 && <>Class teacher of {s.teaching.classTeacherOf.map((c) => c.className).join(', ')}. </>}
                        {[...new Set(s.teaching.subjects.map((a) => a.subjectName))].join(', ')}
                      </p>
                    ) : (
                      <p className={styles.muted}>No subjects or classes assigned yet.</p>
                    )}
                  </div>
                </Card>
              )}
            </div>
            <div className={styles.stack}>
              <Card title="Contact" icon={Phone}>
                <DetailList items={[
                  { label: 'Phone', icon: Phone, value: s.phone && <a href={`tel:${s.phone}`}>{s.phone}</a> },
                  { label: 'Email', icon: Mail, value: s.email && <a href={`mailto:${s.email}`}>{s.email}</a> },
                ]} />
              </Card>
              <Card title="Emergency contact" icon={ShieldAlert}>
                <DetailList items={emergency} />
              </Card>
              <Card title="Sign-in account" icon={ShieldCheck} actions={<Button size="sm" variant="ghost" onClick={() => setTab('account')}>{s.account ? 'Manage' : 'Create'}</Button>}>
                {s.account ? (
                  <p className={styles.muted}>
                    {ROLE_LABELS[s.account.role]} · {s.account.isActive ? 'active' : 'deactivated'} · {s.account.lastLoginAt ? `last signed in ${formatDateTime(s.account.lastLoginAt)}` : 'never signed in'}
                  </p>
                ) : (
                  <p className={styles.muted}>No account: they can't sign in to the system.</p>
                )}
              </Card>
              <Card title="Recent history" icon={History} actions={<Button size="sm" variant="ghost" onClick={() => setTab('employment')}>All</Button>}>
                <HistoryTimeline history={s.history.slice(0, 4)} />
              </Card>
            </div>
          </div>
        )}

        {tab === 'personal' && (
          <div className={styles.stack}>
            <Card title="Personal information" icon={IdCard} actions={<Button size="sm" icon={Pencil} to={`/teachers/${s.id}/edit`}>Edit</Button>}>
              <DetailList columns={2} items={personal} />
            </Card>
            <Card title="Emergency contact" icon={ShieldAlert}>
              <DetailList columns={2} items={emergency} />
            </Card>
          </div>
        )}

        {tab === 'employment' && (
          <div className={styles.overview}>
            <Card title="Employment details" icon={Briefcase} actions={<Button size="sm" icon={Pencil} to={`/teachers/${s.id}/edit`}>Edit</Button>}>
              <DetailList columns={2} items={employment} />
            </Card>
            <Card title="Employment history" subtitle="Hiring, job, department, status and contract changes" icon={History}>
              <HistoryTimeline history={s.history} />
              <p className={styles.muted}><CalendarDays size={13} aria-hidden="true" /> Record created {formatDateTime(s.createdAt)}</p>
            </Card>
          </div>
        )}

        {tab === 'teaching' && teaching && (
          archived ? (
            <Notification type="info">Former staff have no current teaching assignments. Restore them to assign subjects and classes.</Notification>
          ) : (
            <TeacherAssignmentForm staff={s} onChange={(teachingNow) => setStaff((x) => ({ ...x, teaching: teachingNow }))} />
          )
        )}

        {tab === 'documents' && (
          <DocumentsCard
            subtitle="CV, qualifications, contracts, ID and clearances"
            documents={s.documents}
            canManage
            types={STAFF_DOCUMENT_TYPES}
            maxBytes={STAFF_DOCUMENT_MAX_BYTES}
            mimeTypes={STAFF_DOCUMENT_MIME_TYPES}
            schema={staffDocumentSchema}
            upload={(form) => staffService.addDocument(s.id, form)}
            remove={(doc) => staffService.deleteDocument(s.id, doc.id)}
            onChange={(documents) => setStaff((x) => ({ ...x, documents }))}
          />
        )}

        {tab === 'account' && <StaffAccountForm staff={s} onChange={(account) => setStaff((x) => ({ ...x, account }))} />}
      </div>

      <ArchiveStaffModal
        staff={s}
        open={archiving}
        onClose={() => setArchiving(false)}
        onDone={(updated) => {
          setArchiving(false);
          setStaff(updated);
          setNotice({ type: 'success', text: 'Archived. Their sign-in account has been switched off.' });
        }}
      />
    </div>
  );
}
