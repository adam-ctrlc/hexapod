/** Colors of the load finish, from no load to full load, evenly spaced. */
export const LOAD_STOPS = [
  '#0a06b4',
  '#0b2fd0',
  '#0a86cf',
  '#04cfcf',
  '#04cc93',
  '#0cd31c',
  '#8bdc06',
  '#e8e000',
  '#e39206',
  '#e00b06',
] as const

export const LOAD_GRADIENT = `linear-gradient(to right, ${LOAD_STOPS.join(', ')})`
