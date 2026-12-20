// School branding: appearance (colours, theme, font), sign-in page, extra
// contacts, registration options and document branding.
//
// Pure data and functions only (no DOM), so the web app, the API and the
// React Native app all use the same defaults, presets and colour maths.

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

export const THEME_MODES = Object.freeze(['light', 'dark', 'system']);

/** Fonts a school may pick. `google` is the Google Fonts family parameter (null = system font). */
export const FONT_OPTIONS = Object.freeze([
  { key: 'inter', label: 'Inter', family: "'Inter'", google: 'Inter:wght@300;400;500;600' },
  { key: 'poppins', label: 'Poppins', family: "'Poppins'", google: 'Poppins:wght@300;400;500;600' },
  { key: 'roboto', label: 'Roboto', family: "'Roboto'", google: 'Roboto:wght@300;400;500;700' },
  { key: 'lato', label: 'Lato', family: "'Lato'", google: 'Lato:wght@300;400;700' },
  { key: 'nunito', label: 'Nunito', family: "'Nunito'", google: 'Nunito:wght@300;400;500;600' },
  { key: 'montserrat', label: 'Montserrat', family: "'Montserrat'", google: 'Montserrat:wght@300;400;500;600' },
  { key: 'source-sans', label: 'Source Sans 3', family: "'Source Sans 3'", google: 'Source+Sans+3:wght@300;400;500;600' },
  { key: 'merriweather', label: 'Merriweather (serif)', family: "'Merriweather'", google: 'Merriweather:wght@300;400;700', serif: true },
].map((f) => Object.freeze(f)));
export const FONT_KEYS = Object.freeze(FONT_OPTIONS.map((f) => f.key));

export function getFont(key) {
  return FONT_OPTIONS.find((f) => f.key === key) ?? FONT_OPTIONS[0];
}

/** CSS font-family stack for a font key. */
export function fontStack(key) {
  const f = getFont(key);
  return f.serif ? `${f.family}, Georgia, 'Times New Roman', serif` : `${f.family}, Helvetica, Arial, sans-serif`;
}

/** Neutral colours, chosen separately for the light and the dark theme. */
export const NEUTRAL_KEYS = Object.freeze(['surface', 'sidebar', 'header', 'background', 'text']);

export const DEFAULT_LIGHT_NEUTRALS = Object.freeze({
  surface: '#f5f2ee', // cards and panels ("secondary")
  sidebar: '#f5f2ee',
  header: '#fffdfa',
  background: '#fffdfa',
  text: '#101010',
});

export const DEFAULT_DARK_NEUTRALS = Object.freeze({
  surface: '#1d1d21',
  sidebar: '#17171a',
  header: '#121214',
  background: '#121214',
  text: '#f3f1ed',
});

export const DEFAULT_APPEARANCE = Object.freeze({
  preset: 'classic',
  primary: '#475bff',
  accent: '#ff6a3d',
  theme: 'light',
  font: 'inter',
  light: DEFAULT_LIGHT_NEUTRALS,
  dark: DEFAULT_DARK_NEUTRALS,
});

