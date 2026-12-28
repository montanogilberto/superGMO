import { useId } from 'react';
import { LOADOUTS, type LoadoutId } from '@sgmo/shared';
import heavyPicture from '../assets/weapon-heavy.webp';
import riflePicture from '../assets/weapon-rifle.webp';
import { useT } from '../i18n/useT';
import './CharacterPicker.css';

const PICTURES: Readonly<Record<LoadoutId, string>> = { rifle: riflePicture, heavy: heavyPicture };

/** The weapon the player starts with; one is always chosen. */
export function WeaponPicker({ value, disabled, onChange }: { value: LoadoutId; disabled?: boolean; onChange: (w: LoadoutId) => void }) {
  const t = useT();
  const name = useId();
  return (
    <fieldset className="picker picker-weapons" disabled={disabled}>
      <legend>{t('chooseWeapon')}</legend>
      <div className="picker-options">
        {LOADOUTS.map((id) => (
          <label key={id} className="picker-option" data-testid={`weapon-${id}`}>
            <input type="radio" name={name} value={id} checked={id === value} onChange={() => onChange(id)} />
            <img src={PICTURES[id]} alt="" />
            <span>{t(`weapon_${id}`)}<small>{t(`weapon_${id}_d`)}</small></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
