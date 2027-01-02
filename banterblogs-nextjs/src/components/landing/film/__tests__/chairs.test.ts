import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { assemblies, packAssemblies, setDetail, translate } from '../kit';
import { addChair } from '../machines/jarvisConsole/chair';

// The operators' chairs on the bridge, which are seen from behind.

/** the points of a chair at the origin, by what they are made of */
function chair(): Map<string, THREE.Vector3[]> {
  setDetail(1);
  const { body } = assemblies('body');
  addChair(body, translate(0, 0, 0));
  return new Map(
    packAssemblies({ body }).map(({ material, position }) => [
      material,
      Array.from({ length: position.length / 3 }, (_, i) => new THREE.Vector3().fromArray(position, i * 3)),
    ]),
  );
}
const most = (values: number[]) => Math.max(...values);
const least = (values: number[]) => Math.min(...values);

describe("an operator's chair", () => {
  const parts = chair();
  const of = (material: string) => {
    const points = parts.get(material);
    if (!points) throw new Error(`nothing of ${material}`);
    return points;
  };
  const all = [...parts.values()].flat();
  /** how far from its axis what is lower than this reaches, in every direction */
  const footprint = (under: number) => {
    const reach = Array<number>(12).fill(0);
    for (const { x, y, z } of all) {
      if (y > under) continue;
      const way = Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 11.999);
      reach[way] = Math.max(reach[way], Math.hypot(x, z));
    }
    return reach;
  };

  it('stands on the floor on a round foot', () => {
    expect(Math.abs(least(all.map(({ y }) => y)))).toBeLessThan(1e-3);
    const reach = footprint(0.006);
    expect(least(reach)).toBeGreaterThan(0.1);
    expect(most(reach) / least(reach)).toBeLessThan(1.03);
  });

  it('has a gap between the foot and the seat, where only the post is', () => {
    const post = all.filter(({ y }) => y > 0.06 && y < 0.1);
    expect(most(post.map(({ x, z }) => Math.hypot(x, z)))).toBeLessThan(0.03);
  });

  it('has a back that is bent about whoever sits in it, broad at the shoulders and narrow at the head', () => {
    const back = of('skin');
    const band = (from: number, to: number) => back.filter(({ y }) => y > from && y < to);
    const width = (points: THREE.Vector3[]) => most(points.map(({ x }) => x)) - least(points.map(({ x }) => x));
    const [waist, shoulders, head] = [band(0.15, 0.17), band(0.29, 0.32), band(0.39, 0.41)];
    expect(width(shoulders)).toBeGreaterThan(1.3 * width(waist));
    expect(width(shoulders)).toBeGreaterThan(1.4 * width(head));
    // its sides are in front of its middle: the sitter faces -Z
    const front = (points: THREE.Vector3[]) => least(points.map(({ z }) => z));
    const isSide = ({ x }: THREE.Vector3) => Math.abs(x) > 0.09;
    const isMiddle = ({ x }: THREE.Vector3) => Math.abs(x) < 0.02;
    expect(front(shoulders.filter(isSide))).toBeLessThan(front(shoulders.filter(isMiddle)) - 0.02);
  });

  it('has a welt that sticks out all along the edge of the back, for the light to catch', () => {
    const [welt, back] = [of('paint'), of('skin')];
    for (const y of [0.2, 0.25, 0.3, 0.35, 0.4]) {
      const edge = (points: THREE.Vector3[]) => most(points.filter((point) => Math.abs(point.y - y) < 0.012).map(({ x }) => x));
      expect(edge(welt), `at ${y}`).toBeGreaterThan(edge(back));
    }
  });
});
