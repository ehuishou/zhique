import { structuredCall } from '@llm/structured'
import type { GraphBuilderInput, GraphBuilderOutput } from './schema'
import { GRAPH_PROMPT } from './prompt'
export function parseGraph(raw:string,input:Pick<GraphBuilderInput,'chunks'|'courseId'>):GraphBuilderOutput{
 const value=JSON.parse(raw)
 if(!value||!Array.isArray(value.nodes)||!value.nodes.length||value.nodes.length>30||!Array.isArray(value.edges)||value.edges.length>100)throw Error('图谱格式无效')
 const sources=new Set(input.chunks.map(c=>c.id)),ids=new Map<string,string>()
 const nodes=value.nodes.map((n:Record<string,unknown>)=>{
  if(!n||typeof n.id!=='string'||ids.has(n.id)||typeof n.name!=='string'||!n.name.trim()||n.name.length>80||typeof n.desc!=='string'||!n.desc.trim()||n.desc.length>4000||!Array.isArray(n.sourceChunkIds)||!n.sourceChunkIds.length||!n.sourceChunkIds.every(id=>typeof id==='string'&&sources.has(id))||!Number.isInteger(n.difficulty)||Number(n.difficulty)<1||Number(n.difficulty)>5)throw Error('模型节点或出处无效')
  const id=`model-${n.sourceChunkIds.slice().sort().join('-')}-${n.name.trim()}`;ids.set(n.id,id)
  return {id,courseId:input.courseId,name:n.name.trim(),desc:n.desc.trim(),bloom:'understand' as const,difficulty:Number(n.difficulty),sourceChunkIds:n.sourceChunkIds as string[]}
 })
 const edges=value.edges.map((e:Record<string,unknown>)=>{
  if(!e||typeof e.src!=='string'||typeof e.dst!=='string'||!ids.has(e.src)||!ids.has(e.dst)||e.src===e.dst||!['prerequisite','contains','related','confusable'].includes(String(e.type)))throw Error('模型关系无效')
  const src=ids.get(e.src)!,dst=ids.get(e.dst)!
  return {id:`model-edge-${src}-${dst}-${e.type}`,courseId:input.courseId,src,dst,type:e.type as GraphBuilderOutput['edges'][number]['type'],weight:1}
 })
 return {nodes,edges}
}
export async function runGraphBuilder(input:GraphBuilderInput):Promise<GraphBuilderOutput>{
 if(!input.chunks.length)throw Error('请选择有文本的资料')
 if(input.chunks.some(c=>c.materialId!==input.materialId))throw Error('资料范围不匹配')
 if(input.chunks.reduce((sum,c)=>sum+c.text.length,0)>24000)throw Error('单次模型分析最多 24000 字，请分批选择资料页')
 return structuredCall({settings:input.settings,signal:input.signal,timeoutMs:60000,messages:[{role:'system',content:GRAPH_PROMPT},{role:'user',content:JSON.stringify(input.chunks.map(c=>({id:c.id,pageNo:c.pageNo,text:c.text})))}],parse:raw=>parseGraph(raw,input)})
}
