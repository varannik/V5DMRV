import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/isometric/**/*.test.js', 'tests/monitoring/**/*.test.js'],
    env: {
      ISOMETRIC_MOCK_STRICT_VALIDATE: 'true',
      NODE_ENV: 'test',
    },
  },
});
