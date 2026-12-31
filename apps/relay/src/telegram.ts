export type TgUser = {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
};
export type TgFile = {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
};
export type TgSticker = TgFile & {
  emoji?: string;
  is_animated?: boolean;
  is_video?: boolean;
  thumbnail?: TgFile;
};
export type TgMessage = {
  message_id: number;
  message_thread_id?: number;
  is_topic_message?: boolean;
  media_group_id?: string;
  from?: TgUser;
  sender_chat?: { id: number; title?: string };
  chat: { id: number; type: string; title?: string; is_forum?: boolean };
  text?: string;
  caption?: string;
  photo?: Array<TgFile & { width: number; height: number }>;
  document?: TgFile;
  /** Set together with `document` for GIFs. */
  animation?: TgFile;
  video?: TgFile;
  audio?: TgFile;
  voice?: TgFile;
  /** A round video message. */
  video_note?: TgFile;
  sticker?: TgSticker;
  migrate_to_chat_id?: number;
  forum_topic_created?: { name: string };
  forum_topic_edited?: { name?: string };
  /** In a topic, a message that answers nothing points to the message that opened the topic. */
  reply_to_message?: Omit<TgMessage, 'chat'>;
  /** The part of the older message that was selected for the answer. */
  quote?: { text: string };
};
export type TgCallback = { id: string; from: TgUser; data?: string; message?: TgMessage };
export type TgUpdate = {
  update_id: number;
  message?: TgMessage;
  edited_message?: TgMessage;
  callback_query?: TgCallback;
};

export type TgReply =
  | { ok: true; result: unknown }
  | { ok: false; code: number; description: string; retryAfterMs?: number };

export type Telegram = (
  method: string,
  payload: Record<string, unknown>,
  /** Uploads by field name. */
  files?: Record<string, Uint8Array>,
) => Promise<TgReply>;

function form(payload: Record<string, unknown>, files: Record<string, Uint8Array>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(payload))
    if (value !== undefined)
      body.set(key, typeof value === 'string' ? value : JSON.stringify(value));
  for (const [key, bytes] of Object.entries(files))
    body.set(
      key,
      new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }),
      `${key}.jpg`,
    );
  return body;
}

export function createTelegram(token: string, base = 'https://api.telegram.org'): Telegram {
  return async (method, payload, files) => {
    try {
      const response = await fetch(`${base}/bot${token}/${method}`, {
        method: 'POST',
        ...(files
          ? { body: form(payload, files) }
          : {
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(payload),
            }),
        signal: AbortSignal.timeout(files ? 60_000 : 15_000),
      });
      const body = (await response.json()) as {
        ok?: boolean;
        result?: unknown;
        error_code?: number;
        description?: string;
        parameters?: { retry_after?: number };
      };
      if (body.ok) return { ok: true, result: body.result };
      return {
        ok: false,
        code: body.error_code ?? response.status,
        description: body.description ?? 'Unknown Telegram error',
        retryAfterMs: body.parameters?.retry_after ? body.parameters.retry_after * 1000 : undefined,
      };
    } catch {
      // The error text can contain the request URL, which contains the bot token.
      return { ok: false, code: 0, description: 'Telegram could not be reached' };
    }
  };
}

/** Hands a video on while it is still arriving, so that it never has to fit into memory. */
export async function sendVideo(
  token: string,
  base: string | undefined,
  payload: Record<string, unknown>,
  video: ReadableStream<Uint8Array>,
  length: number,
): Promise<TgReply> {
  const mark = `trace-${crypto.randomUUID()}`;
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `${Object.entries(payload)
      .filter(([, value]) => value !== undefined)
      .map(
        ([key, value]) =>
          `--${mark}\r\ncontent-disposition: form-data; name="${key}"\r\n\r\n${typeof value === 'string' ? value : JSON.stringify(value)}\r\n`,
      )
      .join(
        '',
      )}--${mark}\r\ncontent-disposition: form-data; name="video"; filename="video.mp4"\r\ncontent-type: video/mp4\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${mark}--\r\n`);
  const { readable, writable } = new FixedLengthStream(head.length + length + tail.length);
  const filling = (async () => {
    const first = writable.getWriter();
    await first.write(head);
    first.releaseLock();
    await video.pipeTo(writable, { preventClose: true });
    const last = writable.getWriter();
    await last.write(tail);
    await last.close();
  })();
  try {
    const [response] = await Promise.all([
      fetch(`${base ?? 'https://api.telegram.org'}/bot${token}/sendVideo`, {
        method: 'POST',
        headers: { 'content-type': `multipart/form-data; boundary=${mark}` },
        body: readable,
      }),
      filling,
    ]);
    const body = (await response.json()) as {
      ok?: boolean;
      result?: unknown;
      error_code?: number;
      description?: string;
    };
    return body.ok
      ? { ok: true, result: body.result }
      : {
          ok: false,
          code: body.error_code ?? response.status,
          description: body.description ?? 'Unknown Telegram error',
        };
  } catch {
    // The error text can contain the request URL, which contains the bot token.
    return { ok: false, code: 0, description: 'Telegram could not be reached' };
  }
}

export function isTemporary(reply: TgReply) {
  return !reply.ok && (reply.code === 0 || reply.code === 429 || reply.code >= 500);
}

/** Telegram accepts 4096 characters; cut at a line end when there is one nearby. */
export function splitText(text: string, limit = 4000): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > limit) {
    const newline = rest.lastIndexOf('\n', limit);
    let cut = newline > limit / 2 ? newline : limit;
    const code = rest.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}
