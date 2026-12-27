import type { StoryLine } from '@sgmo/shared';
import { ROSTER } from '../../game/roster';
import { useT } from '../../i18n/useT';

/** One line with the face and the name of whoever says it. */
export function Speech({ line }: { line: StoryLine }) {
  const t = useT();
  const face = line.who === 'gael' || line.who === 'gilbertito' ? ROSTER[line.who].portrait : null;
  return (
    <div className={`speech by-${line.who}`}>
      {line.who !== 'narrator' && (face ? <img src={face} alt="" /> : <i className="signal" aria-hidden="true" />)}
      <p>{line.who !== 'narrator' && <strong>{t(`who_${line.who}`)}</strong>}{line.text}</p>
    </div>
  );
}
