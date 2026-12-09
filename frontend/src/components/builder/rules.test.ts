import type { Edge } from '@xyflow/react';
import { describe, expect, test } from 'vitest';
import { canConnect } from './rules';

function link(source: string, target: string, sourceHandle?: string): Edge {
  return { id: `${source}-${target}`, source, target, sourceHandle };
}

describe('canConnect', () => {
  test('accepts a free node', () => {
    expect(canConnect(link('trigger', 'a'), [])).toBe(true);
  });

  test('refuses a node linked to itself', () => {
    expect(canConnect(link('a', 'a'), [])).toBe(false);
  });

  test('refuses branches that merge', () => {
    const edges = [link('condition', 'a', 'true')];

    expect(canConnect(link('condition', 'a', 'false'), edges)).toBe(false);
  });

  test('accepts one node on each branch, not two on the same', () => {
    const edges = [link('condition', 'a', 'true')];

    expect(canConnect(link('condition', 'b', 'false'), edges)).toBe(true);
    expect(canConnect(link('condition', 'b', 'true'), edges)).toBe(false);
  });

  test('refuses a cycle', () => {
    const edges = [link('a', 'b'), link('b', 'c')];

    expect(canConnect(link('c', 'a'), edges)).toBe(false);
  });
});
