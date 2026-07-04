/**
 * Ambient stub for the `mediasoup` module so this package TYPE-CHECKS without the native package
 * installed (the plan mandates mocking mediasoup "where a real worker is unavailable in CI", and the
 * worker only compiles inside the Docker build). `worker.ts` `await import('mediasoup')`s and casts the
 * result to its own narrow structural type, so no real mediasoup types are needed here — this ambient
 * `any` module just satisfies the module resolver. When mediasoup IS installed (in the runtime image),
 * its own bundled types are more specific but the dynamic-import cast in `worker.ts` is unaffected.
 */
declare module 'mediasoup' {
  // Intentionally untyped: the real API is accessed only through the structural cast in worker.ts.
  const mediasoup: unknown;
  export = mediasoup;
}
