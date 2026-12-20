import Badge from '../../../components/common/Badge.jsx';

/** A guardian's parent account: none, active or deactivated. */
export default function AccountStatusBadge({ account }) {
  if (!account) return <Badge tone="neutral">No account</Badge>;
  return account.isActive ? (
    <Badge tone="success" dot>Active account</Badge>
  ) : (
    <Badge tone="accent" dot>Deactivated</Badge>
  );
}
