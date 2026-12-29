// Runs the full document processing pipeline after a successful upload
// parse → chunk → embed → bulk insert into pgvector → update status → Pusher event
// Called by the client immediately after the presigned URL PUT completes

import { AI_MODEL } from "@/lib/constants/ai-models";
import { type NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireOrgAdmin } from "@/lib/auth";
import { trackEvent } from "@/lib/posthog";
import { embedText } from "@/lib/ai/embed";
import { downloadFromS3, getS3ObjectSize } from "@/lib/aws/s3";
import { checkUploadRateLimit } from "@/lib/redis";
import { documents, chunks } from "@/lib/db/schema";
import { triggerDocumentUpdated } from "@/lib/pusher";
import { chunkText } from "@/helpers/chunk";
import { batchedAsync } from "@/helpers/async";
import { findSignatureProblem } from "@/helpers/file-signature";
import { MAX_FILE_SIZE_BYTES } from "@/helpers/security";
import type { ApiResponse } from "@/types/api";

// Marks an error message as safe to show directly to the client. Anything
// NOT thrown as this class falls back to a generic message — this stops
// internal S3/OpenAI/DB error text from ever reaching the browser.
class DocumentUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentUserError";
  }
}

// Shown when the document is not (or no longer) in the "processing" state
const NOT_PROCESSING_MESSAGE =
  "Dokumen ini tidak sedang diproses. Upload ulang file jika perlu.";

// Thrown inside the storing transaction when another call already finished (or removed) this
// document. Nothing was written, and the document must NOT be marked failed.
class DocumentNotProcessingError extends Error {
  constructor() {
    super("Document is not in processing state");
    this.name = "DocumentNotProcessingError";
  }
}

// Shape of the request body from the client
interface ProcessRequestBody {
  documentId?: unknown;
  s3Key?: unknown;
}

// Creates a timeout that aborts the controller after ms milliseconds
// AbortController.abort() signals runProcessingPipeline to stop between stages
// Returns a promise that rejects when the timeout fires
function createTimeoutPromise(
  ms: number,
  controller: AbortController,
): {
  promise: Promise<never>;
  timeoutId: ReturnType<typeof setTimeout>;
} {
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, ms);

  const promise = new Promise<never>((_, reject) => {
    controller.signal.addEventListener(
      "abort",
      () => {
        reject(new Error(`Processing timed out after ${ms}ms`));
      },
      { once: true },
    );
  });

  return { promise, timeoutId };
}

