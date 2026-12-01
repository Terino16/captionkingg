export const ASSEMBLYAI_SPEECH_MODEL = "universal-2";

export type AssemblyRequestFields = {
  speech_models: [typeof ASSEMBLYAI_SPEECH_MODEL];
  language_detection?: true;
  language_code?: string;
  webhook_url?: string;
  webhook_auth_header_name?: string;
  webhook_auth_header_value?: string;
};

/**
 * Parameter names match the current pre-recorded transcript API.
 * Word timestamps are returned on each word as start and end milliseconds.
 * There is no separate request flag for them.
 */
export function assemblyRequestFields(input: {
  languageDetection?: boolean;
  languageCode?: string;
  webhookUrl?: string;
  webhookAuthHeaderName?: string;
  webhookAuthHeaderValue?: string;
}): AssemblyRequestFields {
  const languageDetection = input.languageDetection ?? !input.languageCode;
  const fields: AssemblyRequestFields = {
    speech_models: [ASSEMBLYAI_SPEECH_MODEL],
    ...(languageDetection
      ? { language_detection: true as const }
      : { language_code: input.languageCode }),
  };
  if (
    input.webhookUrl &&
    input.webhookAuthHeaderName &&
    input.webhookAuthHeaderValue
  ) {
    fields.webhook_url = input.webhookUrl;
    fields.webhook_auth_header_name = input.webhookAuthHeaderName;
    fields.webhook_auth_header_value = input.webhookAuthHeaderValue;
  }
  return fields;
}
