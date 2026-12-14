// Embed the fixed artwork so even the map and agent selected from a private
// export never become network requests. Unknown names have no URL.
const art = import.meta.glob<string>(['../public/maps/*.png', '../public/agents/*.webp'], {
  import: 'default',
  eager: true,
  query: '?inline',
})
export const portrait = (agent: string) => art['../public/agents/' + agent.replace('/', '') + '.webp']
export const radar = (name: string, suffix = '') => art['../public/maps/' + name + suffix + '.png']
