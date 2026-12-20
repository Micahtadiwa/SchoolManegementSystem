import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { RotateCcw, Save, Settings } from 'lucide-react';
import { getDocumentBranding, schoolSettingsSchema, zodErrorPaths } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSchool } from '../../context/SchoolContext.jsx';
import { useThemeMode } from '../../context/BrandingContext.jsx';
import { settingsService } from '../../services/settingsService.js';
import { imageUrl } from '../../services/brandingService.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import IdentitySection from './sections/IdentitySection.jsx';
import AppearanceSection from './sections/AppearanceSection.jsx';
import LoginPageSection from './sections/LoginPageSection.jsx';
import ContactSection from './sections/ContactSection.jsx';
import RegistrationSection from './sections/RegistrationSection.jsx';
import DocumentsSection from './sections/DocumentsSection.jsx';
import AcademicStructureSection from './sections/AcademicStructureSection.jsx';
import PreviewPanel from './preview/PreviewPanel.jsx';
import AppPreview from './preview/AppPreview.jsx';
import LoginPreview from './preview/LoginPreview.jsx';
import DocumentPreview from './preview/DocumentPreview.jsx';
import { TABS, errorCountByTab, formToSettings, getIn, sameForm, setIn, tabForPath, toForm, toPayload } from './settingsForm.js';
import { refreshAcademicOptions } from '../Classes/useAcademicOptions.js';
import styles from './SettingsPage.module.css';

const IMAGE_KEYS = ['logo', 'favicon', 'loginLogo', 'loginBackground'];
const PREVIEW_TITLES = {
  login: 'Your sign-in page',
  documents: 'A printed document',
};

/**
 * School settings and branding (admin only). One form across seven tabs, a
 * live preview, and Save / Reset / Cancel. Saving sends everything to
 * PUT /settings; SchoolContext then holds the new settings and
 * BrandingContext applies the colours, theme, font, logo and favicon to the
 * whole app.
 */
