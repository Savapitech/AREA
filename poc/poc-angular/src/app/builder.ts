import { Component, signal } from '@angular/core';
import { Connection, createEdges, createNodes, Vflow } from 'ngx-vflow';

@Component({
    selector: 'app-builder',
    imports: [Vflow],
    template: `<vflow view="auto" [nodes]="nodes" [edges]="edges()" (connect)="onConnect($event)" />`,
    styles: [':host { display: block; width: 100vw; height: 100vh; }'],
})
export class Builder {
    nodes = createNodes([
        { id: 'trigger', point: { x: 20, y: 120 }, type: 'default', text: 'Trigger : nouveau mail' },
        { id: 'cond', point: { x: 240, y: 120 }, type: 'default', text: 'Condition : expéditeur = prof ?' },
        { id: 'r1', point: { x: 460, y: 20 }, type: 'default', text: 'Réaction : message Discord' },
        { id: 'r2', point: { x: 460, y: 220 }, type: 'default', text: 'Réaction : archiver le mail' },
    ]);

    edges = signal(
        createEdges([
            { id: 'e1', source: 'trigger', target: 'cond' },
            { id: 'e2', source: 'cond', target: 'r1', edgeLabels: { center: { type: 'default', text: 'oui' } } },
            { id: 'e3', source: 'cond', target: 'r2', edgeLabels: { center: { type: 'default', text: 'non' } } },
        ]),
    );
    onConnect({ source, target }: Connection) {
        this.edges.update((eds) => [...eds, ...createEdges([{ id: `${source}->${target}`, source, target }])]);
    }
}