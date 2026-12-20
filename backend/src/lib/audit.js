// Audit trails. Pass the transaction client (tx) so the log entry is written
// in the same transaction as the change it describes.

/** Platform-level audit (registrations, payment reviews, approvals, suspensions). */
export function logPlatform(tx, { adminId = null, schoolId = null, action, entity, entityId = null, summary, details }) {
  return tx.platformAuditLog.create({
    data: { adminId, schoolId, action, entity, entityId, summary: summary.slice(0, 255), details },
  });
}

/** A school's own activity log. */
export function logSchoolActivity(tx, { schoolId, actorId = null, action, entity, entityId = null, summary }) {
  return tx.activityLog.create({
    data: { schoolId, actorId, action, entity, entityId, summary: summary.slice(0, 255) },
  });
}
