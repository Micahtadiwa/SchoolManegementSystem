import Avatar from '../../../components/common/Avatar.jsx';

/** A student's photo, or their initials when there is none. */
export default function StudentAvatar({ student, size = 36, className }) {
  return <Avatar person={student} src={student?.photoUrl ?? null} size={size} className={className} />;
}
