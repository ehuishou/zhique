import { uuid } from '@core/utils'
import { db } from './db'
import type {
  Chunk,
  DomainEvent,
  Item,
  KnowledgeEdge,
  KnowledgeNode,
  Mastery,
  Material,
} from './types'

export const COURSE_ID = 'course-db-principles'
export const DEMO_USER_ID = 'local'
const SEED_TS = 1733500000000

const material: Material = {
  id: 'material-db-01',
  courseId: COURSE_ID,
  kind: 'slides',
  filename: '数据库原理-第01讲-关系模型与索引.pdf',
  pages: 8,
  status: 'ready',
  uploadedAt: SEED_TS,
}

const chunkTexts: [number, string, number][] = [
  [1, '课程导论：介绍数据库系统的基本概念、发展历程，以及本课程的学习目标与考核方式。', 96],
  [2, '关系模型：关系、元组、属性与码。关系是元组的集合；候选码是能唯一标识元组且不含多余属性的最小属性集。', 128],
  [3, '关系代数：选择 sigma、投影 pi、连接等运算。选择按条件筛选元组，投影取列去重，连接合并两个关系的列。', 132],
  [4, '范式理论：函数依赖与 1NF、2NF、3NF。2NF 消除非主属性对码的部分依赖，3NF 进一步消除传递依赖。', 124],
  [5, '索引与 B+树：稠密索引为每个记录建索引项，稀疏索引只建部分；B+树所有记录存于叶节点且叶子间用链表相连。', 140],
  [6, '连接查询：内连接、外连接与自然连接。自然连接按同名属性等值连接并去掉重复列；外连接保留未匹配一侧的元组。', 136],
  [7, '事务与并发控制：ACID 特性、两阶段锁协议与四种隔离级别。2PL 保证可串行化但可能死锁；隔离级别决定并发异常。', 148],
  [8, '恢复与优化：WAL 先写日志原则、ARIES 三阶段恢复、基于代价的查询优化与连接顺序选择。', 118],
]

const chunks: Chunk[] = chunkTexts.map(([pageNo, text, tokenCount]) => ({
  id: `chunk-db-01-p${pageNo}`,
  materialId: material.id,
  pageNo,
  text,
  tokenCount,
}))

