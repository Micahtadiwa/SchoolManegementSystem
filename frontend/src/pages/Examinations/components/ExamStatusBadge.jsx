import { EXAM_STATUS_LABELS, EXAM_STATUS_TONES, PAPER_STATUS_LABELS, PAPER_STATUS_TONES } from '@smc/shared';
import Badge from '../../../components/common/Badge.jsx';

/** An exam's timetable status (with "changes not published" when it has them). */
export function ExamStatusBadge({ exam }) {
  if (exam.archivedAt) return <Badge tone="neutral" dot>Archived</Badge>;
  return (
    <>
      <Badge tone={EXAM_STATUS_TONES[exam.status]} dot>{EXAM_STATUS_LABELS[exam.status]}</Badge>
      {exam.hasUnpublishedChanges && <> <Badge tone="accent">Changes not published</Badge></>}
    </>
  );
}

export function PaperStatusBadge({ status }) {
  return <Badge tone={PAPER_STATUS_TONES[status]} dot>{PAPER_STATUS_LABELS[status]}</Badge>;
}
