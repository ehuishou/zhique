import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import prettier from 'eslint-config-prettier'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const toPosix = (p) => p.replaceAll('\\', '/')

const LAYER_DEPS = {
  core: ['core'],
  storage: ['core', 'storage'],
  llm: ['core', 'llm', 'storage'],
  agents: ['core', 'llm', 'agents', 'storage'],
  ingest: ['core', 'ingest'],
  fixtures: ['core', 'fixtures', 'storage'],
  services: ['core', 'llm', 'storage', 'agents', 'ingest', 'fixtures', 'services'],
  features: ['core', 'llm', 'storage', 'agents', 'fixtures', 'services', 'features'],
  app: ['core', 'llm', 'storage', 'agents', 'ingest', 'fixtures', 'services', 'features', 'app'],
}

const ALIAS_TO_LAYER = {
  '@core': 'core',
  '@storage': 'storage',
  '@llm': 'llm',
  '@agents': 'agents',
  '@features': 'features',
  '@services': 'services',
}

function layerOf(filename) {
  const rel = toPosix(path.relative(rootDir, filename))
  if (rel === 'src/main.tsx') return 'app'
  const m = rel.match(/^src\/([a-z]+)\//)
  return m && LAYER_DEPS[m[1]] ? m[1] : null
}

function featureDirOf(filename) {
  const rel = toPosix(path.relative(rootDir, filename))
  const m = rel.match(/^src\/features\/([^/]+)\//)
  return m ? m[1] : null
}

const layerImportsRule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      forbidden: '违反依赖方向（见 CONVENTIONS.md）：{{from}} 层不允许 import {{to}} 层',
      crossFeature: 'features 之间禁止互相 import（见 CONVENTIONS.md）：{{from}} -> {{to}}',
      noExternal: 'src/core/ 零依赖：禁止 import 任何第三方包（{{to}}）',
    },
  },
  create(context) {
    const filename = context.filename
    const fromLayer = layerOf(filename)
    if (!fromLayer) return {}
    const allowed = LAYER_DEPS[fromLayer]

    const reportCrossFeature = (node, toFeature) => {
      const fromFeature = featureDirOf(filename)
      if (fromFeature && toFeature && fromFeature !== toFeature) {
        context.report({
          node,
          messageId: 'crossFeature',
          data: { from: fromFeature, to: toFeature },
        })
      }
    }

    const checkSource = (sourceNode) => {
      const source = sourceNode.value
      if (typeof source !== 'string') return

      if (source.startsWith('@')) {
        const layer = ALIAS_TO_LAYER[source] ?? ALIAS_TO_LAYER[source.split('/')[0]]
        if (!layer) {
          if (fromLayer === 'core')
            context.report({ node: sourceNode, messageId: 'noExternal', data: { to: source } })
          return
        }
        if (!allowed.includes(layer)) {
          context.report({
            node: sourceNode,
            messageId: 'forbidden',
            data: { from: fromLayer, to: layer },
          })
          return
        }
        if (fromLayer === 'features' && layer === 'features' && source.startsWith('@features/')) {
          reportCrossFeature(sourceNode, source.split('/')[1])
        }
        return
      }

      if (source.startsWith('.')) {
        const abs = path.resolve(path.dirname(filename), source)
        const layer = layerOf(abs)
        if (!layer) {
          if (fromLayer === 'core')
            context.report({ node: sourceNode, messageId: 'noExternal', data: { to: source } })
          return
        }
        if (!allowed.includes(layer)) {
          context.report({
            node: sourceNode,
            messageId: 'forbidden',
            data: { from: fromLayer, to: layer },
          })
          return
        }
        if (fromLayer === 'features' && layer === 'features') {
          reportCrossFeature(sourceNode, featureDirOf(abs))
        }
        return
      }

      if (fromLayer === 'core') {
        context.report({
          node: sourceNode,
          messageId: 'noExternal',
          data: { to: source },
        })
      }
    }

    return {
      ImportDeclaration: (node) => checkSource(node.source),
      ImportExpression: (node) => checkSource(node.source),
      ExportNamedDeclaration: (node) => {
        if (node.source) checkSource(node.source)
      },
      ExportAllDeclaration: (node) => checkSource(node.source),
    }
  },
}

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules', '.husky', '.verification'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', process: 'readonly' },
    },
  },
  {
    plugins: {
      knowledgeloop: { rules: { 'layer-imports': layerImportsRule } },
    },
    rules: { 'knowledgeloop/layer-imports': 'error' },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/llm/**', 'src/ingest/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'fetch 只允许出现在 src/llm/ 与 src/ingest/' },
      ],
    },
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'src/core/ 禁止 fetch' },
        { name: 'indexedDB', message: 'src/core/ 禁止 indexedDB' },
        { name: 'localStorage', message: 'src/core/ 禁止 localStorage' },
        { name: 'document', message: 'src/core/ 禁止 document' },
        { name: 'window', message: 'src/core/ 禁止 window' },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  prettier,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
)
