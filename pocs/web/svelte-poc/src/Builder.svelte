<script lang="ts">
    import {
        SvelteFlow,
        Background,
        Controls,
        type Node,
        type Edge,
    } from "@xyflow/svelte";
    import "@xyflow/svelte/style.css";

    let nodes = $state.raw<Node[]>([
        {
            id: "trigger",
            position: { x: 0, y: 0 },
            data: { label: "Trigger : nouveau mail" },
        },
        {
            id: "cond",
            position: { x: 0, y: 100 },
            data: { label: "Condition : expéditeur = prof ?" },
        },
        {
            id: "r1",
            position: { x: -150, y: 200 },
            data: { label: "Réaction : message Discord" },
        },
        {
            id: "r2",
            position: { x: 150, y: 200 },
            data: { label: "Réaction : archiver le mail" },
        },
    ]);

    let edges = $state.raw<Edge[]>([
        { id: "e1", source: "trigger", target: "cond" },
        { id: "e2", source: "cond", target: "r1", label: "oui" },
        { id: "e3", source: "cond", target: "r2", label: "non" },
    ]);
</script>

<div style="width: 100vw; height: 100vh;">
    <SvelteFlow bind:nodes bind:edges fitView>
        <Background />
        <Controls />
    </SvelteFlow>
</div>
