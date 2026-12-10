const csso = require('postcss-csso');

// CSSO's prelude parser predates size-container queries. Preserve their exact
// conditions while still compressing declarations and all other stylesheet rules.
module.exports = Object.assign((options = {}) => ({
  postcssPlugin: 'thinkway-container-safe-csso',
  OnceExit(root, helpers) {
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
