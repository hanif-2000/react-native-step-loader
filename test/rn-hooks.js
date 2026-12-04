// Node module hook for tests only: points "react-native" at a small stub,
// since React Native itself cannot run under Node.
export async function resolve(specifier, context, next) {
  if (specifier === 'react-native') {
    return { url: new URL('./rn-stub.js', import.meta.url).href, shortCircuit: true };
  }
  return next(specifier, context);
}
