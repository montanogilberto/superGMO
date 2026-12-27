import type { Connection } from '@sgmo/shared';
import { useT } from '../i18n/useT';
import './ConnectionBadge.css';
export function ConnectionBadge({ value, latency }: { value: Connection; latency?: number }) {
  const t = useT();
  return <span className={`conn conn-${value.toLowerCase()}`} data-connection={value}><i aria-hidden="true" />{t(value)}{value === 'CONNECTED' && latency ? <small>{latency} ms</small> : null}</span>;
}
