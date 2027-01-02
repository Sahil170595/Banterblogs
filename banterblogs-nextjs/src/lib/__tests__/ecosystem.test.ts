import { describe, expect, it } from 'vitest';
import { ACT_NAMES, CORE_LEDE, systemById } from '@/components/landing/actCopy';
import { ACTS } from '@/components/landing/acts';
import { CORE_ID, ECOSYSTEM_CORE, ECOSYSTEM_NODES, ECOSYSTEM_SYSTEMS, nodeById } from '../ecosystem';

// The ecosystem's nodes: the Chimera core and the nine repositories. The
// landing's acts and the /platform map both read their names and
// roles from here, so the two cannot drift.

describe('ecosystem nodes', () => {
  it('is the core plus the nine repositories, each id and name once', () => {
    expect(ECOSYSTEM_SYSTEMS).toHaveLength(9);
    expect(ECOSYSTEM_NODES).toHaveLength(10);
    expect(ECOSYSTEM_NODES[0].id).toBe(CORE_ID);
    expect(new Set(ECOSYSTEM_NODES.map((node) => node.id)).size).toBe(10);
    expect(new Set(ECOSYSTEM_NODES.map((node) => node.name)).size).toBe(10);
  });

  it('gives every node a one-line role and its languages', () => {
    for (const node of ECOSYSTEM_NODES) {
      expect(node.blurb.length, node.id).toBeGreaterThan(20);
      expect(node.blurb, node.id).not.toMatch(/\n/);
      expect(node.stack.length, node.id).toBeGreaterThan(0);
    }
  });

  it('finds a node by id and fails loudly on an unknown one', () => {
    expect(nodeById('echo').name).toBe('Echo');
    expect(nodeById(CORE_ID).name).toBe(ECOSYSTEM_CORE.name);
    expect(() => nodeById('nope' as never)).toThrow(/unknown node/);
  });
});

describe('the landing reads the same nodes', () => {
  it('tells these systems, each by the node itself, and the core by its own blurb', () => {
    const told = ACTS.flatMap(({ system }) => (system ? [systemById(system)] : []));
    expect(told).toHaveLength(ECOSYSTEM_SYSTEMS.length);
    for (const system of ECOSYSTEM_SYSTEMS) expect(told).toContain(system);
    expect(ACT_NAMES.chimera).toBe(ECOSYSTEM_CORE.name);
    expect(ECOSYSTEM_CORE.blurb.startsWith(CORE_LEDE.split(':')[0])).toBe(true);
  });

  it('adds nothing to a system but where its act is in the film', () => {
    const fields = ['caption', 'captionSide', 'from', 'id', 'rest', 'system', 'to'];
    for (const act of ACTS.filter(({ system }) => system)) expect(Object.keys(act).sort(), act.id).toEqual(fields);
  });
});
