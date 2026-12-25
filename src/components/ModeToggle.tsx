import { Headphones, Users } from 'lucide-react';
import type { ListeningMode } from '../types';

interface ModeToggleProps {
  mode: ListeningMode;
  onChange: (mode: ListeningMode) => void;
  idPrefix: string;
  fullWidth?: boolean;
}

export function ModeToggle({ mode, onChange, idPrefix, fullWidth = false }: ModeToggleProps) {
  const groupName = `${idPrefix}-listening-mode`;

  return (
    <fieldset className={`mode-toggle${fullWidth ? ' is-full' : ''}`}>
      <legend className="visually-hidden">Listening mode</legend>

      <label className="mode-option" htmlFor={`${idPrefix}-solo`}>
        <input
          id={`${idPrefix}-solo`}
          type="radio"
          name={groupName}
          value="solo"
          checked={mode === 'solo'}
          onChange={() => onChange('solo')}
        />
        <Headphones size={16} aria-hidden="true" />
        <span>Listen Solo</span>
      </label>

      <label className="mode-option" htmlFor={`${idPrefix}-together`}>
        <input
          id={`${idPrefix}-together`}
          type="radio"
          name={groupName}
          value="together"
          checked={mode === 'together'}
          onChange={() => onChange('together')}
        />
        <Users size={16} aria-hidden="true" />
        <span>Listen Together</span>
      </label>
    </fieldset>
  );
}
