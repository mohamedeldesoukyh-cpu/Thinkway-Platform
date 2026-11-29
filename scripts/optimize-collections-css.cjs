const postcss = require('postcss');

// Keep the final declaration for each exact top-level selector/property pair.
// Conditional rules stay untouched. This preserves cascade order and specificity.
module.exports = function optimizeCollectionsCss(text) {
  const root = postcss.parse(text), seen = new Map(), hiddenPseudos = new Set();
  for (const rule of [...root.nodes].reverse()) {
    if (rule.type !== 'rule') continue;
    if (rule.selectors.every(selector => hiddenPseudos.has(selector))) {
      rule.remove();
      continue;
    }
    if (rule.nodes.some(node => node.type === 'decl' && node.prop === 'display' && node.value === 'none')) {
      for (const selector of rule.selectors) if (/::(?:before|after)$/.test(selector)) hiddenPseudos.add(selector);
    }
    const properties = seen.get(rule.selector) || new Set();
    for (const decl of [...rule.nodes].reverse()) {
      if (decl.type !== 'decl') continue;
      const key = decl.prop + '|' + Boolean(decl.important);
      if (properties.has(key)) decl.remove();
      else properties.add(key);
    }
    seen.set(rule.selector, properties);
    if (!rule.nodes.length) rule.remove();
  }
  return root.toString();
};
