import { ArrowLeft, CheckCircle2, Hammer } from 'lucide-react';
import { getModule } from '@smc/shared';
import { getIcon } from '../../utils/icons.js';
import Badge from './Badge.jsx';
import Button from './Button.jsx';
import Card from './Card.jsx';
import EmptyState from './EmptyState.jsx';
import PageHeader from './PageHeader.jsx';
import styles from './ModulePlaceholder.module.css';

/**
 * Professional "in development" page for a module from the shared list.
 * Title, description and icon come from MODULES (or pass `module` for a
 * platform module); `planned` lists upcoming features. `homePath` is where
 * "Back to dashboard" goes. `note` replaces the default status text.
 */
export default function ModulePlaceholder({ moduleKey, module, planned = [], homePath = '/', note }) {
  const mod = module ?? getModule(moduleKey);
  if (!mod) throw new Error(`Unknown module "${moduleKey}"`);
  const Icon = getIcon(mod.icon);

  return (
    <div className={styles.page}>
      <PageHeader
        icon={Icon}
        eyebrow="Module"
        title={mod.title}
        description={mod.description}
        actions={<Badge tone="accent" dot>In development</Badge>}
      />

      <div className={styles.grid}>
        <Card className={styles.status}>
          <EmptyState
            icon={Hammer}
            title="This module is coming soon"
            actions={<Button to={homePath} icon={ArrowLeft}>Back to dashboard</Button>}
          >
            {note ?? (
              <>
                We're building {mod.title} next. It will appear here automatically once it's ready —
                no update is needed on your side.
              </>
            )}
          </EmptyState>
        </Card>

        {planned.length > 0 && (
          <Card title="What's planned" subtitle="Features included in the first release">
            <ul className={styles.list}>
              {planned.map((item) => (
                <li key={item}>
                  <CheckCircle2 size={17} className={styles.check} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
