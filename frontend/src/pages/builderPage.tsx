import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Background,
  Controls,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function BuilderPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('builder.title'));
  const [nodes] = useState<Node[]>([
    {
      id: crypto.randomUUID(),
      type: 'input',
      position: { x: 0, y: 0 },
      data: { label: t('builder.trigger') },
    },
  ]);
  const [edges] = useState<Edge[]>([]);

  return (
    <div>
      <header className='page-header'>
        <div className='page-header_title'>
          <h1>{t('builder.title')}</h1>
          <p>
            <Link to='/workflows'>{t('builder.back')}</Link>
          </p>
        </div>
      </header>

      <div className='builder_canvas'>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          fitView
          aria-label={t('builder.canvasLabel')}
        >
          <Background />
          <Controls />
        </ReactFlow>
      </div>
    </div>
  );
}
