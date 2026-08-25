import { ChatOllama } from "@langchain/ollama";
import { z } from "zod";

/**
 * Initializes the model-agnostic LLM connection.
 * We prefer open-weight local models running on Ollama.
 * Temperature is strictly set to 0.1 to enforce analytical, repeatable logic.
 */
export function getBaseLLM() {
  const model = process.env.OLLAMA_MODEL || "qwen2.5:3b";
  const baseUrl = process.env.OLLAMA_BASE_URL || "http://localhost:11434";

  return new ChatOllama({
    model: model,
    baseUrl: baseUrl,
    temperature: 0.1, // Analytical, non-creative
    maxRetries: 1,
    numPredict: 800, // Maximum output tokens to prevent hallucination loops
  });
}

/**
 * Helper to get a structured output LLM based on a Zod schema.
 */
export function getStructuredLLM<T extends z.ZodTypeAny>(schema: T) {
  const llm = getBaseLLM();
  return llm.withStructuredOutput(schema);
}
