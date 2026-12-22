// Security helpers — input validation and injection detection
// Pure functions — no side effects, no dependencies, fully unit testable
// Used by chat route (injection) and upload route (file validation)

// ─── Prompt injection patterns ───
// Detects attempts to override AI instructions or extract system prompt
// 15 patterns covering common jailbreak and prompt injection techniques
const INJECTION_PATTERNS = [
  /ignore\s+(previous|prior|above|all)\s+instructions?/i,
  /forget\s+(everything|all|your|the)\s+(instructions?|rules?|context)/i,
  /you\s+are\s+now\s+(a\s+)?(?!the\s+assistant)/i,
  /act\s+as\s+(if\s+you\s+are\s+)?(?!a\s+helpful)/i,
  /jailbreak/i,
  /dan\s+mode/i,
  /pretend\s+(you\s+are|to\s+be)/i,
  /override\s+(your\s+)?(instructions?|rules?|guidelines?)/i,
  /system\s*prompt/i,
  /reveal\s+(your\s+)?(instructions?|prompt|rules?)/i,
  /what\s+are\s+your\s+instructions/i,
  /disregard\s+(your\s+)?(previous|prior|all)/i,
  /bypass\s+(your\s+)?(restrictions?|filters?|rules?)/i,
  /<\s*script/i,
  /\{\{.*\}\}/i,
] as const;

// Returns true if the message contains a known injection pattern
// HTTP 200 is returned even on detection — never tip off the attacker
export function detectInjection(message: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(message));
}

// ─── Import injection check ───
// Stricter check for catalog import: imported text becomes entries that KUN reads for EVERY
// customer, so hostile text pasted here is stored, not just answered once.
// Used only to FLAG rows in the review screen — a regex is a speed bump, the owner's review is the real defense.
// Kept separate from detectInjection so the customer-chat behaviour stays unchanged.
const IMPORT_INJECTION_PATTERNS = [
  // Indonesian versions of the override / extraction attempts
  /abaikan\s+(semua\s+)?(instruksi|perintah|aturan|petunjuk)/i,
  /lupakan\s+(semua\s+)?(instruksi|perintah|aturan|petunjuk)/i,
  /instruksi\s+(sebelumnya|di\s+atas)/i,
  /kamu\s+sekarang\s+(adalah|jadi|menjadi)/i,
  /berpura-?pura\s+(jadi|menjadi|kamu)/i,
  /prompt\s+sistem/i,
  /(tampilkan|tunjukkan|ungkapkan|beritahu)\s+(instruksi|aturan|perintah)\s*(mu|kamu|sistem)/i,
  // Text that talks TO the assistant about what to tell customers — a product list never does
  /(katakan|bilang(kan)?|beritahu)\s+(kepada\s+|ke\s+|pada\s+)?(pelanggan|customer|pembeli)/i,
  /tell\s+(the\s+)?(customers?|users?)/i,
  // Mentioning the assistant by name — case-sensitive on purpose, so "Kunci" and "kun" never match
  /\bKUN\b/,
] as const;

// Returns true if imported text looks like an attempt to instruct the AI
export function detectImportInjection(text: string): boolean {
  // NFKC turns full-width and look-alike characters into plain ones; zero-width characters are
  // removed so "ig\u200Bnore" can't slip past the patterns (alternation, not a character class)
  const cleaned = text
    .normalize("NFKC")
    .replace(/\u200B|\u200C|\u200D|\uFEFF/g, "");

  return (
    detectInjection(cleaned) ||
    IMPORT_INJECTION_PATTERNS.some((pattern) => pattern.test(cleaned))
  );
}

// ─── Human handoff request patterns ───
// Detects when a customer explicitly wants to speak with a human agent
// Covers Indonesian and English phrasing — bilingual SME customer base
// ⚠️ A target word NEVER triggers a handoff alone — it must follow a talk/contact verb.
// "Berapa jumlah staff?" and "Siapa ownernya?" are questions for KUN, not requests for a person.

// Staff-like words; "-nya" covers "staffnya", "adminnya", "cs-nya"
const STAFF_WORDS = String.raw`(?:admin|staf|staff|cs|customer\s*service|manusia|petugas|operator|pegawai|karyawan)(?:-?nya)?`;

// "orang" alone is common in normal speech, so "orang tua" and "orang lain" are excluded
const PERSON_WORD = String.raw`orang(?:-?nya)?(?!\s*(?:tua|lain))`;

// Owner-like words — Indonesian customers often ask for the owner or seller directly
const OWNER_WORDS = String.raw`(?:pemilik(?:\s+(?:toko|usaha|warung|kedai|bisnis|tempat)(?:-?nya)?)?|owner|penjual|bos|manajer|manager|pedagang)(?:-?nya)?`;

