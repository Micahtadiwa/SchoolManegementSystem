import { useCallback, useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { staffService } from '../../services/staffService.js';
import Button from '../../components/common/Button.jsx';
import DepartmentCard from './components/DepartmentCard.jsx';
import StaffDirectory from './components/StaffDirectory.jsx';
import StaffPageFrame from './components/StaffPageFrame.jsx';
import styles from './StaffPages.module.css';

/** Non-teaching employees and the support departments they work in. */
export default function SupportStaffPage() {
  const [departments, setDepartments] = useState(null);
  const [, setParams] = useSearchParams();
  const load = useCallback(() => staffService.departments().then(setDepartments, () => setDepartments([])), []);
  useEffect(() => {
    load();
  }, [load]);

  const support = (departments ?? []).filter((d) => d.kind === 'support' && d.isActive);
  const filterBy = (d) => setParams(d ? { departmentId: d.id } : {}, { replace: true });

  return (
    <StaffPageFrame description="Administration, finance, ICT, library, security, maintenance and other non-teaching staff.">
      {departments && (
        support.length ? (
          <section className={styles.cards} aria-label="Support departments">
            {support.map((d) => <DepartmentCard key={d.id} department={d} onView={filterBy} />)}
          </section>
        ) : (
          <div className={styles.toolbar}>
            <p className={styles.muted}>No support departments yet.</p>
            <Button icon={Building2} to="/teachers/departments">Set up departments</Button>
          </div>
        )
      )}
      <StaffDirectory fixed={{ staffType: 'non_teaching' }} hideColumns={['staffType']} onChanged={load} emptyTitle="No support staff yet" />
    </StaffPageFrame>
  );
}
