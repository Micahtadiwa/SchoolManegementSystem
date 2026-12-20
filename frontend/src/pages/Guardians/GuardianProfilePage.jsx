import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Briefcase, Contact, GraduationCap, IdCard, Link2, Mail, MapPin, Pencil, Phone, RotateCcw, ShieldCheck, Trash2, Unlink, UserRound } from 'lucide-react';
import { guardianDisplayName, guardianFullName, studentFullName } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { guardianService } from '../../services/guardianService.js';
import { formatDateTime } from '../../utils/format.js';
import Avatar from '../../components/common/Avatar.jsx';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import DetailList from '../../components/common/DetailList.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import AccountStatusBadge from './components/AccountStatusBadge.jsx';
import EditLinkModal from './components/EditLinkModal.jsx';
import LinkStudentsModal from './components/LinkStudentsModal.jsx';
import ParentAccountCard from './components/ParentAccountCard.jsx';
import styles from './Guardians.module.css';

/** One linked child: photo, class, relationship, primary / emergency contact and actions. */
function ChildRow({ child, canManage, onEdit, onRemove }) {
  const only = child.guardianCount === 1;
  return (
    <li className={styles.childRow}>
      <Link to={`/students/${child.id}`} className={styles.childWho}>
        <Avatar person={child} src={child.photoUrl} size={40} />
        <span className={styles.who}>
          <strong>{studentFullName(child)}</strong>
          <span>{child.admissionNumber} · {child.currentClass?.name ?? 'No class this year'}{child.archivedAt ? ' · archived' : ''}</span>
        </span>
      </Link>
      <div className={styles.childFacts}>
        <Badge tone="neutral">{child.relationship}</Badge>
        {child.isPrimary ? <Badge tone="success" dot>Primary contact</Badge> : <span className={styles.small}>Primary: {child.primaryContact?.name ?? '—'}</span>}
        {child.isEmergencyContact && <Badge tone="accent">Emergency contact</Badge>}
      </div>
      {canManage && (
        <div className={styles.childActions}>
          <Button size="sm" variant="ghost" iconOnly icon={Pencil} aria-label={`Change link to ${studentFullName(child)}`} onClick={() => onEdit(child)} />
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            icon={Unlink}
            aria-label={only ? `${child.firstName}'s only guardian can't be removed` : `Remove ${studentFullName(child)}`}
            title={only ? `${child.firstName}'s only guardian: link another guardian first` : undefined}
            disabled={only}
            onClick={() => onRemove(child)}
          />
        </div>
      )}
    </li>
  );
}

