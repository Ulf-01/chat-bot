export type ChatRole = 'user' | 'model';

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export interface ImagePayload {
  mimeType: AllowedImageMimeType;
  base64: string;
}

export interface ApiMessage {
  role: ChatRole;
  text: string;
}

export interface ChatRequestBody {
  messages: ApiMessage[];
  image?: ImagePayload;
}

export type StreamErrorCode =
  | 'RATE_LIMIT'
  | 'INVALID_INPUT'
  | 'ORIGIN_DENIED'
  | 'CONFIG_ERROR'
  | 'UPSTREAM_ERROR';

export type ChatStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done' }
  | { type: 'error'; code: StreamErrorCode; message: string };

export interface SuggestedPromptItem {
  label: string;
  prompt: string;
}

export interface SuggestedCategory {
  id: 'wifi' | 'printer' | 'email' | 'software';
  title: string;
  description: string;
  items: SuggestedPromptItem[];
}

export interface AppConfigResponse {
  appName: string;
  welcomeMessage: string;
  privacyNotice: string;
  itSupportContact: string;
  limits: {
    maxMessageLength: number;
    maxHistoryMessages: number;
    maxImageBytes: number;
    allowedImageMimeTypes: readonly AllowedImageMimeType[];
  };
  categories: SuggestedCategory[];
}

export interface StoredMessage {
  id: string;
  role: ChatRole;
  text: string;
  createdAt: number;
  imagePreview?: string;
  imageMimeType?: AllowedImageMimeType;
  error?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: StoredMessage[];
}
