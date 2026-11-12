// Shared layout safeguards for interactive controls styled as buttons.
// Keep explicit width/height and full-width variants in each screen stylesheet.
export const BUTTON_CONTAINER = {
  flexDirection: 'row',
  flexShrink: 0,
  alignItems: 'center',
  justifyContent: 'center',
};

export const BUTTON_LABEL = {
  flexShrink: 0,
  textAlign: 'center',
  includeFontPadding: false,
};
