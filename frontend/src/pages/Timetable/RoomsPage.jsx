import { useState } from 'react';
import { CalendarDays, DoorOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { ROOM_TYPES, ROOM_TYPE_LABELS } from '@smc/shared';
import { timetableService } from '../../services/timetableService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import Switch from '../../components/common/Switch.jsx';
import TimetableFrame from './components/TimetableFrame.jsx';
import TimetableGrid from './components/TimetableGrid.jsx';
import { pickTimetable, useTimetableOptions } from './useTimetable.js';
import styles from './Timetable.module.css';

/** Rooms and facilities (the same rooms the Examinations module uses as venues). */
export default function RoomsPage() {
  const opts = useTimetableOptions('');
  const current = pickTimetable(opts.data);
  const list = useAsync(() => timetableService.rooms(current?.id), current?.id ?? 'none');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [notice, setNotice] = useState(null);
  const done = (msg) => { setEditing(null); setDeleting(null); setNotice(msg); list.reload(); };
  const rooms = list.data?.rooms ?? [];

  return (
    <TimetableFrame title="Rooms & facilities" description="Classrooms, laboratories and other spaces. A room can hold one lesson per period; the same rooms are used as exam venues." actions={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add room</Button>}>
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {list.loading && !list.data ? <LoadingSpinner block label="Loading rooms…" /> : list.error ? <Notification type="error">{list.error.message}</Notification> : !rooms.length ? (
        <EmptyState icon={DoorOpen} title="No rooms yet" actions={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add room</Button>}>Rooms are optional on lessons unless your school requires them (Periods &amp; settings).</EmptyState>
      ) : (
        <Card padded={false} title={`${rooms.length} room${rooms.length === 1 ? '' : 's'}`} subtitle={current ? `Lessons counted in the ${current.term.name} ${current.academicYear.name} timetable` : undefined}>
          <DataTable
            columns={[
              { key: 'name', header: 'Room', primary: true, render: (r) => <span className={styles.cellMain}><strong>{r.name}</strong><span className={styles.small}>{r.code}{r.location ? ` · ${r.location}` : ''}</span></span> },
              { key: 'type', header: 'Type', render: (r) => r.roomTypeLabel },
              { key: 'cap', header: 'Capacity', align: 'right', render: (r) => r.capacity },
              { key: 'lessons', header: 'Lessons a week', align: 'right', render: (r) => r.lessons },
              { key: 'status', header: 'Status', render: (r) => <Badge tone={r.isActive ? 'success' : 'neutral'} dot>{r.isActive ? 'In use' : 'Out of use'}</Badge> },
              {
                key: 'actions', header: '', render: (r) => (
                  <span className={styles.actions}>
                    {current && <Button size="sm" variant="ghost" icon={CalendarDays} onClick={() => setViewing(r)}>Bookings</Button>}
                    <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(r)}>Edit</Button>
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)} />
                  </span>
                ),
              },
            ]}
            rows={rooms}
          />
        </Card>
      )}
      {editing && <RoomModal room={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={(r) => done(`${r.name} saved.`)} />}
      <ConfirmationModal open={Boolean(deleting)} onClose={() => setDeleting(null)} title={`Delete ${deleting?.name}?`} confirmLabel="Delete room" onConfirm={async () => { await timetableService.deleteRoom(deleting.id); done(`${deleting.name} deleted.`); }}>
        Only rooms that have never had lessons or exam sittings can be deleted. Otherwise take the room out of use.
      </ConfirmationModal>
      {viewing && current && <RoomWeek room={viewing} timetable={current} onClose={() => setViewing(null)} />}
    </TimetableFrame>
  );
}

function RoomWeek({ room, timetable, onClose }) {
  const g = useAsync(() => timetableService.roomGrid(timetable.id, room.id), room.id);
  return (
    <Modal open onClose={onClose} size="lg" title={`${room.name}: bookings`} description={`${timetable.term.name}, ${timetable.academicYear.name}`}>
      {g.loading ? <LoadingSpinner block label="Loading…" /> : g.error ? <Notification type="error">{g.error.message}</Notification> : <TimetableGrid periods={g.data.periods} days={g.data.days} lessons={g.data.lessons} mode="room" />}
    </Modal>
  );
}

function RoomModal({ room, onClose, onSaved }) {
  const [form, setForm] = useState({ name: room?.name ?? '', code: room?.code ?? '', capacity: room?.capacity ?? '', roomType: room?.roomType ?? 'classroom', location: room?.location ?? '', notes: room?.notes ?? '', isActive: room?.isActive ?? true });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setError(null);
    try {
      const body = { ...form, capacity: Number(form.capacity) || form.capacity };
      onSaved(room ? await timetableService.updateRoom(room.id, body) : await timetableService.createRoom(body));
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={room ? `Edit ${room.name}` : 'Add a room'} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="room-form" loading={saving}>Save room</Button></>}>
      <form id="room-form" className={styles.stack} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <Input label="Name" required maxLength={100} value={form.name} onChange={(e) => set('name', e.target.value)} error={errors.name} placeholder="e.g. Room 12, Biology Lab" />
        <div className={styles.filters}>
          <Input label="Code" required maxLength={20} value={form.code} onChange={(e) => set('code', e.target.value)} error={errors.code} hint="Short and unique, e.g. R12" />
          <Input label="Capacity" required type="number" min="1" value={form.capacity} onChange={(e) => set('capacity', e.target.value)} error={errors.capacity} />
          <Select label="Type" value={form.roomType} options={ROOM_TYPES.map((t) => ({ value: t, label: ROOM_TYPE_LABELS[t] }))} onChange={(e) => set('roomType', e.target.value)} />
        </div>
        <Input label="Location (optional)" maxLength={150} value={form.location} onChange={(e) => set('location', e.target.value)} />
        <Input as="textarea" rows={2} label="Notes (optional)" maxLength={500} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        <Switch label="In use" hint="Rooms out of use can't be booked for lessons or exams." checked={form.isActive} onChange={(v) => set('isActive', v)} />
      </form>
    </Modal>
  );
}
