export const poemThemes = {
  clay: 'Clay',
  lilac: 'Lilac',
  honey: 'Honey',
  moss: 'Moss',
  midnight: 'Midnight'
};

export function poemTheme(value) {
  return Object.hasOwn(poemThemes, value) ? value : 'clay';
}
