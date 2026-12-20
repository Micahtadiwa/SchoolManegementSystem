import { useState } from 'react';
import { CalendarDays, CalendarRange, Download, List, Printer, RotateCcw } from 'lucide-react';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { downloadCsv } from '../../utils/csv.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import ExamPageFrame from './components/ExamPageFrame.jsx';
import TimetableCalendar from './components/TimetableCalendar.jsx';
import TimetableEntryForm from './components/TimetableEntryForm.jsx';
import { addDays, dayLabel, durationText, monthStart, slotText, useExamOptions, useUrlFilters, weekStart, weekdayLabel, yearOptions } from './useExamOptions.js';
import styles from './Examinations.module.css';

const KEYS = ['year', 'exam', 'class', 'venue', 'staff', 'view', 'at'];
const venuesOf = (e) => e.sessions.map((s) => s.venue?.name).filter(Boolean).join(', ');
const staffOf = (e) => e.sessions.flatMap((s) => s.invigilators.map((i) => `${i.name}${i.isChief ? ' (chief)' : ''}`)).join(', ');

/**
 * /examinations/timetable: every scheduled paper of the year as a month or
 * week calendar or a list, for one exam, class, venue or invigilator.
 */
export default function TimetablePage() {
  const [f, setF] = useUrlFilters(KEYS);
  const opts = useExamOptions(f.year);
  const o = opts.data;
  const yearId = f.year || o?.yearId || '';
  const exams = useAsync(() => (yearId ? examService.list({ academicYearId: yearId, pageSize: 100 }) : Promise.resolve({ exams: [] })), yearId);
  const view = f.view || 'month';

  // Month / week views load their period; the list loads everything for the filters.
  const anchor = f.at || o?.today || '';
  const range = !anchor || view === 'list' || f.exam ? {} : view === 'week' ? { from: weekStart(anchor), to: addDays(weekStart(anchor), 6) } : { from: weekStart(monthStart(anchor)), to: addDays(weekStart(monthStart(anchor)), 41) };
  const query = { academicYearId: f.exam ? undefined : yearId, examId: f.exam, classId: f.class, venueId: f.venue, staffId: f.staff, ...range };
  const res = useAsync(() => (yearId || f.exam ? examService.timetable(query) : Promise.resolve({ entries: [] })), JSON.stringify(query));
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);

  const entries = res.data?.entries ?? [];
  const canEdit = o?.canManage;
  const onOpen = canEdit ? (e) => (e.exam.locked ? null : setEditing(e)) : undefined;
  const examOptions = [{ value: '', label: 'All examinations' }, ...(exams.data?.exams ?? []).filter((e) => e.status !== 'cancelled').map((e) => ({ value: e.id, label: e.name }))];
  const filterName = [
    f.exam && exams.data?.exams.find((e) => e.id === f.exam)?.name,
    f.class && o?.classes.find((c) => c.id === f.class)?.name,
    f.venue && o?.venues.find((v) => v.id === f.venue)?.name,
    f.staff && o?.staff.find((s) => s.id === f.staff)?.name,
  ].filter(Boolean);

  // An exam's calendar opens on its first paper.
  const setExam = (id) => {
    const ex = exams.data?.exams.find((e) => e.id === id);
    setF({ exam: id, at: ex?.startDate ?? '' });
  };

  const exportCsv = () =>
    downloadCsv(
      `exam-timetable${filterName.length ? `-${filterName.join('-').replace(/\s+/g, '-').toLowerCase()}` : ''}.csv`,
      [
        { header: 'Date', value: (e) => e.date },
        { header: 'Day', value: (e) => weekdayLabel(e.date) },
        { header: 'Start', value: (e) => e.startTime },
        { header: 'End', value: (e) => e.endTime },
        { header: 'Subject', value: (e) => e.subject.name },
        { header: 'Paper', value: (e) => e.paperNumber },
        { header: 'Grade', value: (e) => e.level.name },
        { header: 'Classes', value: (e) => e.classes.map((c) => c.name).join('; ') },
        { header: 'Venue', value: venuesOf },
        { header: 'Invigilators', value: staffOf },
        { header: 'Examination', value: (e) => e.exam.name },
      ],
      entries,
    );

  return (
    <ExamPageFrame
      title="Examination timetable"
      description="Every scheduled paper with its venue and invigilators. Filter by examination, class, venue or invigilator."
      actions={
        <>
          <Button icon={Download} onClick={exportCsv} disabled={!entries.length}>Export CSV</Button>
          <Button icon={Printer} onClick={() => window.print()} className={styles.noPrint}>Print</Button>
        </>
      }
    >
      <Card className={styles.noPrint}>
        <div className={styles.toolbarFilters}>
          <Select label="Academic year" value={yearId} options={yearOptions(o?.years)} onChange={(e) => setF({ year: e.target.value, exam: '', class: '', at: '' })} disabled={!o?.years.length} />
          <Select label="Examination" value={f.exam} options={examOptions} onChange={(e) => setExam(e.target.value)} />
          <Select label="Class" value={f.class} options={[{ value: '', label: 'All classes' }, ...(o?.classes ?? []).map((c) => ({ value: c.id, label: c.name }))]} onChange={(e) => setF({ class: e.target.value })} />
          <Select label="Venue" value={f.venue} options={[{ value: '', label: 'All venues' }, ...(o?.venues ?? []).map((v) => ({ value: v.id, label: v.name }))]} onChange={(e) => setF({ venue: e.target.value })} />
          <Select label="Invigilator" value={f.staff} options={[{ value: '', label: 'Anyone' }, ...(o?.staff ?? []).map((s) => ({ value: s.id, label: s.name }))]} onChange={(e) => setF({ staff: e.target.value })} />
        </div>
      </Card>

      <div className={styles.toolbar}>
        <SegmentedControl
          label="View"
          hideLabel
          value={view}
          onChange={(v) => setF({ view: v === 'month' ? '' : v })}
          options={[{ value: 'month', label: 'Month', icon: CalendarDays }, { value: 'week', label: 'Week', icon: CalendarRange }, { value: 'list', label: 'List', icon: List }]}
        />
        <p className={styles.muted}>{res.data ? `${entries.length} paper${entries.length === 1 ? '' : 's'}${filterName.length ? ` · ${filterName.join(' · ')}` : ''}` : ' '}</p>
      </div>
      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.msg}</Notification>}

      {res.error ? (
        <Notification type="error" title="The timetable could not be loaded">
          {res.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={res.reload}>Try again</Button>
        </Notification>
      ) : !res.data || !o ? (
        <LoadingSpinner block label="Loading the timetable…" />
      ) : view === 'list' ? (
        <Card padded={false}>
          <DataTable
            caption="Examination timetable"
            empty="No papers scheduled for these filters."
            rows={entries}
            columns={[
              { key: 'date', header: 'Date', render: (e) => dayLabel(e.date) },
              { key: 'time', header: 'Time', render: (e) => <span className={styles.num}>{slotText(e)}</span> },
              {
                key: 'subject',
                header: 'Paper',
                primary: true,
                render: (e) => (
                  <span className={styles.cellMain}>
                    {onOpen && !e.exam.locked ? (
                      <button type="button" className={`${styles.link} ${styles.plain}`} onClick={() => onOpen(e)}>{e.subject.name} · Paper {e.paperNumber}</button>
                    ) : (
                      <strong>{e.subject.name} · Paper {e.paperNumber}</strong>
                    )}
                    <span className={styles.small}>{e.exam.name} · {durationText(e.durationMinutes)}</span>
                  </span>
                ),
              },
              { key: 'level', header: 'Grade', render: (e) => e.level.name },
              { key: 'classes', header: 'Classes', render: (e) => e.classes.map((c) => c.name).join(', ') },
              { key: 'venue', header: 'Venue', render: (e) => venuesOf(e) || '—' },
              { key: 'staff', header: 'Invigilators', render: (e) => staffOf(e) || '—' },
            ]}
          />
        </Card>
      ) : (
        <Card>
          <TimetableCalendar
            entries={entries}
            view={view}
            anchor={anchor}
            today={o.today}
            showExam={!f.exam}
            onAnchor={(d, v) => setF({ at: d, ...(v ? { view: v } : {}) })}
            onOpen={onOpen}
          />
        </Card>
      )}

      {editing && o && (
        <TimetableEntryForm
          open
          onClose={() => setEditing(null)}
          exam={editing.exam}
          paper={editing}
          options={o}
          onSaved={(p, warnings) => {
            setEditing(null);
            setNotice({
              type: warnings?.length ? 'warning' : 'success',
              msg: p.date ? `Timetable entry saved.${warnings?.length ? ` Worth checking: ${warnings.map((w) => w.message).join(' ')}` : ''}` : 'Removed from the timetable.',
            });
            res.reload();
          }}
        />
      )}
    </ExamPageFrame>
  );
}
