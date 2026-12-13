import type { Chunk, KnowledgeEdge, KnowledgeNode } from '@storage/types'
import type { LlmSettings } from '@llm/settings'
export interface GraphBuilderInput {materialId:string;chunks:Chunk[];courseId:string;settings:LlmSettings;signal?:AbortSignal}
export interface GraphBuilderOutput {nodes:KnowledgeNode[];edges:KnowledgeEdge[]}
