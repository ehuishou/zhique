import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db } from '@storage/db'
import { DEMO_USER_ID } from '@storage/seed'
export async function readLearningData(){
 const [materials,chunks,nodes,edges,items,attempts,diagnoses,mastery,plans,events]=await Promise.all([db.materials.toArray(),db.chunks.toArray(),db.nodes.toArray(),db.edges.toArray(),db.items.toArray(),db.attempts.where('userId').equals(DEMO_USER_ID).toArray(),db.diagnoses.toArray(),db.mastery.where('userId').equals(DEMO_USER_ID).toArray(),db.plans.where('userId').equals(DEMO_USER_ID).toArray(),db.events.where('userId').equals(DEMO_USER_ID).toArray()])
 return {materials,chunks,nodes,edges,items,attempts,diagnoses,mastery,plans,events:events.sort((a,b)=>a.ts-b.ts)}
}
export function useLearningData(){
 const [data,setData]=useState<Awaited<ReturnType<typeof readLearningData>>>({materials:[],chunks:[],nodes:[],edges:[],items:[],attempts:[],diagnoses:[],mastery:[],plans:[],events:[]})
 const [error,setError]=useState(''),[loading,setLoading]=useState(true)
 useEffect(()=>{const sub=liveQuery(readLearningData).subscribe({next:value=>{setData(value);setLoading(false)},error:e=>{setError(`无法读取本机数据库：${String(e)}`);setLoading(false)}});return()=>sub.unsubscribe()},[])
 const source=(ids:string[])=>ids.map(id=>{const c=data.chunks.find(x=>x.id===id);return c?`${data.materials.find(m=>m.id===c.materialId)?.filename??'资料'} · 第 ${c.pageNo} 页`:'出处已不可用'}).join('；')
 return {...data,error,loading,source}
}
