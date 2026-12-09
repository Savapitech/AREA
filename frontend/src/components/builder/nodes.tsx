import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import type { BuilderNode, BuilderNodeData } from './nodesTypes';

function NodeOperation({ data }: { data: BuilderNodeData }) {
  const { t } = useTranslation();

  if (!data.service || !data.operation) {
    return (
      <span className='builder-node_operation'>
        {t('builder.notConfigured')}
      </span>
    );
  }
  return (
    <span className='builder-node_operation'>
      {data.service} · {data.operation}
    </span>
  );
}

function NodeName({ data }: { data: BuilderNodeData }) {
  return <span className='builder-node_name'>{data.name}</span>;
}

export function TriggerNode({ data }: NodeProps<BuilderNode>) {
  const { t } = useTranslation();

  return (
    <div className='builder-node'>
      <span className='builder-node_title'>{t('builder.trigger')}</span>
      <NodeName data={data} />
      <NodeOperation data={data} />
      <Handle type='source' position={Position.Bottom} />
    </div>
  );
}

export function ConditionNode({ data }: NodeProps<BuilderNode>) {
  const { t } = useTranslation();

  return (
    <div className='builder-node'>
      <Handle type='target' position={Position.Top} />
      <span className='builder-node_title'>{t('builder.condition')}</span>
      <NodeName data={data} />
      <NodeOperation data={data} />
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

export function ReactionNode({ data }: NodeProps<BuilderNode>) {
  const { t } = useTranslation();

  return (
    <div className='builder-node'>
      <Handle type='target' position={Position.Top} />
      <span className='builder-node_title'>{t('builder.reaction')}</span>
      <NodeName data={data} />
      <NodeOperation data={data} />
      <Handle type='source' position={Position.Bottom} />
    </div>
  );
}
