import { useId } from 'react';
import type { CatalogueParam } from '../../api/catalogue';

type ParamFieldProps = {
  param: CatalogueParam;
  value: unknown;
  onChange: (value: unknown) => void;
};

function toConfigValue(param: CatalogueParam, raw: string): unknown {
  if (raw === '') {
    return undefined;
  }
  if (param.type === 'number' && !raw.includes('{{')) {
    const number = Number(raw);

    if (raw.trim() !== '' && !Number.isNaN(number)) {
      return number;
    }
  }
  return raw;
}

export function ParamField({ param, value, onChange }: ParamFieldProps) {
  const inputId = useId();
  const hintId = useId();

  if (param.type === 'boolean') {
    return (
      <div className='field field-checkbox'>
        <input
          id={inputId}
          type='checkbox'
          checked={value === true}
          aria-describedby={hintId}
          onChange={(e) => onChange(e.target.checked)}
        />
        <label htmlFor={inputId} className='field_label'>
          {param.name}
        </label>
        <p id={hintId} className='field_hint'>
          {param.description}
        </p>
      </div>
    );
  }

  const text =
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';

  return (
    <div className='field'>
      <label htmlFor={inputId} className='field_label'>
        {param.name}
        {param.required && <span aria-hidden='true'> *</span>}
      </label>
      <input
        id={inputId}
        className='input'
        type='text'
        inputMode={param.type === 'number' ? 'decimal' : undefined}
        value={text}
        aria-required={param.required}
        aria-describedby={hintId}
        onChange={(e) => onChange(toConfigValue(param, e.target.value))}
      />
      <p id={hintId} className='field_hint'>
        {param.description}
      </p>
    </div>
  );
}