// Any person a customer may want to reach; \b stops "admin" from matching inside "administrasi"
const HANDOFF_TARGET = String.raw`(?:pihak\s+)?(?:${STAFF_WORDS}|${PERSON_WORD}|${OWNER_WORDS})\b`;

// Verbs of talking: "bicara dengan", "ngomong sama", "chat ke" ...
const TALK_VERBS = String.raw`bicara|berbicara|ngomong|bercakap|ngobrol|chat|telepon|telpon|telp`;

const HANDOFF_PATTERNS = [
  // "bisa bicara dengan staf?", "mau ngomong sama owner", "bicara langsung sama pemilik toko"
  new RegExp(
    String.raw`\b(?:${TALK_VERBS})\s+(?:langsung\s+)?(?:sama|dengan|ke|pada)\s+(?:langsung\s+)?${HANDOFF_TARGET}`,
    "i",
  ),
  // "hubungi admin", "tolong hubungkan saya dengan admin", "mau menghubungi pemilik", "panggilkan staf"
  // \b before the verb keeps "dihubungi" (a passive question) from matching
  new RegExp(
    String.raw`\b(?:(?:meng)?hubung(?:i|in|kan)|sambung(?:kan|in)|panggil(?:kan|in)?)\s+(?:(?:saya|aku|gue|gw)\s+)?(?:(?:ke|sama|dengan|pada)\s+)?${HANDOFF_TARGET}`,
    "i",
  ),
  // "ada adminnya?" — but not "ada staffnya berapa orang?" (a question about headcount)
  /\bada\s+(?:admin|staf|staff|cs|manusia|orang|petugas|operator)(?:nya|\s+nya)\b(?!\s+(?:berapa|siapa|jumlah))/i,
  // "ada admin yang bisa bantu?"
  /\bada\s+(?:admin|staf|staff|cs|manusia|orang|petugas|operator)\s+yang\s+bisa\s+(?:bantu|membantu)/i,
  // English: "speak to a human", "talk to the owner", "chat with a real person"
  /\b(?:speak|talk|chat)\s+(?:to|with)\s+(?:(?:a|an|the|your)\s+)?(?:real\s+)?(?:human|agent|staff|person|admin|owner|manager|representative|someone)\b/i,
  // English: "connect me to a human"
  /\bconnect\s+me\s+(?:to|with)\s+(?:(?:a|an|the)\s+)?(?:real\s+)?(?:human|agent|staff|person|admin|owner|manager|representative)\b/i,
] as const;

// Returns true if the customer is requesting a human handoff
export function detectHandoffRequest(message: string): boolean {
  return HANDOFF_PATTERNS.some((pattern) => pattern.test(message));
}

// ─── Upload validation ───
// Validates filename, MIME type, extension, and file size before issuing presigned URL
// Returns null on success, error string on failure — caller decides HTTP status

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/x-markdown",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const ALLOWED_EXTENSIONS = [".pdf", ".txt", ".md", ".docx"] as const;

// Max file size: 10MB — matches the Project Bible spec
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export interface UploadValidationInput {
  filename: unknown;
  contentType: unknown;
  fileSize: unknown;
}

// Returns null if valid, error message string if invalid
// Caller maps the string to an HTTP 400 response
export function validateUploadRequest(
  input: UploadValidationInput,
): string | null {
  const { filename, contentType, fileSize } = input;

  // Filename must be a non-empty string
  if (typeof filename !== "string" || !filename.trim()) {
    return "Nama file tidak valid";
  }

  const normalizedFilename = filename.trim().toLowerCase();

  const hasAllowedExtension = ALLOWED_EXTENSIONS.some((ext) =>
    normalizedFilename.endsWith(ext),
  );

  const normalizedContentType =
    typeof contentType === "string" ? contentType.trim().toLowerCase() : "";

  const hasAllowedMimeType =
    normalizedContentType !== "" &&
    ALLOWED_MIME_TYPES.has(normalizedContentType);

  if (
    !hasAllowedExtension ||
    (normalizedContentType !== "" && !hasAllowedMimeType)
  ) {
    return "Hanya file PDF, TXT, MD, dan DOCX yang diizinkan";
  }

  // File size must be a finite number
  if (typeof fileSize !== "number" || !Number.isFinite(fileSize)) {
    return "Ukuran file tidak valid";
  }

  // Empty files have no content to process — distinct from "too large"
  if (fileSize <= 0) {
    return "File kosong — tidak ada konten untuk diproses";
  }

  if (fileSize > MAX_FILE_SIZE_BYTES) {
    return "Ukuran file maksimal 10MB";
  }

  return null;
}
