import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      MONGO: 'mongodb://127.0.0.1:27017/vitest',
      JWT_SECRET: 'vitest-jwt-secret',
    },
  },
});
