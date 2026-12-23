/** Settings of the server, all from environment variables (on Render: Dashboard > the service > Environment). */
export interface Config {
  readonly port: number;
  /** Other sites that may use this server's API, e.g. the same app on GitHub Pages. */
  readonly allowedOrigins: readonly string[];
  readonly adzuna?: { readonly id: string; readonly key: string };
  /** Only when there is both a key and an access code: otherwise anyone could spend the owner's money. */
  readonly assistant?: { readonly apiKey: string; readonly accessCode: string; readonly model: string };
  /** Answers of the language model per day, for all users together. */
  readonly assistantPerDay: number;
}

export function readConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const text = (name: string): string => env[name]?.trim() ?? '';
  const [id, key] = [text('ADZUNA_APP_ID'), text('ADZUNA_APP_KEY')];
  const [apiKey, accessCode] = [text('ANTHROPIC_API_KEY'), text('ACCESS_CODE')];
  const perDay = text('ASSISTANT_PER_DAY');
  return {
    port: Number(text('PORT')) || 5190,
    allowedOrigins: text('ALLOWED_ORIGINS')
      .split(/[\s,]+/)
      .filter(Boolean),
    ...(id && key ? { adzuna: { id, key } } : {}),
    ...(apiKey && accessCode.length >= 8
      ? { assistant: { apiKey, accessCode, model: text('ASSISTANT_MODEL') || 'claude-opus-5-6' } }
      : {}),
    assistantPerDay: /^\d+$/.test(perDay) ? Number(perDay) : 100,
  };
}
