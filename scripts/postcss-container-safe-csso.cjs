const csso = require('postcss-csso');

// CSSO's prelude parser predates size-container queries. Preserve their exact
// conditions while still compressing declarations and all other stylesheet rules.
module.exports = Object.assign((options = {}) => ({
  postcssPlugin: 'thinkway-container-safe-csso',
  OnceExit(root, helpers) {
    // CSSO also predates native nesting. Leave nested sheets to Next's final
    // Lightning CSS minifier, which understands their selector scope.
    let hasNesting = false;
    root.walkRules((rule) => {
      if (rule.parent?.type === 'rule' || rule.selector.includes('&')) hasNesting = true;
    });
    if (hasNesting) return;
    const conditions = new Map();
    root.walkAtRules('container', (rule) => {
      const key = `thinkway-container-query-${conditions.size}`;
      conditions.set(key, rule.params);
      rule.params = key;
    });
    csso(options).OnceExit(root, helpers);
    helpers.result.root.walkAtRules('container', (rule) => {
      if (conditions.has(rule.params)) rule.params = conditions.get(rule.params);
    });
  },
}), { postcss: true });
