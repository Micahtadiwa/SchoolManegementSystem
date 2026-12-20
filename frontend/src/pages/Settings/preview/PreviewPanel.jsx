import { Eye, Moon, Sun } from 'lucide-react';
import Card from '../../../components/common/Card.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import styles from './PreviewPanel.module.css';

const MODES = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

/** Card around a live preview, with a light/dark switch when it applies. */
export default function PreviewPanel({ title, mode, onModeChange, children }) {
  return (
    <Card
      title="Live preview"
      subtitle={title}
      icon={Eye}
      actions={onModeChange && <SegmentedControl label="Preview theme" hideLabel size="sm" options={MODES} value={mode} onChange={onModeChange} />}
    >
      <div className={styles.body}>
        {children}
        <p className={styles.note}>Changes show here straight away. They apply to the whole app, for everyone in your school, when you save.</p>
      </div>
    </Card>
  );
}