// Runs the full processing pipeline — extracted so it can race against a timeout
// Accepts AbortSignal — checks it between stages so timeout stops work promptly
// Never calls markFailed() directly — outer POST catch owns that side effect
async function runProcessingPipeline(
  orgId: string,
  document: { id: number; name: string },
  s3Key: string,
  signal: AbortSignal,
): Promise<{ textChunks: { content: string }[] }> {
  // ── Stage 0: real size check ──
  // The 10MB limit at upload time is only the size the browser CLAIMED, and the presigned URL
  // does not enforce it. Ask the storage itself before downloading the whole file into memory.
  let objectSize: number;
  try {
    objectSize = await getS3ObjectSize(s3Key, signal);
  } catch (err) {
    throw new Error(
      `Failed to read file size: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (objectSize > MAX_FILE_SIZE_BYTES) {
    throw new DocumentUserError("Ukuran file maksimal 10MB");
  }

  // ── Stage 1: Download ──
  let fileBuffer: Buffer;
  try {
    // Pass signal so S3 download aborts if timeout fires
    fileBuffer = await downloadFromS3(s3Key, signal);
  } catch (err) {
    // Re-throw as a named error so outer catch can log it correctly
    throw new Error(
      `Failed to download file: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // Second size check on the bytes actually received: the object can be replaced through the
  // still-valid presigned URL between the check above and the download
  if (fileBuffer.length > MAX_FILE_SIZE_BYTES) {
    throw new DocumentUserError("Ukuran file maksimal 10MB");
  }

  // Content check: the extension alone picks the parser, so make sure the bytes fit it
  const signatureProblem = findSignatureProblem(fileBuffer, document.name);
  if (signatureProblem) {
    throw new DocumentUserError(signatureProblem);
  }

  // Check abort between every stage — stops work immediately on timeout
  if (signal.aborted) throw new Error("Processing timed out after 55000ms");

  // ── Stage 2: Parse ──
  // Errors bubble naturally — outer catch in POST owns markFailed()
  const rawText = await parseFile(fileBuffer, document.name, signal);

  if (!rawText.trim()) {
    throw new DocumentUserError(
      "Dokumen ini kosong — tidak ada konten yang bisa diproses",
    );
  }

  if (signal.aborted) throw new Error("Processing timed out after 55000ms");

  // ── Stage 3: Chunk ──
  const textChunks = chunkText(rawText);

  if (textChunks.length === 0) {
    throw new DocumentUserError(
      "Tidak ada bagian konten yang bisa diproses dari dokumen ini.",
    );
  }

  if (signal.aborted) throw new Error("Processing timed out after 55000ms");

  // ── Stage 4: Embed — batched, signal checked between batches ──
  let embeddings: number[][];
  try {
    embeddings = await batchedAsync(textChunks, 10, async (chunk) => {
      // Check abort before each batch item — stops embedding mid-way on timeout
      if (signal.aborted) throw new Error("Processing timed out after 55000ms");
      return embedText(chunk.content);
    });
  } catch (err) {
    throw new Error(
      `Failed to generate embeddings: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (signal.aborted) throw new Error("Processing timed out after 55000ms");

  // ── Stage 5: Replace the chunks and mark the document ready (ONE transaction) ──
  const chunkRows = textChunks.map((chunk, i) => ({
    orgId,
    documentId: document.id,
    content: chunk.content,
    embedding: JSON.stringify(embeddings[i]),
  }));

  try {
    await db.transaction(async (tx) => {
      // Lock the document row — an overlapping call for the same document queues here and
      // re-reads the status only after this one has committed, so chunks can never be duplicated
      const [locked] = await tx
        .select({ status: documents.status })
        .from(documents)
        .where(and(eq(documents.id, document.id), eq(documents.orgId, orgId)))
        .for("update");

      // Already ready or failed (another call won), or the row is gone — write nothing
      if (!locked || locked.status !== "processing") {
        throw new DocumentNotProcessingError();
      }

      // Replace, never append: also cleans up chunks an old interrupted run may have left behind
      await tx
        .delete(chunks)
        .where(
          and(eq(chunks.documentId, document.id), eq(chunks.orgId, orgId)),
        );
      await tx.insert(chunks).values(chunkRows);

      // Status flips in the SAME transaction, so "ready" always means the chunks exist
      await tx
        .update(documents)
        .set({ status: "ready", chunkCount: textChunks.length })
        .where(and(eq(documents.id, document.id), eq(documents.orgId, orgId)));
    });
  } catch (err) {
    // Not a failure — the caller answers 409
    if (err instanceof DocumentNotProcessingError) throw err;
    throw new Error(
      `Failed to store chunks: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return { textChunks };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Processing writes chunks and changes document status — a mutation, so admin only, like upload.
  // orgId scoping below also protects against IDOR.
  const { orgId } = await requireOrgAdmin();

  const processLimit = await checkUploadRateLimit(orgId);
  if (!processLimit.success) {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "Terlalu banyak request pemrosesan.", status: 429 },
      { status: 429 },
    );
  }

  // A malformed body is a client error (400), not a crash — same as the upload route
  let body: ProcessRequestBody;
  try {
    body = (await request.json()) as ProcessRequestBody;
  } catch {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "Format JSON tidak valid", status: 400 },
      { status: 400 },
    );
  }
  const { documentId, s3Key } = body;

  // Validate inputs
  if (typeof documentId !== "number" || typeof s3Key !== "string" || !s3Key) {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "documentId dan s3Key wajib diisi", status: 400 },
      { status: 400 },
    );
  }

  // validated s3Key for length or path traversal
  if (s3Key.length > 500 || s3Key.includes("..")) {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "s3Key tidak valid", status: 400 },
      { status: 400 },
    );
  }

  // IDOR protection — verify the document belongs to this org
  // Returns same error whether the doc is missing or belongs to another org
  const [document] = await db
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.orgId, orgId), // ← tenant isolation
      ),
    )
    .limit(1);

  if (!document) {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "Dokumen tidak ditemukan", status: 404 },
      { status: 404 },
    );
  }

  // Defense-in-depth — client's s3Key must match what was persisted at upload
  // time. A legitimate client always echoes the same value it got back from
  // /api/documents/upload, so any mismatch is either a stale client or an
  // attempt to point processing at a different (possibly cross-tenant) object.
  if (s3Key !== document.s3Key) {
    console.error(
      `[documents/process] s3Key mismatch for document ${documentId} in org ${orgId}`,
    );
    // Explicit Sentry capture — plain console.error is not auto-forwarded.
    // orgId/documentId are safe (not in beforeSend's scrub list).
    Sentry.captureMessage("documents/process: s3Key mismatch", {
      level: "error",
      extra: {
        orgId,
        documentId,
        reason: "client s3Key did not match persisted document.s3Key",
      },
    });
    return NextResponse.json<ApiResponse>(
      { ok: false, error: "s3Key tidak valid", status: 400 },
      { status: 400 },
    );
  }

  // Cheap early check: only a document that is still "processing" can be processed. A repeat call
  // (double click, retry) costs nothing — no download, no embedding.
  if (document.status !== "processing") {
    return NextResponse.json<ApiResponse>(
      { ok: false, error: NOT_PROCESSING_MESSAGE, status: 409 },
      { status: 409 },
    );
  }

  // Helper — marks document as failed and notifies dashboard via Pusher.
  // Guarded: only a document that is STILL "processing" can fail. Without the guard, a failing
  // call overlapping a successful one would overwrite a good document's "ready" with "failed".
  async function markFailed(): Promise<void> {
    const updated = await db
      .update(documents)
      .set({ status: "failed" })
      .where(
        and(
          eq(documents.id, documentId as number),
          eq(documents.orgId, orgId),
          eq(documents.status, "processing"),
        ),
      )
      .returning({ id: documents.id });

    // Nothing changed — the document is no longer "processing", so there is nothing to announce
    if (updated.length === 0) return;

    await triggerDocumentUpdated(orgId, {
      documentId: documentId as number,
      status: "failed",
      chunkCount: 0,
    });
  }

  // ── Stages 1–5: Download → Parse → Chunk → Embed → Insert ──
  // Wrapped in a 55s timeout — Vercel cuts functions at 60s
  // AbortController — signals the pipeline to stop between stages on timeout
  const controller = new AbortController();

  const { promise: timeoutPromise, timeoutId } = createTimeoutPromise(
    55_000,
    controller,
  );

  let pipelineResult: Awaited<ReturnType<typeof runProcessingPipeline>>;
  try {
    pipelineResult = await Promise.race([
      // Use document.s3Key (persisted, tenant-verified) — never the client
      // value — so the S3 download can't be redirected to another org's file.
      runProcessingPipeline(orgId, document, document.s3Key, controller.signal),
      timeoutPromise,
    ]);
  } catch (err) {
    // Another call finished (or removed) this document first — nothing to undo, nothing to mark failed
    if (err instanceof DocumentNotProcessingError) {
      return NextResponse.json<ApiResponse>(
        { ok: false, error: NOT_PROCESSING_MESSAGE, status: 409 },
        { status: 409 },
      );
    }

    const isTimeout = err instanceof Error && err.message.includes("timed out");

    if (isTimeout) {
      console.error(
        `[documents/process] Timeout processing document ${documentId}`,
      );
      await markFailed();
      return NextResponse.json<ApiResponse>(
        {
          ok: false,
          error:
            "Pemrosesan dokumen memakan waktu terlalu lama. Coba upload ulang dengan file yang lebih kecil.",
          status: 408,
        },
        { status: 408 },
      );
    }

    console.error(
      `[documents/process] Pipeline failed for document ${documentId}:`,
      err,
    );
    Sentry.captureException(err, { extra: { orgId, documentId } });

    await markFailed();
    return NextResponse.json<ApiResponse>(
      {
        ok: false,
        error:
          err instanceof DocumentUserError
            ? err.message
            : "Terjadi kesalahan saat memproses dokumen.",
        status: 500,
      },
      { status: 500 },
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const { textChunks } = pipelineResult;

  // ── Stage 6: Notify dashboard via Pusher ──
  // (the status already flipped to "ready" inside the Stage 5 transaction)

  // Dashboard is subscribed to org-{orgId} channel — this updates the UI live
  await triggerDocumentUpdated(orgId, {
    documentId: document.id,
    status: "ready",
    chunkCount: textChunks.length,
  });

  // Track successful document processing — measures knowledge base growth per org
  trackEvent(orgId, "document_uploaded", {
    chunk_count: textChunks.length,
    file_type: document.name.split(".").pop()?.toLowerCase() ?? "unknown",
  });

  return NextResponse.json<ApiResponse<{ chunkCount: number }>>({
    ok: true,
    data: { chunkCount: textChunks.length },
  });
}

// ── File parser ──

// Parses a file buffer into plain text based on the document name extension
async function parseFile(
  buffer: Buffer,
  filename: string,
  signal: AbortSignal,
): Promise<string> {
  const ext = filename.split(".").pop()?.toLowerCase();

  if (ext === "pdf") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
      buffer: Buffer,
    ) => Promise<{ text: string }>;

    let text = "";
    try {
      const result = await pdfParse(buffer);
      text = result.text.trim();
    } catch (err) {
      console.error(
        `[documents/process] pdf-parse failed for ${filename}, falling back to OCR:`,
        err instanceof Error ? err.message : err,
      );
    }

    if (text) {
      return text;
    }

    try {
      return await extractTextFromPdfWithOcr(buffer, filename, signal);
    } catch (err) {
      console.error(
        `[documents/process] OCR fallback also failed for ${filename}:`,
        err instanceof Error ? err.message : err,
      );
      throw new DocumentUserError(
        "PDF rusak dan tidak bisa dibaca. Coba upload ulang sebagai .txt atau .docx.",
      );
    }
  }

  if (ext === "txt") {
    return buffer.toString("utf-8");
  }

  if (ext === "md") {
    return buffer.toString("utf-8");
  }

  if (ext === "docx") {
    let text = "";
    try {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer });
      text = result.value.trim();
    } catch (err) {
      console.error(
        `[documents/process] mammoth failed for ${filename}:`,
        err instanceof Error ? err.message : err,
      );
      throw new DocumentUserError(
        "DOCX ini tidak bisa dibaca. Coba upload ulang sebagai .txt atau .pdf.",
      );
    }

    if (!text) {
      throw new DocumentUserError(
        "DOCX tidak mengandung teks yang bisa diekstrak.",
      );
    }

    return text;
  }

  throw new Error(`Unsupported file type: ${ext}`);
}

