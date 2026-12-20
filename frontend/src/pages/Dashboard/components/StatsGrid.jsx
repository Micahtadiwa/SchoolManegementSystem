import { canAccess, getModule } from '@smc/shared';
import { useSchool } from '../../../context/SchoolContext.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { formatMoney, formatNumber } from '../../../utils/format.js';
import { getIcon } from '../../../utils/icons.js';
import DashboardCard from '../../../components/common/DashboardCard.jsx';
import { STAT_CARDS, canSee } from '../dashboardConfig.js';
import styles from './sections.module.css';

export default function StatsGrid({ stats, loading }) {
  const { user } = useAuth();
  const { settings } = useSchool();
  const cards = STAT_CARDS.filter((c) => canSee(user, c.roles, c.module));
  if (!cards.length) return null;

  return (
    <div className={styles.stats}>
      {cards.map((c) => {
        const stat = stats?.[c.key];
        const mod = getModule(c.module);
        const value = stat ? (c.money ? formatMoney(stat.value, settings?.currency ?? 'USD') : formatNumber(stat.value)) : '—';
        return (
          <DashboardCard
            key={c.key}
            icon={getIcon(c.icon)}
            label={c.label}
            value={value}
            note={stat?.note}
            tone={c.tone}
            loading={loading}
            to={mod && canAccess(user.accountRole ?? user.role, mod) ? mod.path : undefined}
          />
        );
      })}
    </div>
  );
}
