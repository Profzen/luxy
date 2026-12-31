export const PRESET_COLORS = [
  { name: 'Noir', hex: '#1C1B19' },
  { name: 'Blanc', hex: '#F6F4EF' },
  { name: 'Sable', hex: '#D6C2A8' },
  { name: 'Espresso', hex: '#4E3629' },
  { name: 'Or Champagne', hex: '#C8A46B' },
  { name: 'Bleu Nuit', hex: '#1F304D' },
  { name: 'Argent', hex: '#B8BDC6' },
  { name: 'Vert Forêt', hex: '#2F4D3E' },
  { name: 'Bordeaux', hex: '#6E2630' },
  { name: 'Orange', hex: '#FF7A00' },
];

export const DEFAULT_WATCH_COLORS = PRESET_COLORS.slice(0, 6);
export const DEFAULT_SHOE_COLORS = [
  PRESET_COLORS[0],
  PRESET_COLORS[1],
  PRESET_COLORS[2],
  PRESET_COLORS[3],
  PRESET_COLORS[5],
  PRESET_COLORS[9],
];

export function getProductColors(product) {
  const saved = product?.specs?.colors;
  if (Array.isArray(saved) && saved.length > 0) {
    return saved.slice(0, 6);
  }
  return product?.category === 'montres' ? DEFAULT_WATCH_COLORS : DEFAULT_SHOE_COLORS;
}
