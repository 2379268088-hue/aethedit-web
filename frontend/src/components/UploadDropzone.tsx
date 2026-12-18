import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { uploadsApi } from '../lib/api';
import { ApiError, type UploadResult } from '../lib/types';

export type UploadCategory = 'project' | 'photo' | 'code' | 'qr' | 'general';

export interface UploadDropzoneProps {
  category: UploadCategory;
  accept?: string;
  multiple?: boolean;
  label?: string;
  hint?: string;
  onUploaded: (result: UploadResult) => void;
  onError?: (err: Error) => void;
  compact?: boolean;
}

interface UploadProgress {
  filename: string;
  position: number;
  total: number;
  percentage: number;
}

interface UploadReport {
  succeeded: number;
  failed: number;
  firstError: string;
}

const styles = `
  .aeth-upload {
    --upload-ink: #182e3b;
    --upload-mid: #354f5d;
    --upload-muted: #566f7d;
    --upload-rust: #994c25;
    --upload-rule: rgba(24, 46, 59, .13);
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    color: var(--upload-ink);
    -webkit-font-smoothing: antialiased;
  }

  .aeth-upload__input {
    display: none;
  }

  .aeth-upload__surface {
    position: relative;
    box-sizing: border-box;
    min-width: 0;
    border: 1px dashed rgba(24, 46, 59, .26);
    border-radius: 2px;
    background: rgba(252, 253, 254, .65);
    transition: border-color 190ms ease, background-color 190ms ease;
  }

  .aeth-upload__surface[data-dragging="true"] {
    border-color: #354f5d;
    background: #edf3f5;
  }

  .aeth-upload__surface[data-uploading="true"] {
    border-style: solid;
    border-color: var(--upload-rule);
    background: #fcfdfe;
  }

  .aeth-upload__choose {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 13px;
    width: 100%;
    min-width: 0;
    min-height: 164px;
    padding: 28px 22px;
    border: 0;
    border-radius: 1px;
    background: none;
    color: var(--upload-mid);
    font: inherit;
    text-align: center;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .aeth-upload__choose > * {
    pointer-events: none;
  }

  .aeth-upload__choose:focus-visible {
    outline: 1px solid var(--upload-rust);
    outline-offset: 4px;
  }

  .aeth-upload__icon {
    display: block;
    flex: 0 0 auto;
    color: var(--upload-muted);
    transition: color 180ms ease, transform 260ms cubic-bezier(.22, .61, .36, 1);
  }

  .aeth-upload__choose:hover .aeth-upload__icon,
  .aeth-upload__choose:focus-visible .aeth-upload__icon,
  .aeth-upload__surface[data-dragging="true"] .aeth-upload__icon {
    color: var(--upload-rust);
    transform: translateY(-2px);
  }

  .aeth-upload__copy {
    display: flex;
    flex-direction: column;
    align-items: inherit;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
  }

  .aeth-upload__label {
    color: var(--upload-mid);
    font-size: 14px;
    font-weight: 400;
    line-height: 1.65;
    letter-spacing: .045em;
    overflow-wrap: anywhere;
  }

  .aeth-upload__hint {
    color: var(--upload-muted);
    font-size: 12px;
    line-height: 1.7;
    letter-spacing: .02em;
    overflow-wrap: anywhere;
  }

  .aeth-upload__transfer {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 15px;
    width: 100%;
    min-height: 164px;
    padding: 28px clamp(22px, 5vw, 44px);
  }

  .aeth-upload__transfer-line {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    min-width: 0;
  }

  .aeth-upload__file {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
    color: var(--upload-ink);
    font-size: 13px;
    line-height: 1.65;
  }

  .aeth-upload__filename {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .aeth-upload__count,
  .aeth-upload__percent {
    flex: none;
    color: var(--upload-muted);
    font-family: var(--mono, ui-monospace, monospace);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
    letter-spacing: .03em;
    white-space: nowrap;
  }

  .aeth-upload__percent {
    color: var(--upload-mid);
  }

  .aeth-upload__track {
    position: relative;
    height: 2px;
    overflow: hidden;
    background: var(--upload-rule);
  }

  .aeth-upload__fill {
    width: 100%;
    height: 100%;
    background: #354f5d;
    transform-origin: left center;
    transition: transform 140ms linear;
  }

  .aeth-upload__report {
    margin: 0;
    color: var(--upload-muted);
    font-size: 12px;
    line-height: 1.8;
    letter-spacing: .025em;
    overflow-wrap: anywhere;
  }

  .aeth-upload__report:not(:empty) {
    margin-top: 9px;
  }

  .aeth-upload__report[data-error="true"] {
    color: var(--upload-rust);
  }

  .aeth-upload__report p {
    margin: 0;
    color: inherit;
    font: inherit;
  }

  .aeth-upload__report p + p {
    margin-top: 3px;
  }

  .aeth-upload[data-compact="true"] .aeth-upload__choose {
    flex-direction: row;
    justify-content: flex-start;
    gap: 13px;
    min-height: 64px;
    padding: 13px 17px;
    text-align: left;
  }

  .aeth-upload[data-compact="true"] .aeth-upload__copy {
    align-items: flex-start;
    gap: 2px;
  }

  .aeth-upload[data-compact="true"] .aeth-upload__label {
    font-size: 13px;
  }

  .aeth-upload[data-compact="true"] .aeth-upload__hint {
    font-size: 11px;
  }

  .aeth-upload[data-compact="true"] .aeth-upload__transfer {
    gap: 9px;
    min-height: 64px;
    padding: 13px 17px;
  }

  @media (hover: hover) {
    .aeth-upload__surface:not([data-uploading="true"]):hover {
      border-color: rgba(53, 79, 93, .53);
      background: #fcfdfe;
    }

    .aeth-upload__surface[data-dragging="true"]:hover {
      border-color: #354f5d;
      background: #edf3f5;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .aeth-upload__surface,
    .aeth-upload__icon,
    .aeth-upload__fill {
      transition: none;
    }

    .aeth-upload__choose .aeth-upload__icon {
      transform: none;
    }
  }

  body[data-motion="off"] .aeth-upload__surface,
  body[data-motion="off"] .aeth-upload__icon,
  body[data-motion="off"] .aeth-upload__fill {
    transition: none;
  }

  body[data-motion="off"] .aeth-upload__choose .aeth-upload__icon {
    transform: none;
  }
`;