export default function GuardianProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, refreshUser } = useAuth();
  const [guardian, setGuardian] = useState(null);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState(location.state?.notice ? { type: 'success', text: location.state.notice } : null);
  const [openOnLoad] = useState(location.state?.open ?? null);
  const [linking, setLinking] = useState(false);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    setError(null);
    guardianService.get(id).then(
      (g) => !cancelled && setGuardian(g),
      (err) => !cancelled && setError(err),
    );
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  // Opened from the list's "Manage linked students" / "Create parent account", or after adding.
  useEffect(() => {
    if (!guardian?.canManage || !openOnLoad) return;
    if (openOnLoad === 'link') setLinking(true);
    if (openOnLoad === 'account') document.getElementById('parent-account')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [guardian?.canManage, openOnLoad]);

  const back = <Link to="/parents" className={styles.back}><ArrowLeft size={14} aria-hidden="true" /> Parents & Guardians</Link>;
  if (error) {
    return (
      <div className={styles.page}>
        {back}
        {error.status === 404 ? (
          <EmptyState icon={UserRound} title="Guardian not found" actions={<Button to="/parents">Back to Parents & Guardians</Button>}>
            This guardian doesn't exist or isn't in your school.
          </EmptyState>
        ) : (
          <>
            <Notification type="error" title="Could not load the guardian">{error.message}</Notification>
            <div><Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button></div>
          </>
        )}
      </div>
    );
  }
  if (!guardian) return <LoadingSpinner block label="Loading guardian…" />;

  const g = guardian;
  const name = guardianFullName(g);
  const canDelete = g.canManage && !g.children.length && !g.account;

  return (
    <div className={styles.page}>
      {back}
      <header className={styles.hero}>
        <Avatar person={g} size={72} />
        <div className={styles.heroText}>
          <div className={styles.nameRow}>
            <h1 className={styles.name}>{guardianDisplayName(g)}</h1>
            <AccountStatusBadge account={g.account} />
          </div>
          <p className={styles.meta}>
            <span><Phone size={14} aria-hidden="true" /> <a href={`tel:${g.phone}`}>{g.phone}</a></span>
            {g.email && <span><Mail size={14} aria-hidden="true" /> <a href={`mailto:${g.email}`}>{g.email}</a></span>}
            {g.occupation && <span><Briefcase size={14} aria-hidden="true" /> {g.occupation}</span>}
            <span><GraduationCap size={14} aria-hidden="true" /> {g.children.length} {g.children.length === 1 ? 'child' : 'children'}</span>
          </p>
        </div>
        {g.canManage && (
          <div className={styles.heroActions}>
            <Button icon={Pencil} to={`/parents/${g.id}/edit`}>Edit</Button>
            <Button variant="primary" icon={Link2} onClick={() => setLinking(true)}>Link students</Button>
            {canDelete && <Button variant="ghost" icon={Trash2} onClick={() => setDeleting(true)}>Delete</Button>}
          </div>
        )}
      </header>

      {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}

      <div className={styles.profileGrid}>
        <div className={styles.stack}>
          <Card
            title="Linked children"
            subtitle="Relationship, primary contact and emergency contact for each child"
            icon={GraduationCap}
            actions={g.canManage && g.children.length > 0 ? <Button size="sm" icon={Link2} onClick={() => setLinking(true)}>Link more</Button> : null}
          >
            {g.children.length ? (
              <ul className={styles.children}>
                {g.children.map((c) => (
                  <ChildRow key={c.id} child={c} canManage={g.canManage} onEdit={setEditing} onRemove={setRemoving} />
                ))}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={GraduationCap}
                title="No children linked yet"
                actions={g.canManage ? <Button variant="primary" icon={Link2} onClick={() => setLinking(true)}>Link students</Button> : null}
              >
                Link this guardian to their children in the school to record the relationship and primary contact.
              </EmptyState>
            )}
          </Card>
          <Card title="Personal information" icon={IdCard}>
            <DetailList
              columns={2}
              items={[
                { label: 'Title', value: g.title },
                { label: 'First name', value: g.firstName },
                { label: 'Surname', value: g.lastName },
                { label: 'National ID', value: g.nationalId },
                { label: 'Occupation', value: g.occupation },
                { label: 'Added', value: formatDateTime(g.createdAt) },
              ]}
            />
          </Card>
        </div>
        <div className={styles.stack}>
          <Card title="Contact" icon={Contact}>
            <DetailList
              items={[
                { label: 'Phone', icon: Phone, value: <a href={`tel:${g.phone}`}>{g.phone}</a> },
                { label: 'Alternative phone', icon: Phone, value: g.altPhone && <a href={`tel:${g.altPhone}`}>{g.altPhone}</a> },
                { label: 'Email', icon: Mail, value: g.email && <a href={`mailto:${g.email}`}>{g.email}</a> },
                { label: 'Address', icon: MapPin, value: g.address },
              ]}
            />
          </Card>
          {g.canManage ? (
            <ParentAccountCard
              guardian={g}
              highlight={openOnLoad === 'account' && !g.account}
              onChange={(account) => {
                // Linking or unlinking your own account changes your menu (My Children).
                if (account?.id === user.id || g.account?.id === user.id) refreshUser().catch(() => {});
                setGuardian((x) => ({ ...x, account }));
              }}
            />
          ) : (
            <Card title="Parent account" icon={ShieldCheck}>
              <div className={styles.row}>
                <AccountStatusBadge account={g.account} />
              </div>
            </Card>
          )}
        </div>
      </div>

      {g.canManage && (
        <>
          <LinkStudentsModal
            guardian={g}
            open={linking}
            onClose={() => setLinking(false)}
            onLinked={(updated, count) => {
              setLinking(false);
              setGuardian(updated);
              setNotice({ type: 'success', text: `${count === 1 ? 'Student' : `${count} students`} linked to ${name}.` });
            }}
          />
          <EditLinkModal
            guardian={g}
            child={editing}
            open={Boolean(editing)}
            onClose={() => setEditing(null)}
            onSaved={(updated) => {
              setEditing(null);
              setGuardian(updated);
              setNotice({ type: 'success', text: 'Link saved.' });
            }}
          />
          <ConfirmationModal
            open={Boolean(removing)}
            onClose={() => setRemoving(null)}
            title={removing ? `Remove ${studentFullName(removing)}?` : ''}
            icon={Unlink}
            confirmLabel="Remove link"
            busyLabel="Removing…"
            onConfirm={async () => {
              const { guardian: updated, promoted } = await guardianService.removeLink(g.id, removing.id);
              setRemoving(null);
              setGuardian(updated);
              setNotice({ type: 'success', text: promoted ? `Link removed. ${promoted.name} is now ${promoted.student}'s primary contact.` : 'Link removed.' });
            }}
          >
            {removing && (
              <p>
                {name} will no longer be linked to {studentFullName(removing)}. Both records are kept.
                {removing.isPrimary && ` ${name} is ${removing.firstName}'s primary contact, so another of ${removing.firstName}'s guardians will take over.`}
              </p>
            )}
          </ConfirmationModal>
          <ConfirmationModal
            open={deleting}
            onClose={() => setDeleting(false)}
            title={`Delete ${name}?`}
            icon={Trash2}
            confirmLabel="Delete guardian"
            busyLabel="Deleting…"
            onConfirm={async () => {
              await guardianService.remove(g.id);
              navigate('/parents', { replace: true, state: { notice: `${name} has been deleted.` } });
            }}
          >
            <p>{name} has no linked children and no parent account. The record will be deleted.</p>
          </ConfirmationModal>
        </>
      )}
    </div>
  );
}
