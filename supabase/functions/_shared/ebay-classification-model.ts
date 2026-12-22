// Both classification passes use the existing project, model and strict JSON interface.
export function modelName() {
  return Deno.env.get("OPENAI_EBAY_CONVERSATION_CLASSIFIER_MODEL")?.trim() ||
    Deno.env.get("OPENAI_EMAIL_CLASSIFIER_MODEL")?.trim() ||
    "gpt-4.1-mini";
}

export function extractOutputText(payload: any): string {
  if (typeof payload?.output_text === "string") return payload.output_text;
  const chunks = payload?.output
    ?.flatMap((entry: any) => entry?.content || [])
    ?.map((content: any) => content?.text || "")
    ?.filter(Boolean);
  return Array.isArray(chunks) ? chunks.join("\n").trim() : "";
}

export function requestClassification(options: {
  apiKey: string;
  model: string;
  prompt: string;
  input: string;
  name: string;
  schema: object;
  signal: AbortSignal;
}) {
  const { apiKey, model, prompt, input, name, schema, signal } = options;
  return fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      store: false,
      input: [
        { role: "system", content: [{ type: "input_text", text: prompt }] },
        { role: "user", content: [{ type: "input_text", text: input }] },
      ],
      text: { format: { type: "json_schema", name, strict: true, schema } },
    }),
  });
}

export function messageTopicHints(haystack: string) {
  const tags = new Set<string>();
  if (/\b(return|send it back|returned item)\b/.test(haystack)) tags.add("return_request");
  if (/\b(cancel|cancellation)\b/.test(haystack)) tags.add("cancellation_request");
  if (
    /\b(where is|where's|tracking|track(ing)? number|when will it arrive|delivery status|shipping status)\b/.test(
      haystack,
    )
  ) tags.add("shipping_status_tracking");
  if (
    /\b(delivered but|marked delivered|never arrived|not received|lost package|late delivery|delivery exception|wrong address|carrier problem)\b/
      .test(haystack)
  ) tags.add("shipping_problem");
  if (/\b(payment|paid|paying|card|paypal|chargeback|payment dispute)\b/.test(haystack)) tags.add("payment_issue");
  if (/\b(fake|authentic|authenticity|condition|real|genuine)\b/.test(haystack)) {
    tags.add("condition_authenticity_question");
  }
  if (/\b(missing item|missing from|not in the box|empty box)\b/.test(haystack)) tags.add("missing_item");
  if (/\b(wrong item|different item|not what i ordered)\b/.test(haystack)) tags.add("wrong_item_received");
  if (/\b(not as described|doesn't match|does not match|description was wrong)\b/.test(haystack)) {
    tags.add("not_as_described");
  }
  if (/\b(damaged|broken|cracked|arrived damaged|shattered)\b/.test(haystack)) tags.add("damage_claim");
  if (/\b(refund|money back|reimburse|credit)\b/.test(haystack)) tags.add("refund_request");
  if (/\b(complaint|unhappy|upset|unacceptable|terrible)\b/.test(haystack)) tags.add("buyer_complaint");
  if (/\b(feedback|review|rating)\b/.test(haystack)) tags.add("feedback_issue");
  if (/\b(custom order|customize|personalized|special order)\b/.test(haystack)) tags.add("custom_order_question");
  if (/\b(question|can you tell me|do you know|item detail|measurements?|size|color)\b/.test(haystack)) {
    tags.add("item_question");
  }
  return [...tags];
}