/** Ready-made colour combinations. Choosing one fills in every colour. */
export const BRANDING_PRESETS = Object.freeze([
  { key: 'classic', name: 'Classic blue', primary: '#475bff', accent: '#ff6a3d', light: DEFAULT_LIGHT_NEUTRALS, dark: DEFAULT_DARK_NEUTRALS },
  {
    key: 'forest', name: 'Forest green', primary: '#1f7a4d', accent: '#f2b705',
    light: { surface: '#f1f4ef', sidebar: '#e6ede4', header: '#fbfcf9', background: '#fbfcf9', text: '#13201a' },
    dark: { surface: '#1a221d', sidebar: '#141b17', header: '#101512', background: '#101512', text: '#eef3ee' },
  },
  {
    key: 'maroon', name: 'Maroon & gold', primary: '#8c1d2f', accent: '#d4a017',
    light: { surface: '#f6f0ee', sidebar: '#efe4e1', header: '#fffbf9', background: '#fffbf9', text: '#1f1214' },
    dark: { surface: '#241a1c', sidebar: '#1c1416', header: '#151012', background: '#151012', text: '#f5eeee' },
  },
  {
    key: 'navy', name: 'Navy & sky', primary: '#1d3f8a', accent: '#29a8e0',
    light: { surface: '#eff2f7', sidebar: '#1d3f8a', header: '#fbfcfe', background: '#fbfcfe', text: '#101828' },
    dark: { surface: '#18202e', sidebar: '#121a28', header: '#0e1420', background: '#0e1420', text: '#eef2f8' },
  },
  {
    key: 'royal', name: 'Royal purple', primary: '#5b3cc4', accent: '#ff7a59',
    light: { surface: '#f3f0f8', sidebar: '#ebe6f5', header: '#fdfcff', background: '#fdfcff', text: '#17122a' },
    dark: { surface: '#1f1a2b', sidebar: '#181424', header: '#13101d', background: '#13101d', text: '#f2effa' },
  },
  {
    key: 'teal', name: 'Teal & coral', primary: '#0f766e', accent: '#f0645a',
    light: { surface: '#eef5f4', sidebar: '#e2efed', header: '#fbfdfc', background: '#fbfdfc', text: '#0f1f1d' },
    dark: { surface: '#172322', sidebar: '#121c1b', header: '#0e1716', background: '#0e1716', text: '#ecf5f4' },
  },
].map((p) => Object.freeze(p)));

// ---------------------------------------------------------------------------
// Sign-in page, contacts, registration, documents
// ---------------------------------------------------------------------------

export const DEFAULT_LOGIN_PAGE = Object.freeze({
  /** Name shown on the sign-in page instead of the school name (null = school name). */
  displayName: null,
  welcomeMessage: null,
  description: null,
  /** Background of the brand panel (null = the theme's surface colour). */
  backgroundColor: null,
  showMotto: true,
});

export const SOCIAL_NETWORKS = Object.freeze([
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/yourschool' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourschool' },
  { key: 'x', label: 'X (Twitter)', placeholder: 'https://x.com/yourschool' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/school/yourschool' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@yourschool' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@yourschool' },
]);

export const DEFAULT_CONTACT = Object.freeze({
  altPhone: null,
  website: null,
  whatsapp: null,
  social: Object.freeze(Object.fromEntries(SOCIAL_NETWORKS.map((s) => [s.key, null]))),
});

export const SCHOOL_TERMS = Object.freeze(['term_1', 'term_2', 'term_3']);
export const SCHOOL_TERM_LABELS = Object.freeze({ term_1: 'Term 1', term_2: 'Term 2', term_3: 'Term 3' });

/** Documents a new student may be asked to bring. */
export const REGISTRATION_REQUIREMENTS = Object.freeze([
  { key: 'birth_certificate', label: 'Birth certificate' },
  { key: 'national_id', label: "Parent or guardian's national ID" },
  { key: 'previous_report', label: 'Latest school report' },
  { key: 'transfer_letter', label: 'Transfer letter' },
  { key: 'immunisation_card', label: 'Immunisation card' },
  { key: 'passport_photos', label: 'Passport-size photos' },
  { key: 'proof_of_residence', label: 'Proof of residence' },
]);
export const REGISTRATION_REQUIREMENT_KEYS = Object.freeze(REGISTRATION_REQUIREMENTS.map((r) => r.key));

/**
 * Admission number tokens: {CODE} school code, {YEAR} 2027, {YY} 27,
 * {SEQ} running number, {SEQ:4} running number padded to 4 digits.
 */
export const ADMISSION_FORMAT_TOKENS = Object.freeze(['{CODE}', '{YEAR}', '{YY}', '{SEQ}', '{SEQ:4}']);
export const DEFAULT_ADMISSION_FORMAT = '{CODE}-{YEAR}-{SEQ:4}';

/**
 * First password of accounts created when someone is registered (or from a
 * profile's account card with no password typed). `generated` = 12 random
 * characters (default); `surname` = the person's surname in small letters,
 * only if the school chooses it. Either way it is temporary: the user must
 * choose their own at first sign-in. Password resets always generate one.
 */
