import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { CatalogueService } from '../../api/catalogue';
import {
  CATALOGUE_KEYS,
  type BuilderNode,
  type BuilderNodeData,
} from './nodesTypes';
import { ParamField } from './paramsFields';
import type { Edge } from '@xyflow/react';
import { availableKeyPaths } from './keyPaths';

const TITLE_KEYS = {
  action: 'builder.trigger',
  condition: 'builder.condition',
  reaction: 'builder.reaction',
} as const;

type NodePanelProps = {
  node: BuilderNode | undefined;
  nodes: BuilderNode[];
  edges: Edge[];
  catalogue: CatalogueService[];
  onChange: (id: string, data: BuilderNodeData) => void;
};

export function NodePanel({
  node,
  nodes,
  edges,
  catalogue,
  onChange,
}: NodePanelProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const selectId = useId();
  const hintId = useId();

  if (!node || !node.type) {
    return (
      <aside className='builder_panel'>
        <p className='text-muted'>{t('builder.panel.empty')}</p>
      </aside>
    );
  }

  const key = CATALOGUE_KEYS[node.type];
  const services = catalogue.filter((service) => service[key].length > 0);
  const { service, operation } = node.data;
  const value = service && operation ? `${service}:${operation}` : '';
  const selected = catalogue
    .find((s) => s.name === service)
    ?.[key].find((o) => o.name === operation);

  const { id, data } = node;
  const keyPaths = availableKeyPaths(id, nodes, edges, catalogue);
  function updateConfig(name: string, paramValue: unknown) {
    const config = { ...data.config };
    if (paramValue === undefined) {
      delete config[name];
    } else {
      config[name] = paramValue;
    }
    onChange(id, { ...data, config });
  }

  return (
    <aside className='builder_panel' aria-labelledby={titleId}>
      <h2 id={titleId}>{t(TITLE_KEYS[node.type])}</h2>

      {services.length === 0 ? (
        <p className='text-muted'>{t('builder.panel.noOperation')}</p>
      ) : (
        <>
          <div className='field'>
            <label htmlFor={selectId} className='field_label'>
              {t('builder.panel.operation')}
            </label>
            <select
              id={selectId}
              className='input'
              value={value}
              aria-describedby={selected ? hintId : undefined}
              onChange={(e) => {
                const [newService, newOperation] = e.target.value.split(':');
                onChange(id, {
                  ...data,
                  service: newService || null,
                  operation: newOperation || null,
                  config: {},
                });
              }}
            >
              <option value=''>{t('builder.panel.choose')}</option>
              {services.map((s) => (
                <optgroup key={s.name} label={s.name}>
                  {s[key].map((o) => (
                    <option key={o.name} value={`${s.name}:${o.name}`}>
                      {o.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            {selected && (
              <p id={hintId} className='field_hint'>
                {selected.description}
              </p>
            )}
          </div>
          {selected && selected.params.length > 0 && (
            <fieldset className='builder_params'>
              <legend className='field_label'>
                {t('builder.panel.params')}
              </legend>
              {selected.params.some((p) => p.required) && (
                <p className='field_hint'>{t('builder.panel.requiredHint')}</p>
              )}
              {selected.params.map((param) => (
                <ParamField
                  keyPaths={keyPaths}
                  key={param.name}
                  param={param}
                  value={node.data.config[param.name]}
                  onChange={(paramValue) =>
                    updateConfig(param.name, paramValue)
                  }
                />
              ))}
            </fieldset>
          )}
        </>
      )}
    </aside>
  );
}
