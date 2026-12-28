import { useId, type ReactElement } from 'react';
import styles from './HatPattern.module.css';

const hat =
  'M8 24V16.5C5.2 16 3.5 14 3.5 11.5C3.5 8.5 5.8 6.5 8.5 6.5C9.3 4.5 11.4 3.5 14 3.5C16.6 3.5 18.7 4.5 19.5 6.5C22.2 6.5 24.5 8.5 24.5 11.5C24.5 14 22.8 16 20 16.5V24ZM8 20H20';

/** The faint chef hats of the brand behind dark areas. */
export function HatPattern(): ReactElement {
  const id = useId();
  return (
    <svg aria-hidden="true" className={styles['pattern']}>
      <defs>
        <pattern id={id} width="56" height="56" patternUnits="userSpaceOnUse">
          <path d={hat} />
          <path d={hat} transform="translate(28 28)" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} stroke="none" />
    </svg>
  );
}