// Render scanned PDF pages and run OCR only after normal PDF parsing fails.
async function extractTextFromPdfWithOcr(
  buffer: Buffer,
  filename: string,
  signal: AbortSignal,
): Promise<string> {
  if (signal.aborted) throw new Error("Processing timed out after 55000ms");

  const pageImages = await renderPdfPagesToImages(buffer, signal);

  // Mock mode keeps the upload pipeline testable without a real OCR provider.
  if (env.aiMode === "mock") {
    return pageImages
      .map(
        (_, index) =>
          `[mock ocr] Extracted text from ${filename} page ${index + 1}`,
      )
      .join("\n\n");
  }

  // Real OCR requires a vision-capable OpenAI request.
  if (!env.openaiApiKey) {
    throw new DocumentUserError(
      "PDF ini membutuhkan OCR, tetapi OPENAI_API_KEY belum dikonfigurasi.",
    );
  }

  if (signal.aborted) throw new Error("Processing timed out after 55000ms");

  const pageTexts = await Promise.all(
    pageImages.map((image, index) =>
      ocrPdfPageWithOpenAI(image, index + 1, signal),
    ),
  );
  const text = pageTexts.join("\n\n").trim();

  // Reject PDFs that still produce no usable text after OCR.
  if (!text) {
    throw new DocumentUserError(
      "PDF tidak mengandung teks yang bisa diekstrak, bahkan setelah OCR.",
    );
  }

  return text;
}

