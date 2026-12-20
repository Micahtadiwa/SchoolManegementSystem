import { useId } from 'react';
import { formatClassName } from '@smc/shared';
import Input from '../../../components/common/Input.jsx';
import Select from '../../../components/common/Select.jsx';
import { levelOptions } from '../useStudentOptions.js';
import styles from './PlacementFields.module.css';

/**
 * Academic year + class (Grade 1 … Form 6) + stream. The class is created by
 * the API the first time a level and stream are used in a year.
 * `value`: { academicYear, levelId, stream }; `onChange(key, value)`;
 * `errors`: keyed by `${prefix}${key}`.
 */
export default function PlacementFields({ value, onChange, errors = {}, prefix = '', options }) {
  const id = useId();
  const level = options?.levels.find((l) => String(l.id) === String(value.levelId));
  const err = (k) => errors[`${prefix}${k}`];
  return (
    <div className={styles.wrap}>
      <div className={styles.grid}>
        <div>
          <Input
            label="Academic year"
            required
            list={`${id}-years`}
            maxLength={50}
            value={value.academicYear}
            onChange={(e) => onChange('academicYear', e.target.value)}
            error={err('academicYear')}
          />
          <datalist id={`${id}-years`}>
            {(options?.academicYears ?? []).map((y) => <option key={y} value={y} />)}
          </datalist>
        </div>
        <Select
          label="Class"
          required
          placeholder="Choose a class"
          options={levelOptions(options?.levels)}
          value={String(value.levelId ?? '')}
          onChange={(e) => onChange('levelId', e.target.value)}
          error={err('levelId')}
        />
        <div>
          <Input
            label="Stream"
            list={`${id}-streams`}
            maxLength={30}
            placeholder="e.g. A"
            hint="Optional"
            value={value.stream}
            onChange={(e) => onChange('stream', e.target.value)}
            error={err('stream')}
          />
          <datalist id={`${id}-streams`}>
            {(options?.streams ?? []).map((s) => <option key={s} value={s} />)}
          </datalist>
        </div>
      </div>
      {level && (
        <p className={styles.result}>
          Class: <strong>{formatClassName(level.name, value.stream?.length <= 2 ? value.stream.toUpperCase() : value.stream)}</strong>
          {value.academicYear && <> · {value.academicYear}</>}
        </p>
      )}
    </div>
  );
}