const nodes: KnowledgeNode[] = [
  {
    id: 'node-relational',
    courseId: COURSE_ID,
    name: '关系模型',
    desc: '关系、元组、属性、候选码与关系代数基础运算。',
    bloom: 'understand',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p2', 'chunk-db-01-p3'],
  },
  {
    id: 'node-normalization',
    courseId: COURSE_ID,
    name: '范式理论',
    desc: '函数依赖与 1NF/2NF/3NF 的判定与消除目标。',
    bloom: 'understand',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p4'],
  },
  {
    id: 'node-index',
    courseId: COURSE_ID,
    name: '索引',
    desc: '稠密索引、稀疏索引与聚簇索引的适用场景。',
    bloom: 'understand',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p5'],
  },
  {
    id: 'node-bptree',
    courseId: COURSE_ID,
    name: 'B+树',
    desc: 'B+树的结构、阶与高度，以及与 B 树的区别。',
    bloom: 'apply',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p5'],
  },
  {
    id: 'node-join',
    courseId: COURSE_ID,
    name: '连接查询',
    desc: '内连接、外连接、自然连接的语义与结果差异。',
    bloom: 'apply',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p6'],
  },
  {
    id: 'node-transaction',
    courseId: COURSE_ID,
    name: '事务与ACID',
    desc: '事务的原子性、一致性、隔离性与持久性。',
    bloom: 'understand',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
  {
    id: 'node-lock',
    courseId: COURSE_ID,
    name: '并发控制与锁',
    desc: '两阶段锁协议、死锁的预防与检测。',
    bloom: 'analyze',
    difficulty: 4,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
  {
    id: 'node-isolation',
    courseId: COURSE_ID,
    name: '隔离级别',
    desc: '四种隔离级别与脏读、不可重复读、幻读的对应关系。',
    bloom: 'analyze',
    difficulty: 4,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
  {
    id: 'node-optimization',
    courseId: COURSE_ID,
    name: '查询优化',
    desc: '基于代价的优化、统计信息与连接顺序选择。',
    bloom: 'analyze',
    difficulty: 4,
    sourceChunkIds: ['chunk-db-01-p8'],
  },
  {
    id: 'node-recovery',
    courseId: COURSE_ID,
    name: '故障恢复',
    desc: 'WAL 原则与 ARIES 三阶段恢复流程。',
    bloom: 'understand',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p8'],
  },
]

const edges: KnowledgeEdge[] = [
  {
    id: 'edge-001',
    courseId: COURSE_ID,
    src: 'node-relational',
    dst: 'node-normalization',
    type: 'prerequisite',
    weight: 1,
  },
  {
    id: 'edge-002',
    courseId: COURSE_ID,
    src: 'node-index',
    dst: 'node-bptree',
    type: 'prerequisite',
    weight: 1,
  },
  {
    id: 'edge-003',
    courseId: COURSE_ID,
    src: 'node-transaction',
    dst: 'node-isolation',
    type: 'prerequisite',
    weight: 1,
  },
  {
    id: 'edge-004',
    courseId: COURSE_ID,
    src: 'node-join',
    dst: 'node-optimization',
    type: 'prerequisite',
    weight: 1,
  },
  {
    id: 'edge-005',
    courseId: COURSE_ID,
    src: 'node-lock',
    dst: 'node-isolation',
    type: 'confusable',
    weight: 0.8,
  },
  {
    id: 'edge-006',
    courseId: COURSE_ID,
    src: 'node-recovery',
    dst: 'node-transaction',
    type: 'confusable',
    weight: 0.6,
  },
]

interface ItemSeed {
  id: string
  nodeIds: string[]
  kind: 'choice' | 'blank'
  stem: string
  options: string[]
  answer: string
  rubric: string
  difficulty: number
  sourceChunkIds: string[]
}

const itemSeeds: ItemSeed[] = [
  {
    id: 'item-db-001',
    nodeIds: ['node-relational'],
    kind: 'choice',
    stem: '关系代数中，σ（选择）运算的作用是什么？',
    options: [
      '从关系中选出满足条件的元组',
      '从关系中取出指定的属性列',
      '将两个关系按条件合并',
      '对关系中的元组排序',
    ],
    answer: '从关系中选出满足条件的元组',
    rubric: 'σ 是行方向的选择运算，按谓词筛选元组；取列是投影 π。',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p3'],
  },
  {
    id: 'item-db-002',
    nodeIds: ['node-normalization'],
    kind: 'choice',
    stem: '3NF 主要消除的是哪种依赖？',
    options: [
      '非主属性对主码的传递函数依赖',
      '非主属性对主码的部分函数依赖',
      '多值依赖',
      '连接依赖',
    ],
    answer: '非主属性对主码的传递函数依赖',
    rubric: '2NF 消除部分依赖，3NF 在此基础上消除传递依赖。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p4'],
  },
  {
    id: 'item-db-003',
    nodeIds: ['node-normalization'],
    kind: 'choice',
    stem: '若关系 R 存在非主属性对候选码的部分函数依赖，则 R 至多属于第几范式？',
    options: ['1NF', '2NF', '3NF', 'BCNF'],
    answer: '1NF',
    rubric: '存在部分依赖说明不满足 2NF，故至多是 1NF。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p4'],
  },
  {
    id: 'item-db-004',
    nodeIds: ['node-index'],
    kind: 'choice',
    stem: '关于稀疏索引，下列说法正确的是？',
    options: [
      '只为部分记录建立索引项，要求文件按排序码顺序存储',
      '为每一个记录都建立索引项',
      '索引项按键值散列存储',
      '只对主键生效',
    ],
    answer: '只为部分记录建立索引项，要求文件按排序码顺序存储',
    rubric: '稀疏索引靠顺序扫描定位块，因此要求数据文件有序。',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p5'],
  },
  {
    id: 'item-db-005',
    nodeIds: ['node-join'],
    kind: 'choice',
    stem: '自然连接与等值连接的区别在于？',
    options: [
      '自然连接按同名属性等值连接并去掉重复属性列',
      '自然连接不要求属性值相等',
      '等值连接保留重复列而自然连接不允许 NULL',
      '自然连接的结果一定是无损的',
    ],
    answer: '自然连接按同名属性等值连接并去掉重复属性列',
    rubric: '自然连接 = 同名属性等值连接 + 投影去重列。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p6'],
  },
  {
    id: 'item-db-006',
    nodeIds: ['node-join'],
    kind: 'choice',
    stem: 'R LEFT OUTER JOIN S 的结果集包含哪些内容？',
    options: [
      'R 的全部元组，S 中无匹配时相应列填 NULL',
      'R 与 S 的全部元组',
      '仅 R 与 S 都匹配的元组',
      'S 的全部元组，R 中无匹配时填 NULL',
    ],
    answer: 'R 的全部元组，S 中无匹配时相应列填 NULL',
    rubric: '左外连接保留左表全部行，右表缺失补 NULL。',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p6'],
  },
  {
    id: 'item-db-007',
    nodeIds: ['node-transaction'],
    kind: 'choice',
    stem: 'ACID 中的 I 表示什么？',
    options: ['隔离性', '原子性', '一致性', '持久性'],
    answer: '隔离性',
    rubric: 'A 原子性、C 一致性、I 隔离性、D 持久性。',
    difficulty: 1,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
  {
    id: 'item-db-008',
    nodeIds: ['node-lock'],
    kind: 'choice',
    stem: '两阶段锁协议（2PL）能够保证什么？',
    options: [
      '调度可串行化，但可能发生死锁',
      '调度可串行化且无死锁',
      '只避免死锁但不保证可串行化',
      '只保证隔离级别为 READ COMMITTED',
    ],
    answer: '调度可串行化，但可能发生死锁',
    rubric: '2PL 保证冲突可串行化，但锁的交叉申请可能成环导致死锁。',
    difficulty: 4,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
  {
    id: 'item-db-009',
    nodeIds: ['node-lock'],
    kind: 'choice',
    stem: '等待图（wait-for graph）主要用于？',
    options: ['死锁检测', '死锁预防', '查询优化', '日志恢复'],
    answer: '死锁检测',
    rubric: '等待图中出现环路即判定发生死锁。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
  {
    id: 'item-db-010',
    nodeIds: ['node-isolation'],
    kind: 'choice',
    stem: 'READ COMMITTED 隔离级别下仍可能出现的现象是？',
    options: ['不可重复读', '脏读', '丢失修改', '幻读由锁保证不出现'],
    answer: '不可重复读',
    rubric: 'READ COMMITTED 只防脏读，同一事务内两次读取可能不同（不可重复读）。',
    difficulty: 4,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
  {
    id: 'item-db-011',
    nodeIds: ['node-optimization'],
    kind: 'choice',
    stem: '基于代价的查询优化器选择执行计划的主要依据是？',
    options: [
      '数据字典中的统计信息估算各候选计划的代价',
      '规则的优先级顺序',
      '索引的字母序',
      'SQL 语句的长度',
    ],
    answer: '数据字典中的统计信息估算各候选计划的代价',
    rubric: 'CBO 依赖基数、选择性等统计信息估算 I/O 与 CPU 代价。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p8'],
  },
  {
    id: 'item-db-012',
    nodeIds: ['node-optimization'],
    kind: 'choice',
    stem: '连接 R 与 S 时若 |R| 远小于 |S|，通常的做法是？',
    options: [
      '以 R 作为构建侧（外表），扫描 S 做探测',
      '以 S 作为构建侧，扫描 R 做探测',
      '改为嵌套循环连接并交换内外层',
      '直接放弃使用索引',
    ],
    answer: '以 R 作为构建侧（外表），扫描 S 做探测',
    rubric: '小表建哈希表/做外表可最小化构建与探测开销。',
    difficulty: 4,
    sourceChunkIds: ['chunk-db-01-p8'],
  },
  {
    id: 'item-db-013',
    nodeIds: ['node-recovery'],
    kind: 'choice',
    stem: 'WAL（先写日志）原则要求？',
    options: [
      '日志先于对应的数据页写入稳定存储',
      '数据页先于日志写入',
      '日志与数据页同时写入',
      '只有提交时才写日志',
    ],
    answer: '日志先于对应的数据页写入稳定存储',
    rubric: '先写日志保证崩溃后既能重做也能反做。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p8'],
  },
  {
    id: 'item-db-014',
    nodeIds: ['node-recovery'],
    kind: 'choice',
    stem: 'ARIES 恢复算法三个阶段的正确顺序是？',
    options: [
      'Analysis → Redo → Undo',
      'Undo → Redo → Analysis',
      'Redo → Analysis → Undo',
      'Analysis → Undo → Redo',
    ],
    answer: 'Analysis → Redo → Undo',
    rubric: '先分析确定脏页与活跃事务，再重复历史（Redo），最后回滚未提交事务（Undo）。',
    difficulty: 4,
    sourceChunkIds: ['chunk-db-01-p8'],
  },
  {
    id: 'item-db-015',
    nodeIds: ['node-bptree'],
    kind: 'choice',
    stem: 'B+树与 B 树最重要的区别是？',
    options: [
      'B+树所有记录存于叶节点且叶子间用链表相连',
      'B+树的内部节点更大',
      'B+树不允许重复键',
      'B+树只能有一个根',
    ],
    answer: 'B+树所有记录存于叶节点且叶子间用链表相连',
    rubric: '叶子链表支持高效范围扫描，内部节点只存导航键。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p5'],
  },
  {
    id: 'item-db-016',
    nodeIds: ['node-relational'],
    kind: 'blank',
    stem: '能唯一标识一个元组且不含多余属性的最小属性集合称为____。',
    options: [],
    answer: '候选码（候选键）',
    rubric: '候选码的无冗余性（最小性）区别于超码。',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p2'],
  },
  {
    id: 'item-db-017',
    nodeIds: ['node-index'],
    kind: 'blank',
    stem: '使表中数据的物理存储顺序与索引键顺序一致的索引称为____索引。',
    options: [],
    answer: '聚簇（聚集）',
    rubric: '聚簇索引决定了表的物理存放顺序，一张表通常只有一个。',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p5'],
  },
  {
    id: 'item-db-018',
    nodeIds: ['node-bptree'],
    kind: 'blank',
    stem: 'm 阶 B+树中每个节点最多有____个孩子。',
    options: [],
    answer: 'm',
    rubric: '阶即最大分支数，内部节点孩子数不超过 m。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p5'],
  },
  {
    id: 'item-db-019',
    nodeIds: ['node-transaction'],
    kind: 'blank',
    stem: '事务的持久性通常由____日志保证。',
    options: [],
    answer: '重做（redo）',
    rubric: '提交后 redo 日志使已提交修改在崩溃后可重放。',
    difficulty: 2,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
  {
    id: 'item-db-020',
    nodeIds: ['node-isolation'],
    kind: 'blank',
    stem: 'SQL 标准中最高的事务隔离级别是____。',
    options: [],
    answer: 'SERIALIZABLE（可串行化）',
    rubric: '可串行化等价于串行执行，杜绝全部并发异常。',
    difficulty: 3,
    sourceChunkIds: ['chunk-db-01-p7'],
  },
]

const items: Item[] = itemSeeds.map((seed) => ({
  id: seed.id,
  courseId: COURSE_ID,
  nodeIds: seed.nodeIds,
  kind: seed.kind,
  stem: seed.stem,
  options: seed.options,
  answer: seed.answer,
  rubric: seed.rubric,
  difficulty: seed.difficulty,
  sourceChunkIds: seed.sourceChunkIds,
  verified: 'verified',
  createdAt: SEED_TS,
}))

const mastery: Mastery[] = nodes.map((node) => ({
  userId: DEMO_USER_ID,
  nodeId: node.id,
  theta: 0,
  alpha: 1,
  beta: 0,
  evidenceN: 0,
  lastSeen: 0,
  nextReview: 0,
  stability: 0,
}))

export interface SeedOptions {
  reset?: boolean
}

export async function seedDatabase(options: SeedOptions = {}): Promise<void> {
  if (options.reset) {
    await Promise.all(db.tables.map((table) => table.clear()))
  }
  await db.transaction('rw', db.tables, async () => {
    await db.materials.bulkPut([material])
    await db.chunks.bulkPut(chunks)
    await db.nodes.bulkPut(nodes)
    await db.edges.bulkPut(edges)
    await db.items.bulkPut(items)
    await db.mastery.bulkPut(mastery)
    const event: DomainEvent = {
      id: uuid(),
      userId: DEMO_USER_ID,
      type: 'seed_performed',
      payload: { reset: options.reset === true, courseId: COURSE_ID },
      ts: SEED_TS,
    }
    await db.events.put(event)
  })
}