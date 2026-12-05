import assert from 'node:assert/strict';
import test from 'node:test';
import { animations, blocks, byId, colour, parsed, read, sheet, styles, within } from '../public/svg.mjs';

const levels = ['level-0', 'level-1', 'level-2', 'level-3'];
const residencies = ['visitor', 'temp', 'permanent', 'citizen', 'founder'];
const art = path => parsed(path, read(path));
const alpha = value => value?.endsWith('%') ? Number.parseFloat(value) / 100 : Number(value ?? 1);

function strokeAtRest(element) {
  let stroke;
  let strokeOpacity;
  let opacity = 1;
  for (let part = element; part; part = part.parent) {
    stroke ??= part.attributes.get('stroke');
    strokeOpacity ??= part.attributes.get('stroke-opacity');
    opacity *= alpha(part.attributes.get('opacity'));
  }
  assert.match(stroke ?? '', /^#[0-9a-f]{3,8}$/i);
  const hex = stroke.slice(1);
  const channel = hex.length === 4 ? hex[3] + hex[3] : hex.length === 8 ? hex.slice(6) : 'ff';
  return [colour(hex), opacity * alpha(strokeOpacity) * Number.parseInt(channel, 16) / 255];
}

test('level n lights exactly its lowest n steps and keeps the other steps dim at rest', () => {
  const still = byId(art('reference/level-2.svg').elements);
  const lit = strokeAtRest(still.get('step-1'));
  const dim = strokeAtRest(still.get('step-3'));
  for (const [level, name] of levels.entries()) {
    const parts = byId(art('site/art/levels/' + name + '.svg').elements);
    for (let n = 1; n <= 3; n += 1) {
      assert.deepEqual(strokeAtRest(parts.get('step-' + n)), n <= level ? lit : dim, name + ', step ' + n);
    }
  }
});

test('the still compass keeps its four marks, two needle halves and centre pin', () => {
  const shapes = (elements, id) => {
    const group = byId(elements).get(id);
    return elements.filter(part => within(part, group) && ['path', 'circle'].includes(part.name)).map(part => {
      const attributes = part.attributes;
      if (part.name === 'circle') return ['circle', ...['cx', 'cy', 'r'].map(key => Number(attributes.get(key)))];
      const tokens = attributes.get('d').match(/[+-]?(?:\d*\.?\d+)(?:e[+-]?\d+)?|[a-z]/gi);
      return ['path', ...tokens.map(token => /^[a-z]$/i.test(token) ? token : Number(token))];
    });
  };
  const still = art('reference/visitor.svg').elements;
  const icon = art('site/art/residency/visitor.svg').elements;
  for (const id of ['ring', 'needle']) {
    assert.deepEqual(shapes(icon, id), shapes(still, id), id);
  }
});

// Only animation and animation-name select a timeline. Keep !important and source order for the motion override.
function nameRules(css) {
  const rules = [];
  for (const { head, body } of blocks(css)) {
    if (/^@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)$/i.test(head)) rules.push(...nameRules(body));
    else if (!head.startsWith('@')) {
      const selectors = head.split(',').map(selector => selector.trim().replace(/\s+/g, ' '));
      for (const declaration of body.split(';')) {
        const match = /^\s*animation(?:-name)?\s*:\s*(.*?)\s*(!\s*important)?\s*$/is.exec(declaration);
        if (match) rules.push({ selectors, value: match[1].trim().toLowerCase(), important: Boolean(match[2]) });
      }
    }
  }
  return rules;
}

for (const path of [
  ...levels.map(name => 'site/art/levels/' + name + '.svg'),
  ...residencies.map(name => 'site/art/residency/' + name + '.svg'),
]) {
  test(path + ' cancels its active timelines under reduced motion', () => {
    const css = styles(read(path));
    const active = sheet(css).rules.filter(rule => animations(rule.decls).length);
    const rules = nameRules(css);
    assert.ok(active.length > 0);
    for (const selector of new Set(active.flatMap(rule => rule.selectors))) {
      let priority = -1;
      let name;
      for (const rule of rules) {
        const exact = rule.selectors.includes(selector);
        if (!exact && !rule.selectors.includes('*')) continue;
        const weight = (rule.important ? 2 : 0) + (exact ? 1 : 0);
        if (weight >= priority) {
          priority = weight;
          name = rule.value;
        }
      }
      assert.equal(name, 'none', selector + ' would still animate');
    }
  });
}
