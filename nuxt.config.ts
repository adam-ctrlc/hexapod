import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',

  // Its floating button sits on top of the drive controls.
  devtools: { enabled: false },

  modules: ['shadcn-nuxt', '@nuxtjs/color-mode'],

  css: ['~/assets/css/main.css'],

  app: {
    head: {
      title: 'Hexapod',
      htmlAttrs: { lang: 'en' },
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
      meta: [
        {
          name: 'description',
          content: 'Drive a six-legged robot around a wooden floor with WASD or the arrow keys.',
        },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },

  routeRules: {
    // The page has no server data, so it is built once and served as a static file.
    '/': { prerender: true },
  },

  shadcn: {
    prefix: '',
    componentDir: '@/components/ui',
  },

  colorMode: {
    classSuffix: '',
    preference: 'system',
    fallback: 'light',
    storageKey: 'hexapod-theme',
  },

  typescript: {
    strict: true,
    tsConfig: {
      compilerOptions: {
        noUncheckedIndexedAccess: true,
        noImplicitOverride: true,
        noImplicitReturns: true,
        noFallthroughCasesInSwitch: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
      },
    },
  },

  vite: {
    plugins: [tailwindcss()],
    build: {
      // three.js alone is about 700 kB before gzip. It loads after the page shell.
      chunkSizeWarningLimit: 900,
    },
  },
})
