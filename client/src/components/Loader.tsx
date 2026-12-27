import { IonSpinner } from '@ionic/react';
export function Loader({ text }: { text: string }) {
  return <div className="center-loader" role="status"><IonSpinner name="crescent" color="primary" /><p>{text}</p></div>;
}
