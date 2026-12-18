export function portalForPath(pathname) {
  const route = pathname.replace(/\/$/, '').slice(1)
  return route === 'parents' ? 'parent' : ['teacher','parent','student'].includes(route) ? route : 'admin'
}
