import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { IconButton } from './Button.tsx';
import { classNames } from './classNames.ts';
import { Icon } from './Icon.tsx';
import styles from './Panel.module.css';

interface PanelProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

interface DrawerProps extends PanelProps {
  readonly subtitle?: string;
  /** Stays at the bottom while the content scrolls. */
  readonly footer: ReactNode;
}

/** Slides in from the right. The browser keeps the focus inside and closes it with Escape. */
export function Drawer({ title, subtitle, onClose, children, footer }: DrawerProps): ReactElement {
  return (
    <ModalLayer label={title} look="drawer" onClose={onClose}>
      <header className={styles['drawerHeader']}>
        <div>
          <h2 className={styles['drawerTitle']}>{title}</h2>
          {subtitle !== undefined && <p className={styles['subtitle']}>{subtitle}</p>}
        </div>
        <IconButton label="Close" onClick={onClose}>
          <Icon name="close" />
        </IconButton>
      </header>
      <div className={styles['drawerBody']}>{children}</div>
      <footer className={styles['drawerFooter']}>{footer}</footer>
    </ModalLayer>
  );
}

/** The list of modules on a phone. It slides in from the left, and the content brings its own way out. */
export const SideMenu = ({ title, onClose, children }: PanelProps): ReactElement => (
  <ModalLayer label={title} look="sideMenu" onClose={onClose}>
    {children}
  </ModalLayer>
);

/** A window in the middle of the screen. Without `heading` the content shows its own title. */
export function Dialog({ title, onClose, children, heading = true }: PanelProps & { heading?: boolean }): ReactElement {
  return (
    <ModalLayer label={title} look="dialog" onClose={onClose}>
      {heading && (
        <header className={styles['dialogHeader']}>
          <h2 className={styles['dialogTitle']}>{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <Icon name="close" />
          </IconButton>
        </header>
      )}
      {children}
    </ModalLayer>
  );
}

interface ModalLayerProps {
  readonly label: string;
  readonly look: 'drawer' | 'sideMenu' | 'dialog';
  readonly onClose: () => void;
  readonly children: ReactNode;
}

function ModalLayer({ label, look, onClose, children }: ModalLayerProps): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className={classNames(styles['layer'], styles[look])}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        // Only the dark area around the content belongs to the dialog element itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles['content']}>{children}</div>
    </dialog>
  );
}
