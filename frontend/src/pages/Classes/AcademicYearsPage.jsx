import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Archive, ArchiveRestore, CalendarPlus, CalendarRange, Copy, Pencil, RotateCcw, Star } from 'lucide-react';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDate, formatNumber } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import AcademicYearForm from './components/AcademicYearForm.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import { refreshAcademicOptions, useAcademicOptions, yearLabel } from './useAcademicOptions.js';
import styles from './Classes.module.css';
import forms from './components/Forms.module.css';

const STATUS = {
  active: { tone: 'success', label: 'Active year' },
  open: { tone: 'primary', label: 'Open' },
  upcoming: { tone: 'primary', label: 'Upcoming' },
  ended: { tone: 'accent', label: 'Ended · not archived' },
  archived: { tone: 'neutral', label: 'Archived' },
};

function CopyYearModal({ target, years, onClose, onDone }) {
  const sources = years.filter((y) => y.id !== target?.id);
  const [form, setForm] = useState({ fromYearId: '', classes: true, offerings: true, classTeachers: false });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (target) setForm({ fromYearId: sources[0]?.id ?? '', classes: true, offerings: true, classTeachers: false });
    setError(null);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      onDone(await academicService.copyYear(target.id, form));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={Boolean(target)}
      onClose={() => !busy && onClose()}
      title={`Set up ${target?.name ?? ''} from another year`}
      description="Copies class names, streams, capacities and rooms, and the subjects each grade takes. Students are never copied: move them with Promotion."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" icon={Copy} onClick={submit} loading={busy} disabled={!form.fromYearId || (!form.classes && !form.offerings)}>Copy</Button>
        </>
      }
    >
      <div className={forms.form}>
        {error && <Notification type="error">{error}</Notification>}
        <Select label="Copy from" value={form.fromYearId} onChange={(e) => setForm((f) => ({ ...f, fromYearId: e.target.value }))} options={sources.map((y) => ({ value: y.id, label: yearLabel(y) }))} />
        <div className={forms.checks}>
          <Checkbox label="Classes and streams" checked={form.classes} onChange={(e) => setForm((f) => ({ ...f, classes: e.target.checked }))} />
          <Checkbox label="Keep the same class teachers" checked={form.classTeachers} disabled={!form.classes} onChange={(e) => setForm((f) => ({ ...f, classTeachers: e.target.checked }))} />
          <Checkbox label="Subjects for each grade" checked={form.offerings} onChange={(e) => setForm((f) => ({ ...f, offerings: e.target.checked }))} />
        </div>
        <p className={forms.muted}>Classes or subjects already in {target?.name} are kept as they are.</p>
      </div>
    </Modal>
  );
}