export const INITIAL_PASSWORD_MODES = Object.freeze(['generated', 'surname']);
export const INITIAL_PASSWORD_MODE_LABELS = Object.freeze({
  generated: 'Secure generated password (recommended)',
  surname: "The person's surname",
});

export const DEFAULT_REGISTRATION = Object.freeze({
  studentRegistrationOpen: true,
  /** First password of new sign-in accounts (INITIAL_PASSWORD_MODES). */
  initialPassword: 'generated',
  admissionNumberFormat: DEFAULT_ADMISSION_FORMAT,
  /** Label of the current academic year, e.g. "2027". */
  academicYear: null,
  defaultTerm: 'term_1',
  requirements: Object.freeze(['birth_certificate', 'previous_report']),
  otherRequirements: null,
  applications: Object.freeze({
    acceptOnline: false,
    opensOn: null,
    closesOn: null,
    instructions: null,
    autoAcknowledge: true,
  }),
});

/** Turns an admission number format into an example, e.g. "HI01-2027-0042". */
export function formatAdmissionNumber(format, { code = '', year = new Date().getFullYear(), seq = 1 } = {}) {
  return String(format ?? DEFAULT_ADMISSION_FORMAT)
    .replace(/\{CODE\}/g, String(code).toUpperCase())
    .replace(/\{YEAR\}/g, String(year))
    .replace(/\{YY\}/g, String(year).slice(-2))
    .replace(/\{SEQ:(\d)\}/g, (_, n) => String(seq).padStart(Number(n), '0'))
    .replace(/\{SEQ\}/g, String(seq));
}

export const DOCUMENT_TYPES = Object.freeze([
  { key: 'report_card', label: 'Report cards', title: 'Student Report Card' },
  { key: 'fee_receipt', label: 'Fee receipts', title: 'Official Receipt' },
  { key: 'id_card', label: 'Student ID cards', title: 'Student Identity Card' },
  { key: 'exam', label: 'Examination documents', title: 'Examination Paper' },
  { key: 'letter', label: 'Official letters', title: '' },
]);
export const DOCUMENT_TYPE_KEYS = Object.freeze(DOCUMENT_TYPES.map((d) => d.key));

const DEFAULT_DOCUMENT = Object.freeze({
  showLogo: true,
  showMotto: true,
  showContacts: true,
  useBrandColours: true,
  /** Heading printed under the school name (null = the document type's own title). */
  headerTitle: null,
  footerText: null,
});

export const DEFAULT_DOCUMENTS = Object.freeze({
  signatoryName: null,
  signatoryTitle: null,
  types: Object.freeze(Object.fromEntries(DOCUMENT_TYPE_KEYS.map((k) => [k, DEFAULT_DOCUMENT]))),
});

// ---------------------------------------------------------------------------
// Images (stored by the API, served from a public URL)
// ---------------------------------------------------------------------------

/**
 * Branding images. `maxBytes` is the stored (decoded) size limit; the web app
 * shrinks images to `maxPx` before uploading so they normally stay well below.
 */
export const BRANDING_IMAGES = Object.freeze([
  { key: 'logo', label: 'School logo', maxBytes: 300 * 1024, maxPx: 512 },
  { key: 'favicon', label: 'Favicon', maxBytes: 64 * 1024, maxPx: 64 },
  { key: 'loginLogo', label: 'Sign-in page logo', maxBytes: 300 * 1024, maxPx: 512 },
  { key: 'loginBackground', label: 'Sign-in background image', maxBytes: 900 * 1024, maxPx: 1920 },
].map((i) => Object.freeze(i)));
export const BRANDING_IMAGE_KEYS = Object.freeze(BRANDING_IMAGES.map((i) => i.key));
export const BRANDING_IMAGE_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/webp']);

/**
 * Image paths from the API are relative to the API base URL
 * ("/public/schools/hi01/images/logo?v=…"); links are used as they are.
 */
