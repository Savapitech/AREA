import { Handle, Position } from '@xyflow/react';
import { useTranslation } from 'react-i18next';

export function TriggerNode() {
  const { t } = useTranslation();

  return (
    <div className='builder-node'>
      <span className='builder-node_title'>{t('builder.trigger')}</span>
      <Handle type='source' position={Position.Bottom} />
    </div>
  );
}

export function ConditionNode() {
  const { t } = useTranslation();

  return (
    <div className='builder-node'>
      <Handle type='target' position={Position.Top} />
      <span className='builder-node_title'>{t('builder.condition')}</span>
      <div className='builder-node_branches'>
        <span>{t('builder.branchTrue')}</span>
        <span>{t('builder.branchFalse')}</span>
      </div>
      <Handle
        type='source'
        position={Position.Bottom}
        id='true'
        style={{ left: '25%' }}
      />
      <Handle
        type='source'
        position={Position.Bottom}
        id='false'
        style={{ left: '75%' }}
      />
    </div>
  );
}

export function ReactionNode() {
  const { t } = useTranslation();

  return (
    <div className='builder-node'>
      <Handle type='target' position={Position.Top} />
      <span className='builder-node_title'>{t('builder.reaction')}</span>
      <Handle type='source' position={Position.Bottom} />
    </div>
  );
}
