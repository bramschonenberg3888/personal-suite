import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Personal Suite',
    short_name: 'Suite',
    description: 'Register hours, track revenue and costs',
    // /start sends the installed app to the page chosen in Settings (default /hours)
    start_url: '/start',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#2563eb',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
    shortcuts: [
      {
        name: 'Quick capture',
        short_name: 'Capture',
        description: 'Add a task from one line of text',
        url: '/capture?mode=task',
      },
      {
        name: 'New note',
        short_name: 'Note',
        description: 'Jot down a note',
        url: '/capture?mode=note',
      },
    ],
    // Android share sheet: title, text and url arrive as query parameters on /capture
    share_target: {
      action: '/capture',
      method: 'GET',
      params: { title: 'title', text: 'text', url: 'url' },
    },
  };
}
