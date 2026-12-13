import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import PendingItemsPanel from './PendingItemsPanel'
import { uuid } from '@core/utils'
import { effectiveTheta } from '@core/kt'
import { pickItem } from '@core/policy'
import { recordAttempt, prerequisiteGraph } from '@services/learning'
import { useLearningData } from '@services/use-learning'
import type { Attempt, AttemptMode, Item } from '@storage/types'

function Question({item,mode,probeFor,source,onNext}:{item:Item;mode:AttemptMode;probeFor?:string;source:string;onNext:()=>void}){
 const [answer,setAnswer]=useState(''),[confidence,setConfidence]=useState(0.7),[revealed,setRevealed]=useState(false),[result,setResult]=useState<Attempt|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const [started]=useState(Date.now),[submissionId]=useState(uuid),guard=useRef(false),elapsed=useRef(0)
 async function submit(selfRated?:boolean){if(guard.current||result)return;guard.current=true;setBusy(true);setError('');try{const a=await recordAttempt({submissionId,itemId:item.id,answer,selfRated,confidence,mode,latencyMs:elapsed.current||Date.now()-started,probeFor});setResult(a)}catch(e){setError(e instanceof Error?e.message:String(e))}finally{guard.current=false;setBusy(false)}}
 const self=item.scoring==='self'
 return <article className="panel question"><span className="badge">{self?'来源回忆 · 自评证据':item.kind==='choice'?'单选 · 自动核对':'原文填空 · 精确匹配'}</span><h2>{item.stem}</h2><fieldset disabled={busy||!!result||revealed}><legend>你的答案</legend>{item.kind==='choice'?item.options.map((o,i)=><label className="answer-option" key={i}><input type="radio" name="choice" checked={answer===o} onChange={()=>setAnswer(o)}/>{String.fromCharCode(65+i)}. {o}</label>):<textarea aria-label="你的答案" placeholder="先回忆，再核对。" value={answer} onChange={e=>setAnswer(e.target.value)}/>}<label>作答信心 {Math.round(confidence*100)}%<input type="range" min="0" max="1" step="0.1" value={confidence} onChange={e=>setConfidence(Number(e.target.value))}/></label></fieldset>
 {!result&&(!self?<button disabled={busy||!answer.trim()} onClick={()=>void submit()}>{busy?'保存中…':'提交并核对'}</button>:!revealed?<button disabled={!answer.trim()} onClick={()=>{elapsed.current=Date.now()-started;setRevealed(true)}}>完成回忆，展开出处核对</button>:<><p className="notice">对照以下资料自评，不代表客观测验成绩。</p><div className="button-row"><button disabled={busy} onClick={()=>void submit(true)}>能准确回忆</button><button className="secondary" disabled={busy} onClick={()=>void submit(false)}>仍需复习</button></div></>)}
 {(revealed||result)&&<div className="answer-feedback"><h3>参考答案</h3><p>{item.answer}</p><p>{item.rubric}</p><small>{source}</small></div>}{error&&<p role="alert">{error}</p>}{result&&<><p role="status">{result.correct?'正确，已保存':'需要复习，已保存'}</p><button onClick={onNext}>下一题</button> <Link to="/diagnosis">查看诊断</Link> · <Link to="/plan">更新计划</Link></>}
 </article>
}
export default function PracticePage(){
 const data=useLearningData(),[params]=useSearchParams(),[used,setUsed]=useState<string[]>([]),[round,setRound]=useState(0)
 const nodeId=params.get('node')??'',probeFor=params.get('probe')??undefined,mode:AttemptMode=params.get('mode')==='diagnostic'?'diagnostic':'practice'
 const available=data.items.filter(i=>i.verified==='verified'&&(!nodeId||i.nodeIds.includes(nodeId)))
 // Freeze each question until Next; mastery changes must not replace an active answer.
 const chosen=useMemo(()=>{
  const snapshots=Object.fromEntries(data.mastery.map(m=>[m.nodeId,m])),graph=prerequisiteGraph(data.edges)
  const theta=Object.fromEntries(data.nodes.map(n=>[n.id,effectiveTheta(n.id,snapshots,Date.now(),graph)]))
  const choice=pickItem(available.map(i=>({id:i.id,nodeId:i.nodeIds[0],difficulty:i.difficulty-3,variantOf:i.variantOf})),theta,used.map(id=>({itemId:id})),round)
  return available.find(i=>i.id===choice?.id)??null
 // Query updates recompute only at a new question boundary; question data is immutable.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[data.loading,available.map(i=>i.id).join('|'),used,round,nodeId])
 return <section><h1>{mode==='diagnostic'?'诊断测验':'练习'}</h1><p className="page-intro">{nodeId?data.nodes.find(n=>n.id===nodeId)?.name:'按掌握情况选题'}{probeFor?' · 补充验证':''}</p>{data.error&&<p role="alert">{data.error}</p>}{data.loading?<p>读取题库…</p>:chosen?<Question key={`${chosen.id}-${round}-${probeFor}`} item={chosen} mode={mode} probeFor={probeFor} source={data.source(chosen.sourceChunkIds)} onNext={()=>setUsed([...used,chosen.id])}/>:<div className="panel"><h2>{available.length?'本轮已完成':'暂无已验证题目'}</h2><p>{available.length?`本轮已练 ${used.length} 题。前往诊断与计划，根据真实作答安排下一轮。`:'保存图谱会生成有出处的原文填空或自评回忆卡。'}</p>{available.length>0&&<button onClick={()=>{setUsed([]);setRound(round+1)}}>开始新一轮</button>} <Link to={available.length?'/diagnosis':'/graph'}>{available.length?'查看学习诊断':'构建图谱'}</Link></div>}<PendingItemsPanel /></section>
}
