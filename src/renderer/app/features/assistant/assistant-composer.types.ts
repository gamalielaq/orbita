export interface AssistantModel {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export interface AssistantAgent {
  readonly id: string;
  readonly name: string;
  readonly models: readonly AssistantModel[];
  readonly modelsState?: 'idle' | 'loading' | 'ready' | 'error';
  readonly modelsMessage?: string;
  readonly demonstration?: boolean;
  readonly availability?: string;
}

export interface AssistantSelection {
  readonly agentId: string;
  readonly modelId: string;
}

export interface AssistantSubmission {
  readonly text: string;
  readonly selection: AssistantSelection;
}

export interface AssistantAgentRequest {
  readonly name: string;
  readonly modelName: string;
}
