import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dist = join(process.cwd(), 'dist')
const pattern = /\bsk-[A-Za-z0-9_-]+/

function walk(dir) {
  const hits = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      hits.push(...walk(full))
    } else {
      const m = readFileSync(full, 'utf8').match(pattern)
      if (m) hits.push(`${full}: [REDACTED]`)
    }
  }
  return hits
}

if (!existsSync(dist)) {
  console.error('check-secrets: dist 目录不存在，请先执行 pnpm build')
  process.exit(1)
}

const hits = walk(dist)
if (hits.length > 0) {
  console.error('check-secrets: 构建产物中发现疑似密钥字符串（sk- 开头）：')
  for (const h of hits) console.error(`  ${h}`)
  process.exit(1)
}
console.log('check-secrets: 构建产物未发现 sk- 开头的字符串')
