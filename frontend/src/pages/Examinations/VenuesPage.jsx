import { useState } from 'react';
import { MapPin, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import ExamPageFrame from './components/ExamPageFrame.jsx';
import VenueForm from './components/VenueForm.jsx';
import { dayLabel, useUrlFilters } from './useExamOptions.js';
import styles from './Examinations.module.css';

/** /examinations/venues: exam rooms, seats, and what is booked in each on a chosen day. */
export default function VenuesPage() {
  const [f, setF] = useUrlFilters(['date']);
  const res = useAsync(() => examService.venues(f.date || undefined), f.date);
  const d = res.data;
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const done = (msg) => {
    setModal(null);
    setNotice(msg);
    res.reload();
  };

  return (
    <ExamPageFrame
      title="Examination venues"
      description="Rooms used for examinations, their seats and bookings. A venue can't hold two papers at the same time."
      actions={d?.canManage && <Button variant="primary" icon={Plus} onClick={() => setModal({ kind: 'form' })}>Add venue</Button>}
    >
      <div className={styles.toolbar}>
        <Input label="Show bookings on" type="date" value={f.date} onChange={(e) => setF({ date: e.target.value })} hint={f.date ? undefined : 'Choose a day to see what is booked in each venue.'} />
      </div>
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {res.error ? (
        <Notification type="error" title="Venues could not be loaded">
          {res.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={res.reload}>Try again</Button>
        </Notification>
      ) : !d ? (
        <LoadingSpinner block label="Loading venues…" />
      ) : !d.venues.length ? (
        <EmptyState icon={MapPin} title="No venues yet" actions={d.canManage && <Button variant="primary" icon={Plus} onClick={() => setModal({ kind: 'form' })}>Add venue</Button>}>
          Add the halls and classrooms used for examinations, with how many candidates each seats.
        </EmptyState>
      ) : (
        <div className={styles.venueCards}>
          {d.venues.map((v) => (
            <Card
              key={v.id}
              title={`${v.name}`}
              subtitle={[v.code, `${v.capacity} seats`, v.location].filter(Boolean).join(' · ')}
              icon={MapPin}
              actions={
                d.canManage && (
                  <span className={styles.actions}>
                    <Button size="sm" variant="ghost" iconOnly icon={Pencil} aria-label={`Edit ${v.name}`} onClick={() => setModal({ kind: 'form', venue: v })} />
                    <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label={`Delete ${v.name}`} onClick={() => setModal({ kind: 'delete', venue: v })} />
                  </span>
                )
              }
            >
              <div className={styles.stack}>
                <span className={styles.badges}>
                  {v.isActive ? <Badge tone="success" dot>In use</Badge> : <Badge tone="neutral" dot>Not in use</Badge>}
                  <span className={styles.small}>{v.upcoming} upcoming sitting{v.upcoming === 1 ? '' : 's'}</span>
                </span>
                {v.notes && <p className={styles.muted}>{v.notes}</p>}
                {f.date && (
                  <div>
                    <p className={styles.small}>{dayLabel(f.date)}</p>
                    {v.bookings.length ? (
                      v.bookings.map((b) => (
                        <div key={b.paperId} className={styles.booking}>
                          <span className={styles.num}>{b.startTime}–{b.endTime}</span>
                          <span>{b.label}</span>
                        </div>
                      ))
                    ) : (
                      <p className={styles.muted}>Free all day.</p>
                    )}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      {modal?.kind === 'form' && <VenueForm open venue={modal.venue} onClose={() => setModal(null)} onSaved={(v) => done(`${v.name} saved.`)} />}
      <ConfirmationModal
        open={modal?.kind === 'delete'}
        onClose={() => setModal(null)}
        title={`Delete ${modal?.venue?.name ?? 'venue'}?`}
        confirmLabel="Delete"
        busyLabel="Deleting…"
        icon={Trash2}
        onConfirm={async () => {
          await examService.removeVenue(modal.venue.id);
          done(`${modal.venue.name} deleted.`);
        }}
      >
        <p>Only venues that were never used on a timetable can be deleted. Otherwise, edit it and switch off "In use".</p>
      </ConfirmationModal>
    </ExamPageFrame>
  );
}
