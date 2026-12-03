/**
 * Amazon Bedrock access for the server routes (server-side only).
 * The Amplify Bedrock integration injects BEDROCK_REGION and BEDROCK_MODEL_ID at deploy time and
 * grants the app's server code access to that one model. Locally, set both in .env and sign in
 * with the AWS CLI; credentials come from the standard Node.js provider chain.
 */
import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import { generateText, type ModelMessage } from 'ai';

export interface GenerateArgs {
  instructions: string;
  messages: ModelMessage[];
  maxOutputTokens: number;
  timeoutMs: number;
}

/** Returns the model's text. Throws on any failure (handlers map that to an error response). */
export type Generate = (args: GenerateArgs) => Promise<string>;

export interface BedrockEnv {
  BEDROCK_REGION?: string;
  BEDROCK_MODEL_ID?: string;
  /** Local fallback when no integration pins a model. */
  AI_MODEL_ID?: string;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super('AI service not configured');
  }
}

let cached: { key: string; generate: Generate } | null = null;

/** Builds (once per region/model) a Generate function backed by Bedrock. */
export function bedrockGenerate(env: BedrockEnv = process.env as BedrockEnv): Generate {
  const modelId = env.BEDROCK_MODEL_ID ?? env.AI_MODEL_ID;
  const region = env.BEDROCK_REGION;
  if (!modelId || !region) {
    return () => Promise.reject(new AiNotConfiguredError());
  }
  const key = `${region}|${modelId}`;
  if (cached?.key === key) return cached.generate;

  const bedrock = createAmazonBedrock({ region, credentialProvider: fromNodeProviderChain() });
  const model = bedrock(modelId);
  const generate: Generate = async ({ instructions, messages, maxOutputTokens, timeoutMs }) => {
    const { text } = await generateText({
      model,
      instructions,
      messages,
      maxOutputTokens,
      temperature: 0.4,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(timeoutMs),
    });
    return text;
  };
  cached = { key, generate };
  return generate;
}
