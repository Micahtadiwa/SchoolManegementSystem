import { useState } from 'react';
import logoMark from '../../assets/logo-mark.svg';
import { cx } from '../../utils/cx.js';
import styles from './SchoolLogo.module.css';

/** The school's logo from settings; falls back to the default mark if missing or broken. */
export default function SchoolLogo({ url, size = 40, className }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const useCustom = url && failedUrl !== url;
  return (
    <img
      className={cx(styles.logo, useCustom && styles.custom, className)}
      src={useCustom ? url : logoMark}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => useCustom && setFailedUrl(url)}
    />
  );
}
