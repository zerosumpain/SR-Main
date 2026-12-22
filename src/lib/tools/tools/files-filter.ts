// What `file_list`'s `type` means. Kinds are matched on the mime type OR the
// extension: phone uploads and mail attachments often arrive as
// application/octet-stream.

export const FILE_TYPES = ['any', 'pdf', 'document', 'spreadsheet', 'text', 'image', 'video', 'audio'] as const;
export type FileType = (typeof FILE_TYPES)[number];

const RULES: Record<Exclude<FileType, 'any'>, { mime: string[]; ext: string[] }> = {
  pdf: { mime: ['application/pdf%'], ext: ['pdf'] },
  document: {
    mime: ['application/pdf%', 'application/msword%', 'application/vnd.openxmlformats-officedocument.wordprocessingml%', 'application/vnd.oasis.opendocument.text%', 'application/rtf%'],
    ext: ['pdf', 'doc', 'docx', 'odt', 'rtf', 'pages'],
  },
  spreadsheet: {
    mime: ['text/csv%', 'application/vnd.ms-excel%', 'application/vnd.openxmlformats-officedocument.spreadsheetml%', 'application/vnd.oasis.opendocument.spreadsheet%'],
    ext: ['csv', 'xls', 'xlsx', 'ods', 'numbers'],
  },
  text: { mime: ['text/%', 'application/json%'], ext: ['txt', 'md', 'json', 'html'] },
  image: { mime: ['image/%'], ext: ['jpg', 'jpeg', 'png', 'heic', 'webp', 'gif'] },
  video: { mime: ['video/%'], ext: ['mp4', 'mov', 'm4v', 'webm'] },
  audio: { mime: ['audio/%'], ext: ['mp3', 'm4a', 'wav', 'ogg', 'opus'] },
};

/** The LIKE patterns for a type, or null when every file counts. */
export function typePatterns(raw: unknown): { mime: string[]; name: string[] } | null {
  const type = String(raw ?? '').trim().toLowerCase();
  if (!Object.hasOwn(RULES, type)) return null;
  const rule = RULES[type as Exclude<FileType, 'any'>];
  return { mime: rule.mime, name: rule.ext.map((e) => `%.${e}`) };
}
