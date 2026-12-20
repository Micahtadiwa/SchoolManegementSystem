import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { GraduationCap, RotateCcw, UserPlus } from 'lucide-react';
import { staffService } from '../../services/staffService.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import StaffPageFrame from './components/StaffPageFrame.jsx';
import SubjectsCard from './components/SubjectsCard.jsx';
import { StaffPerson } from './components/StaffTable.jsx';
import { useStaffOptions } from './useStaffOptions.js';
import styles from './StaffPages.module.css';

/** Teachers with their workload for a year, and the subject list used for assignments. */
export default function TeachersPage() {
  const navigate = useNavigate();
  const { options } = useStaffOptions();
  const [year, setYear] = useState('');
  const [state, setState] = useState({ data: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (options && !year) setYear(options.currentAcademicYear);
  }, [options, year]);

  useEffect(() => {
    if (!year) return undefined;
    let cancelled = false;
    setState((s) => ({ ...s, error: null }));
    staffService.workload(year).then(
      (data) => !cancelled && setState({ data, error: null }),
      (error) => !cancelled && setState({ data: null, error }),
    );
    return () => {
      cancelled = true;
    };
  }, [year, reloadKey]);

  const manage = (t) => navigate(`/teachers/${t.id}`, { state: { tab: 'teaching' } });
  const columns = [
    { key: 'name', header: 'Teacher', primary: true, render: (t) => <StaffPerson staff={t} meta={`${t.staffNumber}${t.department ? ` · ${t.department.name}` : ''}`} /> },
    { key: 'classes', header: 'Classes', align: 'right', render: (t) => <span className={styles.num}>{t.workload.classes}</span> },
    { key: 'subjects', header: 'Subjects', align: 'right', render: (t) => <span className={styles.num}>{t.workload.subjects}</span> },
    { key: 'lessons', header: 'Subject-class lessons', align: 'right', render: (t) => <span className={styles.num}>{t.workload.lessons}</span> },
    { key: 'classTeacher', header: 'Class teacher of', render: (t) => t.workload.classTeacherOf.join(', ') || <span className={styles.muted}>—</span> },
    { key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right', render: (t) => <Button size="sm" onClick={() => manage(t)}>Assign</Button> },
  ];

  const { data, error } = state;
  return (
    <StaffPageFrame description="Give teachers their subjects and classes (Grade 1–7, Form 1–6), choose class teachers and check workloads.">
      <div className={styles.grid}>
        <Card
          title="Teaching workload"
          icon={GraduationCap}
          actions={
            <Select
              aria-label="Academic year"
              options={(options?.academicYears ?? []).map((y) => ({ value: y, label: y }))}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
          }
        >
          {error ? (
            <div className={styles.state}>
              <Notification type="error" title="Could not load teachers">{error.message}</Notification>
              <Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
            </div>
          ) : !data ? (
            <LoadingSpinner block label="Loading teachers…" />
          ) : data.teachers.length === 0 ? (
            <EmptyState compact icon={GraduationCap} title="No teachers yet" actions={<Button variant="primary" icon={UserPlus} to="/teachers/new">Register a teacher</Button>}>
              Register staff with the employee type “Teaching” to assign them subjects and classes.
            </EmptyState>
          ) : (
            <DataTable columns={columns} rows={data.teachers} caption={`Teaching workload ${data.academicYear}`} />
          )}
        </Card>
        <SubjectsCard />
      </div>
    </StaffPageFrame>
  );
}
