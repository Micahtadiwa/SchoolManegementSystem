import { useEffect } from 'react';
import { Check, Monitor, Moon, Paintbrush, Palette, RotateCcw, Sun, Type } from 'lucide-react';
import { BRANDING_PRESETS, DEFAULT_APPEARANCE, FONT_OPTIONS, contrastWarnings, fontStack } from '@smc/shared';
import { loadFont } from '../../../utils/fonts.js';
import { cx } from '../../../utils/cx.js';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import ColorInput from '../../../components/common/ColorInput.jsx';
import Notification from '../../../components/common/Notification.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import Select from '../../../components/common/Select.jsx';
import s from './sections.module.css';

const THEME_OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Follow device', icon: Monitor },
];
const MODE_OPTIONS = [
  { value: 'light', label: 'Light theme' },
  { value: 'dark', label: 'Dark theme' },
];
const NEUTRALS = [
  { key: 'surface', label: 'Secondary', hint: 'Cards and panels' },
  { key: 'sidebar', label: 'Sidebar background' },
  { key: 'header', label: 'Header background' },
  { key: 'background', label: 'Main background' },
  { key: 'text', label: 'Text colour' },
];

/**
 * Colours, theme and font. `editMode` ('light' | 'dark') is which theme's
 * neutral colours are being edited; the preview shows the same one.
 */
export default function AppearanceSection({ appearance, update, errors, editMode, setEditMode }) {
  const set = (changes) => update('appearance', { ...appearance, ...changes });
  // Any hand-picked colour makes it a custom combination.
  const setColor = (key, v) => set({ preset: '', [key]: v });
  const setNeutral = (key, v) => set({ preset: '', [editMode]: { ...appearance[editMode], [key]: v } });

  useEffect(() => loadFont(appearance.font), [appearance.font]);

  const warnings = contrastWarnings(appearance);
  const err = (path) => errors[`appearance.${path}`];

  return (
    <div className={s.section}>
      <Card title="Colour presets" subtitle="Start from a ready-made combination, then fine-tune it below" icon={Palette}>
        <div className={s.presets}>
          {BRANDING_PRESETS.map((p) => {
            const selected = appearance.preset === p.key;
            return (
              <button
                key={p.key}
                type="button"
                className={cx(s.preset, selected && s.presetSelected)}
                aria-pressed={selected}
                onClick={() => set({ preset: p.key, primary: p.primary, accent: p.accent, light: p.light, dark: p.dark })}
              >
                <span className={s.swatches} aria-hidden="true">
                  {[p.primary, p.accent, p.light.sidebar, p.light.background].map((c, i) => <span key={i} style={{ background: c }} />)}
                </span>
                <span className={s.presetName}>
                  {p.name}
                  {selected && <Check size={15} aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </div>
        {!appearance.preset && <p className={cx(s.note, s.spaced)}>Custom colours</p>}
      </Card>

      <Card title="Brand colours" subtitle="Used in both light and dark themes" icon={Paintbrush}>
        <div className={s.grid2}>
          <ColorInput label="Primary colour" hint="Buttons, links and the active menu item" value={appearance.primary} onChange={(v) => setColor('primary', v)} error={err('primary')} />
          <ColorInput label="Accent colour" hint="Highlights, badges and alerts" value={appearance.accent} onChange={(v) => setColor('accent', v)} error={err('accent')} />
        </div>
      </Card>

      <Card title="Theme" subtitle="Light, dark, or whatever each person's device is set to" icon={Sun}>
        <div className={s.stack}>
          <SegmentedControl
            label="Theme"
            hideLabel
            options={THEME_OPTIONS}
            value={appearance.theme}
            onChange={(theme) => {
              set({ theme });
              if (theme !== 'system') setEditMode(theme);
            }}
          />

          <div className={s.row}>
            <p className={s.label}>Background and text colours</p>
            <SegmentedControl label="Theme to edit" hideLabel size="sm" options={MODE_OPTIONS} value={editMode} onChange={setEditMode} />
          </div>
          {appearance.theme !== 'system' && appearance.theme !== editMode && (
            <p className={s.note}>The school uses the {appearance.theme} theme, so these {editMode} colours only apply if you switch to it.</p>
          )}
          <div className={s.grid2}>
            {NEUTRALS.map(({ key, label, hint }) => (
              <ColorInput
                key={key}
                label={label}
                hint={hint}
                value={appearance[editMode][key]}
                onChange={(v) => setNeutral(key, v)}
                error={err(`${editMode}.${key}`)}
              />
            ))}
          </div>
          {warnings.length > 0 && (
            <Notification type="warning" title="Some colours may be hard to read">
              {warnings.join(' ')}
            </Notification>
          )}
        </div>
      </Card>

      <Card title="Font" subtitle="The typeface used across your school's workspace" icon={Type}>
        <div className={s.stack}>
          <Select
            label="Font"
            options={FONT_OPTIONS.map((f) => ({ value: f.key, label: f.label }))}
            value={appearance.font}
            onChange={(e) => set({ font: e.target.value })}
            error={err('font')}
          />
          <div className={s.fontSample} style={{ fontFamily: fontStack(appearance.font) }}>
            <p className={s.fontSampleTitle}>Term 2 results are now available</p>
            <p className={s.fontSampleText}>The quick brown fox jumps over the lazy dog. 0123456789</p>
          </div>
        </div>
      </Card>

      <div>
        <Button variant="ghost" icon={RotateCcw} onClick={() => update('appearance', { ...DEFAULT_APPEARANCE })}>
          Restore the default look
        </Button>
      </div>
    </div>
  );
}