export function resolveImageUrl(baseUrl, pathOrUrl) {
  if (!pathOrUrl) return null;
  if (/^(https?:|data:|blob:)/i.test(pathOrUrl)) return pathOrUrl;
  return `${String(baseUrl ?? '').replace(/\/+$/, '')}${pathOrUrl}`;
}

// ---------------------------------------------------------------------------
// Defaults for stored values
// ---------------------------------------------------------------------------

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Deep-merges a stored value over its defaults (arrays and scalars replace). */
export function withDefaults(defaults, value) {
  if (!isObj(defaults)) return value === undefined ? defaults : value;
  const out = {};
  for (const [k, d] of Object.entries(defaults)) {
    out[k] = isObj(d) ? withDefaults(d, isObj(value?.[k]) ? value[k] : undefined) : value?.[k] === undefined ? d : value[k];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Colour maths and theme variables
// ---------------------------------------------------------------------------

export const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

function toRgb(hex) {
  const h = HEX_COLOR_PATTERN.test(hex ?? '') ? hex.slice(1) : '000000';
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
const toHex = (rgb) => `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`;

/** Mixes `weight` (0–1) of colour b into colour a. */
export function mixColors(a, b, weight) {
  const x = toRgb(a);
  const y = toRgb(b);
  return toHex(x.map((c, i) => c + (y[i] - c) * weight));
}

export function rgba(hex, alpha) {
  const [r, g, b] = toRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** WCAG relative luminance (0 = black, 1 = white). */
export function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (1–21). 4.5 or more is readable body text. */
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white text, whichever reads better on `background`. */
export function readableOn(background) {
  return contrastRatio(background, '#ffffff') >= contrastRatio(background, '#101010') ? '#ffffff' : '#101010';
}

/** 'light' | 'dark' for a theme setting; 'system' needs the device preference. */
export function resolveThemeMode(theme, prefersDark = false) {
  if (theme === 'dark') return 'dark';
  if (theme === 'system') return prefersDark ? 'dark' : 'light';
  return 'light';
}

/**
 * CSS custom properties (the names used in the web app's theme.css) for an
 * appearance. `mode` is 'light' or 'dark' (see resolveThemeMode).
 */
export function computeThemeVars(appearance, mode = 'light') {
  const a = withDefaults(DEFAULT_APPEARANCE, appearance);
  const dark = mode === 'dark';
  const n = a[dark ? 'dark' : 'light'];
  const { primary, accent } = a;
  const onPrimary = readableOn(primary);
  const tint = mixColors(primary, n.background, dark ? 0.72 : 0.78);
  const raised = dark ? mixColors(n.surface, n.text, 0.06) : n.background;
  // A sidebar much darker / lighter than the page gets its own text colours.
  const sidebarMatches = readableOn(n.sidebar) === readableOn(n.background);
  const sidebarText = sidebarMatches ? n.text : readableOn(n.sidebar);

  return {
    '--color-bg': n.background,
    '--color-surface': n.surface,
    '--color-raised': raised,
    '--color-sidebar': n.sidebar,
    '--sidebar-text': sidebarText,
    '--sidebar-text-secondary': mixColors(sidebarText, n.sidebar, 0.35),
    '--sidebar-hover': rgba(sidebarText, dark || !sidebarMatches ? 0.08 : 0.05),
    '--sidebar-active': sidebarMatches ? raised : rgba(sidebarText, 0.14),
    '--sidebar-border': rgba(sidebarText, dark ? 0.14 : 0.12),
    // Active-item marker: the primary colour, unless it vanishes on the sidebar.
    '--sidebar-highlight': contrastRatio(primary, n.sidebar) >= 2.5 ? primary : sidebarText,
    '--color-header': n.header,
    '--color-nav': rgba(n.header, 0.72),
    '--color-overlay': dark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(16, 16, 16, 0.32)',

    '--color-text': n.text,
    '--color-text-secondary': mixColors(n.text, n.background, 0.35),
    '--color-border': rgba(n.text, dark ? 0.14 : 0.12),
    '--color-border-strong': rgba(n.text, dark ? 0.22 : 0.18),
    '--color-hover': rgba(n.text, dark ? 0.08 : 0.05),
    '--color-track': rgba(n.text, dark ? 0.1 : 0.06),

    '--color-primary': primary,
    '--color-primary-hover': dark ? mixColors(primary, '#ffffff', 0.12) : mixColors(primary, '#000000', 0.1),
    '--color-primary-pressed': dark ? mixColors(primary, '#ffffff', 0.3) : mixColors(primary, '#000000', 0.22),
    '--color-primary-tint': tint,
    '--color-primary-soft': rgba(primary, dark ? 0.16 : 0.08),
    '--color-on-primary': onPrimary,
    '--ring-primary': rgba(primary, 0.25),

    '--color-accent': accent,
    '--color-accent-tint': rgba(accent, dark ? 0.22 : 0.14),
    '--color-on-accent': readableOn(accent),

    '--color-info': dark ? mixColors(primary, '#ffffff', 0.35) : mixColors(primary, '#000000', 0.22),
    '--color-info-bg': tint,
    '--color-warning': n.text,

    ...(dark
      ? {
          '--color-success': '#5fd394',
          '--color-success-bg': 'rgba(95, 211, 148, 0.14)',
          '--color-error': '#ff8a80',
          '--color-error-bg': 'rgba(255, 138, 128, 0.14)',
          '--ring-error': 'rgba(255, 138, 128, 0.3)',
        }
      : {
          '--color-success': '#0f7b3e',
          '--color-success-bg': '#dcf5e7',
          '--color-error': '#b42318',
          '--color-error-bg': '#fbd5d5',
          '--ring-error': 'rgba(180, 35, 24, 0.25)',
        }),

    '--color-selection-bg': primary,
    '--color-selection-text': onPrimary,
    '--font-sans': fontStack(a.font),
  };
}

/** Readability warnings for an appearance, e.g. text that is too faint on its background. */
export function contrastWarnings(appearance) {
  const a = withDefaults(DEFAULT_APPEARANCE, appearance);
  const out = [];
  for (const mode of ['light', 'dark']) {
    if (a.theme !== 'system' && a.theme !== mode) continue;
    const n = a[mode];
    if (contrastRatio(n.text, n.background) < 4.5) out.push(`Text is hard to read on the ${mode} background.`);
    if (contrastRatio(n.text, n.surface) < 4.5) out.push(`Text is hard to read on ${mode} cards and panels.`);
  }
  if (contrastRatio(a.primary, readableOn(a.primary)) < 3) out.push('Button text is hard to read on the primary colour.');
  return out;
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

/**
 * Everything a printed document needs to carry the school's branding:
 * name, logo, colours, contacts and that document type's own options.
 * `settings` is the settings object from GET /settings.
 */
export function getDocumentBranding(settings, type) {
  const docs = withDefaults(DEFAULT_DOCUMENTS, settings?.documents);
  const options = docs.types[type] ?? DEFAULT_DOCUMENT;
  const appearance = withDefaults(DEFAULT_APPEARANCE, settings?.appearance);
  const meta = DOCUMENT_TYPES.find((d) => d.key === type);
  return {
    type,
    title: options.headerTitle ?? meta?.title ?? '',
    schoolName: settings?.name ?? '',
    motto: options.showMotto ? settings?.motto ?? null : null,
    showLogo: options.showLogo,
    /** Logo URL / path (null when hidden or the school has none). */
    logo: options.showLogo ? settings?.images?.logo ?? settings?.logoUrl ?? null : null,
    contacts: options.showContacts
      ? { address: settings?.address ?? null, phone: settings?.phone ?? null, email: settings?.email ?? null, website: settings?.contact?.website ?? null }
      : null,
    colors: options.useBrandColours
      ? { primary: appearance.primary, accent: appearance.accent, onPrimary: readableOn(appearance.primary) }
      : { primary: '#101010', accent: '#101010', onPrimary: '#ffffff' },
    footerText: options.footerText,
    signatory: { name: docs.signatoryName, title: docs.signatoryTitle },
  };
}
