import { useId, useRef, useState } from 'react';
import type { CatalogueParam } from '../../api/catalogue';
import { useTranslation } from 'react-i18next';
import type { KeyPathOption } from './keyPaths';

type ParamFieldProps = {
  param: CatalogueParam;
  value: unknown;
  keyPaths: KeyPathOption[];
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

export function ParamField({
  param,
  value,
  keyPaths,
  onChange,
}: ParamFieldProps) {
  const inputId = useId();
  const hintId = useId();
  const { t } = useTranslation();
  const pickerId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState('');
  const label = t(`catalogue.params.${param.name}.label`, {
    defaultValue: param.name,
  });
  const description = t(`catalogue.params.${param.name}.description`, {
    defaultValue: param.description,
  });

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
          {label}
        </label>
        <p id={hintId} className='field_hint'>
          {description}
        </p>
      </div>
    );
  }

  const text =
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';

  function insertKeyPath() {
    if (picked === '') {
      return;
    }
    const next =
      param.type === 'number' || text === '' ? picked : `${text} ${picked}`;

    onChange(toConfigValue(param, next));
    setPicked('');
    inputRef.current?.focus();
  }

  const groups = [...new Set(keyPaths.map((option) => option.node))];
  return (
    <div className='field'>
      <label htmlFor={inputId} className='field_label'>
        {label}
        {param.required && <span aria-hidden='true'> *</span>}
      </label>
      <input
        ref={inputRef}
        id={inputId}
        className='input'
        type='text'
        inputMode={param.type === 'number' ? 'decimal' : undefined}
        value={text}
        aria-required={param.required}
        aria-describedby={hintId}
        onChange={(e) => onChange(toConfigValue(param, e.target.value))}
      />
      {keyPaths.length > 0 && (
        <div className='keypath'>
          <div className='field keypath_field'>
            <label htmlFor={pickerId} className='field_hint'>
              {t('builder.keyPath.label', { name: label })}
            </label>
            <select
              id={pickerId}
              className='input'
              value={picked}
              onChange={(e) => setPicked(e.target.value)}
            >
              <option value=''>{t('builder.keyPath.choose')}</option>
              {groups.map((group) => (
                <optgroup key={group} label={group}>
                  {keyPaths
                    .filter((option) => option.node === group)
                    .map((option) => (
                      <option key={option.path} value={option.path}>
                        {option.key}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
          <button
            type='button'
            className='btn btn-ghost'
            disabled={picked === ''}
            onClick={insertKeyPath}
          >
            {t('builder.keyPath.insert')}
          </button>
        </div>
      )}
      <p id={hintId} className='field_hint'>
        {description}
      </p>
    </div>
  );
}
