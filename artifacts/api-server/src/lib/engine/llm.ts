import { openai } from "@workspace/integrations-openai-ai-server";
import type OpenAI from "openai";

export const MODEL = "gpt-5.6-terra";

export type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;
export type ChatTool = OpenAI.Chat.Completions.ChatCompletionTool;

export async function chatJson<T>(
  messages: ChatMessage[],
  fallback: T,
): Promise<T> {
  const response = await openai.chat.completions.create({
    model: MODEL,
    max_completion_tokens: 8192,
    messages,
    response_format: { type: "json_object" },
  });
  const raw = response.choices[0]?.message?.content ?? "";
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function chatWithTools(
  messages: ChatMessage[],
  tools: ChatTool[],
): Promise<OpenAI.Chat.Completions.ChatCompletionMessage> {
  const response = await openai.chat.completions.create({
    model: MODEL,
    max_completion_tokens: 8192,
    messages,
    tools,
    // The proxy defaults to a reasoning effort that is incompatible with
    // function tools on this model; "none" is required for tool calling.
    reasoning_effort: "none",
  });
  const message = response.choices[0]?.message;
  if (!message) throw new Error("Model returned no message");
  return message;
}
