import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

// Start calls this once per request on the server and once in the browser,
// so every request gets its own router instance.
export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