function matchesAccept(file: File, accept?: string): boolean {
  if (!accept?.trim()) return true;

  const rules = accept
    .split(',')
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean);

  if (rules.length === 0) return true;

  const filename = file.name.toLowerCase();
  const mimeType = file.type.toLowerCase();

  return rules.some((rule) => {
    if (rule === '*' || rule === '*/*') return true;
    if (rule.startsWith('.')) return filename.endsWith(rule);

    if (rule.endsWith('/*')) {
      return mimeType.startsWith(rule.slice(0, -1));
    }

    return mimeType === rule;
  });
}

function normalizeError(cause: unknown): Error {
  if (cause instanceof Error) return cause;

  return new Error(
    typeof cause === 'string' && cause.trim()
      ? cause
      : '文件上传失败，请稍后重试。',
  );
}

function errorMessage(error: Error): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return '网络连接中断，请重新上传。';
    if (error.status === 401 || error.status === 403) {
      return '登录状态已失效，请重新登录。';
    }
    if (error.status === 413) return '文件过大，请选择较小的文件。';
    if (error.status === 415) return '不支持此文件格式。';
    if (error.status >= 500) return '服务暂时不可用，请稍后重试。';
  }

  return error.message || '上传失败，请稍后重试。';
}

function hasFilePayload(event: DragEvent<HTMLDivElement>): boolean {
  return Array.from(event.dataTransfer.types).includes('Files');
}

