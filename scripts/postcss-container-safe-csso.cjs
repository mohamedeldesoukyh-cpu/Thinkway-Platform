const csso = require('postcss-csso');

const path = require('node:path');

// Tailwind and its animation plugin generate these variables inside globals.css.
// Authored design tokens and variables consumed by application code keep their names.
const privateUtilities = `
  animation-delay animation-direction animation-duration animation-fill-mode animation-iteration-count
  backdrop-blur backdrop-brightness backdrop-contrast backdrop-grayscale backdrop-hue-rotate
  backdrop-invert backdrop-opacity backdrop-saturate backdrop-sepia blur
  border-style brightness content contrast divide-x-reverse
  divide-y-reverse drop-shadow drop-shadow-alpha drop-shadow-color drop-shadow-size
  duration enter-blur enter-opacity enter-rotate enter-scale
  enter-translate-x enter-translate-y exit-blur exit-opacity exit-rotate
  exit-scale exit-translate-x exit-translate-y font-weight gradient-from
  gradient-from-position gradient-position gradient-stops gradient-to gradient-to-position
  gradient-via gradient-via-position gradient-via-stops grayscale hue-rotate
  inset-ring-color inset-ring-shadow inset-shadow inset-shadow-alpha inset-shadow-color
  invert leading numeric-figure numeric-fraction numeric-spacing
  opacity ordinal outline-style ring-color ring-inset
  ring-offset-color ring-offset-shadow ring-offset-width rotate-x rotate-y
  rotate-z saturate scale-x scale-y scale-z
  scroll-snap-strictness scrollbar-thumb scrollbar-track sepia shadow
  shadow-alpha shadow-color skew-x skew-y slashed-zero
  space-y-reverse tracking translate-z
`.trim().split(/\s+/);
const utilityNames = new Map(privateUtilities.map((name, index) => ['--tw-' + name, '--_' + index.toString(36)]));
const privateProperty = /--tw-[\w-]+/g;
function compactUtilityNames(root) {
  const replaceName = (name) => utilityNames.get(name) ?? name;
  root.walkAtRules('property', (rule) => {
    rule.params = replaceName(rule.params);
  });
  root.walkDecls((rule) => {
    rule.prop = replaceName(rule.prop);
    if (rule.value.includes('--tw-')) rule.value = rule.value.replace(privateProperty, replaceName);
  });
}


// CSSO's prelude parser predates size-container queries. Preserve their exact
// conditions while still compressing declarations and all other stylesheet rules.
module.exports = Object.assign(({ scopeAliases = {}, ...options } = {}) => ({
  postcssPlugin: 'thinkway-container-safe-csso',
  OnceExit(root, helpers) {
    if (path.basename(root.source?.input.file || '') === 'globals.css') compactUtilityNames(root);
    // Keep public DOM classes for scripts and use their shorter aliases in bundled selectors.
    if (Object.keys(scopeAliases).length) {
      root.walkRules((rule) => {
        rule.selector = rule.selector.replace(/\.([\w-]+)/g, (selector, name) =>
          Object.hasOwn(scopeAliases, name) ? "." + scopeAliases[name] : selector
        );
      });
    }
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
