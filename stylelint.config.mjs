/** @type {import('stylelint').Config} */
export default {
  extends: ['stylelint-config-standard'],
  rules: {
    'selector-class-pattern':
      '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:__[a-z0-9]+(?:-[a-z0-9]+)*)?(?:--[a-z][a-zA-Z0-9]*(?:-[a-z0-9]+)*)?$',
    'media-feature-range-notation': 'prefix',
    'property-no-vendor-prefix': [true, { ignoreProperties: ['-webkit-user-select'] }],
    'declaration-block-no-redundant-longhand-properties': [true, { ignoreShorthands: ['padding'] }],
  },
  overrides: [
    {
      files: ['src/styles.css'],
      // TODO: Restore ordering checks when dialog, HUD and board styles are split.
      // Their unrelated selectors share terminal elements, producing false positives here.
      rules: { 'no-descending-specificity': null },
    },
  ],
}