// Render each PDF page to a JPEG buffer for OCR.
async function renderPdfPagesToImages(
  buffer: Buffer,
  signal: AbortSignal,
): Promise<Buffer[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = await import("@napi-rs/canvas");
  // Preload the worker module so pdf.js can use its in-process fake worker path.
  // @ts-expect-error pdfjs-dist does not ship types for this worker entrypoint.
  const workerModule = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  (
    globalThis as typeof globalThis & {
      pdfjsWorker?: { WorkerMessageHandler?: unknown };
    }
  ).pdfjsWorker = workerModule as { WorkerMessageHandler?: unknown };
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    disableFontFace: true,
  });
  const pdfDocument = await loadingTask.promise;

  // Limiting the number of PDF pages processed for OCR
  // Limit to prevent resource exhaustion
  const MAX_OCR_PAGES = 50;
  if (pdfDocument.numPages > MAX_OCR_PAGES) {
    await pdfDocument.destroy();
    throw new Error(
      `PDF memiliki ${pdfDocument.numPages} halaman, melebihi batas OCR sebesar ${MAX_OCR_PAGES} halaman.`,
    );
  }

  const pageImages: Buffer[] = [];

  try {
    for (
      let pageNumber = 1;
      pageNumber <= pdfDocument.numPages;
      pageNumber += 1
    ) {
      // Stop rendering further pages once the 55s deadline has fired.
      if (signal.aborted) {
        throw new Error("Processing timed out after 55000ms");
      }

      // Render one page at a time to limit memory use during OCR fallback.
      const page = await pdfDocument.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = createCanvas(
        Math.ceil(viewport.width),
        Math.ceil(viewport.height),
      );
      const context = canvas.getContext("2d");

      await page.render({
        // Bridge pdf.js DOM typings to the Node canvas implementation we use on the server.
        canvas: canvas as unknown as HTMLCanvasElement,
        canvasContext: context as unknown as CanvasRenderingContext2D,
        viewport,
      }).promise;

      pageImages.push(canvas.toBuffer("image/jpeg"));
    }
  } finally {
    await pdfDocument.destroy();
  }

  return pageImages;
}

// Send one rendered PDF page to OpenAI and return only the extracted text.
async function ocrPdfPageWithOpenAI(
  imageBuffer: Buffer,
  pageNumber: number,
  signal: AbortSignal,
): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.openaiApiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
    body: JSON.stringify({
      model: AI_MODEL,
      // No hidden reasoning: it is billed as output and eats the token cap
      reasoning_effort: "none",
      messages: [
        {
          role: "system",
          content:
            "Extract text from document images. Return plain text only with no commentary.",
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Extract all readable text from PDF page ${pageNumber}.`,
            },
            {
              type: "image_url",
              image_url: {
                url: `data:image/jpeg;base64,${imageBuffer.toString("base64")}`,
                detail: "high",
              },
            },
          ],
        },
      ],
    }),
  });

  // Surface the OCR provider failure instead of silently marking the PDF empty.
  if (!response.ok) {
    throw new Error(`OpenAI OCR error: ${response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };

  return data.choices?.[0]?.message?.content?.trim() ?? "";
}
