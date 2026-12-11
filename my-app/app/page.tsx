"use client";

import { useRef, useState, type FormEvent } from "react";

type UploadFile = { id: string; file: File; status: "uploading" | "ready" | "error"; error?: string };

function formatSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [answer, setAnswer] = useState("");
  const [chatError, setChatError] = useState("");

  const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");

  async function addFiles(incoming: FileList | File[]) {
    const accepted = Array.from(incoming).filter((file) =>
      /\.(pdf|doc|docx|txt)$/i.test(file.name),
    );
    const known = new Set(files.map(({ file }) => `${file.name}-${file.size}`));
    const additions = accepted
      .filter((file) => !known.has(`${file.name}-${file.size}`))
      .map((file) => ({ id: `${file.name}-${file.size}-${Math.random()}`, file, status: "uploading" as const }));
    if (!additions.length) return;

    setAnswer("");
    setChatError("");
    setFiles((current) => [...current, ...additions]);

    for (const item of additions) {
      if (item.file.size > 20 * 1024 * 1024) {
        setFiles((current) => current.map((entry) => entry.id === item.id
          ? { ...entry, status: "error", error: "This file is larger than 20 MB." }
          : entry));
        continue;
      }
      if (!apiUrl) {
        setFiles((current) => current.map((entry) => entry.id === item.id
          ? { ...entry, status: "error", error: "The backend URL is not configured." }
          : entry));
        continue;
      }

      const body = new FormData();
      body.append("file", item.file);
      try {
        const response = await fetch(`${apiUrl}/api/v1/documents/upload`, { method: "POST", body });
        if (!response.ok) {
          const detail = await response.text();
          throw new Error(detail || `Upload failed (${response.status}).`);
        }
        setFiles((current) => current.map((entry) => entry.id === item.id
          ? { ...entry, status: "ready" }
          : entry));
      } catch (error) {
        setFiles((current) => current.map((entry) => entry.id === item.id
          ? { ...entry, status: "error", error: error instanceof Error ? error.message : "Upload failed." }
          : entry));
      }
    }
  }

  async function sendQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiUrl || !question.trim() || sending) return;
    if (!files.some((item) => item.status === "ready")) {
      setChatError("Upload a document successfully before asking a question.");
      return;
    }

    setSending(true);
    setChatError("");
    setAnswer("");
    try {
      const response = await fetch(`${apiUrl}/api/v1/chat/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: question.trim(), top_k: 3 }),
      });
      const raw = await response.text();
      let payload: unknown = raw;
      try {
        payload = JSON.parse(raw);
      } catch {
        // Some API responses are plain text rather than JSON.
      }
      if (!response.ok) {
        const detail = typeof payload === "object" && payload !== null
          ? (payload as Record<string, unknown>).detail
          : undefined;
        const message = typeof detail === "string" ? detail : raw.trim();
        throw new Error(message || `Could not send your question (${response.status}).`);
      }
      const data = typeof payload === "object" && payload !== null
        ? payload as Record<string, unknown>
        : undefined;
      const result = typeof payload === "string"
        ? payload
        : data?.answer ?? data?.response ?? data?.message ?? data?.result;
      const answerText = typeof result === "string"
        ? result
        : result !== undefined
          ? JSON.stringify(result, null, 2)
          : data
            ? JSON.stringify(data, null, 2)
            : "";
      setAnswer(answerText || "The backend responded, but didn’t include an answer. Check its response format.");
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Could not reach the backend. Check that it is running and accessible.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="upload-page" id="upload">
      <a className="brand" href="#upload" aria-label="DocTalk home">doc<span>talk</span><i>.</i></a>
      <section className="upload-content" aria-label="DocTalk document upload">
          <div className="page-heading">
            <div className="heading-mark" aria-hidden="true">✳</div>
            <h1>What would you like to know?</h1>
            <p className="subtitle">Upload a document and ask anything about it, in Khmer or English.</p>
          </div>

          <section className={`drop-card ${dragging ? "is-dragging" : ""}`}>
              <div
                className="drop-zone"
                onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}
              >
                <input
                  ref={inputRef}
                  className="file-input"
                  type="file"
                  accept=".pdf,.doc,.docx,.txt"
                  multiple
                  onChange={(event) => { if (event.target.files) addFiles(event.target.files); event.target.value = ""; }}
                  aria-label="Choose documents to upload"
                />
                <div className="upload-art" aria-hidden="true"><div className="art-sheet"><span /><span /><span /></div><div className="art-arrow">↑</div></div>
                <h2>{files.length ? "Add another document" : "Upload a document to get started"}</h2>
                <p className="drop-or">Drag and drop your file here, or <button className="browse-link" onClick={() => inputRef.current?.click()}>browse files</button></p>
                <div className="file-types"><span>PDF</span><span>DOCX</span><span>TXT</span><i>Up to 20 MB</i></div>
              </div>
              {files.length > 0 && (
                <div className="selected-files" aria-live="polite">
                  <div className="files-heading"><b>Ready to upload</b><span>{files.length} {files.length === 1 ? "file" : "files"}</span></div>
                  {files.map(({ id, file, status, error }) => (
                    <div className={`file-row ${status}`} key={id}>
                      <div className="file-badge">{file.name.toLowerCase().endsWith(".pdf") ? "PDF" : "DOC"}</div>
                      <div className="file-info"><b>{file.name}</b><small>{formatSize(file.size)} · {status === "uploading" ? "Uploading…" : status === "ready" ? "Uploaded" : error}</small></div>
                      <button className="remove-file" onClick={() => setFiles((current) => current.filter((item) => item.id !== id))} aria-label={`Remove ${file.name}`}>×</button>
                    </div>
                  ))}
                </div>
              )}
              <div className="drop-footer"><span><span className="lock">♧</span> Your documents stay private and secure</span></div>
          </section>
          <form className="question-card" onSubmit={sendQuestion}>
            <textarea
              className="question-input"
              placeholder="Ask a question about your documents..."
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              aria-label="Ask a question about your documents"
              rows={2}
            />
            <div className="question-controls">
              <button className="source-select" type="button" aria-label="Choose document sources" title={files.length ? `${files.length} document${files.length === 1 ? "" : "s"} selected` : "Upload a document to choose a source"}>
                <span>▱</span> {files.length ? `${files.length} source${files.length === 1 ? "" : "s"}` : "All sources"} <span className="source-chevron">⌄</span>
              </button>
              <button className="send-question" type="submit" disabled={!question.trim() || sending || !files.some((item) => item.status === "ready")} aria-label="Send question" title="Send question">{sending ? "…" : "↑"}</button>
            </div>
            {!files.some((item) => item.status === "ready") && (
              <div className="question-hint" aria-live="polite">
                {files.some((item) => item.status === "uploading")
                  ? "Uploading your document… You can send your question when it finishes."
                  : files.some((item) => item.status === "error")
                    ? "The upload failed. Remove the file and try uploading it again."
                    : "Upload a document first to enable questions."}
              </div>
            )}
            {sending && <div className="question-hint" aria-live="polite">Getting an answer…</div>}
          </form>
          {(chatError || answer) && <section className={`chat-result ${chatError ? "has-error" : ""}`} aria-live="polite">
            <b>{chatError ? "Couldn't send that" : "Answer"}</b>
            <p>{chatError || answer}</p>
          </section>}
          <div className="bottom-note"><span className="note-icon">✧</span><span><b>From document to understanding.</b> We make your files easy to explore, then you can ask away.</span></div>
      </section>
    </main>
  );
}
