import { useId } from 'react';
import { CHARACTERS, type CharacterId } from '@sgmo/shared';
import { ROSTER } from '../game/roster';
import './CharacterPicker.css';

/** Pictures of the main characters; one is always chosen. */
export function CharacterPicker({ label, value, disabled, onChange }: { label: string; value: CharacterId; disabled?: boolean; onChange: (c: CharacterId) => void }) {
  const name = useId();
  return (
    <fieldset className="picker" disabled={disabled}>
      <legend>{label}</legend>
      <div className="picker-options">
        {CHARACTERS.map((id) => (
          <label key={id} className="picker-option" data-testid={`character-${id}`}>
            <input type="radio" name={name} value={id} checked={id === value} onChange={() => onChange(id)} />
            <img src={ROSTER[id].portrait} alt="" />
            <span>{ROSTER[id].name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