export default function SettingsPage() {
  const { settings, setSettings, error: loadError, reload } = useSchool();
  const { school } = useAuth();
  const navigate = useNavigate();

  const saved = useMemo(() => toForm(settings), [settings]);
  const [form, setForm] = useState(saved);
  /** Changed images: data URL = new image, null = remove. */
  const [images, setImages] = useState({});
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [params] = useSearchParams();
  const [tab, setTab] = useState(() => (TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'identity'));
  const [docType, setDocType] = useState('report_card');

  const deviceMode = useThemeMode('system');
  const theme = form.appearance.theme;
  /** Which theme's colours are edited and previewed. */
  const [editMode, setEditMode] = useState(() => (theme === 'system' ? deviceMode : theme));

  const imagesChanged = IMAGE_KEYS.some((k) => images[k] !== undefined);
  const dirty = Boolean(settings) && (!sameForm(form, saved) || imagesChanged);

  // Settings may arrive (or be reloaded) after the page opens: take them in
  // unless the admin has already started editing.
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (dirtyRef.current) return;
    setForm(saved);
    setImages({});
  }, [saved]);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const clearErrors = (path) =>
    setErrors((errs) => {
      const keys = Object.keys(errs).filter((k) => k === path || k.startsWith(`${path}.`));
      if (!keys.length) return errs;
      const next = { ...errs };
      for (const k of keys) delete next[k];
      return next;
    });

  const update = (path, value) => {
    setForm((f) => setIn(f, path, value));
    clearErrors(path);
  };

  /** Props for an Input / Select bound to a field path. */
  const field = (path) => ({
    value: getIn(form, path) ?? '',
    error: errors[path],
    onChange: (e) => update(path, e.target.value),
  });

  /** The image to show: the changed one, else the saved one. */
  const image = (key) => (images[key] !== undefined ? images[key] : imageUrl(settings?.images?.[key]));
  const setImage = (key, value) => {
    setImages((m) => ({ ...m, [key]: value }));
    clearErrors(`images.${key}`);
  };

  function showErrors(errs) {
    setErrors(errs);
    const tabs = Object.keys(errs).map(tabForPath).filter(Boolean);
    if (tabs.length && !tabs.includes(tab)) setTab(tabs[0]);
  }

  async function onSave(e) {
    e?.preventDefault();
    setStatus(null);
    const payload = toPayload(form, images);

    // Same rules as the API, so mistakes show at once and on the right tab.
    const check = schoolSettingsSchema.safeParse(payload);
    if (!check.success) {
      showErrors(zodErrorPaths(check.error));
      setStatus({ type: 'error', text: 'Please fix the highlighted fields.' });
      return;
    }

    setSaving(true);
    try {
      const next = await settingsService.update(payload);
      setSettings(next); // BrandingContext applies the new look everywhere
      if (!sameForm(saved?.phases, next.phases)) refreshAcademicOptions(); // grades shown in Classes & Subjects
      setForm(toForm(next));
      setImages({});
      setErrors({});
      setStatus({ type: 'success', text: 'Saved. Your branding now applies across the whole app.' });
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      showErrors(fe);
      setStatus({ type: 'error', text: Object.keys(fe).length ? 'Please fix the highlighted fields.' : err.message });
    } finally {
      setSaving(false);
    }
  }

  function onReset() {
    setForm(saved);
    setImages({});
    setErrors({});
    setStatus({ type: 'info', text: 'Your unsaved changes were undone.' });
  }

  function leave() {
    setConfirmCancel(false);
    setForm(saved);
    setImages({});
    navigate('/');
  }

  // ---- Preview data ----
  const asSettings = useMemo(() => formToSettings(form), [form]);
  const logo = image('logo') ?? asSettings.logoUrl;
  const errorCounts = errorCountByTab(errors);

  const header = (
    <PageHeader
      icon={Settings}
      title="School Settings"
      description="Your school's identity, look and configuration. Branding changes apply to the whole app when you save."
    />
  );

  if (!settings && loadError) {
    return (
      <div className={styles.page}>
        {header}
        <Notification type="error" title="Could not load settings">{loadError.message}</Notification>
        <div><Button icon={RotateCcw} onClick={reload}>Try again</Button></div>
      </div>
    );
  }
  if (!settings) return <LoadingSpinner block label="Loading settings…" />;

  const sectionProps = { form, field, update, errors, image, setImage, schoolCode: school?.code };
  let section;
  switch (tab) {
    case 'appearance':
      section = <AppearanceSection appearance={form.appearance} update={update} errors={errors} editMode={editMode} setEditMode={setEditMode} />;
      break;
    case 'login':
      section = <LoginPageSection {...sectionProps} />;
      break;
    case 'contact':
      section = <ContactSection {...sectionProps} />;
      break;
    case 'registration':
      section = <RegistrationSection {...sectionProps} />;
      break;
    case 'academic':
      section = <AcademicStructureSection {...sectionProps} />;
      break;
    case 'documents':
      section = <DocumentsSection {...sectionProps} docType={docType} setDocType={setDocType} />;
      break;
    default:
      section = <IdentitySection {...sectionProps} />;
  }

  let preview;
  if (tab === 'login') {
    preview = (
      <LoginPreview
        appearance={form.appearance}
        mode={editMode}
        loginPage={form.loginPage}
        name={form.name}
        motto={asSettings.motto}
        description={asSettings.description}
        logoUrl={image('loginLogo') ?? logo}
        backgroundUrl={image('loginBackground')}
      />
    );
  } else if (tab === 'documents') {
    const doc = getDocumentBranding({ ...asSettings, images: { logo: image('logo') } }, docType);
    preview = <DocumentPreview doc={doc} />;
  } else {
    preview = <AppPreview appearance={form.appearance} mode={editMode} name={form.name} logoUrl={logo} />;
  }

  return (
    <div className={styles.page}>
      {header}

      {status && <Notification type={status.type} onClose={() => setStatus(null)}>{status.text}</Notification>}

      <Tabs
        label="Settings sections"
        idPrefix="settings"
        tabs={TABS.map((t) => ({ ...t, badge: errorCounts[t.key] ? String(errorCounts[t.key]) : null }))}
        value={tab}
        onChange={setTab}
      />

      <div className={tab === 'academic' ? styles.layoutFull : styles.layout}>
        <form
          id={`settings-${tab}-panel`}
          className={styles.content}
          onSubmit={onSave}
          noValidate
          role="tabpanel"
          aria-labelledby={`settings-${tab}`}
        >
          {section}
        </form>

        {tab !== 'academic' && <aside className={styles.preview}>
          <PreviewPanel
            title={PREVIEW_TITLES[tab] ?? 'Your school workspace'}
            mode={editMode}
            onModeChange={tab === 'documents' ? null : setEditMode}
          >
            {preview}
          </PreviewPanel>
        </aside>}
      </div>

      <div className={styles.actionBar}>
        <span className={styles.actionHint}>{dirty ? 'You have unsaved changes' : 'All changes saved'}</span>
        <div className={styles.actionButtons}>
          <Button variant="ghost" onClick={() => (dirty ? setConfirmCancel(true) : navigate('/'))} disabled={saving}>
            Cancel
          </Button>
          <Button icon={RotateCcw} onClick={onReset} disabled={!dirty || saving}>
            Reset
          </Button>
          <Button type="submit" form={`settings-${tab}-panel`} variant="primary" icon={Save} loading={saving} loadingText="Saving…" disabled={!dirty}>
            Save changes
          </Button>
        </div>
      </div>

      <Modal
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        size="sm"
        title="Discard your changes?"
        description="The changes you made to the school settings haven't been saved."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmCancel(false)}>Keep editing</Button>
            <Button variant="danger" onClick={leave}>Discard changes</Button>
          </>
        }
      />
    </div>
  );
}
