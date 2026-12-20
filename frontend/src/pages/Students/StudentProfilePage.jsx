import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRightLeft,
  CalendarDays,
  FileText,
  GraduationCap,
  HeartPulse,
  History,
  IdCard,
  LayoutGrid,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import { GENDER_LABELS, canManageStudentAccounts, canManageStudents, canSeeStudentDocuments, canSeeStudentMedical, studentFullName } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { studentService } from '../../services/studentService.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { STUDENT_STATUS } from '../../utils/status.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import ArchiveStudentModal from './components/ArchiveStudentModal.jsx';
import DocumentsPanel from './components/DocumentsPanel.jsx';
import MedicalPanel from './components/MedicalPanel.jsx';
import StudentAccountCard from './components/StudentAccountCard.jsx';
import StudentAvatar from './components/StudentAvatar.jsx';
import TransferClassModal from './components/TransferClassModal.jsx';
import { ageFrom } from './studentForm.js';
import styles from './StudentProfilePage.module.css';

function GuardianCard({ g }) {
  return (
    <Card
      title={`${g.firstName} ${g.lastName}`}
      subtitle={g.relationship}
      icon={UserRound}
      actions={
        <div className={styles.badges}>
          {g.isPrimary && <Badge tone="primary">Main contact</Badge>}
          {g.isEmergencyContact && <Badge tone="error" dot>Emergency</Badge>}
        </div>
      }
    >
      <p className={styles.guardianLink}><Link to={`/parents/${g.id}`}>Guardian profile, other children and parent account</Link></p>
      <DetailList
        items={[
          { label: 'Phone', icon: Phone, value: g.phone && <a href={`tel:${g.phone}`}>{g.phone}</a> },
          { label: 'Alternative phone', icon: Phone, value: g.altPhone && <a href={`tel:${g.altPhone}`}>{g.altPhone}</a> },
          { label: 'Email', icon: Mail, value: g.email && <a href={`mailto:${g.email}`}>{g.email}</a> },
          { label: 'Address', icon: MapPin, value: g.address },
          { label: 'Occupation', value: g.occupation },
        ]}
      />
    </Card>
  );
}

