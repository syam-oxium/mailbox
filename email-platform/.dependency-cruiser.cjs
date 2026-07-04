/**
 * Dependency-direction enforcement for the hexagonal architecture (Doc-1 SYS-ARCH-002/003, §11.1).
 * The dependency rule: adapters -> application -> domain. The domain depends on nothing.
 * Modules talk only through packages/contracts; no module imports another module's internals.
 */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment:
        'Domain core must be pure: it may not import application, ports, or adapters (SYS-ARCH-003).',
      severity: 'error',
      from: { path: 'services/[^/]+/src/domain' },
      to: { path: 'services/[^/]+/src/(application|ports|adapters)' },
    },
    {
      name: 'domain-no-frameworks',
      comment: 'Domain core must be free of I/O and framework dependencies (SYS-ARCH-003).',
      severity: 'error',
      from: { path: 'services/[^/]+/src/domain' },
      to: {
        dependencyTypes: ['npm'],
        pathNot: ['node_modules/(zod|@email-platform/domain-core|@email-platform/contracts)'],
      },
    },
    {
      name: 'application-no-adapters',
      comment: 'Application may orchestrate domain + ports, but must not import adapters.',
      severity: 'error',
      from: { path: 'services/[^/]+/src/application' },
      to: { path: 'services/[^/]+/src/adapters' },
    },
    {
      name: 'no-cross-service-internals',
      comment:
        'A module must not import another module internals; cross-module talk is via packages/contracts ' +
        "or another service's PUBLIC package entry point (its src/index.ts) only (SYS-ARCH-002). E.g. the " +
        'huddle-sfu daemon imports @email-platform/huddle via services/huddle/src/index.ts — allowed — but ' +
        'never reaches into services/huddle/src/{domain,application,adapters,ports} directly.',
      severity: 'error',
      from: { path: 'services/([^/]+)/' },
      to: {
        path: 'services/([^/]+)/',
        // Same service: fine. Otherwise only the sibling's public barrel (src/index.ts) is allowed.
        pathNot: ['services/$1/', 'services/[^/]+/src/index\\.ts$'],
      },
    },
    {
      name: 'no-circular',
      comment: 'Circular dependencies are forbidden.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.base.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
    },
    includeOnly: '^(packages|services)/',
  },
};
