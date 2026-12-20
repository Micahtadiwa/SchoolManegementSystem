import Badge from './Badge.jsx';

/** Badge for a status value using a map from utils/status.js ({ value: { label, tone } }). */
export default function StatusBadge({ map, value, className }) {
  if (!value) return null;
  const s = map[value] ?? { label: value, tone: 'neutral' };
  return <Badge tone={s.tone} dot className={className}>{s.label}</Badge>;
}
