export const themes = [
  { name: 'Classic Cream', backgroundColor: '#F7EFE3', textColor: '#69422C', descriptionColor: '#67574A', buttonColor: '#78482E', buttonTextColor: '#FFFFFF' },
  { name: 'Royal Brown', backgroundColor: '#4A2D20', textColor: '#F5D6A2', descriptionColor: '#F7EFE3', buttonColor: '#E7C78C', buttonTextColor: '#392318' },
];
export const themeFields = ['backgroundColor','textColor','descriptionColor','buttonColor','buttonTextColor'];
export const matchTheme = (popup) => themes.find((theme) => themeFields.every((key) => String(popup[key] || '').toLowerCase() === theme[key].toLowerCase()));
export const colorsForTheme = (theme) => Object.fromEntries(themeFields.map((key) => [key,theme[key]]));