/** One student: details, parents and guardians, medical, class history and documents. */
export default function StudentProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const canManage = canManageStudents(user.role);
  const canMedical = canSeeStudentMedical(user.role);
  const canDocs = canSeeStudentDocuments(user.role);
  const canAccount = canManageStudentAccounts(user.role);

  const [student, setStudent] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('overview');
  const [notice, setNotice] = useState(location.state?.notice ? { type: 'success', text: location.state.notice } : null);
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // A notice passed by the form is shown once, not again on refresh.
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    setError(null);
    studentService.get(id).then(
      (s) => !cancelled && setStudent(s),
      (err) => !cancelled && setError(err),
    );
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  async function restore() {
    setBusy(true);
    try {
      setStudent(await studentService.restore(id));
      setNotice({ type: 'success', text: 'Student restored.' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const back = <Link to="/students" className={styles.back}><ArrowLeft size={14} aria-hidden="true" /> Students</Link>;

  if (error) {
    return (
      <div className={styles.page}>
        {back}
        {error.status === 404 ? (
          <EmptyState icon={GraduationCap} title="Student not found" actions={<Button to="/students">Back to students</Button>}>
            This student doesn't exist or isn't in your school.
          </EmptyState>
        ) : (
          <>
            <Notification type="error" title="Could not load the student">{error.message}</Notification>
            <div><Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button></div>
          </>
        )}
      </div>
    );
  }
  if (!student) return <LoadingSpinner block label="Loading student…" />;

  const s = student;
  const archived = Boolean(s.archivedAt);
  const emergency = s.guardians.filter((g) => g.isEmergencyContact);
  const primary = s.guardians.find((g) => g.isPrimary);
  const alerts = s.medical && (s.medical.allergies || s.medical.medicalConditions);

  const tabs = [
    { key: 'overview', label: 'Overview', icon: LayoutGrid },
    { key: 'personal', label: 'Personal', icon: IdCard },
    { key: 'guardians', label: 'Parents & guardians', icon: Users, badge: String(s.guardians.length) },
    ...(canMedical ? [{ key: 'medical', label: 'Medical', icon: HeartPulse, badge: alerts ? '!' : null }] : []),
    { key: 'history', label: 'Academic history', icon: History },
    ...(canDocs ? [{ key: 'documents', label: 'Documents', icon: FileText, badge: s.documents?.length ? String(s.documents.length) : null }] : []),
    ...(canAccount ? [{ key: 'account', label: 'Sign-in account', icon: ShieldCheck }] : []),
  ];

  const personal = [
    { label: 'First name', value: s.firstName },
    { label: 'Middle name', value: s.middleName },
    { label: 'Surname', value: s.lastName },
    { label: 'Gender', value: GENDER_LABELS[s.gender] },
    { label: 'Date of birth', value: s.dateOfBirth && `${formatDate(s.dateOfBirth)} (${ageFrom(s.dateOfBirth)})` },
    { label: 'Nationality', value: s.nationality },
    { label: 'National ID', value: s.nationalId },
    { label: 'Birth certificate number', value: s.birthCertNumber },
    { label: 'Home address', value: s.address, wide: true },
  ];
  const admission = [
    { label: 'Admission number', value: s.admissionNumber },
    { label: 'Admission date', value: formatDate(s.admissionDate) },
    { label: 'Current class', value: s.currentClass && `${s.currentClass.name} · ${s.currentClass.academicYear}` },
    { label: 'Previous school', value: s.previousSchool },
    { label: 'Status', value: <StatusBadge map={STUDENT_STATUS} value={s.status} /> },
    ...(archived ? [{ label: 'Archived', value: `${formatDate(s.archivedAt)}${s.archiveReason ? ` · ${s.archiveReason}` : ''}`, wide: true }] : []),
  ];

  return (
    <div className={styles.page}>
      {back}

      <header className={styles.hero}>
        <StudentAvatar student={s} size={88} className={styles.photo} />
        <div className={styles.heroText}>
          <div className={styles.nameRow}>
            <h1 className={styles.name}>{studentFullName(s)}</h1>
            <StatusBadge map={STUDENT_STATUS} value={s.status} />
          </div>
          <p className={styles.meta}>
            <span><IdCard size={14} aria-hidden="true" /> {s.admissionNumber}</span>
            <span><GraduationCap size={14} aria-hidden="true" /> {s.currentClass ? `${s.currentClass.name} · ${s.currentClass.academicYear}` : 'No class'}</span>
            {s.dateOfBirth && <span><CalendarDays size={14} aria-hidden="true" /> {ageFrom(s.dateOfBirth)}</span>}
          </p>
        </div>
        {canManage && (
          <div className={styles.heroActions}>
            <Button icon={Pencil} to={`/students/${s.id}/edit`}>Edit</Button>
            {archived ? (
              <Button icon={ArchiveRestore} loading={busy} onClick={restore}>Restore</Button>
            ) : (
              <>
                <Button icon={ArrowRightLeft} onClick={() => setModal('transfer')}>Transfer class</Button>
                <Button variant="ghost" icon={Archive} onClick={() => setModal('archive')}>Archive</Button>
              </>
            )}
          </div>
        )}
      </header>

      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}
      {archived && (
        <Notification type="info" title="Archived student">
          {s.firstName} was archived on {formatDate(s.archivedAt)} ({STUDENT_STATUS[s.status]?.label.toLowerCase()}). The record is kept; restore it to make changes to the class.
        </Notification>
      )}

      <Tabs label="Student profile" idPrefix="student-tab" tabs={tabs} value={tab} onChange={setTab} />

      <div role="tabpanel" id={`student-tab-${tab}-panel`} aria-labelledby={`student-tab-${tab}`} className={styles.panel}>
        {tab === 'overview' && (
          <div className={styles.overview}>
            <Card title="Admission" icon={GraduationCap}>
              <DetailList items={admission} columns={2} />
            </Card>
            <div className={styles.side}>
              {alerts && (
                <Notification type="warning" title="Medical alert">
                  {[s.medical.allergies && `Allergies: ${s.medical.allergies}`, s.medical.medicalConditions && `Conditions: ${s.medical.medicalConditions}`].filter(Boolean).join(' · ')}
                </Notification>
              )}
              <Card title="Emergency contacts" icon={ShieldAlert}>
                {(emergency.length ? emergency : primary ? [primary] : []).length ? (
                  <ul className={styles.contacts}>
                    {(emergency.length ? emergency : [primary]).map((g) => (
                      <li key={g.id}>
                        <div>
                          <strong>{g.firstName} {g.lastName}</strong>
                          <span>{g.relationship}</span>
                        </div>
                        <a href={`tel:${g.phone}`} className={styles.call}><Phone size={14} aria-hidden="true" /> {g.phone}</a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.muted}>No contacts recorded.</p>
                )}
              </Card>
            </div>
            <Card title="Personal details" icon={IdCard} className={styles.full}>
              <DetailList items={personal} columns={2} />
            </Card>
          </div>
        )}

        {tab === 'personal' && (
          <Card title="Personal information" icon={IdCard} actions={canManage && <Button size="sm" icon={Pencil} to={`/students/${s.id}/edit`}>Edit</Button>}>
            <DetailList items={personal} columns={2} />
          </Card>
        )}

        {tab === 'guardians' && (
          s.guardians.length ? (
            <div className={styles.guardians}>{s.guardians.map((g) => <GuardianCard key={g.id} g={g} />)}</div>
          ) : (
            <EmptyState icon={Users} title="No parents or guardians" actions={canManage && <Button to={`/students/${s.id}/edit`}>Add one</Button>}>
              Every student should have at least one contact.
            </EmptyState>
          )
        )}

        {tab === 'medical' && canMedical && (
          <MedicalPanel student={s} onSaved={(medical) => { setStudent({ ...s, medical }); setNotice({ type: 'success', text: 'Medical information saved.' }); }} />
        )}

        {tab === 'history' && (
          <div className={styles.stack}>
            <Card title="Classes by year" icon={GraduationCap}>
              <DataTable
                caption="Classes by academic year"
                rows={s.enrollments.map((e) => ({ ...e, id: e.academicYear }))}
                columns={[
                  { key: 'year', header: 'Academic year', primary: true, render: (e) => e.academicYear },
                  { key: 'class', header: 'Class', render: (e) => e.name },
                  { key: 'stream', header: 'Stream', render: (e) => e.stream ?? '—' },
                ]}
                empty="No classes yet."
              />
            </Card>
            <Card title="Class moves" subtitle="Admission, transfers between classes and moves to a new year" icon={History}>
              {s.classHistory.length ? (
                <ol className={styles.timeline}>
                  {s.classHistory.map((h) => (
                    <li key={h.id}>
                      <span className={styles.dot} aria-hidden="true" />
                      <div>
                        <p className={styles.move}>
                          {h.fromClass ? <>{h.fromClass} → <strong>{h.toClass}</strong></> : <>Placed in <strong>{h.toClass}</strong></>}
                          <span className={styles.year}> · {h.academicYear}</span>
                        </p>
                        <p className={styles.moveMeta}>
                          {formatDate(h.effectiveDate)}{h.reason ? ` · ${h.reason}` : ''}{h.by ? ` · by ${h.by}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={styles.muted}>No class moves recorded.</p>
              )}
            </Card>
            <p className={styles.muted}>Record created {formatDateTime(s.createdAt)} · last changed {formatDateTime(s.updatedAt)}</p>
          </div>
        )}

        {tab === 'documents' && canDocs && (
          <DocumentsPanel student={s} canManage={canManage} onChange={(documents) => setStudent({ ...s, documents })} />
        )}

        {tab === 'account' && canAccount && (
          <StudentAccountCard student={s} onChange={(account) => setStudent({ ...s, account })} />
        )}
      </div>

      <TransferClassModal
        student={s}
        open={modal === 'transfer'}
        onClose={() => setModal(null)}
        onDone={(updated) => {
          setModal(null);
          setStudent(updated);
          setNotice({ type: 'success', text: `Moved to ${updated.currentClass?.name}.` });
        }}
      />
      <ArchiveStudentModal
        student={s}
        open={modal === 'archive'}
        onClose={() => setModal(null)}
        onDone={(updated) => {
          setModal(null);
          setStudent(updated);
          setNotice({ type: 'success', text: 'Student archived.' });
        }}
      />
    </div>
  );
}
