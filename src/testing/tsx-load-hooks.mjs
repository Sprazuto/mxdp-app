// ESM load hook for `node --test` — lets tests import .tsx components.
// Node's built-in type stripping removes TS annotations but cannot parse
// JSX; this hook transpiles ONLY .tsx files through the project's TypeScript
// devDependency (react-jsx emit, ESNext modules) and leaves every other
// specifier untouched so plain .ts keeps the fast strip-types path.
// Register it the same way as node-resolve-hooks.mjs:
//   import { register } from 'node:module'
//   register('../testing/tsx-load-hooks.mjs', import.meta.url)
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

export async function load(url, context, nextLoad) {
  if (!url.endsWith('.tsx')) return nextLoad(url, context)
  const filePath = fileURLToPath(url)
  const source = await readFile(filePath, 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: filePath,
  })
  return { format: 'module', source: outputText, shortCircuit: true }
}
