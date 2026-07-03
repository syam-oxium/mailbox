import type { Config } from 'tailwindcss';
import groviaPreset from '@email-platform/ui/tailwind-preset';

const config: Config = {
  presets: [groviaPreset as unknown as Config],
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
};

export default config;