/** Academic years with their terms: create, edit, make active, copy set-up, archive. */
export default function AcademicYearsPage() {
  const { options } = useAcademicOptions();
  const manage = options?.canManage;
  const [params, setParams] = useSearchParams();
  const { data: years, error, loading, reload } = useAsync(() => academicService.years(), 'years');
  const [editing, setEditing] = useState(null); // null | 'new' | year
  const [confirm, setConfirm] = useState(null); // { kind, year }
  const [copying, setCopying] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (params.get('new') === '1' && manage) {
      setEditing('new');
      setParams((p) => { const n = new URLSearchParams(p); n.delete('new'); return n; }, { replace: true });
    }
  }, [params, manage, setParams]);

  const changed = async (message) => {
    setNotice(message);
    reload();
    await refreshAcademicOptions();
  };

  async function save(data) {
    const saved = editing === 'new' ? await academicService.createYear(data) : await academicService.updateYear(editing.id, data);
    setEditing(null);
    await changed(editing === 'new' ? `${saved.name} was created.${years?.length ? '' : ' Make it the active year when it starts.'}` : `${saved.name} was saved.`);
  }

  async function runConfirm() {
    const { kind, year } = confirm;
    if (kind === 'activate') await academicService.activateYear(year.id);
    if (kind === 'archive') await academicService.archiveYear(year.id);
    if (kind === 'restore') await academicService.restoreYear(year.id);
    setConfirm(null);
    await changed({ activate: `${year.name} is now the active academic year.`, archive: `${year.name} was archived.`, restore: `${year.name} was restored.` }[kind]);
  }

  return (
    <ClassesPageFrame
      title="Academic years"
      description="Each year has its own classes, subjects and enrolments. Only one year is active at a time; completed years are archived, never overwritten."
      actions={manage && <Button variant="primary" icon={CalendarPlus} onClick={() => setEditing('new')}>New academic year</Button>}
    >
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load academic years">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {loading && !years && <LoadingSpinner block label="Loading…" />}
      {years && !years.length && (
        <EmptyState icon={CalendarRange} title="No academic years yet" actions={manage && <Button variant="primary" icon={CalendarPlus} onClick={() => setEditing('new')}>Create the first year</Button>}>
          Create the current academic year with its terms, then make it active.
        </EmptyState>
      )}
      {years?.length > 0 && (
        <div className={styles.cards}>
          {years.map((y) => {
            const st = STATUS[y.status];
            return (
              <Card
                key={y.id}
                title={y.name}
                icon={y.isCurrent ? Star : CalendarRange}
                subtitle={`${formatDate(y.startDate)} – ${formatDate(y.endDate)}`}
                className={y.archivedAt ? styles.inactive : undefined}
                actions={<Badge tone={st.tone} dot={y.isCurrent}>{st.label}</Badge>}
              >
                <div className={styles.stack}>
                  <div className={styles.chips}>
                    <Badge>{formatNumber(y.counts.classes)} classes</Badge>
                    <Badge>{formatNumber(y.counts.students)} students</Badge>
                    <Badge>{formatNumber(y.counts.offerings)} grade subjects</Badge>
                  </div>
                  {y.terms.length ? (
                    <ul className={styles.list}>
                      {y.terms.map((t) => (
                        <li key={t.id} className={styles.row}>
                          <span className={styles.rowMain}>
                            <strong>{t.name}</strong>
                            <span className={styles.small}>{formatDate(t.startDate)} – {formatDate(t.endDate)}</span>
                          </span>
                          {t.isCurrent && <Badge tone="success">Current term</Badge>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.muted}>No terms yet.</p>
                  )}
                  {manage && (
                    <div className={styles.leftActions}>
                      {!y.archivedAt && <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(y)}>Edit</Button>}
                      {!y.archivedAt && !y.isCurrent && <Button size="sm" variant="secondary" icon={Star} onClick={() => setConfirm({ kind: 'activate', year: y })}>Make active</Button>}
                      {!y.archivedAt && years.length > 1 && <Button size="sm" variant="ghost" icon={Copy} onClick={() => setCopying(y)}>Copy set-up</Button>}
                      {!y.archivedAt && !y.isCurrent && <Button size="sm" variant="ghost" icon={Archive} onClick={() => setConfirm({ kind: 'archive', year: y })}>Archive</Button>}
                      {y.archivedAt && <Button size="sm" variant="secondary" icon={ArchiveRestore} onClick={() => setConfirm({ kind: 'restore', year: y })}>Restore</Button>}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <AcademicYearForm open={Boolean(editing)} year={editing === 'new' ? null : editing} years={years} onClose={() => setEditing(null)} onSave={save} />
      <CopyYearModal
        target={copying}
        years={years ?? []}
        onClose={() => setCopying(null)}
        onDone={async (r) => {
          setCopying(null);
          await changed(`Copied ${r.classes} class${r.classes === 1 ? '' : 'es'} and ${r.offerings} grade subject${r.offerings === 1 ? '' : 's'} into ${r.year.name}.`);
        }}
      />
      <ConfirmationModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={runConfirm}
        tone={confirm?.kind === 'archive' ? 'danger' : 'primary'}
        title={confirm && { activate: `Make ${confirm.year.name} the active year?`, archive: `Archive ${confirm.year.name}?`, restore: `Restore ${confirm.year.name}?` }[confirm.kind]}
        confirmLabel={confirm && { activate: 'Make active', archive: 'Archive', restore: 'Restore' }[confirm.kind]}
      >
        {confirm?.kind === 'activate' && 'New students, staff assignments and dashboards will use this year. Settings → Registration is updated to match. Other years keep all their records.'}
        {confirm?.kind === 'archive' && 'The year becomes read-only: its classes, subjects, enrolments and history are kept but can no longer change. You can restore it later.'}
        {confirm?.kind === 'restore' && 'The year can be changed again.'}
      </ConfirmationModal>
    </ClassesPageFrame>
  );
}
