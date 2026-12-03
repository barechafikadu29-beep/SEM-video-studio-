# SEM DOCX parser runtime pilot

This workspace contains the pinned runtime dependencies and worker entry point for the DOCX extraction pilot.

## Local verification

From this directory:

```sh
npm ci
npm test
npm audit --audit-level=high
```

The lockfile is generated and committed by the dedicated GitHub Actions workflow after dependency resolution. Do not hand-edit it.

## API

```js
const { parseDocxBuffer } = require('./index.cjs');
const model = await parseDocxBuffer(docxBuffer);
```

Default limits: 10 MiB input, 15 seconds, 128 MiB old-generation heap and 32 MiB young-generation heap. ZIP preflight also caps the archive at 1,000 entries, 20 MiB expanded per entry, 50 MiB total expanded content and a 200:1 compression ratio. ZIP64, encrypted entries, duplicate names, symlinks, unsafe paths, multi-disk archives and missing DOCX package parts are rejected. Limits can be tightened for tests; the public API caps its configurable ranges.

## Security boundary

The worker thread limits V8 heap and can be terminated on timeout. It is **not** an OS-level sandbox and does not independently block filesystem or network access. Do not expose this runtime to public uploads until it is hosted in a restricted process/container with no network, no secrets, minimal read-only dependencies, CPU/memory/time limits, archive-entry and expanded-size limits, and upload authentication/rate limits.

Mammoth HTML is never rendered. External file access is disabled and source images are represented by inert empty-source placeholders. The normalized result is validated by SEM's schema guard.

This is a pilot parser runtime, not yet connected to the teacher upload UI or cloud storage.


## Restricted container pilot

The container accepts one DOCX on standard input and writes only the normalized JSON model to standard output. It does not write the uploaded document to disk.

Build from the repository root:

```sh
docker build -f teacher-assistant-mvp/docx-parser-runtime/Dockerfile -t sem-docx-parser .
```

Run with a read-only filesystem, no network, no Linux capabilities, non-root user, memory/CPU/PID limits and a small non-executable temporary filesystem:

```sh
docker run --rm -i --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --memory 256m --cpus 1 --pids-limit 32 \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m sem-docx-parser < lesson-plan.docx > normalized-plan.json
```

GitHub Actions builds this image and runs a synthetic DOCX through it with the same restrictions. This verifies the container path in CI; it does not mean a hosted upload service or teacher-facing upload screen has been deployed.