export function UploadDropzone({
  category,
  accept,
  multiple = false,
  label,
  hint,
  onUploaded,
  onError,
  compact = false,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  const processing = useRef(false);
  const dragDepth = useRef(0);
  const batchId = useRef(0);
  const restoreFocus = useRef(false);
  const callbacks = useRef({ onUploaded, onError });

  const hintId = useId();
  const fileId = useId();

  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [report, setReport] = useState<UploadReport | null>(null);

  const uploading = progress !== null;

  const displayLabel =
    label ??
    (compact
      ? '选择文件'
      : multiple
        ? '拖入文件，或点击选择多个文件'
        : '拖入文件，或点击选择文件');

  const displayHint =
    hint ??
    (compact
      ? undefined
      : accept?.trim()
        ? `支持 ${accept}`
        : multiple
          ? '可一次选择多个文件，将按顺序上传'
          : '选择一个文件进行上传');

  useLayoutEffect(() => {
    callbacks.current = { onUploaded, onError };
  }, [onUploaded, onError]);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      batchId.current += 1;
      processing.current = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (!uploading && restoreFocus.current) {
      restoreFocus.current = false;

      if (
        document.activeElement === document.body ||
        !document.activeElement?.isConnected
      ) {
        chooseRef.current?.focus({ preventScroll: true });
      }
    }
  }, [uploading]);

  const resetDrag = () => {
    dragDepth.current = 0;
    setDragging(false);
  };

  const uploadFiles = async (selection: File[]) => {
    if (processing.current || selection.length === 0) return;

    const files = multiple ? selection : selection.slice(0, 1);
    const id = ++batchId.current;

    processing.current = true;
    restoreFocus.current = document.activeElement === chooseRef.current;
    resetDrag();
    setReport(null);

    let succeeded = 0;
    let failed = 0;
    let firstError = '';

    const active = () => mounted.current && batchId.current === id;

    try {
      for (const [index, file] of files.entries()) {
        if (!active()) break;

        const position = index + 1;
        const filename = file.name || '未命名文件';

        setProgress({
          filename,
          position,
          total: files.length,
          percentage: 0,
        });

        try {
          // The picker and drag path share the same usability check.
          // The upload service remains authoritative for file verification.
          if (!matchesAccept(file, accept)) {
            throw new Error('文件格式不符合要求。');
          }

          const result = await uploadsApi.upload(file, category, (percentage) => {
            if (!active()) return;

            const next = Number.isFinite(percentage)
              ? Math.max(0, Math.min(100, Math.round(percentage)))
              : 0;

            setProgress((current) => {
              if (!current || current.position !== position) return current;

              return {
                ...current,
                percentage: Math.max(current.percentage, next),
              };
            });
          });

          if (!active()) break;

          setProgress((current) =>
            current?.position === position
              ? { ...current, percentage: 100 }
              : current,
          );

          await callbacks.current.onUploaded(result);
          succeeded += 1;
        } catch (cause) {
          if (!active()) break;

          const error = normalizeError(cause);
          failed += 1;

          if (!firstError) {
            firstError = `${filename}：${errorMessage(error)}`;
          }

          callbacks.current.onError?.(error);
        }
      }
    } finally {
      if (active()) {
        processing.current = false;
        setProgress(null);
        setReport({ succeeded, failed, firstError });
      }
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? []);

    // A user can retry the same file immediately after a failed transfer.
    event.currentTarget.value = '';

    if (files.length > 0) void uploadFiles(files);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(event)) return;

    event.preventDefault();
    event.stopPropagation();

    if (processing.current) return;

    dragDepth.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFilePayload(event)) return;

    event.preventDefault();
    event.stopPropagation();

    event.dataTransfer.dropEffect = processing.current ? 'none' : 'copy';

    if (!processing.current) setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();

    dragDepth.current = Math.max(0, dragDepth.current - 1);

    if (dragDepth.current === 0) setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();

    resetDrag();

    if (processing.current) return;

    const files = Array.from(event.dataTransfer.files);

    if (files.length > 0) void uploadFiles(files);
  };

  return (
    <div
      className="aeth-upload"
      data-compact={compact ? 'true' : 'false'}
    >
      <style>{styles}</style>

      <input
        ref={inputRef}
        className="aeth-upload__input"
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={uploading}
        hidden
        onChange={handleChange}
      />

      <div
        className="aeth-upload__surface"
        data-dragging={dragging ? 'true' : 'false'}
        data-uploading={uploading ? 'true' : 'false'}
        aria-busy={uploading}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {progress ? (
          <div className="aeth-upload__transfer">
            <div className="aeth-upload__transfer-line">
              <div className="aeth-upload__file" id={fileId}>
                {progress.total > 1 && (
                  <span className="aeth-upload__count">
                    {progress.position} / {progress.total}
                  </span>
                )}

                <bdi
                  className="aeth-upload__filename"
                  title={progress.filename}
                >
                  {progress.filename}
                </bdi>
              </div>

              <span className="aeth-upload__percent" aria-hidden="true">
                {progress.percentage}%
              </span>
            </div>

            <div
              className="aeth-upload__track"
              role="progressbar"
              aria-labelledby={fileId}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.percentage}
              aria-valuetext={`正在上传，${progress.percentage}%`}
            >
              <div
                key={progress.position}
                className="aeth-upload__fill"
                style={{
                  transform: `scaleX(${progress.percentage / 100})`,
                }}
              />
            </div>
          </div>
        ) : (
          <button
            ref={chooseRef}
            type="button"
            className="aeth-upload__choose"
            aria-label={displayLabel}
            aria-describedby={displayHint ? hintId : undefined}
            onClick={() => {
              if (!processing.current) inputRef.current?.click();
            }}
          >
            <svg
              className="aeth-upload__icon"
              width={compact ? 20 : 29}
              height={compact ? 20 : 29}
              viewBox="0 0 30 30"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M15 20V4m-6 6 6-6 6 6" />
              <path d="M5 18v6a1.5 1.5 0 0 0 1.5 1.5h17A1.5 1.5 0 0 0 25 24v-6" />
            </svg>

            <span className="aeth-upload__copy">
              <span className="aeth-upload__label">
                {dragging ? '松开以上传' : displayLabel}
              </span>

              {displayHint && (
                <span className="aeth-upload__hint" id={hintId}>
                  {displayHint}
                </span>
              )}
            </span>
          </button>
        )}
      </div>

      <div
        className="aeth-upload__report"
        data-error={report && report.failed > 0 ? 'true' : 'false'}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {report && report.failed === 0 && report.succeeded > 0 && (
          <p>
            {report.succeeded === 1
              ? '文件已上传。'
              : `已上传 ${report.succeeded} 个文件。`}
          </p>
        )}

        {report && report.failed > 0 && (
          <>
            {report.succeeded + report.failed > 1 && (
              <p>
                已上传 {report.succeeded} 个文件，{report.failed} 个未能上传。
              </p>
            )}
            <p>{report.firstError}</p>
          </>
        )}
      </div>
    </div>
  );
}

export default UploadDropzone;
