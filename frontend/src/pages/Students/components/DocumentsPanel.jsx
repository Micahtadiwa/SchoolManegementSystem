import {
  STUDENT_DOCUMENT_MAX_BYTES,
  STUDENT_DOCUMENT_MIME_TYPES,
  STUDENT_DOCUMENT_TYPES,
  studentDocumentSchema,
} from '@smc/shared';
import { studentService } from '../../../services/studentService.js';
import DocumentsCard from '../../../components/common/DocumentsCard.jsx';

/** Uploaded student documents (admins only). */
export default function DocumentsPanel({ student, canManage, onChange }) {
  return (
    <DocumentsCard
      subtitle="Birth certificates, reports from previous schools, transfer letters and more"
      documents={student.documents ?? []}
      canManage={canManage}
      types={STUDENT_DOCUMENT_TYPES}
      maxBytes={STUDENT_DOCUMENT_MAX_BYTES}
      mimeTypes={STUDENT_DOCUMENT_MIME_TYPES}
      schema={studentDocumentSchema}
      upload={(form) => studentService.addDocument(student.id, form)}
      remove={(doc) => studentService.deleteDocument(student.id, doc.id)}
      onChange={onChange}
    />
  );
}
