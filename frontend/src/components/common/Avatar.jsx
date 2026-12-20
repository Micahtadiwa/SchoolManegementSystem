import { useState } from 'react';
import { initials } from '../../utils/format.js';
import { cx } from '../../utils/cx.js';
import styles from './Avatar.module.css';

/** Profile picture if `src` is set (and loads), otherwise the person's initials. */
export default function Avatar({ person, src, size = 36, className }) {
  const [failed, setFailed] = useState(false);
  const url = src ?? person?.avatarUrl;
  return (
    <span className={cx(styles.avatar, className)} style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">
      {url && !failed ? <img src={url} alt="" onError={() => setFailed(true)} referrerPolicy="no-referrer" /> : initials(person)}
    </span>
  );
}
