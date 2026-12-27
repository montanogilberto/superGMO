import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import type { ComponentProps } from 'react';

type Props = ComponentProps<typeof IonButton> & { busy?: boolean; icon?: string; testId?: string };
/** Button that shows its own spinner and can't be pressed twice while working. */
export function BusyButton({ busy = false, icon, disabled, children, testId, ...rest }: Props) {
  return (
    <IonButton {...rest} disabled={disabled || busy} aria-busy={busy} data-testid={testId}>
      {busy ? <IonSpinner slot="start" name="crescent" /> : icon && <IonIcon slot="start" icon={icon} aria-hidden="true" />}
      {children}
    </IonButton>
  );
}
