import assert from 'node:assert/strict';
import test from 'node:test';
import { animations, byId, parsed, read, sheet, styles, within } from '../public/svg.mjs';

const names = ['first-task', 'first-bug', 'builder', 'bug-hunter', 'all-rounder', 'on-a-roll'];
const framePath = 'reference/badge-frame.svg';
const frame = parsed(framePath, read(framePath));
const frameParts = byId(frame.elements);

for (const name of names) {
  const path = 'site/art/badges/' + name + '.svg';

  test(name + ' keeps the reference drawing order and its definitions in place', () => {
    const { elements, root } = parsed(path, read(path));
    const shared = elements.filter(element => frameParts.has(element.attributes.get('id')));
    assert.deepEqual(shared.map(element => element.attributes.get('id')), [...frameParts.keys()]);
    for (const element of shared) {
      const original = frameParts.get(element.attributes.get('id'));
      if (original.parent === frame.root) assert.equal(element.parent, root);
      else assert.equal(element.parent.name, original.parent.name);
    }
  });

  test(name + ' inherits the glyph line weight, rounded ends and joins and has at most one fill accent', () => {
    const { elements } = parsed(path, read(path));
    const glyph = byId(elements).get('glyph');
    const inside = elements.filter(element => element !== glyph && within(element, glyph));
    const accents = [];
    for (const { name: tag, attributes } of inside) {
      assert.notEqual(tag, 'text');
      if (attributes.has('stroke-width')) assert.equal(Number(attributes.get('stroke-width')), 3);
      for (const style of ['stroke-linejoin', 'stroke-linecap']) {
        if (attributes.has(style)) assert.equal(attributes.get(style), 'round');
      }
      const fill = attributes.get('fill');
      if (fill && !['none', 'transparent'].includes(fill)) accents.push(fill);
    }
    assert.ok(accents.length <= 1, 'glyph has multiple filled elements');
  });

  test(name + ' holds each animated property still through the last third of the loop', () => {
    const css = sheet(styles(read(path)));
    const used = new Set(css.rules.flatMap(rule => animations(rule.decls)).map(animation => animation.name));
    assert.ok(used.size > 0);
    const tracks = new Map();
    for (const { selectors: [head, ...rest], decls } of css.frames) {
      const [, animation, first] = /^@keyframes\s+(\S+)\s+(.+)$/i.exec(head);
      if (!used.has(animation)) continue;
      for (const stop of [first, ...rest]) {
        const percent = stop === 'from' ? 0 : stop === 'to' ? 100 : Number.parseFloat(stop);
        for (const [property, value] of decls) {
          if (property === 'animation-timing-function') continue;
          const key = animation + ' ' + property;
          if (!tracks.has(key)) tracks.set(key, new Map());
          tracks.get(key).set(percent, value);
        }
      }
    }
    assert.ok(tracks.size > 0);
    for (const [track, values] of tracks) {
      const stops = [...values].sort(([a], [b]) => a - b);
      for (let index = 1; index < stops.length; index += 1) {
        const [percent, value] = stops[index];
        if (percent > 200 / 3) assert.equal(value, stops[index - 1][1], track + ' still changes at ' + percent + '%');
      }
    }
  });
}

test('reduced motion stops each animated selector at the same specificity', () => {
  for (const name of names) {
    const css = sheet(styles(read('site/art/badges/' + name + '.svg')));
    const stopsAnimation = ([key, value]) => key === 'animation' && value === 'none';
    const stopped = css.reduced.filter(rule => rule.decls.some(stopsAnimation));
    const selectors = new Set(stopped.flatMap(rule => rule.selectors));
    for (const rule of css.rules.filter(rule => animations(rule.decls).length)) {
      for (const selector of rule.selectors) assert.ok(selectors.has(selector), name + ' still moves on ' + selector);
    }
  }
});
