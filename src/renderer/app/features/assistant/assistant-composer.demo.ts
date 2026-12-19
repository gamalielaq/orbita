import type { AssistantAgent, AssistantAgentRequest, AssistantSelection } from './assistant-composer.types';

/** Local design fixtures, independent of the real CLI launcher and its catalog. */
export const DEMO_ASSISTANT_AGENTS: readonly AssistantAgent[] = [
  { id: 'claude-code', name: 'Claude Code', models: [
    { id: 'claude-sonnet', name: 'Claude 3.7 Sonnet', description: 'Razonamiento y código' },
    { id: 'claude-haiku', name: 'Claude 3.5 Haiku', description: 'Respuestas rápidas' },
  ] },
  { id: 'codex', name: 'Codex', models: [
    { id: 'codex-o3-mini', name: 'o3-mini', description: 'Razonamiento para desarrollo' },
    { id: 'codex-gpt-4.1', name: 'GPT-4.1', description: 'Código y contexto amplio' },
  ] },
  { id: 'opencode', name: 'OpenCode', models: [
    { id: 'deepseek-r1', name: 'DeepSeek R1', description: 'Razonamiento abierto · 128k' },
    { id: 'qwen-2.5-coder', name: 'Qwen 2.5 Coder 32B', description: 'Refactorización rápida' },
    { id: 'glm-4.5-air', name: 'GLM-4.5 Air', description: 'Baja latencia · Streaming' },
  ] },
  { id: 'pi', name: 'Pi', models: [
    { id: 'pi-gemini-flash', name: 'Gemini 2.5 Flash', description: 'Exploración y prototipos' },
    { id: 'pi-llama', name: 'Llama 3.3', description: 'Asistencia de código' },
  ] },
];

export const DEMO_ASSISTANT_SELECTION: AssistantSelection = { agentId: 'opencode', modelId: 'deepseek-r1' };

export function createDemoAssistantAgent(request: AssistantAgentRequest): AssistantAgent {
  const id = `demo-${crypto.randomUUID()}`;
  return { id, name: request.name, models: [{ id: `${id}-model`, name: request.modelName, description: 'Modelo de demostración añadido localmente' }] };
}
