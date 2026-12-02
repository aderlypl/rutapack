import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/domain/**', 'src/application/**', 'src/api/**', 'src/infrastructure/**'],
      exclude: ['src/api/server.ts', 'src/demo.ts', '**/*.d.ts'],
      reporter: ['text', 'html'],
      // El pipeline de CI falla si la cobertura baja de estos mínimos.
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
