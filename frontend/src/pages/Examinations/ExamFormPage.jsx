import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { RotateCcw } from 'lucide-react';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import ExamPageFrame from './components/ExamPageFrame.jsx';
import ExaminationForm from './components/ExaminationForm.jsx';
import { useExamOptions } from './useExamOptions.js';

/** /examinations/new and /examinations/:id/edit (admins). */
export default function ExamFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const existing = useAsync(() => (id ? examService.get(id) : Promise.resolve(null)), id ?? 'new');
  const [yearId, setYearId] = useState('');
  const exam = existing.data;
  const year = yearId || exam?.academicYear.id || '';
  const opts = useExamOptions(year);
  const o = opts.data;

  let body;
  if (existing.error || opts.error) {
    const err = existing.error ?? opts.error;
    body = (
      <Notification type="error" title="This page could not be loaded">
        {err.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => { existing.reload(); opts.reload(); }}>Try again</Button>
      </Notification>
    );
  } else if (existing.loading || !o || (id && !exam)) body = <LoadingSpinner block label="Loading…" />;
  else if (!o.years.length) body = <Notification type="info" title="No academic year yet">Create an academic year with its terms under Classes &amp; Subjects first.</Notification>;
  else if (exam && (exam.archivedAt || exam.status === 'cancelled')) body = <Notification type="warning" title="This examination can't be edited">{exam.archivedAt ? 'It is archived. Restore it first.' : 'It was cancelled.'}</Notification>;
  else {
    body = (
      <ExaminationForm
        key={exam?.id ?? "new"}
        exam={exam}
        options={o}
        yearId={o.yearId}
        onYear={setYearId}
        onCancel={() => navigate(exam ? `/examinations/${exam.id}` : '/examinations/list')}
        onSubmit={async (data) => {
          const saved = exam ? await examService.update(exam.id, data) : await examService.create(data);
          navigate(`/examinations/${saved.id}${exam ? '' : '?tab=papers'}`);
        }}
      />
    );
  }

  return (
    <ExamPageFrame title={exam ? `Edit ${exam.name}` : 'New examination'} description={exam ? 'Changes to a published examination are kept until you publish again.' : 'Name the test or exam, choose its term, dates and the classes that sit it. Papers and the timetable come next.'} nav={false}>
      {body}
    </ExamPageFrame>
  );
}
